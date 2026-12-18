import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`ADR-002: FSM Worker Execution Model Evolution`,description:`Evolution of the FSM sync-operation worker's process model and dispatch strategy through three stages.`},i=`

| Field    | Value                                                                                |
| -------- | ------------------------------------------------------------------------------------ |
| Status   | Current (Stage 3 is active)                                                          |
| Date     | 2026-06-30                                                                           |
| Deciders | Niraj                                                                                |
| Affects  | \`packages/fsm-sync-worker-ts\`, \`apps/fsm-core-ts-hono-deno\`, \`packages/database-src\` |

***

## Context [#context]

This record documents the evolution of how FSM instance workers and promise
actor workers are executed and managed. The system progressed through three
distinct stages, each addressing production concerns that the previous stage
left unsolved.

The core problem: given that FSM instances are created via an HTTP API, how
should the lifecycle of the worker that drives each FSM instance be managed — in
terms of isolation, scalability, routing, and backpressure?

***

## Stage 1 — In-Process Model (Thick Client) [#stage-1--in-process-model-thick-client]

### What it was [#what-it-was]

FSM instance workers and promise actor workers ran **inside the same OS process
as the HTTP API server**. When a request hit \`POST /fsm/create\`, the API handler
would:

1. Create the FSM instance in PostgreSQL.
2. Immediately start an in-process worker (via \`createAndStartFSMWorker\`) on the
   same event loop.
3. Track it in a module-level \`activeWorkers\` map.

The API server was also the worker runtime. There was no separation between
request-handling and long-running FSM execution.

**Key files (removed 2026-08-10, #96 — see [Decision](#decision)):**

* \`fsm.handlers.inprocess.ts\` — \`createAndStart\`, \`resumeWithWorker\`,
  \`currentActive\`
* \`create-and-start-fsm-worker.ts\`

### Why it was not suitable for production [#why-it-was-not-suitable-for-production]

| Problem                        | Impact                                                                                                                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **No isolation**               | A single long-running or crashed FSM worker could starve the API event loop, causing request timeouts for unrelated traffic.                                                       |
| **Memory pressure**            | Many concurrent in-process workers (each holding XState machine state, pending timers, and DB connections) would cause OOM on the API process with no way to shed load gracefully. |
| **No independent scaling**     | Workers and the API scaled together. A CPU-heavy FSM workload forced scaling up the entire API tier.                                                                               |
| **No routing**                 | Every API replica ran every FSM type. There was no way to assign specific FSM types to dedicated worker processes.                                                                 |
| **Restarts kill live workers** | A rolling API deploy would abort all in-flight FSM instances with no recovery path.                                                                                                |

***

## Stage 2 — Pull-Based Staging Queue (First Thin Client Layer) [#stage-2--pull-based-staging-queue-first-thin-client-layer]

### What it was [#what-it-was-1]

FSM execution moved out of the API process. The API handler became a thin
writer: it created the FSM instance and enqueued a message to a global pgmq
queue (\`master_worker_dispatch_queue_start\`). A separate **daemon process**
(\`runFsmDispatchDaemon\`) polled that queue and spawned in-process workers for
each dequeued message.

\`\`\`
HTTP API                         Daemon process
─────────                        ──────────────
POST /fsm/create                 while true:
  → INSERT fsm_instance            msg = pgmq.read(master_worker_dispatch_queue_start)
  → pgmq.send(start_queue, id)     startFSMWorkerWithDBLock(msg.id, ...)
\`\`\`

A semaphore (\`maxConcurrency\`) bounded how many FSM workers ran concurrently
within one daemon. A \`pgListenerForWorkerStopEvent\` connection let the API
signal individual workers to stop via \`pg_notify('fsm_worker_stop', id)\`.

**Key file:** \`run-fsm-dispatch-daemon.ts\` (now \`fsmlet.ts\`)

### What was good [#what-was-good]

* API process no longer ran FSM workers — clean separation.
* pgmq provided durable queueing with visibility timeout (messages reappeared if
  the daemon crashed mid-flight).
* A single shared pg Pool per daemon kept connection count bounded.

### What was missing (not implemented) [#what-was-missing-not-implemented]

**Backpressure was only half-solved.** The semaphore stopped the daemon from
running more than \`maxConcurrency\` workers simultaneously, but the daemon would
still dequeue messages from pgmq even when close to capacity — it just held them
in-flight under the VT. If the daemon was restarted while near-full, those
messages would reappear correctly, but there was no mechanism to:

* **Stop pulling when memory pressure was high** — the daemon had no awareness
  of system memory or its own heap usage. Under sustained load it would continue
  accepting new workers until OOM.
* **Report capacity back to any orchestrator** — there was no registry. The
  daemon did not publish how many slots it had free.

**Routing was global and unaware.** All daemon instances (if running more than
one) competed for the same single queue. There was no way to:

* Route FSM type X only to a daemon that had that FSM module loaded and
  validated.
* Prefer a daemon with more available concurrency slots.
* Know which daemon was handling which instance.

**No heartbeat or health model.** If a daemon died silently, the pgmq VT would
eventually expire and messages would reappear, but there was no liveness signal
and no way for the API to know how many healthy workers were available.

**Two global queues added complexity.** Resume operations went to a separate
\`master_worker_dispatch_queue_resume\` queue. The daemon ran two parallel polling
loops over structurally identical work — the distinction between start and
resume was meaningful to the API writer but not to the daemon reader.

### TODO — Single queue + self-aware pull loop [#todo--single-queue--self-aware-pull-loop]

**1. Merge start and resume into a single queue.**

The daemon reader does not behave differently for start vs resume — both call
\`startFSMWorkerWithDBLock\`. The split existed because the API writer wanted to
distinguish them semantically, but that distinction can be carried as a
\`dispatch_type\` field in the message payload rather than as two separate queues.
A single \`master_worker_dispatch_queue\` with \`dispatch_type: 'start' | 'resume'\`
would:

* Halve the number of pgmq tables.
* Replace two polling loops with one, removing the implicit ordering ambiguity
  (the two loops compete for the shared semaphore in unpredictable order under
  burst load).
* Preserve the semantic distinction for logging and debugging via the payload
  field.

**2. Add self-aware guard checks inside the pull loop before every
\`readMessage\`.**

The current loop acquires the semaphore and immediately reads from the queue,
relying entirely on the semaphore count as the backpressure signal. The loop
should also check runtime health before pulling, so a daemon under stress stops
accepting new work before it becomes a problem rather than after:

\`\`\`typescript
// Proposed guard inside the while loop (before readMessage)
const shouldPull = (): boolean => {
  // Guard 1: concurrency — don't pull if all slots are taken.
  // (Already enforced by semaphore acquire, but explicit check avoids
  //  a spurious DB round-trip when the semaphore would immediately block.)
  if (activeWorkers.size >= maxConcurrency) return false;

  // Guard 2: memory — don't pull if heap usage is above a threshold.
  // Deno: Deno.memoryUsage().heapUsed / Deno.memoryUsage().heapTotal
  // Node: process.memoryUsage().heapUsed / process.memoryUsage().heapTotal
  const mem = Deno.memoryUsage();
  const heapRatio = mem.heapUsed / mem.heapTotal;
  if (heapRatio > MAX_HEAP_RATIO) { // e.g. 0.80
    logger.warning("Heap pressure ({ratio}%) — pausing pull", {
      ratio: (heapRatio * 100).toFixed(1),
    });
    return false;
  }

  return true;
};

// Inside the loop:
while (!signal?.aborted) {
  await sem.acquire();
  if (!shouldPull()) {
    sem.release();
    await sleep(BACKPRESSURE_PAUSE_MS); // e.g. 2000 ms, then re-check
    continue;
  }
  // ... readMessage, startWorker ...
}
\`\`\`

**Why this matters:** The semaphore prevents running more than \`maxConcurrency\`
workers, but it does not prevent the daemon from *pulling* a message and then
blocking on \`sem.acquire()\` while holding the pgmq VT. If the daemon is at
capacity and still pulls, the message becomes invisible to other daemons for the
VT duration — effectively starving other potential consumers. The guard ensures
the daemon only pulls when it can actually start the work immediately.

The memory guard is a secondary safety net: even if \`maxConcurrency\` slots are
technically free, a daemon with a heap near exhaustion should refuse new work
before the OS kills the process, giving in-flight workers time to complete.

### Codebase changes needed to explore this path [#codebase-changes-needed-to-explore-this-path]

The Stage 2 daemon (\`run-fsm-dispatch-daemon.ts\`) was superseded by Stage 3
(\`fsmlet.ts\`). To explore these improvements, branch from the last git commit
that still contained the Stage 2 daemon, or create a new experimental file. The
concrete changes are:

**A. SQL — merge queues (\`packages/database-src/supabase/schemas/\`)**

In \`20250119124637_fsm_scheduler_dispatch.sql\`, update \`enqueue_fsm_dispatch_v1\`
to send to a single queue:

\`\`\`sql
-- Replace the two-queue send in enqueue_fsm_dispatch_v1 with:
PERFORM pgmq.send(
    queue_name := 'master_worker_dispatch_queue',
    msg        := jsonb_build_object(
        'id',            input_instance_id,
        'fsm_name',      input_fsm_name,
        'fsm_version',   input_fsm_version,
        'dispatch_type', input_dispatch_type   -- 'start' | 'resume'
    )
);
\`\`\`

Add a new migration to create the single queue and drop the two old ones:

\`\`\`sql
-- new migration file e.g. 20260630000001_fsm_merge_dispatch_queues.sql
SELECT pgmq.create('master_worker_dispatch_queue');
SELECT pgmq.drop_queue('master_worker_dispatch_queue_start');
SELECT pgmq.drop_queue('master_worker_dispatch_queue_resume');
\`\`\`

**B. Daemon constants — single queue
(\`packages/fsm-sync-worker-ts/src/run-fsm-dispatch-daemon.ts\` or new
experimental file)**

Remove the two queue constants and replace with one:

\`\`\`typescript
// Before
const DISPATCH_QUEUE_START = "master_worker_dispatch_queue_start";
const DISPATCH_QUEUE_RESUME = "master_worker_dispatch_queue_resume";

// After
const DISPATCH_QUEUE = "master_worker_dispatch_queue";
const MAX_HEAP_RATIO = 0.80;
const BACKPRESSURE_PAUSE_MS = 2_000;
\`\`\`

**C. Daemon loop — replace two parallel loops with one**

\`\`\`typescript
// Before
await Promise.all([
  runDispatchLoop(DISPATCH_QUEUE_START),
  runDispatchLoop(DISPATCH_QUEUE_RESUME),
]);

// After
await runDispatchLoop(DISPATCH_QUEUE);
\`\`\`

**D. \`runDispatchLoop\` — add \`shouldPull\` guard before \`readMessage\`**

Inside the existing \`runDispatchLoop\` function, before the \`readMessage\` call,
add:

\`\`\`typescript
// Add at top of runDispatchLoop (after constants):
const shouldPull = (): boolean => {
  if (activeWorkers.size >= maxConcurrency) return false;
  const mem = Deno.memoryUsage();
  if (mem.heapUsed / mem.heapTotal > MAX_HEAP_RATIO) {
    logger.warning("Heap {ratio}% — pausing pull", {
      ratio: ((mem.heapUsed / mem.heapTotal) * 100).toFixed(1),
    });
    return false;
  }
  return true;
};

// In the while loop, replace:
//   await sem.acquire();
//   const messages = await readMessage(...);
// With:
while (!signal?.aborted) {
  if (!shouldPull()) {
    await sleep(BACKPRESSURE_PAUSE_MS);
    continue;
  }
  await sem.acquire();
  if (signal?.aborted) {
    sem.release();
    break;
  }
  const messages = await readMessage(deps, DISPATCH_QUEUE, vt);
  // ... rest unchanged
}
\`\`\`

Note: \`shouldPull\` is checked *before* \`sem.acquire()\` so a heap-pressured
daemon never blocks on the semaphore while holding a pulled message under VT.

**E. \`fsmctl.ts\` and \`fsm.handlers.dispatch.ts\` — resume no longer needs a
separate queue**

Both callers of \`enqueue_fsm_dispatch_v1\` (for Stage 2) would simply pass
\`dispatch_type: 'resume'\` and write to the same queue name. No routing change in
application code — only the queue name constant changes.

**F. \`cli/worker.ts\` — \`create-and-start-promise-worker\` command is unaffected**

Promise actor workers use their own per-actor pgmq queues (not the dispatch
queue). No changes needed there.

***

## Stage 3 — Kubernetes-Style Scheduler Model (Current) [#stage-3--kubernetes-style-scheduler-model-current]

> This section covers the **orchestrator tier** (FSM instances: \`fsmscheduler\` +
> \`fsmlet\`). The same scheduler/kubelet pattern is applied a second time to the
> **activity tier** (actors: \`asyncOperationScheduler\` +
> \`asyncOperationWorkerlet\`) — see
> [ADR-003](/docs/architecture/adr/adr-003-fsm-async-operation-polyglot-actor-execution-model) for
> that tier's architecture, connection accounting, and the compiled-language
> (Rust/Go) actor-execution decision.

### Motivation [#motivation]

Stages 1 and 2 mapped to the following Kubernetes analogy:

| Kubernetes component | Stage 2 equivalent                                   | Stage 3 equivalent                       |
| -------------------- | ---------------------------------------------------- | ---------------------------------------- |
| \`kube-apiserver\`     | HTTP API                                             | HTTP API + \`fsmctl\`                      |
| \`etcd\`               | PostgreSQL                                           | PostgreSQL                               |
| \`kube-scheduler\`     | *(absent — global queue was the implicit scheduler)* | \`fsmscheduler\` process                   |
| \`kubelet\`            | Daemon (pull-based, self-scheduling)                 | \`fsmlet\` (push-notified, pre-registered) |

The critical insight from Kubernetes: **the scheduler and the node agent are
separate components**. The node agent (kubelet / fsmlet) should not decide what
to run — it should only run what the scheduler assigns to it. The scheduler
needs a cluster-wide view of node capacity and should make placement decisions
centrally.

### Architecture [#architecture]

Three components, one PostgreSQL database, two pg\\_notify channels per fsmlet:

\`\`\`
┌─────────────────────────────────────────────────────────────┐
│  Control Plane                                              │
│                                                             │
│  HTTP API (fsm.handlers.dispatch.ts)                        │
│  fsmctl (cli/fsmctl.ts)                                     │
│    │                                                        │
│    │ fsm_core.enqueue_fsm_dispatch_v2()                     │
│    │   INSERT INTO fsm_dispatch_queue (status='pending')    │
│    │   pg_notify('fsm_scheduler_work', instance_id)         │
│    ▼                                                        │
│  fsmscheduler (scheduler/fsm-scheduler.ts)                  │
│    LISTEN 'fsm_scheduler_work'                              │
│    → fsm_core.schedule_next_pending()                       │
│         SELECT FOR UPDATE SKIP LOCKED pending entry         │
│         JOIN fsm_daemon_node WHERE                          │
│           heartbeat fresh AND has module AND has free slot  │
│         ORDER BY (max_concurrency - active_workers) DESC    │
│         UPDATE fsm_dispatch_queue SET status='scheduled'    │
│         pg_notify('fsm_fsmlet_work_<id>', instance_id)      │
└─────────────────────────────────────────────────────────────┘
              │ pg_notify per fsmlet
              ▼
┌─────────────────────────────────────────────────────────────┐
│  Worker Nodes (one fsmlet process per node)                 │
│                                                             │
│  fsmlet (fsmlet.ts)                                         │
│    LISTEN 'fsm_fsmlet_work_<daemon_id>'                     │
│    LISTEN 'fsm_worker_stop'                                 │
│    → claimScheduledForFsmlet()                              │
│         SELECT FOR UPDATE SKIP LOCKED WHERE                 │
│           status='scheduled' AND scheduled_fsmlet_id=me     │
│         DELETE row (dispatch entry gone on claim)           │
│    → startFSMWorkerWithDBLock(instance_id, ...)             │
│    → fsmletHeartbeat() every 5 s                            │
│         UPDATE fsm_daemon_node SET                          │
│           active_workers=N, last_heartbeat=NOW()            │
└─────────────────────────────────────────────────────────────┘
\`\`\`

### Database tables [#database-tables]

| Table                         | Purpose                                                                                            |
| ----------------------------- | -------------------------------------------------------------------------------------------------- |
| \`fsm_core.fsm_dispatch_queue\` | Dispatch entries: \`pending\` → \`scheduled&#x60; → &#x2A;(deleted on claim)*                         |
| \`fsm_core.fsm_daemon_node\`    | Fsmlet registry: \`daemon_id\`, \`fsm_modules\`, \`max_concurrency\`, \`active_workers\`, \`last_heartbeat\` |

### Key PostgreSQL functions [#key-postgresql-functions]

| Function                                  | Role                                                                       |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| \`fsm_core.enqueue_fsm_dispatch_v2\`        | INSERT + pg\\_notify scheduler — replaces pgmq send                         |
| \`fsm_core.schedule_next_pending\`          | SELECT FOR UPDATE SKIP LOCKED + filter/score + UPDATE + pg\\_notify fsmlet  |
| \`fsm_core.resume_event_for_fsm_worker_v2\` | Lookup fsm\\_name/version + enqueue\\_fsm\\_dispatch\\_v2 in one call          |
| \`fsm_core.stop_event_for_fsm_worker_v2\`   | DELETE from fsm\\_dispatch\\_queue — cancels pre-claim; no pg\\_notify needed |

### What Stage 3 solves that Stage 2 did not [#what-stage-3-solves-that-stage-2-did-not]

**Backpressure is real.** The scheduler reads \`active_workers\` and
\`max_concurrency\` from \`fsm_daemon_node\` before assigning. A fsmlet at capacity
is simply not selected — no messages are routed to it. Backpressure is enforced
at assignment time by the scheduler, not by the worker trying to self-limit
after already dequeuing.

**Routing is correct.** The scheduler filters on
\`fsm_modules @> [{fsmName, fsmVersion}]\` — an FSM instance is only routed to a
fsmlet that has that module loaded and verified. A fsmlet that hasn't loaded
\`creditCheck_v2\` will never receive a \`creditCheck_v2\` instance.

**No competing consumers on global queues.** Each fsmlet listens on
\`fsm_fsmlet_work_<daemon_id>\` — its own channel. There is no global queue for
fsmlets to race on. The scheduler is the only writer to the fsmlet's assigned
work; \`SELECT FOR UPDATE SKIP LOCKED\` is only needed for multi-scheduler HA
safety, not for multi-consumer dispatch.

**Liveness is monitored.** The 5-second heartbeat updates \`last_heartbeat\`. The
scheduler ignores nodes where \`last_heartbeat > 30s ago\`. A dead fsmlet stops
receiving work automatically; its pending dispatch entries remain in the table
and are retried on the next scheduler cycle against a live fsmlet.

**Clean shutdown.** On \`SIGTERM\`, the fsmlet sets its abort signal, drains
in-flight workers, then \`DELETE FROM fsm_daemon_node WHERE daemon_id=me\`. The
scheduler immediately stops routing to it.

**Single source of truth.** \`fsm_dispatch_queue\` is the authoritative state of
unstarted and pre-claim work. \`fsm_instance\` remains the authoritative state of
running and completed FSM lifecycle. No intermediate pgmq staging tables.

### Trade-offs and limitations [#trade-offs-and-limitations]

* The fsmscheduler must run alongside the API server on the control plane. It is
  not embedded in the fsmlet — this is intentional (mirrors kube-scheduler on
  the master, not kubelet on the node).
* If all fsmlets are at capacity or none have the required module, dispatch
  entries remain \`pending\` until the next scheduler cycle (fallback poll: 30 s).
  There is currently no alerting on stuck pending entries.
* \`SELECT FOR UPDATE SKIP LOCKED\` in \`schedule_next_pending\` serialises
  concurrent schedulers on a per-entry basis — correct, but high throughput may
  require scheduler sharding by FSM type in the future.

### TODO — Explore eliminating the application-level fsmscheduler [#todo--explore-eliminating-the-application-level-fsmscheduler]

**Idea:** Fold the \`schedule_next_pending\` call directly into
\`enqueue_fsm_dispatch_v2\` at the PostgreSQL level, removing the need for a
standing fsmscheduler process in the application layer entirely.

**Current flow (3 hops):**

\`\`\`
enqueue_fsm_dispatch_v2
  → INSERT fsm_dispatch_queue (status='pending')
  → pg_notify('fsm_scheduler_work')           ← hop 1: notify app process
      └─ fsmscheduler LISTEN handler wakes
           → schedule_next_pending()           ← hop 2: app calls back into PG
                → UPDATE + pg_notify fsmlet   ← hop 3: notify fsmlet
\`\`\`

**Proposed flow (1 hop):**

\`\`\`
enqueue_fsm_dispatch_v2
  → INSERT fsm_dispatch_queue (status='pending')
  → PERFORM fsm_core.schedule_next_pending()  ← inline PG call
       → UPDATE + pg_notify fsmlet            ← single hop to fsmlet
\`\`\`

**Why this would work:** Within the same PL/pgSQL call, the newly inserted row
is visible to \`schedule_next_pending\`'s \`SELECT FOR UPDATE SKIP LOCKED\` (it is
our own transaction's row — SKIP LOCKED only skips rows locked by *other*
transactions). The scheduling logic, the UPDATE, and the fsmlet \`pg_notify\` all
happen atomically in the transaction that created the dispatch entry.

**What this eliminates:**

* The \`fsmscheduler\` application process entirely — no LISTEN loop, no fallback
  poll, no separate deployment.
* The \`pg_notify('fsm_scheduler_work')\` / \`LISTEN 'fsm_scheduler_work'\` channel.
* One full application round-trip (INSERT → notify app → app calls PG → PG
  notifies fsmlet becomes INSERT → PG notifies fsmlet).

**Risk — synchronous scheduling on the enqueue hot path:** If
\`schedule_next_pending\` is slow (e.g. many fsmlets to score, or lock contention
under burst), it blocks the caller's transaction for the duration. Under high
enqueue throughput this could be a bottleneck. The current two-process model
decouples enqueue latency from scheduling latency.

**Explore: PostgreSQL 18 async execution** to call \`schedule_next_pending\`
non-blocking from within \`enqueue_fsm_dispatch_v2\`. PostgreSQL 18 introduced
improvements to async query execution at the protocol level. Two angles to
investigate:

1. **\`pg_background\` / background worker trigger** — call
   \`schedule_next_pending\` in a background worker spawned by the enqueue
   transaction, so the caller's transaction commits immediately and scheduling
   runs asynchronously. This preserves the single-hop fsmlet notify while
   removing the blocking risk.

2. **PostgreSQL 18 pipeline mode + async functions** — PostgreSQL 18's extended
   query pipeline improvements allow fire-and-forget style calls. Investigate
   whether a deferred or pipelined \`PERFORM schedule_next_pending()\` could be
   issued after the INSERT commits, avoiding the synchronous coupling while
   still staying inside PostgreSQL.

**Decision gate:** Benchmark \`schedule_next_pending\` latency at P99 under
realistic fsmlet fleet size (10–50 nodes). If it stays under 5 ms, inline
synchronous call is acceptable and eliminates the entire fsmscheduler process.
If it exceeds that, the PostgreSQL 18 async path is the right direction.

***

## Decision [#decision]

Stage 3 is the active model. Stages 1 and 2 code was originally retained as the
in-process route handlers (\`fsm.handlers.inprocess.ts\`) for development/
debugging use. That retained code (plus the worker package's
\`deprecated-inprocess-approach/\` folder it depended on) was removed 2026-08-10
(#96) — the dev/debugging use case it served is now covered by running the
dispatch path locally, and keeping two execution models live in the API process
was no longer worth the maintenance cost.

The production dispatch path is:

\`\`\`
fsmctl / HTTP API  →  fsm_dispatch_queue  →  fsmscheduler  →  fsmlet
\`\`\`
`,a={contents:[{heading:void 0,content:`Field`},{heading:void 0,content:`Value`},{heading:void 0,content:`Status`},{heading:void 0,content:`Current (Stage 3 is active)`},{heading:void 0,content:`Date`},{heading:void 0,content:`2026-06-30`},{heading:void 0,content:`Deciders`},{heading:void 0,content:`Niraj`},{heading:void 0,content:`Affects`},{heading:void 0,content:"`packages/fsm-sync-worker-ts`, `apps/fsm-core-ts-hono-deno`, `packages/database-src`"},{heading:`context`,content:`This record documents the evolution of how FSM instance workers and promise
actor workers are executed and managed. The system progressed through three
distinct stages, each addressing production concerns that the previous stage
left unsolved.`},{heading:`context`,content:`The core problem: given that FSM instances are created via an HTTP API, how
should the lifecycle of the worker that drives each FSM instance be managed — in
terms of isolation, scalability, routing, and backpressure?`},{heading:`what-it-was`,content:`FSM instance workers and promise actor workers ran **inside the same OS process
as the HTTP API server**. When a request hit \`POST /fsm/create\`, the API handler
would:`},{heading:`what-it-was`,content:`Create the FSM instance in PostgreSQL.`},{heading:`what-it-was`,content:"Immediately start an in-process worker (via `createAndStartFSMWorker`) on the\nsame event loop."},{heading:`what-it-was`,content:"Track it in a module-level `activeWorkers` map."},{heading:`what-it-was`,content:`The API server was also the worker runtime. There was no separation between
request-handling and long-running FSM execution.`},{heading:`what-it-was`,content:`**Key files (removed 2026-08-10, #96 — see Decision):**`},{heading:`what-it-was`,content:"`fsm.handlers.inprocess.ts` — `createAndStart`, `resumeWithWorker`,\n`currentActive`"},{heading:`what-it-was`,content:"`create-and-start-fsm-worker.ts`"},{heading:`why-it-was-not-suitable-for-production`,content:`Problem`},{heading:`why-it-was-not-suitable-for-production`,content:`Impact`},{heading:`why-it-was-not-suitable-for-production`,content:`**No isolation**`},{heading:`why-it-was-not-suitable-for-production`,content:`A single long-running or crashed FSM worker could starve the API event loop, causing request timeouts for unrelated traffic.`},{heading:`why-it-was-not-suitable-for-production`,content:`**Memory pressure**`},{heading:`why-it-was-not-suitable-for-production`,content:`Many concurrent in-process workers (each holding XState machine state, pending timers, and DB connections) would cause OOM on the API process with no way to shed load gracefully.`},{heading:`why-it-was-not-suitable-for-production`,content:`**No independent scaling**`},{heading:`why-it-was-not-suitable-for-production`,content:`Workers and the API scaled together. A CPU-heavy FSM workload forced scaling up the entire API tier.`},{heading:`why-it-was-not-suitable-for-production`,content:`**No routing**`},{heading:`why-it-was-not-suitable-for-production`,content:`Every API replica ran every FSM type. There was no way to assign specific FSM types to dedicated worker processes.`},{heading:`why-it-was-not-suitable-for-production`,content:`**Restarts kill live workers**`},{heading:`why-it-was-not-suitable-for-production`,content:`A rolling API deploy would abort all in-flight FSM instances with no recovery path.`},{heading:`what-it-was-1`,content:`FSM execution moved out of the API process. The API handler became a thin
writer: it created the FSM instance and enqueued a message to a global pgmq
queue (\`master_worker_dispatch_queue_start\`). A separate **daemon process**
(\`runFsmDispatchDaemon\`) polled that queue and spawned in-process workers for
each dequeued message.`},{heading:`what-it-was-1`,content:"A semaphore (`maxConcurrency`) bounded how many FSM workers ran concurrently\nwithin one daemon. A `pgListenerForWorkerStopEvent` connection let the API\nsignal individual workers to stop via `pg_notify('fsm_worker_stop', id)`."},{heading:`what-it-was-1`,content:"**Key file:** `run-fsm-dispatch-daemon.ts` (now `fsmlet.ts`)"},{heading:`what-was-good`,content:`API process no longer ran FSM workers — clean separation.`},{heading:`what-was-good`,content:`pgmq provided durable queueing with visibility timeout (messages reappeared if
the daemon crashed mid-flight).`},{heading:`what-was-good`,content:`A single shared pg Pool per daemon kept connection count bounded.`},{heading:`what-was-missing-not-implemented`,content:`**Backpressure was only half-solved.** The semaphore stopped the daemon from
running more than \`maxConcurrency\` workers simultaneously, but the daemon would
still dequeue messages from pgmq even when close to capacity — it just held them
in-flight under the VT. If the daemon was restarted while near-full, those
messages would reappear correctly, but there was no mechanism to:`},{heading:`what-was-missing-not-implemented`,content:`**Stop pulling when memory pressure was high** — the daemon had no awareness
of system memory or its own heap usage. Under sustained load it would continue
accepting new workers until OOM.`},{heading:`what-was-missing-not-implemented`,content:`**Report capacity back to any orchestrator** — there was no registry. The
daemon did not publish how many slots it had free.`},{heading:`what-was-missing-not-implemented`,content:`**Routing was global and unaware.** All daemon instances (if running more than
one) competed for the same single queue. There was no way to:`},{heading:`what-was-missing-not-implemented`,content:`Route FSM type X only to a daemon that had that FSM module loaded and
validated.`},{heading:`what-was-missing-not-implemented`,content:`Prefer a daemon with more available concurrency slots.`},{heading:`what-was-missing-not-implemented`,content:`Know which daemon was handling which instance.`},{heading:`what-was-missing-not-implemented`,content:`**No heartbeat or health model.** If a daemon died silently, the pgmq VT would
eventually expire and messages would reappear, but there was no liveness signal
and no way for the API to know how many healthy workers were available.`},{heading:`what-was-missing-not-implemented`,content:`**Two global queues added complexity.** Resume operations went to a separate
\`master_worker_dispatch_queue_resume\` queue. The daemon ran two parallel polling
loops over structurally identical work — the distinction between start and
resume was meaningful to the API writer but not to the daemon reader.`},{heading:`todo--single-queue--self-aware-pull-loop`,content:`**1. Merge start and resume into a single queue.**`},{heading:`todo--single-queue--self-aware-pull-loop`,content:"The daemon reader does not behave differently for start vs resume — both call\n`startFSMWorkerWithDBLock`. The split existed because the API writer wanted to\ndistinguish them semantically, but that distinction can be carried as a\n`dispatch_type` field in the message payload rather than as two separate queues.\nA single `master_worker_dispatch_queue` with `dispatch_type: 'start' | 'resume'`\nwould:"},{heading:`todo--single-queue--self-aware-pull-loop`,content:`Halve the number of pgmq tables.`},{heading:`todo--single-queue--self-aware-pull-loop`,content:`Replace two polling loops with one, removing the implicit ordering ambiguity
(the two loops compete for the shared semaphore in unpredictable order under
burst load).`},{heading:`todo--single-queue--self-aware-pull-loop`,content:`Preserve the semantic distinction for logging and debugging via the payload
field.`},{heading:`todo--single-queue--self-aware-pull-loop`,content:"**2. Add self-aware guard checks inside the pull loop before every\n`readMessage`.**"},{heading:`todo--single-queue--self-aware-pull-loop`,content:`The current loop acquires the semaphore and immediately reads from the queue,
relying entirely on the semaphore count as the backpressure signal. The loop
should also check runtime health before pulling, so a daemon under stress stops
accepting new work before it becomes a problem rather than after:`},{heading:`todo--single-queue--self-aware-pull-loop`,content:`**Why this matters:** The semaphore prevents running more than \`maxConcurrency\`
workers, but it does not prevent the daemon from *pulling* a message and then
blocking on \`sem.acquire()\` while holding the pgmq VT. If the daemon is at
capacity and still pulls, the message becomes invisible to other daemons for the
VT duration — effectively starving other potential consumers. The guard ensures
the daemon only pulls when it can actually start the work immediately.`},{heading:`todo--single-queue--self-aware-pull-loop`,content:`The memory guard is a secondary safety net: even if \`maxConcurrency\` slots are
technically free, a daemon with a heap near exhaustion should refuse new work
before the OS kills the process, giving in-flight workers time to complete.`},{heading:`codebase-changes-needed-to-explore-this-path`,content:"The Stage 2 daemon (`run-fsm-dispatch-daemon.ts`) was superseded by Stage 3\n(`fsmlet.ts`). To explore these improvements, branch from the last git commit\nthat still contained the Stage 2 daemon, or create a new experimental file. The\nconcrete changes are:"},{heading:`codebase-changes-needed-to-explore-this-path`,content:"**A. SQL — merge queues (`packages/database-src/supabase/schemas/`)**"},{heading:`codebase-changes-needed-to-explore-this-path`,content:"In `20250119124637_fsm_scheduler_dispatch.sql`, update `enqueue_fsm_dispatch_v1`\nto send to a single queue:"},{heading:`codebase-changes-needed-to-explore-this-path`,content:`Add a new migration to create the single queue and drop the two old ones:`},{heading:`codebase-changes-needed-to-explore-this-path`,content:`**B. Daemon constants — single queue
(\`packages/fsm-sync-worker-ts/src/run-fsm-dispatch-daemon.ts\` or new
experimental file)**`},{heading:`codebase-changes-needed-to-explore-this-path`,content:`Remove the two queue constants and replace with one:`},{heading:`codebase-changes-needed-to-explore-this-path`,content:`**C. Daemon loop — replace two parallel loops with one**`},{heading:`codebase-changes-needed-to-explore-this-path`,content:"**D. `runDispatchLoop` — add `shouldPull` guard before `readMessage`**"},{heading:`codebase-changes-needed-to-explore-this-path`,content:"Inside the existing `runDispatchLoop` function, before the `readMessage` call,\nadd:"},{heading:`codebase-changes-needed-to-explore-this-path`,content:"Note: `shouldPull` is checked *before* `sem.acquire()` so a heap-pressured\ndaemon never blocks on the semaphore while holding a pulled message under VT."},{heading:`codebase-changes-needed-to-explore-this-path`,content:"**E. `fsmctl.ts` and `fsm.handlers.dispatch.ts` — resume no longer needs a\nseparate queue**"},{heading:`codebase-changes-needed-to-explore-this-path`,content:"Both callers of `enqueue_fsm_dispatch_v1` (for Stage 2) would simply pass\n`dispatch_type: 'resume'` and write to the same queue name. No routing change in\napplication code — only the queue name constant changes."},{heading:`codebase-changes-needed-to-explore-this-path`,content:"**F. `cli/worker.ts` — `create-and-start-promise-worker` command is unaffected**"},{heading:`codebase-changes-needed-to-explore-this-path`,content:`Promise actor workers use their own per-actor pgmq queues (not the dispatch
queue). No changes needed there.`},{heading:`stage-3--kubernetes-style-scheduler-model-current`,content:"> This section covers the **orchestrator tier** (FSM instances: `fsmscheduler` +\n> `fsmlet`). The same scheduler/kubelet pattern is applied a second time to the\n> **activity tier** (actors: `asyncOperationScheduler` +\n> `asyncOperationWorkerlet`) — see\n> ADR-003 for\n> that tier's architecture, connection accounting, and the compiled-language\n> (Rust/Go) actor-execution decision."},{heading:`motivation`,content:`Stages 1 and 2 mapped to the following Kubernetes analogy:`},{heading:`motivation`,content:`Kubernetes component`},{heading:`motivation`,content:`Stage 2 equivalent`},{heading:`motivation`,content:`Stage 3 equivalent`},{heading:`motivation`,content:"`kube-apiserver`"},{heading:`motivation`,content:`HTTP API`},{heading:`motivation`,content:"HTTP API + `fsmctl`"},{heading:`motivation`,content:"`etcd`"},{heading:`motivation`,content:`PostgreSQL`},{heading:`motivation`,content:`PostgreSQL`},{heading:`motivation`,content:"`kube-scheduler`"},{heading:`motivation`,content:`*(absent — global queue was the implicit scheduler)*`},{heading:`motivation`,content:"`fsmscheduler` process"},{heading:`motivation`,content:"`kubelet`"},{heading:`motivation`,content:`Daemon (pull-based, self-scheduling)`},{heading:`motivation`,content:"`fsmlet` (push-notified, pre-registered)"},{heading:`motivation`,content:`The critical insight from Kubernetes: **the scheduler and the node agent are
separate components**. The node agent (kubelet / fsmlet) should not decide what
to run — it should only run what the scheduler assigns to it. The scheduler
needs a cluster-wide view of node capacity and should make placement decisions
centrally.`},{heading:`architecture`,content:`Three components, one PostgreSQL database, two pg\\_notify channels per fsmlet:`},{heading:`database-tables`,content:`Table`},{heading:`database-tables`,content:`Purpose`},{heading:`database-tables`,content:"`fsm_core.fsm_dispatch_queue`"},{heading:`database-tables`,content:"Dispatch entries: `pending` → `scheduled&#x60; → &#x2A;(deleted on claim)*"},{heading:`database-tables`,content:"`fsm_core.fsm_daemon_node`"},{heading:`database-tables`,content:"Fsmlet registry: `daemon_id`, `fsm_modules`, `max_concurrency`, `active_workers`, `last_heartbeat`"},{heading:`key-postgresql-functions`,content:`Function`},{heading:`key-postgresql-functions`,content:`Role`},{heading:`key-postgresql-functions`,content:"`fsm_core.enqueue_fsm_dispatch_v2`"},{heading:`key-postgresql-functions`,content:`INSERT + pg\\_notify scheduler — replaces pgmq send`},{heading:`key-postgresql-functions`,content:"`fsm_core.schedule_next_pending`"},{heading:`key-postgresql-functions`,content:`SELECT FOR UPDATE SKIP LOCKED + filter/score + UPDATE + pg\\_notify fsmlet`},{heading:`key-postgresql-functions`,content:"`fsm_core.resume_event_for_fsm_worker_v2`"},{heading:`key-postgresql-functions`,content:`Lookup fsm\\_name/version + enqueue\\_fsm\\_dispatch\\_v2 in one call`},{heading:`key-postgresql-functions`,content:"`fsm_core.stop_event_for_fsm_worker_v2`"},{heading:`key-postgresql-functions`,content:`DELETE from fsm\\_dispatch\\_queue — cancels pre-claim; no pg\\_notify needed`},{heading:`what-stage-3-solves-that-stage-2-did-not`,content:"**Backpressure is real.** The scheduler reads `active_workers` and\n`max_concurrency` from `fsm_daemon_node` before assigning. A fsmlet at capacity\nis simply not selected — no messages are routed to it. Backpressure is enforced\nat assignment time by the scheduler, not by the worker trying to self-limit\nafter already dequeuing."},{heading:`what-stage-3-solves-that-stage-2-did-not`,content:"**Routing is correct.** The scheduler filters on\n`fsm_modules @> [{fsmName, fsmVersion}]` — an FSM instance is only routed to a\nfsmlet that has that module loaded and verified. A fsmlet that hasn't loaded\n`creditCheck_v2` will never receive a `creditCheck_v2` instance."},{heading:`what-stage-3-solves-that-stage-2-did-not`,content:`**No competing consumers on global queues.** Each fsmlet listens on
\`fsm_fsmlet_work_<daemon_id>\` — its own channel. There is no global queue for
fsmlets to race on. The scheduler is the only writer to the fsmlet's assigned
work; \`SELECT FOR UPDATE SKIP LOCKED\` is only needed for multi-scheduler HA
safety, not for multi-consumer dispatch.`},{heading:`what-stage-3-solves-that-stage-2-did-not`,content:"**Liveness is monitored.** The 5-second heartbeat updates `last_heartbeat`. The\nscheduler ignores nodes where `last_heartbeat > 30s ago`. A dead fsmlet stops\nreceiving work automatically; its pending dispatch entries remain in the table\nand are retried on the next scheduler cycle against a live fsmlet."},{heading:`what-stage-3-solves-that-stage-2-did-not`,content:"**Clean shutdown.** On `SIGTERM`, the fsmlet sets its abort signal, drains\nin-flight workers, then `DELETE FROM fsm_daemon_node WHERE daemon_id=me`. The\nscheduler immediately stops routing to it."},{heading:`what-stage-3-solves-that-stage-2-did-not`,content:"**Single source of truth.** `fsm_dispatch_queue` is the authoritative state of\nunstarted and pre-claim work. `fsm_instance` remains the authoritative state of\nrunning and completed FSM lifecycle. No intermediate pgmq staging tables."},{heading:`trade-offs-and-limitations`,content:`The fsmscheduler must run alongside the API server on the control plane. It is
not embedded in the fsmlet — this is intentional (mirrors kube-scheduler on
the master, not kubelet on the node).`},{heading:`trade-offs-and-limitations`,content:`If all fsmlets are at capacity or none have the required module, dispatch
entries remain \`pending\` until the next scheduler cycle (fallback poll: 30 s).
There is currently no alerting on stuck pending entries.`},{heading:`trade-offs-and-limitations`,content:"`SELECT FOR UPDATE SKIP LOCKED` in `schedule_next_pending` serialises\nconcurrent schedulers on a per-entry basis — correct, but high throughput may\nrequire scheduler sharding by FSM type in the future."},{heading:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:"**Idea:** Fold the `schedule_next_pending` call directly into\n`enqueue_fsm_dispatch_v2` at the PostgreSQL level, removing the need for a\nstanding fsmscheduler process in the application layer entirely."},{heading:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:`**Current flow (3 hops):**`},{heading:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:`**Proposed flow (1 hop):**`},{heading:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:"**Why this would work:** Within the same PL/pgSQL call, the newly inserted row\nis visible to `schedule_next_pending`'s `SELECT FOR UPDATE SKIP LOCKED` (it is\nour own transaction's row — SKIP LOCKED only skips rows locked by *other*\ntransactions). The scheduling logic, the UPDATE, and the fsmlet `pg_notify` all\nhappen atomically in the transaction that created the dispatch entry."},{heading:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:`**What this eliminates:**`},{heading:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:"The `fsmscheduler` application process entirely — no LISTEN loop, no fallback\npoll, no separate deployment."},{heading:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:"The `pg_notify('fsm_scheduler_work')` / `LISTEN 'fsm_scheduler_work'` channel."},{heading:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:`One full application round-trip (INSERT → notify app → app calls PG → PG
notifies fsmlet becomes INSERT → PG notifies fsmlet).`},{heading:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:`**Risk — synchronous scheduling on the enqueue hot path:** If
\`schedule_next_pending\` is slow (e.g. many fsmlets to score, or lock contention
under burst), it blocks the caller's transaction for the duration. Under high
enqueue throughput this could be a bottleneck. The current two-process model
decouples enqueue latency from scheduling latency.`},{heading:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:"**Explore: PostgreSQL 18 async execution** to call `schedule_next_pending`\nnon-blocking from within `enqueue_fsm_dispatch_v2`. PostgreSQL 18 introduced\nimprovements to async query execution at the protocol level. Two angles to\ninvestigate:"},{heading:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:`**\`pg_background\` / background worker trigger** — call
\`schedule_next_pending\` in a background worker spawned by the enqueue
transaction, so the caller's transaction commits immediately and scheduling
runs asynchronously. This preserves the single-hop fsmlet notify while
removing the blocking risk.`},{heading:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:`**PostgreSQL 18 pipeline mode + async functions** — PostgreSQL 18's extended
query pipeline improvements allow fire-and-forget style calls. Investigate
whether a deferred or pipelined \`PERFORM schedule_next_pending()\` could be
issued after the INSERT commits, avoiding the synchronous coupling while
still staying inside PostgreSQL.`},{heading:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:`**Decision gate:** Benchmark \`schedule_next_pending\` latency at P99 under
realistic fsmlet fleet size (10–50 nodes). If it stays under 5 ms, inline
synchronous call is acceptable and eliminates the entire fsmscheduler process.
If it exceeds that, the PostgreSQL 18 async path is the right direction.`},{heading:`decision`,content:`Stage 3 is the active model. Stages 1 and 2 code was originally retained as the
in-process route handlers (\`fsm.handlers.inprocess.ts\`) for development/
debugging use. That retained code (plus the worker package's
\`deprecated-inprocess-approach/\` folder it depended on) was removed 2026-08-10
(#96) — the dev/debugging use case it served is now covered by running the
dispatch path locally, and keeping two execution models live in the API process
was no longer worth the maintenance cost.`},{heading:`decision`,content:`The production dispatch path is:`}],headings:[{id:`context`,content:`Context`},{id:`stage-1--in-process-model-thick-client`,content:`Stage 1 — In-Process Model (Thick Client)`},{id:`what-it-was`,content:`What it was`},{id:`why-it-was-not-suitable-for-production`,content:`Why it was not suitable for production`},{id:`stage-2--pull-based-staging-queue-first-thin-client-layer`,content:`Stage 2 — Pull-Based Staging Queue (First Thin Client Layer)`},{id:`what-it-was-1`,content:`What it was`},{id:`what-was-good`,content:`What was good`},{id:`what-was-missing-not-implemented`,content:`What was missing (not implemented)`},{id:`todo--single-queue--self-aware-pull-loop`,content:`TODO — Single queue + self-aware pull loop`},{id:`codebase-changes-needed-to-explore-this-path`,content:`Codebase changes needed to explore this path`},{id:`stage-3--kubernetes-style-scheduler-model-current`,content:`Stage 3 — Kubernetes-Style Scheduler Model (Current)`},{id:`motivation`,content:`Motivation`},{id:`architecture`,content:`Architecture`},{id:`database-tables`,content:`Database tables`},{id:`key-postgresql-functions`,content:`Key PostgreSQL functions`},{id:`what-stage-3-solves-that-stage-2-did-not`,content:`What Stage 3 solves that Stage 2 did not`},{id:`trade-offs-and-limitations`,content:`Trade-offs and limitations`},{id:`todo--explore-eliminating-the-application-level-fsmscheduler`,content:`TODO — Explore eliminating the application-level fsmscheduler`},{id:`decision`,content:`Decision`}]},o=[{depth:2,url:`#context`,title:(0,n.jsx)(n.Fragment,{children:`Context`})},{depth:2,url:`#stage-1--in-process-model-thick-client`,title:(0,n.jsx)(n.Fragment,{children:`Stage 1 — In-Process Model (Thick Client)`})},{depth:3,url:`#what-it-was`,title:(0,n.jsx)(n.Fragment,{children:`What it was`})},{depth:3,url:`#why-it-was-not-suitable-for-production`,title:(0,n.jsx)(n.Fragment,{children:`Why it was not suitable for production`})},{depth:2,url:`#stage-2--pull-based-staging-queue-first-thin-client-layer`,title:(0,n.jsx)(n.Fragment,{children:`Stage 2 — Pull-Based Staging Queue (First Thin Client Layer)`})},{depth:3,url:`#what-it-was-1`,title:(0,n.jsx)(n.Fragment,{children:`What it was`})},{depth:3,url:`#what-was-good`,title:(0,n.jsx)(n.Fragment,{children:`What was good`})},{depth:3,url:`#what-was-missing-not-implemented`,title:(0,n.jsx)(n.Fragment,{children:`What was missing (not implemented)`})},{depth:3,url:`#todo--single-queue--self-aware-pull-loop`,title:(0,n.jsx)(n.Fragment,{children:`TODO — Single queue + self-aware pull loop`})},{depth:3,url:`#codebase-changes-needed-to-explore-this-path`,title:(0,n.jsx)(n.Fragment,{children:`Codebase changes needed to explore this path`})},{depth:2,url:`#stage-3--kubernetes-style-scheduler-model-current`,title:(0,n.jsx)(n.Fragment,{children:`Stage 3 — Kubernetes-Style Scheduler Model (Current)`})},{depth:3,url:`#motivation`,title:(0,n.jsx)(n.Fragment,{children:`Motivation`})},{depth:3,url:`#architecture`,title:(0,n.jsx)(n.Fragment,{children:`Architecture`})},{depth:3,url:`#database-tables`,title:(0,n.jsx)(n.Fragment,{children:`Database tables`})},{depth:3,url:`#key-postgresql-functions`,title:(0,n.jsx)(n.Fragment,{children:`Key PostgreSQL functions`})},{depth:3,url:`#what-stage-3-solves-that-stage-2-did-not`,title:(0,n.jsx)(n.Fragment,{children:`What Stage 3 solves that Stage 2 did not`})},{depth:3,url:`#trade-offs-and-limitations`,title:(0,n.jsx)(n.Fragment,{children:`Trade-offs and limitations`})},{depth:3,url:`#todo--explore-eliminating-the-application-level-fsmscheduler`,title:(0,n.jsx)(n.Fragment,{children:`TODO — Explore eliminating the application-level fsmscheduler`})},{depth:2,url:`#decision`,title:(0,n.jsx)(n.Fragment,{children:`Decision`})}];function s(e){let t={a:`a`,blockquote:`blockquote`,code:`code`,em:`em`,h2:`h2`,h3:`h3`,hr:`hr`,li:`li`,ol:`ol`,p:`p`,pre:`pre`,span:`span`,strong:`strong`,table:`table`,tbody:`tbody`,td:`td`,th:`th`,thead:`thead`,tr:`tr`,ul:`ul`,...e.components};return(0,n.jsxs)(n.Fragment,{children:[(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Field`}),(0,n.jsx)(t.th,{children:`Value`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Status`}),(0,n.jsx)(t.td,{children:`Current (Stage 3 is active)`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Date`}),(0,n.jsx)(t.td,{children:`2026-06-30`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Deciders`}),(0,n.jsx)(t.td,{children:`Niraj`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Affects`}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`packages/fsm-sync-worker-ts`}),`, `,(0,n.jsx)(t.code,{children:`apps/fsm-core-ts-hono-deno`}),`, `,(0,n.jsx)(t.code,{children:`packages/database-src`})]})]})]})]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`context`,children:`Context`}),`
`,(0,n.jsx)(t.p,{children:`This record documents the evolution of how FSM instance workers and promise
actor workers are executed and managed. The system progressed through three
distinct stages, each addressing production concerns that the previous stage
left unsolved.`}),`
`,(0,n.jsx)(t.p,{children:`The core problem: given that FSM instances are created via an HTTP API, how
should the lifecycle of the worker that drives each FSM instance be managed — in
terms of isolation, scalability, routing, and backpressure?`}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`stage-1--in-process-model-thick-client`,children:`Stage 1 — In-Process Model (Thick Client)`}),`
`,(0,n.jsx)(t.h3,{id:`what-it-was`,children:`What it was`}),`
`,(0,n.jsxs)(t.p,{children:[`FSM instance workers and promise actor workers ran `,(0,n.jsx)(t.strong,{children:`inside the same OS process
as the HTTP API server`}),`. When a request hit `,(0,n.jsx)(t.code,{children:`POST /fsm/create`}),`, the API handler
would:`]}),`
`,(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsx)(t.li,{children:`Create the FSM instance in PostgreSQL.`}),`
`,(0,n.jsxs)(t.li,{children:[`Immediately start an in-process worker (via `,(0,n.jsx)(t.code,{children:`createAndStartFSMWorker`}),`) on the
same event loop.`]}),`
`,(0,n.jsxs)(t.li,{children:[`Track it in a module-level `,(0,n.jsx)(t.code,{children:`activeWorkers`}),` map.`]}),`
`]}),`
`,(0,n.jsx)(t.p,{children:`The API server was also the worker runtime. There was no separation between
request-handling and long-running FSM execution.`}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsxs)(t.strong,{children:[`Key files (removed 2026-08-10, #96 — see `,(0,n.jsx)(t.a,{href:`#decision`,children:`Decision`}),`):`]})}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`fsm.handlers.inprocess.ts`}),` — `,(0,n.jsx)(t.code,{children:`createAndStart`}),`, `,(0,n.jsx)(t.code,{children:`resumeWithWorker`}),`,
`,(0,n.jsx)(t.code,{children:`currentActive`})]}),`
`,(0,n.jsx)(t.li,{children:(0,n.jsx)(t.code,{children:`create-and-start-fsm-worker.ts`})}),`
`]}),`
`,(0,n.jsx)(t.h3,{id:`why-it-was-not-suitable-for-production`,children:`Why it was not suitable for production`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Problem`}),(0,n.jsx)(t.th,{children:`Impact`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`No isolation`})}),(0,n.jsx)(t.td,{children:`A single long-running or crashed FSM worker could starve the API event loop, causing request timeouts for unrelated traffic.`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`Memory pressure`})}),(0,n.jsx)(t.td,{children:`Many concurrent in-process workers (each holding XState machine state, pending timers, and DB connections) would cause OOM on the API process with no way to shed load gracefully.`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`No independent scaling`})}),(0,n.jsx)(t.td,{children:`Workers and the API scaled together. A CPU-heavy FSM workload forced scaling up the entire API tier.`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`No routing`})}),(0,n.jsx)(t.td,{children:`Every API replica ran every FSM type. There was no way to assign specific FSM types to dedicated worker processes.`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`Restarts kill live workers`})}),(0,n.jsx)(t.td,{children:`A rolling API deploy would abort all in-flight FSM instances with no recovery path.`})]})]})]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`stage-2--pull-based-staging-queue-first-thin-client-layer`,children:`Stage 2 — Pull-Based Staging Queue (First Thin Client Layer)`}),`
`,(0,n.jsx)(t.h3,{id:`what-it-was-1`,children:`What it was`}),`
`,(0,n.jsxs)(t.p,{children:[`FSM execution moved out of the API process. The API handler became a thin
writer: it created the FSM instance and enqueued a message to a global pgmq
queue (`,(0,n.jsx)(t.code,{children:`master_worker_dispatch_queue_start`}),`). A separate `,(0,n.jsx)(t.strong,{children:`daemon process`}),`
(`,(0,n.jsx)(t.code,{children:`runFsmDispatchDaemon`}),`) polled that queue and spawned in-process workers for
each dequeued message.`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`HTTP API                         Daemon process`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`─────────                        ──────────────`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`POST /fsm/create                 while true:`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`  → INSERT fsm_instance            msg = pgmq.read(master_worker_dispatch_queue_start)`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`  → pgmq.send(start_queue, id)     startFSMWorkerWithDBLock(msg.id, ...)`})})]})})}),`
`,(0,n.jsxs)(t.p,{children:[`A semaphore (`,(0,n.jsx)(t.code,{children:`maxConcurrency`}),`) bounded how many FSM workers ran concurrently
within one daemon. A `,(0,n.jsx)(t.code,{children:`pgListenerForWorkerStopEvent`}),` connection let the API
signal individual workers to stop via `,(0,n.jsx)(t.code,{children:`pg_notify('fsm_worker_stop', id)`}),`.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Key file:`}),` `,(0,n.jsx)(t.code,{children:`run-fsm-dispatch-daemon.ts`}),` (now `,(0,n.jsx)(t.code,{children:`fsmlet.ts`}),`)`]}),`
`,(0,n.jsx)(t.h3,{id:`what-was-good`,children:`What was good`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsx)(t.li,{children:`API process no longer ran FSM workers — clean separation.`}),`
`,(0,n.jsx)(t.li,{children:`pgmq provided durable queueing with visibility timeout (messages reappeared if
the daemon crashed mid-flight).`}),`
`,(0,n.jsx)(t.li,{children:`A single shared pg Pool per daemon kept connection count bounded.`}),`
`]}),`
`,(0,n.jsx)(t.h3,{id:`what-was-missing-not-implemented`,children:`What was missing (not implemented)`}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Backpressure was only half-solved.`}),` The semaphore stopped the daemon from
running more than `,(0,n.jsx)(t.code,{children:`maxConcurrency`}),` workers simultaneously, but the daemon would
still dequeue messages from pgmq even when close to capacity — it just held them
in-flight under the VT. If the daemon was restarted while near-full, those
messages would reappear correctly, but there was no mechanism to:`]}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Stop pulling when memory pressure was high`}),` — the daemon had no awareness
of system memory or its own heap usage. Under sustained load it would continue
accepting new workers until OOM.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Report capacity back to any orchestrator`}),` — there was no registry. The
daemon did not publish how many slots it had free.`]}),`
`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Routing was global and unaware.`}),` All daemon instances (if running more than
one) competed for the same single queue. There was no way to:`]}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsx)(t.li,{children:`Route FSM type X only to a daemon that had that FSM module loaded and
validated.`}),`
`,(0,n.jsx)(t.li,{children:`Prefer a daemon with more available concurrency slots.`}),`
`,(0,n.jsx)(t.li,{children:`Know which daemon was handling which instance.`}),`
`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`No heartbeat or health model.`}),` If a daemon died silently, the pgmq VT would
eventually expire and messages would reappear, but there was no liveness signal
and no way for the API to know how many healthy workers were available.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Two global queues added complexity.`}),` Resume operations went to a separate
`,(0,n.jsx)(t.code,{children:`master_worker_dispatch_queue_resume`}),` queue. The daemon ran two parallel polling
loops over structurally identical work — the distinction between start and
resume was meaningful to the API writer but not to the daemon reader.`]}),`
`,(0,n.jsx)(t.h3,{id:`todo--single-queue--self-aware-pull-loop`,children:`TODO — Single queue + self-aware pull loop`}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsx)(t.strong,{children:`1. Merge start and resume into a single queue.`})}),`
`,(0,n.jsxs)(t.p,{children:[`The daemon reader does not behave differently for start vs resume — both call
`,(0,n.jsx)(t.code,{children:`startFSMWorkerWithDBLock`}),`. The split existed because the API writer wanted to
distinguish them semantically, but that distinction can be carried as a
`,(0,n.jsx)(t.code,{children:`dispatch_type`}),` field in the message payload rather than as two separate queues.
A single `,(0,n.jsx)(t.code,{children:`master_worker_dispatch_queue`}),` with `,(0,n.jsx)(t.code,{children:`dispatch_type: 'start' | 'resume'`}),`
would:`]}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsx)(t.li,{children:`Halve the number of pgmq tables.`}),`
`,(0,n.jsx)(t.li,{children:`Replace two polling loops with one, removing the implicit ordering ambiguity
(the two loops compete for the shared semaphore in unpredictable order under
burst load).`}),`
`,(0,n.jsx)(t.li,{children:`Preserve the semantic distinction for logging and debugging via the payload
field.`}),`
`]}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsxs)(t.strong,{children:[`2. Add self-aware guard checks inside the pull loop before every
`,(0,n.jsx)(t.code,{children:`readMessage`}),`.`]})}),`
`,(0,n.jsx)(t.p,{children:`The current loop acquires the semaphore and immediately reads from the queue,
relying entirely on the semaphore count as the backpressure signal. The loop
should also check runtime health before pulling, so a daemon under stress stops
accepting new work before it becomes a problem rather than after:`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M1.125 0C.502 0 0 .502 0 1.125v21.75C0 23.498.502 24 1.125 24h21.75c.623 0 1.125-.502 1.125-1.125V1.125C24 .502 23.498 0 22.875 0zm17.363 9.75c.612 0 1.154.037 1.627.111a6.38 6.38 0 0 1 1.306.34v2.458a3.95 3.95 0 0 0-.643-.361 5.093 5.093 0 0 0-.717-.26 5.453 5.453 0 0 0-1.426-.2c-.3 0-.573.028-.819.086a2.1 2.1 0 0 0-.623.242c-.17.104-.3.229-.393.374a.888.888 0 0 0-.14.49c0 .196.053.373.156.529.104.156.252.304.443.444s.423.276.696.41c.273.135.582.274.926.416.47.197.892.407 1.266.628.374.222.695.473.963.753.268.279.472.598.614.957.142.359.214.776.214 1.253 0 .657-.125 1.21-.373 1.656a3.033 3.033 0 0 1-1.012 1.085 4.38 4.38 0 0 1-1.487.596c-.566.12-1.163.18-1.79.18a9.916 9.916 0 0 1-1.84-.164 5.544 5.544 0 0 1-1.512-.493v-2.63a5.033 5.033 0 0 0 3.237 1.2c.333 0 .624-.03.872-.09.249-.06.456-.144.623-.25.166-.108.29-.234.373-.38a1.023 1.023 0 0 0-.074-1.089 2.12 2.12 0 0 0-.537-.5 5.597 5.597 0 0 0-.807-.444 27.72 27.72 0 0 0-1.007-.436c-.918-.383-1.602-.852-2.053-1.405-.45-.553-.676-1.222-.676-2.005 0-.614.123-1.141.369-1.582.246-.441.58-.804 1.004-1.089a4.494 4.494 0 0 1 1.47-.629 7.536 7.536 0 0 1 1.77-.201zm-15.113.188h9.563v2.166H9.506v9.646H6.789v-9.646H3.375z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// Proposed guard inside the while loop (before readMessage)`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`const`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:` shouldPull`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` ()`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`:`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` boolean`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =>`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` {`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`  // Guard 1: concurrency — don't pull if all slots are taken.`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`  // (Already enforced by semaphore acquire, but explicit check avoids`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`  //  a spurious DB round-trip when the semaphore would immediately block.)`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  if`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` (activeWorkers.size `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`>=`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` maxConcurrency) `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`return`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` false`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`  // Guard 2: memory — don't pull if heap usage is above a threshold.`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`  // Deno: Deno.memoryUsage().heapUsed / Deno.memoryUsage().heapTotal`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`  // Node: process.memoryUsage().heapUsed / process.memoryUsage().heapTotal`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  const`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` mem`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` Deno.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`memoryUsage`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`();`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  const`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` heapRatio`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` mem.heapUsed `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`/`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` mem.heapTotal;`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  if`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` (heapRatio `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`>`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` MAX_HEAP_RATIO`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`) { `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// e.g. 0.80`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    logger.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`warning`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"Heap pressure ({ratio}%) — pausing pull"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, {`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`      ratio: (heapRatio `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`*`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` 100`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`).`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`toFixed`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`1`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`),`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    });`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`    return`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` false`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  }`})}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  return`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` true`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`};`})}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// Inside the loop:`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`while`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` (`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`!`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`signal?.aborted) {`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  await`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` sem.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`acquire`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`();`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  if`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` (`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`!`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`shouldPull`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`()) {`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    sem.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`release`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`();`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`    await`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:` sleep`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`BACKPRESSURE_PAUSE_MS`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`); `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// e.g. 2000 ms, then re-check`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`    continue`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  }`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`  // ... readMessage, startWorker ...`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`}`})})]})})}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Why this matters:`}),` The semaphore prevents running more than `,(0,n.jsx)(t.code,{children:`maxConcurrency`}),`
workers, but it does not prevent the daemon from `,(0,n.jsx)(t.em,{children:`pulling`}),` a message and then
blocking on `,(0,n.jsx)(t.code,{children:`sem.acquire()`}),` while holding the pgmq VT. If the daemon is at
capacity and still pulls, the message becomes invisible to other daemons for the
VT duration — effectively starving other potential consumers. The guard ensures
the daemon only pulls when it can actually start the work immediately.`]}),`
`,(0,n.jsxs)(t.p,{children:[`The memory guard is a secondary safety net: even if `,(0,n.jsx)(t.code,{children:`maxConcurrency`}),` slots are
technically free, a daemon with a heap near exhaustion should refuse new work
before the OS kills the process, giving in-flight workers time to complete.`]}),`
`,(0,n.jsx)(t.h3,{id:`codebase-changes-needed-to-explore-this-path`,children:`Codebase changes needed to explore this path`}),`
`,(0,n.jsxs)(t.p,{children:[`The Stage 2 daemon (`,(0,n.jsx)(t.code,{children:`run-fsm-dispatch-daemon.ts`}),`) was superseded by Stage 3
(`,(0,n.jsx)(t.code,{children:`fsmlet.ts`}),`). To explore these improvements, branch from the last git commit
that still contained the Stage 2 daemon, or create a new experimental file. The
concrete changes are:`]}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsxs)(t.strong,{children:[`A. SQL — merge queues (`,(0,n.jsx)(t.code,{children:`packages/database-src/supabase/schemas/`}),`)`]})}),`
`,(0,n.jsxs)(t.p,{children:[`In `,(0,n.jsx)(t.code,{children:`20250119124637_fsm_scheduler_dispatch.sql`}),`, update `,(0,n.jsx)(t.code,{children:`enqueue_fsm_dispatch_v1`}),`
to send to a single queue:`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`-- Replace the two-queue send in enqueue_fsm_dispatch_v1 with:`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`PERFORM `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`pgmq`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`send`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    queue_name :`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`=`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` 'master_worker_dispatch_queue'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    msg        :`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`=`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` jsonb_build_object(`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`        'id'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,            input_instance_id,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`        'fsm_name'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,      input_fsm_name,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`        'fsm_version'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,   input_fsm_version,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`        'dispatch_type'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, input_dispatch_type   `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`-- 'start' | 'resume'`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    )`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`);`})})]})})}),`
`,(0,n.jsx)(t.p,{children:`Add a new migration to create the single queue and drop the two old ones:`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`-- new migration file e.g. 20260630000001_fsm_merge_dispatch_queues.sql`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`SELECT`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` pgmq`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`create`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'master_worker_dispatch_queue'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`);`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`SELECT`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` pgmq`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`drop_queue`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'master_worker_dispatch_queue_start'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`);`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`SELECT`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` pgmq`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`drop_queue`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'master_worker_dispatch_queue_resume'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`);`})]})]})})}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsxs)(t.strong,{children:[`B. Daemon constants — single queue
(`,(0,n.jsx)(t.code,{children:`packages/fsm-sync-worker-ts/src/run-fsm-dispatch-daemon.ts`}),` or new
experimental file)`]})}),`
`,(0,n.jsx)(t.p,{children:`Remove the two queue constants and replace with one:`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M1.125 0C.502 0 0 .502 0 1.125v21.75C0 23.498.502 24 1.125 24h21.75c.623 0 1.125-.502 1.125-1.125V1.125C24 .502 23.498 0 22.875 0zm17.363 9.75c.612 0 1.154.037 1.627.111a6.38 6.38 0 0 1 1.306.34v2.458a3.95 3.95 0 0 0-.643-.361 5.093 5.093 0 0 0-.717-.26 5.453 5.453 0 0 0-1.426-.2c-.3 0-.573.028-.819.086a2.1 2.1 0 0 0-.623.242c-.17.104-.3.229-.393.374a.888.888 0 0 0-.14.49c0 .196.053.373.156.529.104.156.252.304.443.444s.423.276.696.41c.273.135.582.274.926.416.47.197.892.407 1.266.628.374.222.695.473.963.753.268.279.472.598.614.957.142.359.214.776.214 1.253 0 .657-.125 1.21-.373 1.656a3.033 3.033 0 0 1-1.012 1.085 4.38 4.38 0 0 1-1.487.596c-.566.12-1.163.18-1.79.18a9.916 9.916 0 0 1-1.84-.164 5.544 5.544 0 0 1-1.512-.493v-2.63a5.033 5.033 0 0 0 3.237 1.2c.333 0 .624-.03.872-.09.249-.06.456-.144.623-.25.166-.108.29-.234.373-.38a1.023 1.023 0 0 0-.074-1.089 2.12 2.12 0 0 0-.537-.5 5.597 5.597 0 0 0-.807-.444 27.72 27.72 0 0 0-1.007-.436c-.918-.383-1.602-.852-2.053-1.405-.45-.553-.676-1.222-.676-2.005 0-.614.123-1.141.369-1.582.246-.441.58-.804 1.004-1.089a4.494 4.494 0 0 1 1.47-.629 7.536 7.536 0 0 1 1.77-.201zm-15.113.188h9.563v2.166H9.506v9.646H6.789v-9.646H3.375z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// Before`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`const`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` DISPATCH_QUEUE_START`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` "master_worker_dispatch_queue_start"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`const`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` DISPATCH_QUEUE_RESUME`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` "master_worker_dispatch_queue_resume"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// After`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`const`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` DISPATCH_QUEUE`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` "master_worker_dispatch_queue"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`const`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` MAX_HEAP_RATIO`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` 0.80`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`const`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` BACKPRESSURE_PAUSE_MS`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` 2_000`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]})]})})}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsx)(t.strong,{children:`C. Daemon loop — replace two parallel loops with one`})}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M1.125 0C.502 0 0 .502 0 1.125v21.75C0 23.498.502 24 1.125 24h21.75c.623 0 1.125-.502 1.125-1.125V1.125C24 .502 23.498 0 22.875 0zm17.363 9.75c.612 0 1.154.037 1.627.111a6.38 6.38 0 0 1 1.306.34v2.458a3.95 3.95 0 0 0-.643-.361 5.093 5.093 0 0 0-.717-.26 5.453 5.453 0 0 0-1.426-.2c-.3 0-.573.028-.819.086a2.1 2.1 0 0 0-.623.242c-.17.104-.3.229-.393.374a.888.888 0 0 0-.14.49c0 .196.053.373.156.529.104.156.252.304.443.444s.423.276.696.41c.273.135.582.274.926.416.47.197.892.407 1.266.628.374.222.695.473.963.753.268.279.472.598.614.957.142.359.214.776.214 1.253 0 .657-.125 1.21-.373 1.656a3.033 3.033 0 0 1-1.012 1.085 4.38 4.38 0 0 1-1.487.596c-.566.12-1.163.18-1.79.18a9.916 9.916 0 0 1-1.84-.164 5.544 5.544 0 0 1-1.512-.493v-2.63a5.033 5.033 0 0 0 3.237 1.2c.333 0 .624-.03.872-.09.249-.06.456-.144.623-.25.166-.108.29-.234.373-.38a1.023 1.023 0 0 0-.074-1.089 2.12 2.12 0 0 0-.537-.5 5.597 5.597 0 0 0-.807-.444 27.72 27.72 0 0 0-1.007-.436c-.918-.383-1.602-.852-2.053-1.405-.45-.553-.676-1.222-.676-2.005 0-.614.123-1.141.369-1.582.246-.441.58-.804 1.004-1.089a4.494 4.494 0 0 1 1.47-.629 7.536 7.536 0 0 1 1.77-.201zm-15.113.188h9.563v2.166H9.506v9.646H6.789v-9.646H3.375z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// Before`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`await`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` Promise`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`all`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`([`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`  runDispatchLoop`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`DISPATCH_QUEUE_START`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`),`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`  runDispatchLoop`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`DISPATCH_QUEUE_RESUME`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`),`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`]);`})}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// After`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`await`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:` runDispatchLoop`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`DISPATCH_QUEUE`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`);`})]})]})})}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsxs)(t.strong,{children:[`D. `,(0,n.jsx)(t.code,{children:`runDispatchLoop`}),` — add `,(0,n.jsx)(t.code,{children:`shouldPull`}),` guard before `,(0,n.jsx)(t.code,{children:`readMessage`})]})}),`
`,(0,n.jsxs)(t.p,{children:[`Inside the existing `,(0,n.jsx)(t.code,{children:`runDispatchLoop`}),` function, before the `,(0,n.jsx)(t.code,{children:`readMessage`}),` call,
add:`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M1.125 0C.502 0 0 .502 0 1.125v21.75C0 23.498.502 24 1.125 24h21.75c.623 0 1.125-.502 1.125-1.125V1.125C24 .502 23.498 0 22.875 0zm17.363 9.75c.612 0 1.154.037 1.627.111a6.38 6.38 0 0 1 1.306.34v2.458a3.95 3.95 0 0 0-.643-.361 5.093 5.093 0 0 0-.717-.26 5.453 5.453 0 0 0-1.426-.2c-.3 0-.573.028-.819.086a2.1 2.1 0 0 0-.623.242c-.17.104-.3.229-.393.374a.888.888 0 0 0-.14.49c0 .196.053.373.156.529.104.156.252.304.443.444s.423.276.696.41c.273.135.582.274.926.416.47.197.892.407 1.266.628.374.222.695.473.963.753.268.279.472.598.614.957.142.359.214.776.214 1.253 0 .657-.125 1.21-.373 1.656a3.033 3.033 0 0 1-1.012 1.085 4.38 4.38 0 0 1-1.487.596c-.566.12-1.163.18-1.79.18a9.916 9.916 0 0 1-1.84-.164 5.544 5.544 0 0 1-1.512-.493v-2.63a5.033 5.033 0 0 0 3.237 1.2c.333 0 .624-.03.872-.09.249-.06.456-.144.623-.25.166-.108.29-.234.373-.38a1.023 1.023 0 0 0-.074-1.089 2.12 2.12 0 0 0-.537-.5 5.597 5.597 0 0 0-.807-.444 27.72 27.72 0 0 0-1.007-.436c-.918-.383-1.602-.852-2.053-1.405-.45-.553-.676-1.222-.676-2.005 0-.614.123-1.141.369-1.582.246-.441.58-.804 1.004-1.089a4.494 4.494 0 0 1 1.47-.629 7.536 7.536 0 0 1 1.77-.201zm-15.113.188h9.563v2.166H9.506v9.646H6.789v-9.646H3.375z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// Add at top of runDispatchLoop (after constants):`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`const`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:` shouldPull`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` ()`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`:`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` boolean`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =>`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` {`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  if`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` (activeWorkers.size `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`>=`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` maxConcurrency) `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`return`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` false`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  const`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` mem`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` Deno.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`memoryUsage`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`();`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  if`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` (mem.heapUsed `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`/`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` mem.heapTotal `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`>`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` MAX_HEAP_RATIO`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`) {`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    logger.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`warning`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"Heap {ratio}% — pausing pull"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, {`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`      ratio: ((mem.heapUsed `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`/`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` mem.heapTotal) `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`*`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` 100`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`).`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`toFixed`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`1`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`),`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    });`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`    return`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` false`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  }`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  return`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` true`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`};`})}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// In the while loop, replace:`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`//   await sem.acquire();`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`//   const messages = await readMessage(...);`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// With:`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`while`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` (`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`!`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`signal?.aborted) {`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  if`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` (`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`!`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`shouldPull`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`()) {`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`    await`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:` sleep`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`BACKPRESSURE_PAUSE_MS`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`);`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`    continue`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  }`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  await`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` sem.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`acquire`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`();`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  if`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` (signal?.aborted) {`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    sem.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`release`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`();`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`    break`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  }`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  const`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` messages`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` await`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:` readMessage`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(deps, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`DISPATCH_QUEUE`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, vt);`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`  // ... rest unchanged`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`}`})})]})})}),`
`,(0,n.jsxs)(t.p,{children:[`Note: `,(0,n.jsx)(t.code,{children:`shouldPull`}),` is checked `,(0,n.jsx)(t.em,{children:`before`}),` `,(0,n.jsx)(t.code,{children:`sem.acquire()`}),` so a heap-pressured
daemon never blocks on the semaphore while holding a pulled message under VT.`]}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsxs)(t.strong,{children:[`E. `,(0,n.jsx)(t.code,{children:`fsmctl.ts`}),` and `,(0,n.jsx)(t.code,{children:`fsm.handlers.dispatch.ts`}),` — resume no longer needs a
separate queue`]})}),`
`,(0,n.jsxs)(t.p,{children:[`Both callers of `,(0,n.jsx)(t.code,{children:`enqueue_fsm_dispatch_v1`}),` (for Stage 2) would simply pass
`,(0,n.jsx)(t.code,{children:`dispatch_type: 'resume'`}),` and write to the same queue name. No routing change in
application code — only the queue name constant changes.`]}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsxs)(t.strong,{children:[`F. `,(0,n.jsx)(t.code,{children:`cli/worker.ts`}),` — `,(0,n.jsx)(t.code,{children:`create-and-start-promise-worker`}),` command is unaffected`]})}),`
`,(0,n.jsx)(t.p,{children:`Promise actor workers use their own per-actor pgmq queues (not the dispatch
queue). No changes needed there.`}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`stage-3--kubernetes-style-scheduler-model-current`,children:`Stage 3 — Kubernetes-Style Scheduler Model (Current)`}),`
`,(0,n.jsxs)(t.blockquote,{children:[`
`,(0,n.jsxs)(t.p,{children:[`This section covers the `,(0,n.jsx)(t.strong,{children:`orchestrator tier`}),` (FSM instances: `,(0,n.jsx)(t.code,{children:`fsmscheduler`}),` +
`,(0,n.jsx)(t.code,{children:`fsmlet`}),`). The same scheduler/kubelet pattern is applied a second time to the
`,(0,n.jsx)(t.strong,{children:`activity tier`}),` (actors: `,(0,n.jsx)(t.code,{children:`asyncOperationScheduler`}),` +
`,(0,n.jsx)(t.code,{children:`asyncOperationWorkerlet`}),`) — see
`,(0,n.jsx)(t.a,{href:`/docs/architecture/adr/adr-003-fsm-async-operation-polyglot-actor-execution-model`,children:`ADR-003`}),` for
that tier's architecture, connection accounting, and the compiled-language
(Rust/Go) actor-execution decision.`]}),`
`]}),`
`,(0,n.jsx)(t.h3,{id:`motivation`,children:`Motivation`}),`
`,(0,n.jsx)(t.p,{children:`Stages 1 and 2 mapped to the following Kubernetes analogy:`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Kubernetes component`}),(0,n.jsx)(t.th,{children:`Stage 2 equivalent`}),(0,n.jsx)(t.th,{children:`Stage 3 equivalent`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`kube-apiserver`})}),(0,n.jsx)(t.td,{children:`HTTP API`}),(0,n.jsxs)(t.td,{children:[`HTTP API + `,(0,n.jsx)(t.code,{children:`fsmctl`})]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`etcd`})}),(0,n.jsx)(t.td,{children:`PostgreSQL`}),(0,n.jsx)(t.td,{children:`PostgreSQL`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`kube-scheduler`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.em,{children:`(absent — global queue was the implicit scheduler)`})}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`fsmscheduler`}),` process`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`kubelet`})}),(0,n.jsx)(t.td,{children:`Daemon (pull-based, self-scheduling)`}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`fsmlet`}),` (push-notified, pre-registered)`]})]})]})]}),`
`,(0,n.jsxs)(t.p,{children:[`The critical insight from Kubernetes: `,(0,n.jsx)(t.strong,{children:`the scheduler and the node agent are
separate components`}),`. The node agent (kubelet / fsmlet) should not decide what
to run — it should only run what the scheduler assigns to it. The scheduler
needs a cluster-wide view of node capacity and should make placement decisions
centrally.`]}),`
`,(0,n.jsx)(t.h3,{id:`architecture`,children:`Architecture`}),`
`,(0,n.jsx)(t.p,{children:`Three components, one PostgreSQL database, two pg_notify channels per fsmlet:`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`┌─────────────────────────────────────────────────────────────┐`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│  Control Plane                                              │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│                                                             │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│  HTTP API (fsm.handlers.dispatch.ts)                        │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│  fsmctl (cli/fsmctl.ts)                                     │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│    │                                                        │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│    │ fsm_core.enqueue_fsm_dispatch_v2()                     │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│    │   INSERT INTO fsm_dispatch_queue (status='pending')    │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│    │   pg_notify('fsm_scheduler_work', instance_id)         │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│    ▼                                                        │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│  fsmscheduler (scheduler/fsm-scheduler.ts)                  │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│    LISTEN 'fsm_scheduler_work'                              │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│    → fsm_core.schedule_next_pending()                       │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│         SELECT FOR UPDATE SKIP LOCKED pending entry         │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│         JOIN fsm_daemon_node WHERE                          │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│           heartbeat fresh AND has module AND has free slot  │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│         ORDER BY (max_concurrency - active_workers) DESC    │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│         UPDATE fsm_dispatch_queue SET status='scheduled'    │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│         pg_notify('fsm_fsmlet_work_<id>', instance_id)      │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`└─────────────────────────────────────────────────────────────┘`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`              │ pg_notify per fsmlet`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`              ▼`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`┌─────────────────────────────────────────────────────────────┐`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│  Worker Nodes (one fsmlet process per node)                 │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│                                                             │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│  fsmlet (fsmlet.ts)                                         │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│    LISTEN 'fsm_fsmlet_work_<daemon_id>'                     │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│    LISTEN 'fsm_worker_stop'                                 │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│    → claimScheduledForFsmlet()                              │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│         SELECT FOR UPDATE SKIP LOCKED WHERE                 │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│           status='scheduled' AND scheduled_fsmlet_id=me     │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│         DELETE row (dispatch entry gone on claim)           │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│    → startFSMWorkerWithDBLock(instance_id, ...)             │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│    → fsmletHeartbeat() every 5 s                            │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│         UPDATE fsm_daemon_node SET                          │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│           active_workers=N, last_heartbeat=NOW()            │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`└─────────────────────────────────────────────────────────────┘`})})]})})}),`
`,(0,n.jsx)(t.h3,{id:`database-tables`,children:`Database tables`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Table`}),(0,n.jsx)(t.th,{children:`Purpose`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`fsm_core.fsm_dispatch_queue`})}),(0,n.jsxs)(t.td,{children:[`Dispatch entries: `,(0,n.jsx)(t.code,{children:`pending`}),` → `,(0,n.jsx)(t.code,{children:`scheduled`}),` → `,(0,n.jsx)(t.em,{children:`(deleted on claim)`})]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`fsm_core.fsm_daemon_node`})}),(0,n.jsxs)(t.td,{children:[`Fsmlet registry: `,(0,n.jsx)(t.code,{children:`daemon_id`}),`, `,(0,n.jsx)(t.code,{children:`fsm_modules`}),`, `,(0,n.jsx)(t.code,{children:`max_concurrency`}),`, `,(0,n.jsx)(t.code,{children:`active_workers`}),`, `,(0,n.jsx)(t.code,{children:`last_heartbeat`})]})]})]})]}),`
`,(0,n.jsx)(t.h3,{id:`key-postgresql-functions`,children:`Key PostgreSQL functions`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Function`}),(0,n.jsx)(t.th,{children:`Role`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`fsm_core.enqueue_fsm_dispatch_v2`})}),(0,n.jsx)(t.td,{children:`INSERT + pg_notify scheduler — replaces pgmq send`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`fsm_core.schedule_next_pending`})}),(0,n.jsx)(t.td,{children:`SELECT FOR UPDATE SKIP LOCKED + filter/score + UPDATE + pg_notify fsmlet`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`fsm_core.resume_event_for_fsm_worker_v2`})}),(0,n.jsx)(t.td,{children:`Lookup fsm_name/version + enqueue_fsm_dispatch_v2 in one call`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`fsm_core.stop_event_for_fsm_worker_v2`})}),(0,n.jsx)(t.td,{children:`DELETE from fsm_dispatch_queue — cancels pre-claim; no pg_notify needed`})]})]})]}),`
`,(0,n.jsx)(t.h3,{id:`what-stage-3-solves-that-stage-2-did-not`,children:`What Stage 3 solves that Stage 2 did not`}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Backpressure is real.`}),` The scheduler reads `,(0,n.jsx)(t.code,{children:`active_workers`}),` and
`,(0,n.jsx)(t.code,{children:`max_concurrency`}),` from `,(0,n.jsx)(t.code,{children:`fsm_daemon_node`}),` before assigning. A fsmlet at capacity
is simply not selected — no messages are routed to it. Backpressure is enforced
at assignment time by the scheduler, not by the worker trying to self-limit
after already dequeuing.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Routing is correct.`}),` The scheduler filters on
`,(0,n.jsx)(t.code,{children:`fsm_modules @> [{fsmName, fsmVersion}]`}),` — an FSM instance is only routed to a
fsmlet that has that module loaded and verified. A fsmlet that hasn't loaded
`,(0,n.jsx)(t.code,{children:`creditCheck_v2`}),` will never receive a `,(0,n.jsx)(t.code,{children:`creditCheck_v2`}),` instance.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`No competing consumers on global queues.`}),` Each fsmlet listens on
`,(0,n.jsx)(t.code,{children:`fsm_fsmlet_work_<daemon_id>`}),` — its own channel. There is no global queue for
fsmlets to race on. The scheduler is the only writer to the fsmlet's assigned
work; `,(0,n.jsx)(t.code,{children:`SELECT FOR UPDATE SKIP LOCKED`}),` is only needed for multi-scheduler HA
safety, not for multi-consumer dispatch.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Liveness is monitored.`}),` The 5-second heartbeat updates `,(0,n.jsx)(t.code,{children:`last_heartbeat`}),`. The
scheduler ignores nodes where `,(0,n.jsx)(t.code,{children:`last_heartbeat > 30s ago`}),`. A dead fsmlet stops
receiving work automatically; its pending dispatch entries remain in the table
and are retried on the next scheduler cycle against a live fsmlet.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Clean shutdown.`}),` On `,(0,n.jsx)(t.code,{children:`SIGTERM`}),`, the fsmlet sets its abort signal, drains
in-flight workers, then `,(0,n.jsx)(t.code,{children:`DELETE FROM fsm_daemon_node WHERE daemon_id=me`}),`. The
scheduler immediately stops routing to it.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Single source of truth.`}),` `,(0,n.jsx)(t.code,{children:`fsm_dispatch_queue`}),` is the authoritative state of
unstarted and pre-claim work. `,(0,n.jsx)(t.code,{children:`fsm_instance`}),` remains the authoritative state of
running and completed FSM lifecycle. No intermediate pgmq staging tables.`]}),`
`,(0,n.jsx)(t.h3,{id:`trade-offs-and-limitations`,children:`Trade-offs and limitations`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsx)(t.li,{children:`The fsmscheduler must run alongside the API server on the control plane. It is
not embedded in the fsmlet — this is intentional (mirrors kube-scheduler on
the master, not kubelet on the node).`}),`
`,(0,n.jsxs)(t.li,{children:[`If all fsmlets are at capacity or none have the required module, dispatch
entries remain `,(0,n.jsx)(t.code,{children:`pending`}),` until the next scheduler cycle (fallback poll: 30 s).
There is currently no alerting on stuck pending entries.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`SELECT FOR UPDATE SKIP LOCKED`}),` in `,(0,n.jsx)(t.code,{children:`schedule_next_pending`}),` serialises
concurrent schedulers on a per-entry basis — correct, but high throughput may
require scheduler sharding by FSM type in the future.`]}),`
`]}),`
`,(0,n.jsx)(t.h3,{id:`todo--explore-eliminating-the-application-level-fsmscheduler`,children:`TODO — Explore eliminating the application-level fsmscheduler`}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Idea:`}),` Fold the `,(0,n.jsx)(t.code,{children:`schedule_next_pending`}),` call directly into
`,(0,n.jsx)(t.code,{children:`enqueue_fsm_dispatch_v2`}),` at the PostgreSQL level, removing the need for a
standing fsmscheduler process in the application layer entirely.`]}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsx)(t.strong,{children:`Current flow (3 hops):`})}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`enqueue_fsm_dispatch_v2`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`  → INSERT fsm_dispatch_queue (status='pending')`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`  → pg_notify('fsm_scheduler_work')           ← hop 1: notify app process`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`      └─ fsmscheduler LISTEN handler wakes`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`           → schedule_next_pending()           ← hop 2: app calls back into PG`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`                → UPDATE + pg_notify fsmlet   ← hop 3: notify fsmlet`})})]})})}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsx)(t.strong,{children:`Proposed flow (1 hop):`})}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`enqueue_fsm_dispatch_v2`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`  → INSERT fsm_dispatch_queue (status='pending')`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`  → PERFORM fsm_core.schedule_next_pending()  ← inline PG call`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`       → UPDATE + pg_notify fsmlet            ← single hop to fsmlet`})})]})})}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Why this would work:`}),` Within the same PL/pgSQL call, the newly inserted row
is visible to `,(0,n.jsx)(t.code,{children:`schedule_next_pending`}),`'s `,(0,n.jsx)(t.code,{children:`SELECT FOR UPDATE SKIP LOCKED`}),` (it is
our own transaction's row — SKIP LOCKED only skips rows locked by `,(0,n.jsx)(t.em,{children:`other`}),`
transactions). The scheduling logic, the UPDATE, and the fsmlet `,(0,n.jsx)(t.code,{children:`pg_notify`}),` all
happen atomically in the transaction that created the dispatch entry.`]}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsx)(t.strong,{children:`What this eliminates:`})}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`The `,(0,n.jsx)(t.code,{children:`fsmscheduler`}),` application process entirely — no LISTEN loop, no fallback
poll, no separate deployment.`]}),`
`,(0,n.jsxs)(t.li,{children:[`The `,(0,n.jsx)(t.code,{children:`pg_notify('fsm_scheduler_work')`}),` / `,(0,n.jsx)(t.code,{children:`LISTEN 'fsm_scheduler_work'`}),` channel.`]}),`
`,(0,n.jsx)(t.li,{children:`One full application round-trip (INSERT → notify app → app calls PG → PG
notifies fsmlet becomes INSERT → PG notifies fsmlet).`}),`
`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Risk — synchronous scheduling on the enqueue hot path:`}),` If
`,(0,n.jsx)(t.code,{children:`schedule_next_pending`}),` is slow (e.g. many fsmlets to score, or lock contention
under burst), it blocks the caller's transaction for the duration. Under high
enqueue throughput this could be a bottleneck. The current two-process model
decouples enqueue latency from scheduling latency.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Explore: PostgreSQL 18 async execution`}),` to call `,(0,n.jsx)(t.code,{children:`schedule_next_pending`}),`
non-blocking from within `,(0,n.jsx)(t.code,{children:`enqueue_fsm_dispatch_v2`}),`. PostgreSQL 18 introduced
improvements to async query execution at the protocol level. Two angles to
investigate:`]}),`
`,(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsxs)(t.strong,{children:[(0,n.jsx)(t.code,{children:`pg_background`}),` / background worker trigger`]}),` — call
`,(0,n.jsx)(t.code,{children:`schedule_next_pending`}),` in a background worker spawned by the enqueue
transaction, so the caller's transaction commits immediately and scheduling
runs asynchronously. This preserves the single-hop fsmlet notify while
removing the blocking risk.`]}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`PostgreSQL 18 pipeline mode + async functions`}),` — PostgreSQL 18's extended
query pipeline improvements allow fire-and-forget style calls. Investigate
whether a deferred or pipelined `,(0,n.jsx)(t.code,{children:`PERFORM schedule_next_pending()`}),` could be
issued after the INSERT commits, avoiding the synchronous coupling while
still staying inside PostgreSQL.`]}),`
`]}),`
`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Decision gate:`}),` Benchmark `,(0,n.jsx)(t.code,{children:`schedule_next_pending`}),` latency at P99 under
realistic fsmlet fleet size (10–50 nodes). If it stays under 5 ms, inline
synchronous call is acceptable and eliminates the entire fsmscheduler process.
If it exceeds that, the PostgreSQL 18 async path is the right direction.`]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`decision`,children:`Decision`}),`
`,(0,n.jsxs)(t.p,{children:[`Stage 3 is the active model. Stages 1 and 2 code was originally retained as the
in-process route handlers (`,(0,n.jsx)(t.code,{children:`fsm.handlers.inprocess.ts`}),`) for development/
debugging use. That retained code (plus the worker package's
`,(0,n.jsx)(t.code,{children:`deprecated-inprocess-approach/`}),` folder it depended on) was removed 2026-08-10
(#96) — the dev/debugging use case it served is now covered by running the
dispatch path locally, and keeping two execution models live in the API process
was no longer worth the maintenance cost.`]}),`
`,(0,n.jsx)(t.p,{children:`The production dispatch path is:`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`fsmctl / HTTP API  →  fsm_dispatch_queue  →  fsmscheduler  →  fsmlet`})})})})})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};