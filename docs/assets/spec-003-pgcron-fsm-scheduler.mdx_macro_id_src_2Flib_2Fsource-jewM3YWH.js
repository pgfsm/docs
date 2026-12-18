import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`SPEC-003: Replace the fsmscheduler TS Process with pg_cron`,description:`Replaces the standing fsmscheduler TypeScript process with a pg_cron-driven, one-shot deploy-time job.`},i=`

| Field   | Value                                                  |
| ------- | ------------------------------------------------------ |
| Status  | Accepted                                               |
| Date    | 2026-07-26                                             |
| Authors | Niraj, Claude                                          |
| Issue   | #59                                                    |
| Affects | \`packages/fsm-sync-worker-ts\`, \`packages/database-src\` |

***

## Problem [#problem]

\`packages/fsm-sync-worker-ts/src/fsmscheduler/fsmscheduler.ts\` is a standing
TypeScript process that must run on the control plane alongside the API server.
It holds a dedicated \`LISTEN\` connection on the \`fsm_scheduler_work\` channel and
drives \`fsm_core.schedule_next_pending()\` in a loop, with a 30s fallback poll
for missed notifications (see ADR-002 Stage 3).

This is one more long-running process to deploy, keep alive, and monitor — and
ADR-002 already carries an open TODO ("Explore eliminating the application-level
fsmscheduler") noting the entire scheduling step could happen inside PostgreSQL
instead. There is no acute production incident driving this; it's
operational-overhead reduction plus following up on that TODO. This session
evaluates whether \`pg_cron\` is the right mechanism to do that, alongside the
inline-call approach ADR-002 already sketched.

## Constraints [#constraints]

* **ADR-003 § Connection accounting** — \`fsmscheduler\` currently holds exactly
  one dedicated \`LISTEN\` connection on the control plane. Removing it is a real
  but modest connection-budget win; \`fsmlet\` nodes keep their own per-node
  \`LISTEN\` connections regardless, so this does not change the bounded-fleet
  connection story materially.
* **ADR-002 Stage 3 (current architecture)** — the scheduler/kubelet split
  (\`fsmscheduler\` decides placement, \`fsmlet\` only executes what it's assigned)
  is the accepted model. This spec does not change that split — it only changes
  *what process* performs the scheduler's role of periodically calling
  \`fsm_core.schedule_next_pending()\`. \`fsmlet\`'s own LISTEN channels
  (\`fsm_fsmlet_work_<id>\`, \`fsm_worker_stop\`) are unaffected.
* **ADR-002's own TODO and gate** — the ADR already proposes inlining
  \`schedule_next_pending()\` into \`enqueue_fsm_dispatch_v2()\` and sets an
  explicit decision gate: benchmark P99 latency of \`schedule_next_pending()\`
  under a realistic fsmlet fleet (10–50 nodes); if it stays under 5ms,
  synchronous inline call is safe, otherwise an async path is needed. No such
  benchmark has been run. Any option that reuses this idea inherits that gate.
* **\`schedule_next_pending()\` is designed for concurrent callers** — it uses
  \`SELECT FOR UPDATE SKIP LOCKED\`, explicitly to stay correct if multiple
  scheduler replicas call it at once. Whatever mechanism replaces \`fsmscheduler\`
  should not silently give up that property without noting the trade-off.
* **Draining semantics must be preserved** — the current \`runCycle\` loop calls
  \`scheduleNextPending()\` repeatedly until it returns \`false\`, so one triggering
  event drains the entire queue (not just one entry). Any replacement must
  preserve "drain until empty or no capable fsmlet" as an atomic unit of work
  per invocation, not just "schedule one entry."
* **A purely INSERT-triggered scheduler has no idle-retry path** — if
  \`schedule_next_pending()\` is only invoked inline from
  \`enqueue_fsm_dispatch_v2()\` (Option B), a \`pending\` entry that fails to
  schedule (e.g. all fsmlets briefly full or stale) is only retried as a side
  effect of some *other* dispatch INSERT happening later (it will be picked up
  first, since \`schedule_next_pending()\` always claims the oldest \`pending\`
  row). If dispatch traffic goes quiet system-wide after that point, the entry
  has no trigger to retry it at all and stays \`pending\` indefinitely — unlike a
  periodic mechanism (Options A/C), which keeps retrying every cycle regardless
  of new traffic. This bears directly on the "worker died, replacement fsmlet
  added" recovery case: if no other instance happens to be enqueuing work in the
  meantime, Option B will not reschedule the stuck entry to the new fsmlet on
  its own.
* **Stale-fsmlet threshold must be preserved** — \`schedule_next_pending()\` takes
  \`input_stale_threshold_seconds\` (default 30) to filter out fsmlets with a dead
  heartbeat. Whatever calls it must keep this configurable without a code change
  (currently a CLI flag).
* **Known gap, out of scope: orphaned \`scheduled\` entries are not reclaimed** —
  once \`schedule_next_pending()\` assigns an entry (\`status='scheduled'\`,
  \`fsm_workerlet_id\` set), only that specific fsmlet's
  \`claim_scheduled_for_fsmlet()\` call can pick it up. If that fsmlet dies after
  assignment but before claiming, the entry is stuck permanently — no code path
  reclaims \`scheduled\` rows whose target fsmlet has gone stale.
  \`schedule_next_pending()\` only ever scans \`status='pending'\` rows, so this is
  unaffected by which mechanism calls it. This is a pre-existing gap in today's
  architecture (Option A included), not something any of Options A/B/C fix, and
  fixing it is out of scope for this spec — noted here so it isn't mistaken for
  a trade-off between the options below.
* **Latency budget** — a few seconds of added dispatch latency vs. today's
  near-instant \`pg_notify\` push is acceptable for this workload. This rules
  nothing out — it specifically keeps \`pg_cron\`'s sub-minute scheduling syntax
  in scope.
* **pg\\_cron availability** — assumed already enable-able on the target Supabase
  project (dashboard toggle / extension allowlist), not requiring new infra
  approval. This should still be verified as a concrete step before
  implementation, since the exact pg\\_cron version available determines whether
  true sub-minute (\`'N seconds'\`) scheduling syntax is supported.

## Options considered [#options-considered]

### Option A — Status quo (no change) [#option-a--status-quo-no-change]

Keep \`fsmscheduler.ts\` as the standing LISTEN/poll process.

**Pros:** Already built, tested, running. Near-instant dispatch via \`pg_notify\`.
Supports multiple scheduler replicas today (SKIP LOCKED), a property ADR-002
flags as possibly needed for future throughput/sharding.

**Cons:** One more process to deploy/monitor on the control plane. Three-hop
dispatch path (INSERT → notify app → app calls PG → notify fsmlet). Doesn't
address the operational-overhead motivation for this session.

### Option B — Inline call in \`enqueue_fsm_dispatch_v2\` (ADR-002's TODO) [#option-b--inline-call-in-enqueue_fsm_dispatch_v2-adr-002s-todo]

Call \`fsm_core.schedule_next_pending()\` directly inside
\`enqueue_fsm_dispatch_v2()\`, in the same transaction as the INSERT. No standing
process, no LISTEN channel, no cron — single-hop dispatch (INSERT → notify
fsmlet, atomically).

**Pros:** Lowest possible latency (effectively zero added hops). Fully removes
the fsmscheduler process *and* the \`fsm_scheduler_work\` channel. Simplest mental
model — scheduling is just part of enqueueing.

**Cons:** Runs synchronously on the enqueue hot path — a slow or contended
\`schedule_next_pending()\` call (many fsmlets to score, lock contention under
burst) blocks the caller's transaction. ADR-002 flags this explicitly and gates
it on an unbenchmarked P99 \`<5ms\` requirement. Also collapses "drain until empty"
into "schedule the one entry we just inserted" — a full drain still needs
*something* to periodically catch entries that couldn't be scheduled immediately
(e.g., all fsmlets were briefly full) and retry them, so Option B alone doesn't
fully eliminate the need for a periodic sweep.

### Option C — pg\\_cron periodic drain (this proposal) [#option-c--pg_cron-periodic-drain-this-proposal]

Add a SQL wrapper function, e.g.
\`fsm_core.schedule_all_pending(stale_threshold_seconds int)\`, that loops
\`schedule_next_pending()\` until it returns \`false\` (mirrors today's \`runCycle\`
exactly, just moved into PL/pgSQL). Register it as a \`pg_cron\` job on a short
interval (e.g. every 5–10s, pending verification of sub-minute syntax support).
Remove \`fsmscheduler.ts\`, its CLI, and the \`fsm_scheduler_work\` LISTEN/NOTIFY
channel entirely.

**Pros:** Fully eliminates the standing process and its LISTEN connection — the
original goal. No hot-path blocking risk on the enqueue transaction — \`pg_cron\`
runs independently of application transactions. Runs entirely inside PostgreSQL;
no application deploy needed to change the schedule (\`cron.alter_job\`).
Naturally re-sweeps entries that failed to schedule on a prior tick (all fsmlets
briefly full, etc.) without extra logic.

**Cons:** Adds a few seconds of dispatch latency vs. \`pg_notify\` push (within
the agreed budget). \`pg_cron\` jobs run from a single scheduler instance by
default — loses the "multiple scheduler replicas" property \`SKIP LOCKED\` was
written to support, though nothing today actually runs multiple \`fsmscheduler\`
replicas, so this is a latent property being given up, not an active one.
Observability shifts from structured Pino/logtape logs to \`cron.job_run_details\`
— a different (and currently unintegrated) monitoring surface. Requires
verifying the installed \`pg_cron\` version supports the \`'N seconds'\` schedule
syntax; if not, falls back to minimum 1-minute granularity, still within budget
but coarser.

## Decision [#decision]

Adopt &#x2A;*Option C (pg\\_cron periodic drain)** as the near-term default. Rationale:
no steer was requested toward minimizing latency over safety, so the deciding
factor is that Option C carries no unbenchmarked risk — it runs outside
application transactions entirely — while Option B's benefit (near-zero latency)
is only safe to claim once ADR-002's P99 benchmark is done, which hasn't
happened.

**Option B remains a documented future optimization**, not rejected: if a later
benchmark shows \`schedule_next_pending()\` comfortably clears ADR-002's \`<5ms\` P99
gate under realistic fleet size, revisit inlining it into
\`enqueue_fsm_dispatch_v2\` for the near-zero-latency path, on top of (not instead
of) the \`pg_cron\` sweep as a safety net for entries that couldn't be scheduled
immediately.

Option A (status quo) is superseded by this decision once Option C ships.

## Consequences & migration [#consequences--migration]

* **Harder:** Debugging shifts from live process logs to \`cron.job_run_details\`
  queries; anyone used to \`docker logs fsmscheduler\` / Pino output needs a new
  habit. Running multiple scheduler instances for future throughput sharding
  (ADR-002's noted possible future need) is no longer straightforward with a
  single \`pg_cron\` job — would need multiple jobs partitioned by FSM type if
  that need materializes.
* **Easier:** One fewer process to deploy, restart, and health-check on the
  control plane. Changing the poll interval or stale threshold becomes a SQL
  \`cron.alter_job\` call instead of a redeploy with new CLI flags.
* **Migration:** originally planned as a big-bang cutover (steps 1-5 below);
  **step 3 (deleting \`fsmscheduler.ts\`) is deferred** per implementation
  decision — see the note after step 5.
  1. Add \`fsm_core.schedule_all_pending(stale_threshold_seconds int)\` wrapper
     function + pgTAP tests.
  2. Register the \`pg_cron\` job calling it on the agreed interval.
  3. ~~Remove \`packages/fsm-sync-worker-ts/src/fsmscheduler/\` and
     \`packages/fsm-sync-worker-ts/src/cli/fsmscheduler.ts\`, and any process
     supervisor / deployment entry that starts them.~~ **Deferred** —
     \`fsmscheduler.ts\` stays running as a fallback safety net alongside the
     \`pg_cron\` drain; its 30s poll loop calls \`schedule_next_pending()\`
     independently of \`pg_notify\`, which is safe to run concurrently
     (\`SELECT FOR UPDATE SKIP LOCKED\`). Deletion becomes a separate future
     decision once the \`pg_cron\` drain has run in production long enough to
     trust as the sole mechanism.
  4. Remove the \`pg_notify('fsm_scheduler_work', ...)\` call from
     \`enqueue_fsm_dispatch_v2\` (redundant now that \`pg_cron\` drains — but
     \`fsmscheduler.ts\`'s \`LISTEN "fsm_scheduler_work"\` remains in the code, now
     permanently dormant since nothing notifies it, rather than removed).
  5. Update ADR-002 (mark the "eliminate fsmscheduler" TODO resolved, link this
     spec) and ADR-003 (describe \`pg_cron\` as the primary scheduling path and
     \`fsmscheduler\` as a fallback-only holdover, not removed as originally
     planned).
* **Rollback:** with step 3 deferred, \`fsmscheduler.ts\` never leaves the
  codebase, so rollback only concerns the \`pg_notify\` removal (step 4) and the
  new \`pg_cron\` job/function (steps 1-2) — \`git revert\` those PRs and disable
  the \`pg_cron\` job; \`fsmscheduler.ts\` picks the notify path back up unchanged.
  No data migration involved since \`fsm_dispatch_queue\` and \`fsm_daemon_node\`
  schemas don't change.

## Acceptance criteria [#acceptance-criteria]

* [ ] \`fsm_core.schedule_all_pending(stale_threshold_seconds int)\` exists, loops
  \`schedule_next_pending()\` until it returns \`false\`, and has pgTAP coverage
  alongside the existing \`20250119124737_fsm_schedule_next_pending.sql\`
  tests.
* [ ] Installed \`pg_cron\` version and sub-minute (\`'N seconds'\`) schedule syntax
  support is verified before implementation; actual chosen interval is
  documented (target: 5–10s, falling back to 1 minute if sub-minute syntax
  isn't available).
* [ ] A \`pg_cron\` job is registered calling \`schedule_all_pending()\` on that
  interval, configurable via \`cron.alter_job\` without a code deploy.
* [x] ~~\`packages/fsm-sync-worker-ts/src/fsmscheduler/\` and
  \`packages/fsm-sync-worker-ts/src/cli/fsmscheduler.ts\` are deleted, along
  with any deployment/process-supervisor config that referenced them.~~
  **Deferred, not required for acceptance** — \`fsmscheduler.ts\` stays as a
  fallback safety net; see Consequences & migration.
* [ ] The \`pg_notify('fsm_scheduler_work', ...)\` call is removed from
  \`enqueue_fsm_dispatch_v2\`. \`fsmscheduler.ts\`'s LISTEN on that channel
  remains in the code but is confirmed dormant, since nothing calls
  \`pg_notify\` on it anymore.
* [ ] End-to-end: enqueueing a dispatch entry results in it being scheduled to a
  capable fsmlet within the documented interval, verified against a running
  local Supabase instance with \`pg_cron\` enabled.
* [ ] Existing dispatch correctness behavior is unchanged: stale-fsmlet
  filtering, capacity scoring, and \`SKIP LOCKED\` safety all still pass their
  current pgTAP tests unmodified (aside from the new wrapper).
* [ ] \`cron.job_run_details\` (or an equivalent) is confirmed to surface job
  failures somewhere ops-visible; if full alerting integration is out of
  scope for this pass, that gap is explicitly documented rather than
  silently dropped.
* [ ] ADR-002's "Explore eliminating the application-level fsmscheduler" TODO is
  updated to reference this spec as its resolution.
* [ ] ADR-003's architecture diagram and connection accounting section are
  updated to describe \`pg_cron\` as the primary scheduling path and
  \`fsmscheduler\` as a fallback-only holdover (not removed).

## Implementation [#implementation]

* \\#142 — add \`schedule_all_pending()\`, register the \`pg_cron\` job, verify
  end-to-end (spec steps 1-2)
* \\#143 — remove the \`pg_notify('fsm_scheduler_work', ...)\` call, update
  ADR-002/ADR-003 (spec steps 4-5; step 3, deleting \`fsmscheduler.ts\`, is
  deferred — see Consequences & migration)
`,a={contents:[{heading:void 0,content:`Field`},{heading:void 0,content:`Value`},{heading:void 0,content:`Status`},{heading:void 0,content:`Accepted`},{heading:void 0,content:`Date`},{heading:void 0,content:`2026-07-26`},{heading:void 0,content:`Authors`},{heading:void 0,content:`Niraj, Claude`},{heading:void 0,content:`Issue`},{heading:void 0,content:`#59`},{heading:void 0,content:`Affects`},{heading:void 0,content:"`packages/fsm-sync-worker-ts`, `packages/database-src`"},{heading:`problem`,content:"`packages/fsm-sync-worker-ts/src/fsmscheduler/fsmscheduler.ts` is a standing\nTypeScript process that must run on the control plane alongside the API server.\nIt holds a dedicated `LISTEN` connection on the `fsm_scheduler_work` channel and\ndrives `fsm_core.schedule_next_pending()` in a loop, with a 30s fallback poll\nfor missed notifications (see ADR-002 Stage 3)."},{heading:`problem`,content:`This is one more long-running process to deploy, keep alive, and monitor — and
ADR-002 already carries an open TODO ("Explore eliminating the application-level
fsmscheduler") noting the entire scheduling step could happen inside PostgreSQL
instead. There is no acute production incident driving this; it's
operational-overhead reduction plus following up on that TODO. This session
evaluates whether \`pg_cron\` is the right mechanism to do that, alongside the
inline-call approach ADR-002 already sketched.`},{heading:`constraints`,content:"**ADR-003 § Connection accounting** — `fsmscheduler` currently holds exactly\none dedicated `LISTEN` connection on the control plane. Removing it is a real\nbut modest connection-budget win; `fsmlet` nodes keep their own per-node\n`LISTEN` connections regardless, so this does not change the bounded-fleet\nconnection story materially."},{heading:`constraints`,content:"**ADR-002 Stage 3 (current architecture)** — the scheduler/kubelet split\n(`fsmscheduler` decides placement, `fsmlet` only executes what it's assigned)\nis the accepted model. This spec does not change that split — it only changes\n*what process* performs the scheduler's role of periodically calling\n`fsm_core.schedule_next_pending()`. `fsmlet`'s own LISTEN channels\n(`fsm_fsmlet_work_<id>`, `fsm_worker_stop`) are unaffected."},{heading:`constraints`,content:"**ADR-002's own TODO and gate** — the ADR already proposes inlining\n`schedule_next_pending()` into `enqueue_fsm_dispatch_v2()` and sets an\nexplicit decision gate: benchmark P99 latency of `schedule_next_pending()`\nunder a realistic fsmlet fleet (10–50 nodes); if it stays under 5ms,\nsynchronous inline call is safe, otherwise an async path is needed. No such\nbenchmark has been run. Any option that reuses this idea inherits that gate."},{heading:`constraints`,content:"**`schedule_next_pending()` is designed for concurrent callers** — it uses\n`SELECT FOR UPDATE SKIP LOCKED`, explicitly to stay correct if multiple\nscheduler replicas call it at once. Whatever mechanism replaces `fsmscheduler`\nshould not silently give up that property without noting the trade-off."},{heading:`constraints`,content:'**Draining semantics must be preserved** — the current `runCycle` loop calls\n`scheduleNextPending()` repeatedly until it returns `false`, so one triggering\nevent drains the entire queue (not just one entry). Any replacement must\npreserve "drain until empty or no capable fsmlet" as an atomic unit of work\nper invocation, not just "schedule one entry."'},{heading:`constraints`,content:`**A purely INSERT-triggered scheduler has no idle-retry path** — if
\`schedule_next_pending()\` is only invoked inline from
\`enqueue_fsm_dispatch_v2()\` (Option B), a \`pending\` entry that fails to
schedule (e.g. all fsmlets briefly full or stale) is only retried as a side
effect of some *other* dispatch INSERT happening later (it will be picked up
first, since \`schedule_next_pending()\` always claims the oldest \`pending\`
row). If dispatch traffic goes quiet system-wide after that point, the entry
has no trigger to retry it at all and stays \`pending\` indefinitely — unlike a
periodic mechanism (Options A/C), which keeps retrying every cycle regardless
of new traffic. This bears directly on the "worker died, replacement fsmlet
added" recovery case: if no other instance happens to be enqueuing work in the
meantime, Option B will not reschedule the stuck entry to the new fsmlet on
its own.`},{heading:`constraints`,content:"**Stale-fsmlet threshold must be preserved** — `schedule_next_pending()` takes\n`input_stale_threshold_seconds` (default 30) to filter out fsmlets with a dead\nheartbeat. Whatever calls it must keep this configurable without a code change\n(currently a CLI flag)."},{heading:`constraints`,content:"**Known gap, out of scope: orphaned `scheduled` entries are not reclaimed** —\nonce `schedule_next_pending()` assigns an entry (`status='scheduled'`,\n`fsm_workerlet_id` set), only that specific fsmlet's\n`claim_scheduled_for_fsmlet()` call can pick it up. If that fsmlet dies after\nassignment but before claiming, the entry is stuck permanently — no code path\nreclaims `scheduled` rows whose target fsmlet has gone stale.\n`schedule_next_pending()` only ever scans `status='pending'` rows, so this is\nunaffected by which mechanism calls it. This is a pre-existing gap in today's\narchitecture (Option A included), not something any of Options A/B/C fix, and\nfixing it is out of scope for this spec — noted here so it isn't mistaken for\na trade-off between the options below."},{heading:`constraints`,content:"**Latency budget** — a few seconds of added dispatch latency vs. today's\nnear-instant `pg_notify` push is acceptable for this workload. This rules\nnothing out — it specifically keeps `pg_cron`'s sub-minute scheduling syntax\nin scope."},{heading:`constraints`,content:`**pg\\_cron availability** — assumed already enable-able on the target Supabase
project (dashboard toggle / extension allowlist), not requiring new infra
approval. This should still be verified as a concrete step before
implementation, since the exact pg\\_cron version available determines whether
true sub-minute (\`'N seconds'\`) scheduling syntax is supported.`},{heading:`option-a--status-quo-no-change`,content:"Keep `fsmscheduler.ts` as the standing LISTEN/poll process."},{heading:`option-a--status-quo-no-change`,content:`**Pros:** Already built, tested, running. Near-instant dispatch via \`pg_notify\`.
Supports multiple scheduler replicas today (SKIP LOCKED), a property ADR-002
flags as possibly needed for future throughput/sharding.`},{heading:`option-a--status-quo-no-change`,content:`**Cons:** One more process to deploy/monitor on the control plane. Three-hop
dispatch path (INSERT → notify app → app calls PG → notify fsmlet). Doesn't
address the operational-overhead motivation for this session.`},{heading:`option-b--inline-call-in-enqueue_fsm_dispatch_v2-adr-002s-todo`,content:"Call `fsm_core.schedule_next_pending()` directly inside\n`enqueue_fsm_dispatch_v2()`, in the same transaction as the INSERT. No standing\nprocess, no LISTEN channel, no cron — single-hop dispatch (INSERT → notify\nfsmlet, atomically)."},{heading:`option-b--inline-call-in-enqueue_fsm_dispatch_v2-adr-002s-todo`,content:`**Pros:** Lowest possible latency (effectively zero added hops). Fully removes
the fsmscheduler process *and* the \`fsm_scheduler_work\` channel. Simplest mental
model — scheduling is just part of enqueueing.`},{heading:`option-b--inline-call-in-enqueue_fsm_dispatch_v2-adr-002s-todo`,content:`**Cons:** Runs synchronously on the enqueue hot path — a slow or contended
\`schedule_next_pending()\` call (many fsmlets to score, lock contention under
burst) blocks the caller's transaction. ADR-002 flags this explicitly and gates
it on an unbenchmarked P99 \`<5ms\` requirement. Also collapses "drain until empty"
into "schedule the one entry we just inserted" — a full drain still needs
*something* to periodically catch entries that couldn't be scheduled immediately
(e.g., all fsmlets were briefly full) and retry them, so Option B alone doesn't
fully eliminate the need for a periodic sweep.`},{heading:`option-c--pg_cron-periodic-drain-this-proposal`,content:"Add a SQL wrapper function, e.g.\n`fsm_core.schedule_all_pending(stale_threshold_seconds int)`, that loops\n`schedule_next_pending()` until it returns `false` (mirrors today's `runCycle`\nexactly, just moved into PL/pgSQL). Register it as a `pg_cron` job on a short\ninterval (e.g. every 5–10s, pending verification of sub-minute syntax support).\nRemove `fsmscheduler.ts`, its CLI, and the `fsm_scheduler_work` LISTEN/NOTIFY\nchannel entirely."},{heading:`option-c--pg_cron-periodic-drain-this-proposal`,content:`**Pros:** Fully eliminates the standing process and its LISTEN connection — the
original goal. No hot-path blocking risk on the enqueue transaction — \`pg_cron\`
runs independently of application transactions. Runs entirely inside PostgreSQL;
no application deploy needed to change the schedule (\`cron.alter_job\`).
Naturally re-sweeps entries that failed to schedule on a prior tick (all fsmlets
briefly full, etc.) without extra logic.`},{heading:`option-c--pg_cron-periodic-drain-this-proposal`,content:"**Cons:** Adds a few seconds of dispatch latency vs. `pg_notify` push (within\nthe agreed budget). `pg_cron` jobs run from a single scheduler instance by\ndefault — loses the \"multiple scheduler replicas\" property `SKIP LOCKED` was\nwritten to support, though nothing today actually runs multiple `fsmscheduler`\nreplicas, so this is a latent property being given up, not an active one.\nObservability shifts from structured Pino/logtape logs to `cron.job_run_details`\n— a different (and currently unintegrated) monitoring surface. Requires\nverifying the installed `pg_cron` version supports the `'N seconds'` schedule\nsyntax; if not, falls back to minimum 1-minute granularity, still within budget\nbut coarser."},{heading:`decision`,content:`Adopt &#x2A;*Option C (pg\\_cron periodic drain)** as the near-term default. Rationale:
no steer was requested toward minimizing latency over safety, so the deciding
factor is that Option C carries no unbenchmarked risk — it runs outside
application transactions entirely — while Option B's benefit (near-zero latency)
is only safe to claim once ADR-002's P99 benchmark is done, which hasn't
happened.`},{heading:`decision`,content:"**Option B remains a documented future optimization**, not rejected: if a later\nbenchmark shows `schedule_next_pending()` comfortably clears ADR-002's `<5ms` P99\ngate under realistic fleet size, revisit inlining it into\n`enqueue_fsm_dispatch_v2` for the near-zero-latency path, on top of (not instead\nof) the `pg_cron` sweep as a safety net for entries that couldn't be scheduled\nimmediately."},{heading:`decision`,content:`Option A (status quo) is superseded by this decision once Option C ships.`},{heading:`consequences--migration`,content:"**Harder:** Debugging shifts from live process logs to `cron.job_run_details`\nqueries; anyone used to `docker logs fsmscheduler` / Pino output needs a new\nhabit. Running multiple scheduler instances for future throughput sharding\n(ADR-002's noted possible future need) is no longer straightforward with a\nsingle `pg_cron` job — would need multiple jobs partitioned by FSM type if\nthat need materializes."},{heading:`consequences--migration`,content:`**Easier:** One fewer process to deploy, restart, and health-check on the
control plane. Changing the poll interval or stale threshold becomes a SQL
\`cron.alter_job\` call instead of a redeploy with new CLI flags.`},{heading:`consequences--migration`,content:`**Migration:** originally planned as a big-bang cutover (steps 1-5 below);
**step 3 (deleting \`fsmscheduler.ts\`) is deferred** per implementation
decision — see the note after step 5.`},{heading:`consequences--migration`,content:"Add `fsm_core.schedule_all_pending(stale_threshold_seconds int)` wrapper\nfunction + pgTAP tests."},{heading:`consequences--migration`,content:"Register the `pg_cron` job calling it on the agreed interval."},{heading:`consequences--migration`,content:"~~Remove `packages/fsm-sync-worker-ts/src/fsmscheduler/` and\n`packages/fsm-sync-worker-ts/src/cli/fsmscheduler.ts`, and any process\nsupervisor / deployment entry that starts them.~~ **Deferred** —\n`fsmscheduler.ts` stays running as a fallback safety net alongside the\n`pg_cron` drain; its 30s poll loop calls `schedule_next_pending()`\nindependently of `pg_notify`, which is safe to run concurrently\n(`SELECT FOR UPDATE SKIP LOCKED`). Deletion becomes a separate future\ndecision once the `pg_cron` drain has run in production long enough to\ntrust as the sole mechanism."},{heading:`consequences--migration`,content:"Remove the `pg_notify('fsm_scheduler_work', ...)` call from\n`enqueue_fsm_dispatch_v2` (redundant now that `pg_cron` drains — but\n`fsmscheduler.ts`'s `LISTEN \"fsm_scheduler_work\"` remains in the code, now\npermanently dormant since nothing notifies it, rather than removed)."},{heading:`consequences--migration`,content:'Update ADR-002 (mark the "eliminate fsmscheduler" TODO resolved, link this\nspec) and ADR-003 (describe `pg_cron` as the primary scheduling path and\n`fsmscheduler` as a fallback-only holdover, not removed as originally\nplanned).'},{heading:`consequences--migration`,content:"**Rollback:** with step 3 deferred, `fsmscheduler.ts` never leaves the\ncodebase, so rollback only concerns the `pg_notify` removal (step 4) and the\nnew `pg_cron` job/function (steps 1-2) — `git revert` those PRs and disable\nthe `pg_cron` job; `fsmscheduler.ts` picks the notify path back up unchanged.\nNo data migration involved since `fsm_dispatch_queue` and `fsm_daemon_node`\nschemas don't change."},{heading:`acceptance-criteria`,content:"`fsm_core.schedule_all_pending(stale_threshold_seconds int)` exists, loops\n`schedule_next_pending()` until it returns `false`, and has pgTAP coverage\nalongside the existing `20250119124737_fsm_schedule_next_pending.sql`\ntests."},{heading:`acceptance-criteria`,content:"Installed `pg_cron` version and sub-minute (`'N seconds'`) schedule syntax\nsupport is verified before implementation; actual chosen interval is\ndocumented (target: 5–10s, falling back to 1 minute if sub-minute syntax\nisn't available)."},{heading:`acceptance-criteria`,content:"A `pg_cron` job is registered calling `schedule_all_pending()` on that\ninterval, configurable via `cron.alter_job` without a code deploy."},{heading:`acceptance-criteria`,content:"~~`packages/fsm-sync-worker-ts/src/fsmscheduler/` and\n`packages/fsm-sync-worker-ts/src/cli/fsmscheduler.ts` are deleted, along\nwith any deployment/process-supervisor config that referenced them.~~\n**Deferred, not required for acceptance** — `fsmscheduler.ts` stays as a\nfallback safety net; see Consequences & migration."},{heading:`acceptance-criteria`,content:"The `pg_notify('fsm_scheduler_work', ...)` call is removed from\n`enqueue_fsm_dispatch_v2`. `fsmscheduler.ts`'s LISTEN on that channel\nremains in the code but is confirmed dormant, since nothing calls\n`pg_notify` on it anymore."},{heading:`acceptance-criteria`,content:`End-to-end: enqueueing a dispatch entry results in it being scheduled to a
capable fsmlet within the documented interval, verified against a running
local Supabase instance with \`pg_cron\` enabled.`},{heading:`acceptance-criteria`,content:`Existing dispatch correctness behavior is unchanged: stale-fsmlet
filtering, capacity scoring, and \`SKIP LOCKED\` safety all still pass their
current pgTAP tests unmodified (aside from the new wrapper).`},{heading:`acceptance-criteria`,content:`\`cron.job_run_details\` (or an equivalent) is confirmed to surface job
failures somewhere ops-visible; if full alerting integration is out of
scope for this pass, that gap is explicitly documented rather than
silently dropped.`},{heading:`acceptance-criteria`,content:`ADR-002's "Explore eliminating the application-level fsmscheduler" TODO is
updated to reference this spec as its resolution.`},{heading:`acceptance-criteria`,content:"ADR-003's architecture diagram and connection accounting section are\nupdated to describe `pg_cron` as the primary scheduling path and\n`fsmscheduler` as a fallback-only holdover (not removed)."},{heading:`implementation`,content:"\\#142 — add `schedule_all_pending()`, register the `pg_cron` job, verify\nend-to-end (spec steps 1-2)"},{heading:`implementation`,content:"\\#143 — remove the `pg_notify('fsm_scheduler_work', ...)` call, update\nADR-002/ADR-003 (spec steps 4-5; step 3, deleting `fsmscheduler.ts`, is\ndeferred — see Consequences & migration)"}],headings:[{id:`problem`,content:`Problem`},{id:`constraints`,content:`Constraints`},{id:`options-considered`,content:`Options considered`},{id:`option-a--status-quo-no-change`,content:`Option A — Status quo (no change)`},{id:`option-b--inline-call-in-enqueue_fsm_dispatch_v2-adr-002s-todo`,content:"Option B — Inline call in `enqueue_fsm_dispatch_v2` (ADR-002's TODO)"},{id:`option-c--pg_cron-periodic-drain-this-proposal`,content:`Option C — pg_cron periodic drain (this proposal)`},{id:`decision`,content:`Decision`},{id:`consequences--migration`,content:`Consequences & migration`},{id:`acceptance-criteria`,content:`Acceptance criteria`},{id:`implementation`,content:`Implementation`}]},o=[{depth:2,url:`#problem`,title:(0,n.jsx)(n.Fragment,{children:`Problem`})},{depth:2,url:`#constraints`,title:(0,n.jsx)(n.Fragment,{children:`Constraints`})},{depth:2,url:`#options-considered`,title:(0,n.jsx)(n.Fragment,{children:`Options considered`})},{depth:3,url:`#option-a--status-quo-no-change`,title:(0,n.jsx)(n.Fragment,{children:`Option A — Status quo (no change)`})},{depth:3,url:`#option-b--inline-call-in-enqueue_fsm_dispatch_v2-adr-002s-todo`,title:(0,n.jsxs)(n.Fragment,{children:[`Option B — Inline call in `,(0,n.jsx)(`code`,{children:`enqueue_fsm_dispatch_v2`}),` (ADR-002's TODO)`]})},{depth:3,url:`#option-c--pg_cron-periodic-drain-this-proposal`,title:(0,n.jsx)(n.Fragment,{children:`Option C — pg_cron periodic drain (this proposal)`})},{depth:2,url:`#decision`,title:(0,n.jsx)(n.Fragment,{children:`Decision`})},{depth:2,url:`#consequences--migration`,title:(0,n.jsx)(n.Fragment,{children:`Consequences & migration`})},{depth:2,url:`#acceptance-criteria`,title:(0,n.jsx)(n.Fragment,{children:`Acceptance criteria`})},{depth:2,url:`#implementation`,title:(0,n.jsx)(n.Fragment,{children:`Implementation`})}];function s(e){let t={code:`code`,del:`del`,em:`em`,h2:`h2`,h3:`h3`,hr:`hr`,input:`input`,li:`li`,ol:`ol`,p:`p`,strong:`strong`,table:`table`,tbody:`tbody`,td:`td`,th:`th`,thead:`thead`,tr:`tr`,ul:`ul`,...e.components};return(0,n.jsxs)(n.Fragment,{children:[(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Field`}),(0,n.jsx)(t.th,{children:`Value`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Status`}),(0,n.jsx)(t.td,{children:`Accepted`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Date`}),(0,n.jsx)(t.td,{children:`2026-07-26`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Authors`}),(0,n.jsx)(t.td,{children:`Niraj, Claude`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Issue`}),(0,n.jsx)(t.td,{children:`#59`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Affects`}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`packages/fsm-sync-worker-ts`}),`, `,(0,n.jsx)(t.code,{children:`packages/database-src`})]})]})]})]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`problem`,children:`Problem`}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.code,{children:`packages/fsm-sync-worker-ts/src/fsmscheduler/fsmscheduler.ts`}),` is a standing
TypeScript process that must run on the control plane alongside the API server.
It holds a dedicated `,(0,n.jsx)(t.code,{children:`LISTEN`}),` connection on the `,(0,n.jsx)(t.code,{children:`fsm_scheduler_work`}),` channel and
drives `,(0,n.jsx)(t.code,{children:`fsm_core.schedule_next_pending()`}),` in a loop, with a 30s fallback poll
for missed notifications (see ADR-002 Stage 3).`]}),`
`,(0,n.jsxs)(t.p,{children:[`This is one more long-running process to deploy, keep alive, and monitor — and
ADR-002 already carries an open TODO ("Explore eliminating the application-level
fsmscheduler") noting the entire scheduling step could happen inside PostgreSQL
instead. There is no acute production incident driving this; it's
operational-overhead reduction plus following up on that TODO. This session
evaluates whether `,(0,n.jsx)(t.code,{children:`pg_cron`}),` is the right mechanism to do that, alongside the
inline-call approach ADR-002 already sketched.`]}),`
`,(0,n.jsx)(t.h2,{id:`constraints`,children:`Constraints`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`ADR-003 § Connection accounting`}),` — `,(0,n.jsx)(t.code,{children:`fsmscheduler`}),` currently holds exactly
one dedicated `,(0,n.jsx)(t.code,{children:`LISTEN`}),` connection on the control plane. Removing it is a real
but modest connection-budget win; `,(0,n.jsx)(t.code,{children:`fsmlet`}),` nodes keep their own per-node
`,(0,n.jsx)(t.code,{children:`LISTEN`}),` connections regardless, so this does not change the bounded-fleet
connection story materially.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`ADR-002 Stage 3 (current architecture)`}),` — the scheduler/kubelet split
(`,(0,n.jsx)(t.code,{children:`fsmscheduler`}),` decides placement, `,(0,n.jsx)(t.code,{children:`fsmlet`}),` only executes what it's assigned)
is the accepted model. This spec does not change that split — it only changes
`,(0,n.jsx)(t.em,{children:`what process`}),` performs the scheduler's role of periodically calling
`,(0,n.jsx)(t.code,{children:`fsm_core.schedule_next_pending()`}),`. `,(0,n.jsx)(t.code,{children:`fsmlet`}),`'s own LISTEN channels
(`,(0,n.jsx)(t.code,{children:`fsm_fsmlet_work_<id>`}),`, `,(0,n.jsx)(t.code,{children:`fsm_worker_stop`}),`) are unaffected.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`ADR-002's own TODO and gate`}),` — the ADR already proposes inlining
`,(0,n.jsx)(t.code,{children:`schedule_next_pending()`}),` into `,(0,n.jsx)(t.code,{children:`enqueue_fsm_dispatch_v2()`}),` and sets an
explicit decision gate: benchmark P99 latency of `,(0,n.jsx)(t.code,{children:`schedule_next_pending()`}),`
under a realistic fsmlet fleet (10–50 nodes); if it stays under 5ms,
synchronous inline call is safe, otherwise an async path is needed. No such
benchmark has been run. Any option that reuses this idea inherits that gate.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsxs)(t.strong,{children:[(0,n.jsx)(t.code,{children:`schedule_next_pending()`}),` is designed for concurrent callers`]}),` — it uses
`,(0,n.jsx)(t.code,{children:`SELECT FOR UPDATE SKIP LOCKED`}),`, explicitly to stay correct if multiple
scheduler replicas call it at once. Whatever mechanism replaces `,(0,n.jsx)(t.code,{children:`fsmscheduler`}),`
should not silently give up that property without noting the trade-off.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Draining semantics must be preserved`}),` — the current `,(0,n.jsx)(t.code,{children:`runCycle`}),` loop calls
`,(0,n.jsx)(t.code,{children:`scheduleNextPending()`}),` repeatedly until it returns `,(0,n.jsx)(t.code,{children:`false`}),`, so one triggering
event drains the entire queue (not just one entry). Any replacement must
preserve "drain until empty or no capable fsmlet" as an atomic unit of work
per invocation, not just "schedule one entry."`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`A purely INSERT-triggered scheduler has no idle-retry path`}),` — if
`,(0,n.jsx)(t.code,{children:`schedule_next_pending()`}),` is only invoked inline from
`,(0,n.jsx)(t.code,{children:`enqueue_fsm_dispatch_v2()`}),` (Option B), a `,(0,n.jsx)(t.code,{children:`pending`}),` entry that fails to
schedule (e.g. all fsmlets briefly full or stale) is only retried as a side
effect of some `,(0,n.jsx)(t.em,{children:`other`}),` dispatch INSERT happening later (it will be picked up
first, since `,(0,n.jsx)(t.code,{children:`schedule_next_pending()`}),` always claims the oldest `,(0,n.jsx)(t.code,{children:`pending`}),`
row). If dispatch traffic goes quiet system-wide after that point, the entry
has no trigger to retry it at all and stays `,(0,n.jsx)(t.code,{children:`pending`}),` indefinitely — unlike a
periodic mechanism (Options A/C), which keeps retrying every cycle regardless
of new traffic. This bears directly on the "worker died, replacement fsmlet
added" recovery case: if no other instance happens to be enqueuing work in the
meantime, Option B will not reschedule the stuck entry to the new fsmlet on
its own.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Stale-fsmlet threshold must be preserved`}),` — `,(0,n.jsx)(t.code,{children:`schedule_next_pending()`}),` takes
`,(0,n.jsx)(t.code,{children:`input_stale_threshold_seconds`}),` (default 30) to filter out fsmlets with a dead
heartbeat. Whatever calls it must keep this configurable without a code change
(currently a CLI flag).`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsxs)(t.strong,{children:[`Known gap, out of scope: orphaned `,(0,n.jsx)(t.code,{children:`scheduled`}),` entries are not reclaimed`]}),` —
once `,(0,n.jsx)(t.code,{children:`schedule_next_pending()`}),` assigns an entry (`,(0,n.jsx)(t.code,{children:`status='scheduled'`}),`,
`,(0,n.jsx)(t.code,{children:`fsm_workerlet_id`}),` set), only that specific fsmlet's
`,(0,n.jsx)(t.code,{children:`claim_scheduled_for_fsmlet()`}),` call can pick it up. If that fsmlet dies after
assignment but before claiming, the entry is stuck permanently — no code path
reclaims `,(0,n.jsx)(t.code,{children:`scheduled`}),` rows whose target fsmlet has gone stale.
`,(0,n.jsx)(t.code,{children:`schedule_next_pending()`}),` only ever scans `,(0,n.jsx)(t.code,{children:`status='pending'`}),` rows, so this is
unaffected by which mechanism calls it. This is a pre-existing gap in today's
architecture (Option A included), not something any of Options A/B/C fix, and
fixing it is out of scope for this spec — noted here so it isn't mistaken for
a trade-off between the options below.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Latency budget`}),` — a few seconds of added dispatch latency vs. today's
near-instant `,(0,n.jsx)(t.code,{children:`pg_notify`}),` push is acceptable for this workload. This rules
nothing out — it specifically keeps `,(0,n.jsx)(t.code,{children:`pg_cron`}),`'s sub-minute scheduling syntax
in scope.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`pg_cron availability`}),` — assumed already enable-able on the target Supabase
project (dashboard toggle / extension allowlist), not requiring new infra
approval. This should still be verified as a concrete step before
implementation, since the exact pg_cron version available determines whether
true sub-minute (`,(0,n.jsx)(t.code,{children:`'N seconds'`}),`) scheduling syntax is supported.`]}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`options-considered`,children:`Options considered`}),`
`,(0,n.jsx)(t.h3,{id:`option-a--status-quo-no-change`,children:`Option A — Status quo (no change)`}),`
`,(0,n.jsxs)(t.p,{children:[`Keep `,(0,n.jsx)(t.code,{children:`fsmscheduler.ts`}),` as the standing LISTEN/poll process.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Pros:`}),` Already built, tested, running. Near-instant dispatch via `,(0,n.jsx)(t.code,{children:`pg_notify`}),`.
Supports multiple scheduler replicas today (SKIP LOCKED), a property ADR-002
flags as possibly needed for future throughput/sharding.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Cons:`}),` One more process to deploy/monitor on the control plane. Three-hop
dispatch path (INSERT → notify app → app calls PG → notify fsmlet). Doesn't
address the operational-overhead motivation for this session.`]}),`
`,(0,n.jsxs)(t.h3,{id:`option-b--inline-call-in-enqueue_fsm_dispatch_v2-adr-002s-todo`,children:[`Option B — Inline call in `,(0,n.jsx)(t.code,{children:`enqueue_fsm_dispatch_v2`}),` (ADR-002's TODO)`]}),`
`,(0,n.jsxs)(t.p,{children:[`Call `,(0,n.jsx)(t.code,{children:`fsm_core.schedule_next_pending()`}),` directly inside
`,(0,n.jsx)(t.code,{children:`enqueue_fsm_dispatch_v2()`}),`, in the same transaction as the INSERT. No standing
process, no LISTEN channel, no cron — single-hop dispatch (INSERT → notify
fsmlet, atomically).`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Pros:`}),` Lowest possible latency (effectively zero added hops). Fully removes
the fsmscheduler process `,(0,n.jsx)(t.em,{children:`and`}),` the `,(0,n.jsx)(t.code,{children:`fsm_scheduler_work`}),` channel. Simplest mental
model — scheduling is just part of enqueueing.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Cons:`}),` Runs synchronously on the enqueue hot path — a slow or contended
`,(0,n.jsx)(t.code,{children:`schedule_next_pending()`}),` call (many fsmlets to score, lock contention under
burst) blocks the caller's transaction. ADR-002 flags this explicitly and gates
it on an unbenchmarked P99 `,(0,n.jsx)(t.code,{children:`<5ms`}),` requirement. Also collapses "drain until empty"
into "schedule the one entry we just inserted" — a full drain still needs
`,(0,n.jsx)(t.em,{children:`something`}),` to periodically catch entries that couldn't be scheduled immediately
(e.g., all fsmlets were briefly full) and retry them, so Option B alone doesn't
fully eliminate the need for a periodic sweep.`]}),`
`,(0,n.jsx)(t.h3,{id:`option-c--pg_cron-periodic-drain-this-proposal`,children:`Option C — pg_cron periodic drain (this proposal)`}),`
`,(0,n.jsxs)(t.p,{children:[`Add a SQL wrapper function, e.g.
`,(0,n.jsx)(t.code,{children:`fsm_core.schedule_all_pending(stale_threshold_seconds int)`}),`, that loops
`,(0,n.jsx)(t.code,{children:`schedule_next_pending()`}),` until it returns `,(0,n.jsx)(t.code,{children:`false`}),` (mirrors today's `,(0,n.jsx)(t.code,{children:`runCycle`}),`
exactly, just moved into PL/pgSQL). Register it as a `,(0,n.jsx)(t.code,{children:`pg_cron`}),` job on a short
interval (e.g. every 5–10s, pending verification of sub-minute syntax support).
Remove `,(0,n.jsx)(t.code,{children:`fsmscheduler.ts`}),`, its CLI, and the `,(0,n.jsx)(t.code,{children:`fsm_scheduler_work`}),` LISTEN/NOTIFY
channel entirely.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Pros:`}),` Fully eliminates the standing process and its LISTEN connection — the
original goal. No hot-path blocking risk on the enqueue transaction — `,(0,n.jsx)(t.code,{children:`pg_cron`}),`
runs independently of application transactions. Runs entirely inside PostgreSQL;
no application deploy needed to change the schedule (`,(0,n.jsx)(t.code,{children:`cron.alter_job`}),`).
Naturally re-sweeps entries that failed to schedule on a prior tick (all fsmlets
briefly full, etc.) without extra logic.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Cons:`}),` Adds a few seconds of dispatch latency vs. `,(0,n.jsx)(t.code,{children:`pg_notify`}),` push (within
the agreed budget). `,(0,n.jsx)(t.code,{children:`pg_cron`}),` jobs run from a single scheduler instance by
default — loses the "multiple scheduler replicas" property `,(0,n.jsx)(t.code,{children:`SKIP LOCKED`}),` was
written to support, though nothing today actually runs multiple `,(0,n.jsx)(t.code,{children:`fsmscheduler`}),`
replicas, so this is a latent property being given up, not an active one.
Observability shifts from structured Pino/logtape logs to `,(0,n.jsx)(t.code,{children:`cron.job_run_details`}),`
— a different (and currently unintegrated) monitoring surface. Requires
verifying the installed `,(0,n.jsx)(t.code,{children:`pg_cron`}),` version supports the `,(0,n.jsx)(t.code,{children:`'N seconds'`}),` schedule
syntax; if not, falls back to minimum 1-minute granularity, still within budget
but coarser.`]}),`
`,(0,n.jsx)(t.h2,{id:`decision`,children:`Decision`}),`
`,(0,n.jsxs)(t.p,{children:[`Adopt `,(0,n.jsx)(t.strong,{children:`Option C (pg_cron periodic drain)`}),` as the near-term default. Rationale:
no steer was requested toward minimizing latency over safety, so the deciding
factor is that Option C carries no unbenchmarked risk — it runs outside
application transactions entirely — while Option B's benefit (near-zero latency)
is only safe to claim once ADR-002's P99 benchmark is done, which hasn't
happened.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Option B remains a documented future optimization`}),`, not rejected: if a later
benchmark shows `,(0,n.jsx)(t.code,{children:`schedule_next_pending()`}),` comfortably clears ADR-002's `,(0,n.jsx)(t.code,{children:`<5ms`}),` P99
gate under realistic fleet size, revisit inlining it into
`,(0,n.jsx)(t.code,{children:`enqueue_fsm_dispatch_v2`}),` for the near-zero-latency path, on top of (not instead
of) the `,(0,n.jsx)(t.code,{children:`pg_cron`}),` sweep as a safety net for entries that couldn't be scheduled
immediately.`]}),`
`,(0,n.jsx)(t.p,{children:`Option A (status quo) is superseded by this decision once Option C ships.`}),`
`,(0,n.jsx)(t.h2,{id:`consequences--migration`,children:`Consequences & migration`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Harder:`}),` Debugging shifts from live process logs to `,(0,n.jsx)(t.code,{children:`cron.job_run_details`}),`
queries; anyone used to `,(0,n.jsx)(t.code,{children:`docker logs fsmscheduler`}),` / Pino output needs a new
habit. Running multiple scheduler instances for future throughput sharding
(ADR-002's noted possible future need) is no longer straightforward with a
single `,(0,n.jsx)(t.code,{children:`pg_cron`}),` job — would need multiple jobs partitioned by FSM type if
that need materializes.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Easier:`}),` One fewer process to deploy, restart, and health-check on the
control plane. Changing the poll interval or stale threshold becomes a SQL
`,(0,n.jsx)(t.code,{children:`cron.alter_job`}),` call instead of a redeploy with new CLI flags.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Migration:`}),` originally planned as a big-bang cutover (steps 1-5 below);
`,(0,n.jsxs)(t.strong,{children:[`step 3 (deleting `,(0,n.jsx)(t.code,{children:`fsmscheduler.ts`}),`) is deferred`]}),` per implementation
decision — see the note after step 5.`,`
`,(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsxs)(t.li,{children:[`Add `,(0,n.jsx)(t.code,{children:`fsm_core.schedule_all_pending(stale_threshold_seconds int)`}),` wrapper
function + pgTAP tests.`]}),`
`,(0,n.jsxs)(t.li,{children:[`Register the `,(0,n.jsx)(t.code,{children:`pg_cron`}),` job calling it on the agreed interval.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsxs)(t.del,{children:[`Remove `,(0,n.jsx)(t.code,{children:`packages/fsm-sync-worker-ts/src/fsmscheduler/`}),` and
`,(0,n.jsx)(t.code,{children:`packages/fsm-sync-worker-ts/src/cli/fsmscheduler.ts`}),`, and any process
supervisor / deployment entry that starts them.`]}),` `,(0,n.jsx)(t.strong,{children:`Deferred`}),` —
`,(0,n.jsx)(t.code,{children:`fsmscheduler.ts`}),` stays running as a fallback safety net alongside the
`,(0,n.jsx)(t.code,{children:`pg_cron`}),` drain; its 30s poll loop calls `,(0,n.jsx)(t.code,{children:`schedule_next_pending()`}),`
independently of `,(0,n.jsx)(t.code,{children:`pg_notify`}),`, which is safe to run concurrently
(`,(0,n.jsx)(t.code,{children:`SELECT FOR UPDATE SKIP LOCKED`}),`). Deletion becomes a separate future
decision once the `,(0,n.jsx)(t.code,{children:`pg_cron`}),` drain has run in production long enough to
trust as the sole mechanism.`]}),`
`,(0,n.jsxs)(t.li,{children:[`Remove the `,(0,n.jsx)(t.code,{children:`pg_notify('fsm_scheduler_work', ...)`}),` call from
`,(0,n.jsx)(t.code,{children:`enqueue_fsm_dispatch_v2`}),` (redundant now that `,(0,n.jsx)(t.code,{children:`pg_cron`}),` drains — but
`,(0,n.jsx)(t.code,{children:`fsmscheduler.ts`}),`'s `,(0,n.jsx)(t.code,{children:`LISTEN "fsm_scheduler_work"`}),` remains in the code, now
permanently dormant since nothing notifies it, rather than removed).`]}),`
`,(0,n.jsxs)(t.li,{children:[`Update ADR-002 (mark the "eliminate fsmscheduler" TODO resolved, link this
spec) and ADR-003 (describe `,(0,n.jsx)(t.code,{children:`pg_cron`}),` as the primary scheduling path and
`,(0,n.jsx)(t.code,{children:`fsmscheduler`}),` as a fallback-only holdover, not removed as originally
planned).`]}),`
`]}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Rollback:`}),` with step 3 deferred, `,(0,n.jsx)(t.code,{children:`fsmscheduler.ts`}),` never leaves the
codebase, so rollback only concerns the `,(0,n.jsx)(t.code,{children:`pg_notify`}),` removal (step 4) and the
new `,(0,n.jsx)(t.code,{children:`pg_cron`}),` job/function (steps 1-2) — `,(0,n.jsx)(t.code,{children:`git revert`}),` those PRs and disable
the `,(0,n.jsx)(t.code,{children:`pg_cron`}),` job; `,(0,n.jsx)(t.code,{children:`fsmscheduler.ts`}),` picks the notify path back up unchanged.
No data migration involved since `,(0,n.jsx)(t.code,{children:`fsm_dispatch_queue`}),` and `,(0,n.jsx)(t.code,{children:`fsm_daemon_node`}),`
schemas don't change.`]}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`acceptance-criteria`,children:`Acceptance criteria`}),`
`,(0,n.jsxs)(t.ul,{className:`contains-task-list`,children:[`
`,(0,n.jsxs)(t.li,{className:`task-list-item`,children:[(0,n.jsx)(t.input,{type:`checkbox`,disabled:!0}),` `,(0,n.jsx)(t.code,{children:`fsm_core.schedule_all_pending(stale_threshold_seconds int)`}),` exists, loops
`,(0,n.jsx)(t.code,{children:`schedule_next_pending()`}),` until it returns `,(0,n.jsx)(t.code,{children:`false`}),`, and has pgTAP coverage
alongside the existing `,(0,n.jsx)(t.code,{children:`20250119124737_fsm_schedule_next_pending.sql`}),`
tests.`]}),`
`,(0,n.jsxs)(t.li,{className:`task-list-item`,children:[(0,n.jsx)(t.input,{type:`checkbox`,disabled:!0}),` `,`Installed `,(0,n.jsx)(t.code,{children:`pg_cron`}),` version and sub-minute (`,(0,n.jsx)(t.code,{children:`'N seconds'`}),`) schedule syntax
support is verified before implementation; actual chosen interval is
documented (target: 5–10s, falling back to 1 minute if sub-minute syntax
isn't available).`]}),`
`,(0,n.jsxs)(t.li,{className:`task-list-item`,children:[(0,n.jsx)(t.input,{type:`checkbox`,disabled:!0}),` `,`A `,(0,n.jsx)(t.code,{children:`pg_cron`}),` job is registered calling `,(0,n.jsx)(t.code,{children:`schedule_all_pending()`}),` on that
interval, configurable via `,(0,n.jsx)(t.code,{children:`cron.alter_job`}),` without a code deploy.`]}),`
`,(0,n.jsxs)(t.li,{className:`task-list-item`,children:[(0,n.jsx)(t.input,{type:`checkbox`,checked:!0,disabled:!0}),` `,(0,n.jsxs)(t.del,{children:[(0,n.jsx)(t.code,{children:`packages/fsm-sync-worker-ts/src/fsmscheduler/`}),` and
`,(0,n.jsx)(t.code,{children:`packages/fsm-sync-worker-ts/src/cli/fsmscheduler.ts`}),` are deleted, along
with any deployment/process-supervisor config that referenced them.`]}),`
`,(0,n.jsx)(t.strong,{children:`Deferred, not required for acceptance`}),` — `,(0,n.jsx)(t.code,{children:`fsmscheduler.ts`}),` stays as a
fallback safety net; see Consequences & migration.`]}),`
`,(0,n.jsxs)(t.li,{className:`task-list-item`,children:[(0,n.jsx)(t.input,{type:`checkbox`,disabled:!0}),` `,`The `,(0,n.jsx)(t.code,{children:`pg_notify('fsm_scheduler_work', ...)`}),` call is removed from
`,(0,n.jsx)(t.code,{children:`enqueue_fsm_dispatch_v2`}),`. `,(0,n.jsx)(t.code,{children:`fsmscheduler.ts`}),`'s LISTEN on that channel
remains in the code but is confirmed dormant, since nothing calls
`,(0,n.jsx)(t.code,{children:`pg_notify`}),` on it anymore.`]}),`
`,(0,n.jsxs)(t.li,{className:`task-list-item`,children:[(0,n.jsx)(t.input,{type:`checkbox`,disabled:!0}),` `,`End-to-end: enqueueing a dispatch entry results in it being scheduled to a
capable fsmlet within the documented interval, verified against a running
local Supabase instance with `,(0,n.jsx)(t.code,{children:`pg_cron`}),` enabled.`]}),`
`,(0,n.jsxs)(t.li,{className:`task-list-item`,children:[(0,n.jsx)(t.input,{type:`checkbox`,disabled:!0}),` `,`Existing dispatch correctness behavior is unchanged: stale-fsmlet
filtering, capacity scoring, and `,(0,n.jsx)(t.code,{children:`SKIP LOCKED`}),` safety all still pass their
current pgTAP tests unmodified (aside from the new wrapper).`]}),`
`,(0,n.jsxs)(t.li,{className:`task-list-item`,children:[(0,n.jsx)(t.input,{type:`checkbox`,disabled:!0}),` `,(0,n.jsx)(t.code,{children:`cron.job_run_details`}),` (or an equivalent) is confirmed to surface job
failures somewhere ops-visible; if full alerting integration is out of
scope for this pass, that gap is explicitly documented rather than
silently dropped.`]}),`
`,(0,n.jsxs)(t.li,{className:`task-list-item`,children:[(0,n.jsx)(t.input,{type:`checkbox`,disabled:!0}),` `,`ADR-002's "Explore eliminating the application-level fsmscheduler" TODO is
updated to reference this spec as its resolution.`]}),`
`,(0,n.jsxs)(t.li,{className:`task-list-item`,children:[(0,n.jsx)(t.input,{type:`checkbox`,disabled:!0}),` `,`ADR-003's architecture diagram and connection accounting section are
updated to describe `,(0,n.jsx)(t.code,{children:`pg_cron`}),` as the primary scheduling path and
`,(0,n.jsx)(t.code,{children:`fsmscheduler`}),` as a fallback-only holdover (not removed).`]}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`implementation`,children:`Implementation`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`#142 — add `,(0,n.jsx)(t.code,{children:`schedule_all_pending()`}),`, register the `,(0,n.jsx)(t.code,{children:`pg_cron`}),` job, verify
end-to-end (spec steps 1-2)`]}),`
`,(0,n.jsxs)(t.li,{children:[`#143 — remove the `,(0,n.jsx)(t.code,{children:`pg_notify('fsm_scheduler_work', ...)`}),` call, update
ADR-002/ADR-003 (spec steps 4-5; step 3, deleting `,(0,n.jsx)(t.code,{children:`fsmscheduler.ts`}),`, is
deferred — see Consequences & migration)`]}),`
`]})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};