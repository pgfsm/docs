import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`fsm-core-async-op-worker — CLI Usage Guide`,description:`Usage reference for the async-operation-worker-gateway process and its -ctl companion CLI.`},i=`

## Core objective [#core-objective]

\`fsm-core-async-op-worker\` (\`@pgfsm/async-worker\`) is a &#x2A;*standalone alternative
to \`fsm-async-worker-ts\`** for async-operation-type async FSM operations across
polyglot (TypeScript/Python/Rust/Go) actors — not a passive service another
orchestrator's poll/claim/archive loop calls into.

Concretely, it:

1. **Accepts worker registrations** — TS/Python/Rust/Go worker processes connect
   over a Unix socket (the "sidecar") and announce which actors they serve
   (\`SidecarGateway\`).
2. **Owns its own Postgres connection and poll loop** — every 30 seconds
   (default), asks Postgres which pending work matches its currently-registered
   workers (\`claimPendingAsyncOperationEventsForWorkers\` — see the "PGMQ message
   payload shape" section below), with zero dependency on any external
   orchestrator's poll loop.
3. **Dispatches and archives** — for each claimed item, invokes the right worker
   over the sidecar socket (\`sidecar.invoke()\`) and archives the result
   (\`archiveEventFromFsmAsyncOperationTypeWorker\`), non-blocking, per actor.
4. **Optionally exposes a client-facing gRPC/Connect API** (\`Invoke\`,
   \`ListRegisteredActors\`) — the *original* reason this package existed (a
   gateway another orchestrator calls into), now secondary to (2)/(3) since this
   process pulls its own work rather than waiting to be called.

See \`../../GOAL.md\` for the full goal-vs-current-implementation comparison this
package is being built against.

This package provides two CLIs:

| CLI                                    | Entry point                                     | Role                                                                                      |
| -------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------- |
| **async-operation-worker-gateway**     | \`src/cli/async-operation-worker-gateway.ts\`     | Long-running process: sidecar (worker registration) + gRPC/Connect server + 30s poll loop |
| **async-operation-worker-gateway-ctl** | \`src/cli/async-operation-worker-gateway-ctl.ts\` | One-shot debug/test client — \`list\` or \`invoke\` against a running gateway, then exits     |

***

## Prerequisites [#prerequisites]

1. **Deno** — see \`.prototools\` at the repo root for the pinned version.
2. **Database connection** (only needed for the poll loop — see
   \`--disable-poll-loop\` below) — one of:
   * \`.env\` file in the directory you run the CLI from, containing
     \`DATABASE_URL=postgresql://...\`
   * \`--db-url\` / \`-d\` flag passed directly (takes precedence over \`.env\`)
3. **At least one worker-sdk process** to register actors and actually serve
   invocations — see \`packages/fsm-proto-codegen/\`'s generated stubs, or
   \`apps/fsm-core-example/worker-sdk-generated/<lang>/\` if \`fsm-compiler-ts\`'s
   \`generate-async-logic\` has been run.

***

## async-operation-worker-gateway — gateway + sidecar + poll loop [#async-operation-worker-gateway--gateway--sidecar--poll-loop]

Starts the sidecar (accepts worker registrations over a Unix socket), the
client-facing gRPC/Connect server, and — unless disabled — the 30-second
async-op poll loop, all in one process sharing one \`SidecarGateway\` instance.

### Invocation [#invocation]

\`\`\`bash
# From repo root
deno run --allow-all packages/fsm-core-async-op-worker/src/cli/async-operation-worker-gateway.ts [options]

# From this package's own directory
deno task gateway [options]
\`\`\`

### Options [#options]

| Flag                         | Alias | Required                                                  | Default                                    | Description                                                                                        |
| ---------------------------- | ----- | --------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| \`--bind <target>\`            | \`-b\`  | no                                                        | \`unix:/tmp/pgfsm-activity-gateway.sock\`    | gRPC bind target — \`unix:<path>\` or \`host:port\`                                                    |
| \`--sidecar-socket <path>\`    | \`-s\`  | no                                                        | \`/tmp/pgfsm-activity-gateway-workers.sock\` | Unix socket path workers connect to and register on                                                |
| \`--invoke-timeout-ms <ms>\`   | \`-t\`  | no                                                        | \`10000\`                                    | Default per-invoke timeout, used by both the gRPC \`Invoke\` RPC and the poll loop's dispatches      |
| \`--db-url <url>\`             | \`-d\`  | only if poll loop or \`--ensure-queue-on-register\` enabled | \`DATABASE_URL\` from \`.env\`                 | PostgreSQL connection string — one pool, shared by both features when both are enabled             |
| \`--poll-interval-ms <ms>\`    |       | no                                                        | \`30000\`                                    | Async-op poll loop interval                                                                        |
| \`--disable-poll-loop\`        |       | no                                                        | off (poll loop runs by default)            | Run the gateway/sidecar only — no Postgres connection needed (unless \`--ensure-queue-on-register\`) |
| \`--ensure-queue-on-register\` |       | no                                                        | off                                        | Ensure a PGMQ queue exists for every actor a worker registers (see below)                          |
| \`--help\`                     | \`-h\`  | —                                                         | —                                          | Print help and exit                                                                                |

> **Poll loop is on by default; \`--ensure-queue-on-register\` is opt-in.** If
> either needs a DB connection and neither \`--db-url\` nor \`DATABASE_URL\` is set,
> the process logs an error and exits \`1\` before starting anything.

### Examples [#examples]

\`\`\`bash
# Full standalone mode (default): gateway + sidecar + poll loop,
# DATABASE_URL from .env
deno task gateway

# Explicit db-url, custom poll interval
deno task gateway \\
  --db-url postgresql://postgres:postgres@127.0.0.1:54322/postgres \\
  --poll-interval-ms 15000

# Gateway/sidecar only, no DB connection at all
deno task gateway --disable-poll-loop

# Poll loop off, but still ensure queues exist on registration
deno task gateway --disable-poll-loop --ensure-queue-on-register

# Custom bind/sidecar sockets (e.g. running two instances side by side)
deno task gateway \\
  --bind unix:/tmp/my-gateway.sock \\
  --sidecar-socket /tmp/my-gateway-workers.sock \\
  --disable-poll-loop
\`\`\`

### Startup sequence [#startup-sequence]

1. **Sidecar** — binds the Unix socket workers register on
   (\`SidecarGateway.start()\`). If \`--ensure-queue-on-register\` is set, every
   actor a worker registers also triggers a PGMQ queue-ensure call (see below) —
   fire-and-forget, doesn't block or fail registration itself.
2. **Poll loop** (unless \`--disable-poll-loop\`) — starts against the same
   \`SidecarGateway\` instance, so it always dispatches to whichever workers are
   currently registered.
3. **gRPC/Connect server** — binds \`--bind\` and starts serving \`Invoke\` /
   \`ListRegisteredActors\`.

### \`--ensure-queue-on-register\` behavior [#--ensure-queue-on-register-behavior]

For every actor a worker registers, calls \`ensureAsyncOperationQueueForWorker\`
(\`fsm_core.ensure_async_operation_queue_for_worker_v2\` under the hood), which
ensures a PGMQ queue exists — idempotent, safe on every re-registration, not
just the first. \`asyncOperationType\` is always shortened to its first character;
when \`asyncOperationType\` is exactly \`"internalAsyncOperation"\`,
\`asyncOperationVersion\` is dropped entirely and \`asyncOperationLanguage\` is also
shortened to its first character:

\`\`\`
asyncOperationType "internalAsyncOperation":  <parentFsmName>_<parentFsmVersion>_<asyncOperationType[0]>_<asyncOperationName>_<asyncOperationLanguage[0]>
otherwise:                         <parentFsmName>_<parentFsmVersion>_<asyncOperationType[0]>_<asyncOperationName>_<asyncOperationVersion>_<asyncOperationLanguage>
\`\`\`

Unlike the older \`sharedPromise_<asyncOperationName>_<asyncOperationVersion>\`
convention, this one is still unique per actor identity *including language* in
the \`"internalAsyncOperation"\` case — two workers of different languages never
share a queue, since no two of \`typescript\`/\`python\`/\`rust\`/\`go\` share a first
letter (\`t\`/\`p\`/\`r\`/\`g\`) today.

> **PGMQ enforces a hard 48-character queue name limit.** The
> \`"internalAsyncOperation"\` shortening is enough for typical identities —
> verified: \`creditCheck_v01_i_checkReportsTable_t\` is 37 characters, well under
> the limit, for a real long-name example that *didn't* fit before this change
> (\`creditCheck_v01_i_checkReportsTable_v01_typescript\` was 50 characters). The
> non-\`"internalAsyncOperation"\` path (\`sharedAsyncOperation\` etc.) still
> carries the full \`asyncOperationVersion\` + \`asyncOperationLanguage\` and
> remains more exposed to the limit — long \`parentFsmName\`/\`asyncOperationName\`
> values can still exceed it either way. The queue-ensure call throws in that
> case (logged as an error), but registration itself still succeeds; the actor
> just won't have a queue.

### Poll loop behavior (when enabled) [#poll-loop-behavior-when-enabled]

Every \`--poll-interval-ms\` (default 30s):

1. Reads \`sidecar.listRegisteredActorIdentities()\` — if nothing is registered,
   skips this tick entirely (no DB call).
2. Calls \`claimPendingAsyncOperationEventsForWorkers(deps, workers)\`
   (\`fsm_core.claim_pending_async_operation_events_for_workers_v2\` under the
   hood) — for each registered worker identity, computes its queue name (same
   rule as \`--ensure-queue-on-register\` above, via the shared
   \`fsm_core.compute_async_operation_queue_name_v2\`), skips identities with no
   existing queue, and reads up to one message (\`vt=30s\`) from each queue that
   exists.
3. For each claimed row: dispatches via \`sidecar.invoke()\`, then archives the
   result via \`archiveEventFromFsmAsyncOperationTypeWorker()\` — fire-and-forget,
   so one slow/failed dispatch never blocks another actor's dispatch or the next
   poll tick.

#### PGMQ message payload shape [#pgmq-message-payload-shape]

The poll loop reads whatever \`pgmq.send()\` put in an internalAsyncOperation
actor's queue — same shape
\`fsm_core.send_event_to_async_operation_queue_with_event_logs_v2\` already
builds:

\`\`\`json
{
  "eventData": {
    "eventType": "checkBureau",
    "eventPayload": { "ssn": "123-45-6789", "applicantName": "Jane Doe" },
    "actionType": "invoke"
  },
  "queueId": "creditCheck_v01_i_checkBureau_t",
  "queueFnName": "checkBureau",
  "queueType": "internalAsyncOperation",
  "queueVersion": "v01",
  "sendToParentQueueId": "d88bbbf6-1083-4ec8-8e53-a8add4f69e72",
  "sendToParentQueueType": "fsm",
  "sendToParentQueueIdEventName": "xstate.done.actor.checkBureau",
  "queueMsgId": 1,
  "queueMsgDelay": 0
}
\`\`\`

Field mapping — only these fields feed the claimed row (identity fields
\`parentFsmName\`/\`parentFsmVersion\`/\`asyncOperationType\`/\`asyncOperationName\`/\`asyncOperationVersion\`/
\`asyncOperationLanguage\` come from the *worker* being iterated, not the
message):

| Message field                  | Claimed row field                              | Notes                                                                                       |
| ------------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| \`eventData.eventPayload\`       | \`input\`                                        | the actor's invoke input                                                                    |
| \`eventData.actionType\`         | \`eventActionType\`                              |                                                                                             |
| \`sendToParentQueueId\`          | \`instanceId\` and \`sendToParentQueueId\`         | the parent FSM instance UUID                                                                |
| \`sendToParentQueueIdEventName\` | \`eventName\` and \`sendToParentQueueIdEventName\` | raw value, not outcome-prefixed — see below                                                 |
| \`queueMsgDelay\`                | \`eventDelay\`                                   | defaults to \`0\` if absent                                                                   |
| (n/a)                          | \`msgId\`                                        | from the PGMQ message envelope itself (\`msg_id\`), not the payload                           |
| (n/a)                          | \`correlationId\`                                | the message's own \`msg_id\`, stringified — the stored payload has no separate correlation id |

\`queueId\`/\`queueFnName\`/\`queueType\`/\`queueVersion\`/\`sendToParentQueueType\` are
not read by the claim function.

> **Not computed:** an outcome-dependent \`"xstate.done.actor."\` /
> \`"xstate.error.actor."\` prefix on \`eventName\`. The claim function runs before
> \`sidecar.invoke()\`, so it can't know the outcome yet — \`eventName\` in the
> claimed row is always the raw \`sendToParentQueueIdEventName\` from the message.
> Whether/how to outcome-prefix it before archiving is a \`dispatchAndArchive()\`
> (TS-side) concern, not yet implemented.

To enqueue a test message directly (bypasses
\`send_event_to_async_operation_queue_with_event_logs_v2\`'s FK requirement on a
real \`fsm_instance\` row — useful for testing the poll loop without standing up a
full FSM instance), once a queue exists (e.g. via \`--ensure-queue-on-register\`
or a direct call to \`ensure_async_operation_queue_for_worker_v2\`):

\`\`\`sql
SELECT pgmq.send('creditCheck_v01_i_checkBureau_t', jsonb_build_object(
    'eventData', jsonb_build_object(
        'eventType', 'checkBureau',
        'eventPayload', jsonb_build_object('ssn', '123-45-6789', 'applicantName', 'Jane Doe'),
        'actionType', 'invoke'
    ),
    'sendToParentQueueId', 'd88bbbf6-1083-4ec8-8e53-a8add4f69e72',
    'sendToParentQueueIdEventName', 'xstate.done.actor.checkBureau'
), 0);
\`\`\`

#### Sample: no real parent (API sentinel) [#sample-no-real-parent-api-sentinel]

An internalAsyncOperation actor invoked with no real FSM instance waiting on the
result (e.g. triggered directly via the API) uses
\`fsm_core.api_system_queue_uuid()\` (\`00000000-0000-0000-0000-000000000001\`) as
\`sendToParentQueueId\` instead of a real \`fsm_instance\` id:

\`\`\`json
{
  "eventData": {
    "eventType": "checkBureau",
    "eventPayload": { "ssn": "123-45-6789", "applicantName": "Jane Doe" },
    "actionType": "invoke"
  },
  "queueId": "creditCheck_v01_i_checkBureau_t",
  "queueFnName": "checkBureau",
  "queueType": "internalAsyncOperation",
  "queueVersion": "v01",
  "sendToParentQueueId": "00000000-0000-0000-0000-000000000001",
  "sendToParentQueueType": "fsm",
  "sendToParentQueueIdEventName": "xstate.done.actor.checkBureau",
  "queueMsgId": 1,
  "queueMsgDelay": 0
}
\`\`\`

\`archive_event_from_fsm_async_operation_type_worker_v2\` recognizes \`NULL\` and
both sentinel uuids — \`fsm_core.pg_system_queue_uuid()\` (\`...0000\`) and
\`fsm_core.api_system_queue_uuid()\` (\`...0001\`) — as "no real parent to notify"
and skips the parent-notify send, returning
\`send_to_parent_result: {"skipped": true, "reason": "no real parent to notify"}\`
instead of raising. Any other uuid is treated as a real parent FSM instance id
and the send is attempted as normal.

To enqueue it directly for testing:

\`\`\`sql
SELECT pgmq.send('creditCheck_v01_i_checkBureau_t', jsonb_build_object(
    'eventData', jsonb_build_object(
        'eventType', 'checkBureau',
        'eventPayload', jsonb_build_object('ssn', '123-45-6789', 'applicantName', 'Jane Doe'),
        'actionType', 'invoke'
    ),
    'sendToParentQueueId', fsm_core.api_system_queue_uuid()::text,
    'sendToParentQueueIdEventName', 'xstate.done.actor.checkBureau'
), 0);
\`\`\`

### Graceful shutdown [#graceful-shutdown]

| Signal                             | Behaviour                                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **Ctrl+C once** (SIGINT / SIGTERM) | Stops accepting new gRPC connections, closes the sidecar and its Unix socket, closes the DB pool (if the poll loop was running) |
| **Ctrl+C twice**                   | Force-exit (\`Deno.exit(0)\`)                                                                                                     |

### Environment variables [#environment-variables]

| Variable       | Description                                                                          |
| -------------- | ------------------------------------------------------------------------------------ |
| \`DATABASE_URL\` | Fallback DB connection string for the poll loop (used when \`--db-url\` is not passed) |

***

## async-operation-worker-gateway-ctl — one-shot debug/test client [#async-operation-worker-gateway-ctl--one-shot-debugtest-client]

A thin debug/test client for the gateway's gRPC/Connect API — connects, calls
one RPC, prints the result, and exits. Does **not** touch the sidecar socket or
Postgres directly; it only talks to a running \`async-operation-worker-gateway\`
process over its \`--bind\` target.

### Invocation [#invocation-1]

\`\`\`bash
deno run --allow-all packages/fsm-core-async-op-worker/src/cli/async-operation-worker-gateway-ctl.ts <list|invoke> [options]

# From this package's own directory
deno task gateway-ctl <list|invoke> [options]
\`\`\`

### Commands [#commands]

| Command  | Description                                                                 |
| -------- | --------------------------------------------------------------------------- |
| \`list\`   | Calls \`ListRegisteredActors\` and prints the actor keys currently registered |
| \`invoke\` | Calls \`Invoke\` for the given actor identity and prints the result           |

### Options [#options-1]

| Flag                                | Required for | Default                                 | Description                                                   |
| ----------------------------------- | ------------ | --------------------------------------- | ------------------------------------------------------------- |
| \`--target <target>\`                 | no           | \`unix:/tmp/pgfsm-activity-gateway.sock\` | gRPC target to connect to — must match the gateway's \`--bind\` |
| \`--parent-fsm-name <name>\`          | \`invoke\`     | —                                       | Parent FSM name                                               |
| \`--parent-fsm-version <ver>\`        | \`invoke\`     | —                                       | Parent FSM version                                            |
| \`--async-operation-type <type>\`     | \`invoke\`     | —                                       | e.g. \`internalAsyncOperation\`                                 |
| \`--async-operation-name <name>\`     | \`invoke\`     | —                                       | Actor name                                                    |
| \`--async-operation-version <ver>\`   | \`invoke\`     | —                                       | Actor version                                                 |
| \`--async-operation-language <lang>\` | \`invoke\`     | —                                       | \`typescript\` \\| \`python\` \\| \`rust\` \\| \`go\`                    |
| \`--input <json>\`                    | no           | \`null\`                                  | JSON-encoded input payload                                    |
| \`--instance-id <id>\`                | no           | random UUID                             | Correlates the invocation to an FSM instance                  |
| \`--correlation-id <id>\`             | no           | random UUID                             | Free-form correlation id                                      |
| \`--timeout-ms <ms>\`                 | no           | \`5000\`                                  | Client-side timeout for this one call                         |
| \`--help\`                            | —            | —                                       | Print help and exit                                           |

Identity flags match \`sidecar/protocol.ts\`'s \`actorKey()\` shape — the exact six
fields \`list\`'s output concatenates with \`@\`.

### Examples [#examples-1]

\`\`\`bash
# List everything currently registered
deno task gateway-ctl list

# Invoke a specific actor
deno task gateway-ctl invoke \\
  --parent-fsm-name creditCheck --parent-fsm-version v01 \\
  --async-operation-type internalAsyncOperation --async-operation-name checkBureau --async-operation-version v01 \\
  --async-operation-language typescript \\
  --input '{"ssn":"123"}'

# Against a non-default gateway target
deno task gateway-ctl list --target unix:/tmp/my-gateway.sock
\`\`\`

For \`invoke\` to actually return a result (not an error), a worker-sdk process
for that exact actor identity must currently be registered with the gateway —
check with \`list\` first if unsure. Each command runs once and the process exits
(\`0\` on success, \`1\` on error).

***

## \`deno.json\` tasks [#denojson-tasks]

\`\`\`json
{
  "tasks": {
    "gateway": "deno run --allow-all src/cli/async-operation-worker-gateway.ts",
    "gateway-ctl": "deno run --allow-all src/cli/async-operation-worker-gateway-ctl.ts",
    "check": "deno check src/index.ts"
  }
}
\`\`\`

Run from \`packages/fsm-core-async-op-worker/\`, each task takes the CLI's own
flags after the task name, e.g. \`deno task gateway --disable-poll-loop\`.
Equivalent direct invocations from the repo root:

\`\`\`bash
deno run --allow-all packages/fsm-core-async-op-worker/src/cli/async-operation-worker-gateway.ts [options]
deno run --allow-all packages/fsm-core-async-op-worker/src/cli/async-operation-worker-gateway-ctl.ts <list|invoke> [options]
\`\`\`

***

## Exit codes [#exit-codes]

| Code | Meaning                                                                                                                           |
| ---- | --------------------------------------------------------------------------------------------------------------------------------- |
| \`0\`  | Command completed (or long-running gateway process exited) successfully                                                           |
| \`1\`  | Invalid/missing required arguments, poll loop enabled with no DB URL, failed to bind a socket, or a \`gateway-ctl\` RPC call failed |
`,a={contents:[{heading:`core-objective`,content:"`fsm-core-async-op-worker` (`@pgfsm/async-worker`) is a &#x2A;*standalone alternative\nto `fsm-async-worker-ts`** for async-operation-type async FSM operations across\npolyglot (TypeScript/Python/Rust/Go) actors — not a passive service another\norchestrator's poll/claim/archive loop calls into."},{heading:`core-objective`,content:`Concretely, it:`},{heading:`core-objective`,content:`**Accepts worker registrations** — TS/Python/Rust/Go worker processes connect
over a Unix socket (the "sidecar") and announce which actors they serve
(\`SidecarGateway\`).`},{heading:`core-objective`,content:`**Owns its own Postgres connection and poll loop** — every 30 seconds
(default), asks Postgres which pending work matches its currently-registered
workers (\`claimPendingAsyncOperationEventsForWorkers\` — see the "PGMQ message
payload shape" section below), with zero dependency on any external
orchestrator's poll loop.`},{heading:`core-objective`,content:"**Dispatches and archives** — for each claimed item, invokes the right worker\nover the sidecar socket (`sidecar.invoke()`) and archives the result\n(`archiveEventFromFsmAsyncOperationTypeWorker`), non-blocking, per actor."},{heading:`core-objective`,content:"**Optionally exposes a client-facing gRPC/Connect API** (`Invoke`,\n`ListRegisteredActors`) — the *original* reason this package existed (a\ngateway another orchestrator calls into), now secondary to (2)/(3) since this\nprocess pulls its own work rather than waiting to be called."},{heading:`core-objective`,content:"See `../../GOAL.md` for the full goal-vs-current-implementation comparison this\npackage is being built against."},{heading:`core-objective`,content:`This package provides two CLIs:`},{heading:`core-objective`,content:`CLI`},{heading:`core-objective`,content:`Entry point`},{heading:`core-objective`,content:`Role`},{heading:`core-objective`,content:`**async-operation-worker-gateway**`},{heading:`core-objective`,content:"`src/cli/async-operation-worker-gateway.ts`"},{heading:`core-objective`,content:`Long-running process: sidecar (worker registration) + gRPC/Connect server + 30s poll loop`},{heading:`core-objective`,content:`**async-operation-worker-gateway-ctl**`},{heading:`core-objective`,content:"`src/cli/async-operation-worker-gateway-ctl.ts`"},{heading:`core-objective`,content:"One-shot debug/test client — `list` or `invoke` against a running gateway, then exits"},{heading:`prerequisites`,content:"**Deno** — see `.prototools` at the repo root for the pinned version."},{heading:`prerequisites`,content:"**Database connection** (only needed for the poll loop — see\n`--disable-poll-loop` below) — one of:"},{heading:`prerequisites`,content:"`.env` file in the directory you run the CLI from, containing\n`DATABASE_URL=postgresql://...`"},{heading:`prerequisites`,content:"`--db-url` / `-d` flag passed directly (takes precedence over `.env`)"},{heading:`prerequisites`,content:"**At least one worker-sdk process** to register actors and actually serve\ninvocations — see `packages/fsm-proto-codegen/`'s generated stubs, or\n`apps/fsm-core-example/worker-sdk-generated/<lang>/` if `fsm-compiler-ts`'s\n`generate-async-logic` has been run."},{heading:`async-operation-worker-gateway--gateway--sidecar--poll-loop`,content:`Starts the sidecar (accepts worker registrations over a Unix socket), the
client-facing gRPC/Connect server, and — unless disabled — the 30-second
async-op poll loop, all in one process sharing one \`SidecarGateway\` instance.`},{heading:`options`,content:`Flag`},{heading:`options`,content:`Alias`},{heading:`options`,content:`Required`},{heading:`options`,content:`Default`},{heading:`options`,content:`Description`},{heading:`options`,content:"`--bind <target>`"},{heading:`options`,content:"`-b`"},{heading:`options`,content:`no`},{heading:`options`,content:"`unix:/tmp/pgfsm-activity-gateway.sock`"},{heading:`options`,content:"gRPC bind target — `unix:<path>` or `host:port`"},{heading:`options`,content:"`--sidecar-socket <path>`"},{heading:`options`,content:"`-s`"},{heading:`options`,content:`no`},{heading:`options`,content:"`/tmp/pgfsm-activity-gateway-workers.sock`"},{heading:`options`,content:`Unix socket path workers connect to and register on`},{heading:`options`,content:"`--invoke-timeout-ms <ms>`"},{heading:`options`,content:"`-t`"},{heading:`options`,content:`no`},{heading:`options`,content:"`10000`"},{heading:`options`,content:"Default per-invoke timeout, used by both the gRPC `Invoke` RPC and the poll loop's dispatches"},{heading:`options`,content:"`--db-url <url>`"},{heading:`options`,content:"`-d`"},{heading:`options`,content:"only if poll loop or `--ensure-queue-on-register` enabled"},{heading:`options`,content:"`DATABASE_URL` from `.env`"},{heading:`options`,content:`PostgreSQL connection string — one pool, shared by both features when both are enabled`},{heading:`options`,content:"`--poll-interval-ms <ms>`"},{heading:`options`,content:`no`},{heading:`options`,content:"`30000`"},{heading:`options`,content:`Async-op poll loop interval`},{heading:`options`,content:"`--disable-poll-loop`"},{heading:`options`,content:`no`},{heading:`options`,content:`off (poll loop runs by default)`},{heading:`options`,content:"Run the gateway/sidecar only — no Postgres connection needed (unless `--ensure-queue-on-register`)"},{heading:`options`,content:"`--ensure-queue-on-register`"},{heading:`options`,content:`no`},{heading:`options`,content:`off`},{heading:`options`,content:`Ensure a PGMQ queue exists for every actor a worker registers (see below)`},{heading:`options`,content:"`--help`"},{heading:`options`,content:"`-h`"},{heading:`options`,content:`—`},{heading:`options`,content:`—`},{heading:`options`,content:`Print help and exit`},{heading:`options`,content:"> **Poll loop is on by default; `--ensure-queue-on-register` is opt-in.** If\n> either needs a DB connection and neither `--db-url` nor `DATABASE_URL` is set,\n> the process logs an error and exits `1` before starting anything."},{heading:`startup-sequence`,content:"**Sidecar** — binds the Unix socket workers register on\n(`SidecarGateway.start()`). If `--ensure-queue-on-register` is set, every\nactor a worker registers also triggers a PGMQ queue-ensure call (see below) —\nfire-and-forget, doesn't block or fail registration itself."},{heading:`startup-sequence`,content:"**Poll loop** (unless `--disable-poll-loop`) — starts against the same\n`SidecarGateway` instance, so it always dispatches to whichever workers are\ncurrently registered."},{heading:`startup-sequence`,content:"**gRPC/Connect server** — binds `--bind` and starts serving `Invoke` /\n`ListRegisteredActors`."},{heading:`--ensure-queue-on-register-behavior`,content:'For every actor a worker registers, calls `ensureAsyncOperationQueueForWorker`\n(`fsm_core.ensure_async_operation_queue_for_worker_v2` under the hood), which\nensures a PGMQ queue exists — idempotent, safe on every re-registration, not\njust the first. `asyncOperationType` is always shortened to its first character;\nwhen `asyncOperationType` is exactly `"internalAsyncOperation"`,\n`asyncOperationVersion` is dropped entirely and `asyncOperationLanguage` is also\nshortened to its first character:'},{heading:`--ensure-queue-on-register-behavior`,content:'Unlike the older `sharedPromise_<asyncOperationName>_<asyncOperationVersion>`\nconvention, this one is still unique per actor identity *including language* in\nthe `"internalAsyncOperation"` case — two workers of different languages never\nshare a queue, since no two of `typescript`/`python`/`rust`/`go` share a first\nletter (`t`/`p`/`r`/`g`) today.'},{heading:`--ensure-queue-on-register-behavior`,content:'> **PGMQ enforces a hard 48-character queue name limit.** The\n> `"internalAsyncOperation"` shortening is enough for typical identities —\n> verified: `creditCheck_v01_i_checkReportsTable_t` is 37 characters, well under\n> the limit, for a real long-name example that *didn\'t* fit before this change\n> (`creditCheck_v01_i_checkReportsTable_v01_typescript` was 50 characters). The\n> non-`"internalAsyncOperation"` path (`sharedAsyncOperation` etc.) still\n> carries the full `asyncOperationVersion` + `asyncOperationLanguage` and\n> remains more exposed to the limit — long `parentFsmName`/`asyncOperationName`\n> values can still exceed it either way. The queue-ensure call throws in that\n> case (logged as an error), but registration itself still succeeds; the actor\n> just won\'t have a queue.'},{heading:`poll-loop-behavior-when-enabled`,content:"Every `--poll-interval-ms` (default 30s):"},{heading:`poll-loop-behavior-when-enabled`,content:"Reads `sidecar.listRegisteredActorIdentities()` — if nothing is registered,\nskips this tick entirely (no DB call)."},{heading:`poll-loop-behavior-when-enabled`,content:"Calls `claimPendingAsyncOperationEventsForWorkers(deps, workers)`\n(`fsm_core.claim_pending_async_operation_events_for_workers_v2` under the\nhood) — for each registered worker identity, computes its queue name (same\nrule as `--ensure-queue-on-register` above, via the shared\n`fsm_core.compute_async_operation_queue_name_v2`), skips identities with no\nexisting queue, and reads up to one message (`vt=30s`) from each queue that\nexists."},{heading:`poll-loop-behavior-when-enabled`,content:"For each claimed row: dispatches via `sidecar.invoke()`, then archives the\nresult via `archiveEventFromFsmAsyncOperationTypeWorker()` — fire-and-forget,\nso one slow/failed dispatch never blocks another actor's dispatch or the next\npoll tick."},{heading:`pgmq-message-payload-shape`,content:"The poll loop reads whatever `pgmq.send()` put in an internalAsyncOperation\nactor's queue — same shape\n`fsm_core.send_event_to_async_operation_queue_with_event_logs_v2` already\nbuilds:"},{heading:`pgmq-message-payload-shape`,content:"Field mapping — only these fields feed the claimed row (identity fields\n`parentFsmName`/`parentFsmVersion`/`asyncOperationType`/`asyncOperationName`/`asyncOperationVersion`/\n`asyncOperationLanguage` come from the *worker* being iterated, not the\nmessage):"},{heading:`pgmq-message-payload-shape`,content:`Message field`},{heading:`pgmq-message-payload-shape`,content:`Claimed row field`},{heading:`pgmq-message-payload-shape`,content:`Notes`},{heading:`pgmq-message-payload-shape`,content:"`eventData.eventPayload`"},{heading:`pgmq-message-payload-shape`,content:"`input`"},{heading:`pgmq-message-payload-shape`,content:`the actor's invoke input`},{heading:`pgmq-message-payload-shape`,content:"`eventData.actionType`"},{heading:`pgmq-message-payload-shape`,content:"`eventActionType`"},{heading:`pgmq-message-payload-shape`,content:"`sendToParentQueueId`"},{heading:`pgmq-message-payload-shape`,content:"`instanceId` and `sendToParentQueueId`"},{heading:`pgmq-message-payload-shape`,content:`the parent FSM instance UUID`},{heading:`pgmq-message-payload-shape`,content:"`sendToParentQueueIdEventName`"},{heading:`pgmq-message-payload-shape`,content:"`eventName` and `sendToParentQueueIdEventName`"},{heading:`pgmq-message-payload-shape`,content:`raw value, not outcome-prefixed — see below`},{heading:`pgmq-message-payload-shape`,content:"`queueMsgDelay`"},{heading:`pgmq-message-payload-shape`,content:"`eventDelay`"},{heading:`pgmq-message-payload-shape`,content:"defaults to `0` if absent"},{heading:`pgmq-message-payload-shape`,content:`(n/a)`},{heading:`pgmq-message-payload-shape`,content:"`msgId`"},{heading:`pgmq-message-payload-shape`,content:"from the PGMQ message envelope itself (`msg_id`), not the payload"},{heading:`pgmq-message-payload-shape`,content:`(n/a)`},{heading:`pgmq-message-payload-shape`,content:"`correlationId`"},{heading:`pgmq-message-payload-shape`,content:"the message's own `msg_id`, stringified — the stored payload has no separate correlation id"},{heading:`pgmq-message-payload-shape`,content:"`queueId`/`queueFnName`/`queueType`/`queueVersion`/`sendToParentQueueType` are\nnot read by the claim function."},{heading:`pgmq-message-payload-shape`,content:'> **Not computed:** an outcome-dependent `"xstate.done.actor."` /\n> `"xstate.error.actor."` prefix on `eventName`. The claim function runs before\n> `sidecar.invoke()`, so it can\'t know the outcome yet — `eventName` in the\n> claimed row is always the raw `sendToParentQueueIdEventName` from the message.\n> Whether/how to outcome-prefix it before archiving is a `dispatchAndArchive()`\n> (TS-side) concern, not yet implemented.'},{heading:`pgmq-message-payload-shape`,content:"To enqueue a test message directly (bypasses\n`send_event_to_async_operation_queue_with_event_logs_v2`'s FK requirement on a\nreal `fsm_instance` row — useful for testing the poll loop without standing up a\nfull FSM instance), once a queue exists (e.g. via `--ensure-queue-on-register`\nor a direct call to `ensure_async_operation_queue_for_worker_v2`):"},{heading:`sample-no-real-parent-api-sentinel`,content:"An internalAsyncOperation actor invoked with no real FSM instance waiting on the\nresult (e.g. triggered directly via the API) uses\n`fsm_core.api_system_queue_uuid()` (`00000000-0000-0000-0000-000000000001`) as\n`sendToParentQueueId` instead of a real `fsm_instance` id:"},{heading:`sample-no-real-parent-api-sentinel`,content:'`archive_event_from_fsm_async_operation_type_worker_v2` recognizes `NULL` and\nboth sentinel uuids — `fsm_core.pg_system_queue_uuid()` (`...0000`) and\n`fsm_core.api_system_queue_uuid()` (`...0001`) — as "no real parent to notify"\nand skips the parent-notify send, returning\n`send_to_parent_result: {"skipped": true, "reason": "no real parent to notify"}`\ninstead of raising. Any other uuid is treated as a real parent FSM instance id\nand the send is attempted as normal.'},{heading:`sample-no-real-parent-api-sentinel`,content:`To enqueue it directly for testing:`},{heading:`graceful-shutdown`,content:`Signal`},{heading:`graceful-shutdown`,content:`Behaviour`},{heading:`graceful-shutdown`,content:`**Ctrl+C once** (SIGINT / SIGTERM)`},{heading:`graceful-shutdown`,content:`Stops accepting new gRPC connections, closes the sidecar and its Unix socket, closes the DB pool (if the poll loop was running)`},{heading:`graceful-shutdown`,content:`**Ctrl+C twice**`},{heading:`graceful-shutdown`,content:"Force-exit (`Deno.exit(0)`)"},{heading:`environment-variables`,content:`Variable`},{heading:`environment-variables`,content:`Description`},{heading:`environment-variables`,content:"`DATABASE_URL`"},{heading:`environment-variables`,content:"Fallback DB connection string for the poll loop (used when `--db-url` is not passed)"},{heading:`async-operation-worker-gateway-ctl--one-shot-debugtest-client`,content:"A thin debug/test client for the gateway's gRPC/Connect API — connects, calls\none RPC, prints the result, and exits. Does **not** touch the sidecar socket or\nPostgres directly; it only talks to a running `async-operation-worker-gateway`\nprocess over its `--bind` target."},{heading:`commands`,content:`Command`},{heading:`commands`,content:`Description`},{heading:`commands`,content:"`list`"},{heading:`commands`,content:"Calls `ListRegisteredActors` and prints the actor keys currently registered"},{heading:`commands`,content:"`invoke`"},{heading:`commands`,content:"Calls `Invoke` for the given actor identity and prints the result"},{heading:`options-1`,content:`Flag`},{heading:`options-1`,content:`Required for`},{heading:`options-1`,content:`Default`},{heading:`options-1`,content:`Description`},{heading:`options-1`,content:"`--target <target>`"},{heading:`options-1`,content:`no`},{heading:`options-1`,content:"`unix:/tmp/pgfsm-activity-gateway.sock`"},{heading:`options-1`,content:"gRPC target to connect to — must match the gateway's `--bind`"},{heading:`options-1`,content:"`--parent-fsm-name <name>`"},{heading:`options-1`,content:"`invoke`"},{heading:`options-1`,content:`—`},{heading:`options-1`,content:`Parent FSM name`},{heading:`options-1`,content:"`--parent-fsm-version <ver>`"},{heading:`options-1`,content:"`invoke`"},{heading:`options-1`,content:`—`},{heading:`options-1`,content:`Parent FSM version`},{heading:`options-1`,content:"`--async-operation-type <type>`"},{heading:`options-1`,content:"`invoke`"},{heading:`options-1`,content:`—`},{heading:`options-1`,content:"e.g. `internalAsyncOperation`"},{heading:`options-1`,content:"`--async-operation-name <name>`"},{heading:`options-1`,content:"`invoke`"},{heading:`options-1`,content:`—`},{heading:`options-1`,content:`Actor name`},{heading:`options-1`,content:"`--async-operation-version <ver>`"},{heading:`options-1`,content:"`invoke`"},{heading:`options-1`,content:`—`},{heading:`options-1`,content:`Actor version`},{heading:`options-1`,content:"`--async-operation-language <lang>`"},{heading:`options-1`,content:"`invoke`"},{heading:`options-1`,content:`—`},{heading:`options-1`,content:"`typescript` \\| `python` \\| `rust` \\| `go`"},{heading:`options-1`,content:"`--input <json>`"},{heading:`options-1`,content:`no`},{heading:`options-1`,content:"`null`"},{heading:`options-1`,content:`JSON-encoded input payload`},{heading:`options-1`,content:"`--instance-id <id>`"},{heading:`options-1`,content:`no`},{heading:`options-1`,content:`random UUID`},{heading:`options-1`,content:`Correlates the invocation to an FSM instance`},{heading:`options-1`,content:"`--correlation-id <id>`"},{heading:`options-1`,content:`no`},{heading:`options-1`,content:`random UUID`},{heading:`options-1`,content:`Free-form correlation id`},{heading:`options-1`,content:"`--timeout-ms <ms>`"},{heading:`options-1`,content:`no`},{heading:`options-1`,content:"`5000`"},{heading:`options-1`,content:`Client-side timeout for this one call`},{heading:`options-1`,content:"`--help`"},{heading:`options-1`,content:`—`},{heading:`options-1`,content:`—`},{heading:`options-1`,content:`Print help and exit`},{heading:`options-1`,content:"Identity flags match `sidecar/protocol.ts`'s `actorKey()` shape — the exact six\nfields `list`'s output concatenates with `@`."},{heading:`examples-1`,content:"For `invoke` to actually return a result (not an error), a worker-sdk process\nfor that exact actor identity must currently be registered with the gateway —\ncheck with `list` first if unsure. Each command runs once and the process exits\n(`0` on success, `1` on error)."},{heading:`denojson-tasks`,content:"Run from `packages/fsm-core-async-op-worker/`, each task takes the CLI's own\nflags after the task name, e.g. `deno task gateway --disable-poll-loop`.\nEquivalent direct invocations from the repo root:"},{heading:`exit-codes`,content:`Code`},{heading:`exit-codes`,content:`Meaning`},{heading:`exit-codes`,content:"`0`"},{heading:`exit-codes`,content:`Command completed (or long-running gateway process exited) successfully`},{heading:`exit-codes`,content:"`1`"},{heading:`exit-codes`,content:"Invalid/missing required arguments, poll loop enabled with no DB URL, failed to bind a socket, or a `gateway-ctl` RPC call failed"}],headings:[{id:`core-objective`,content:`Core objective`},{id:`prerequisites`,content:`Prerequisites`},{id:`async-operation-worker-gateway--gateway--sidecar--poll-loop`,content:`async-operation-worker-gateway — gateway + sidecar + poll loop`},{id:`invocation`,content:`Invocation`},{id:`options`,content:`Options`},{id:`examples`,content:`Examples`},{id:`startup-sequence`,content:`Startup sequence`},{id:`--ensure-queue-on-register-behavior`,content:"`--ensure-queue-on-register` behavior"},{id:`poll-loop-behavior-when-enabled`,content:`Poll loop behavior (when enabled)`},{id:`pgmq-message-payload-shape`,content:`PGMQ message payload shape`},{id:`sample-no-real-parent-api-sentinel`,content:`Sample: no real parent (API sentinel)`},{id:`graceful-shutdown`,content:`Graceful shutdown`},{id:`environment-variables`,content:`Environment variables`},{id:`async-operation-worker-gateway-ctl--one-shot-debugtest-client`,content:`async-operation-worker-gateway-ctl — one-shot debug/test client`},{id:`invocation-1`,content:`Invocation`},{id:`commands`,content:`Commands`},{id:`options-1`,content:`Options`},{id:`examples-1`,content:`Examples`},{id:`denojson-tasks`,content:"`deno.json` tasks"},{id:`exit-codes`,content:`Exit codes`}]},o=[{depth:2,url:`#core-objective`,title:(0,n.jsx)(n.Fragment,{children:`Core objective`})},{depth:2,url:`#prerequisites`,title:(0,n.jsx)(n.Fragment,{children:`Prerequisites`})},{depth:2,url:`#async-operation-worker-gateway--gateway--sidecar--poll-loop`,title:(0,n.jsx)(n.Fragment,{children:`async-operation-worker-gateway — gateway + sidecar + poll loop`})},{depth:3,url:`#invocation`,title:(0,n.jsx)(n.Fragment,{children:`Invocation`})},{depth:3,url:`#options`,title:(0,n.jsx)(n.Fragment,{children:`Options`})},{depth:3,url:`#examples`,title:(0,n.jsx)(n.Fragment,{children:`Examples`})},{depth:3,url:`#startup-sequence`,title:(0,n.jsx)(n.Fragment,{children:`Startup sequence`})},{depth:3,url:`#--ensure-queue-on-register-behavior`,title:(0,n.jsxs)(n.Fragment,{children:[(0,n.jsx)(`code`,{children:`--ensure-queue-on-register`}),` behavior`]})},{depth:3,url:`#poll-loop-behavior-when-enabled`,title:(0,n.jsx)(n.Fragment,{children:`Poll loop behavior (when enabled)`})},{depth:4,url:`#pgmq-message-payload-shape`,title:(0,n.jsx)(n.Fragment,{children:`PGMQ message payload shape`})},{depth:4,url:`#sample-no-real-parent-api-sentinel`,title:(0,n.jsx)(n.Fragment,{children:`Sample: no real parent (API sentinel)`})},{depth:3,url:`#graceful-shutdown`,title:(0,n.jsx)(n.Fragment,{children:`Graceful shutdown`})},{depth:3,url:`#environment-variables`,title:(0,n.jsx)(n.Fragment,{children:`Environment variables`})},{depth:2,url:`#async-operation-worker-gateway-ctl--one-shot-debugtest-client`,title:(0,n.jsx)(n.Fragment,{children:`async-operation-worker-gateway-ctl — one-shot debug/test client`})},{depth:3,url:`#invocation-1`,title:(0,n.jsx)(n.Fragment,{children:`Invocation`})},{depth:3,url:`#commands`,title:(0,n.jsx)(n.Fragment,{children:`Commands`})},{depth:3,url:`#options-1`,title:(0,n.jsx)(n.Fragment,{children:`Options`})},{depth:3,url:`#examples-1`,title:(0,n.jsx)(n.Fragment,{children:`Examples`})},{depth:2,url:`#denojson-tasks`,title:(0,n.jsxs)(n.Fragment,{children:[(0,n.jsx)(`code`,{children:`deno.json`}),` tasks`]})},{depth:2,url:`#exit-codes`,title:(0,n.jsx)(n.Fragment,{children:`Exit codes`})}];function s(e){let t={blockquote:`blockquote`,code:`code`,em:`em`,h2:`h2`,h3:`h3`,h4:`h4`,hr:`hr`,li:`li`,ol:`ol`,p:`p`,pre:`pre`,span:`span`,strong:`strong`,table:`table`,tbody:`tbody`,td:`td`,th:`th`,thead:`thead`,tr:`tr`,ul:`ul`,...e.components};return(0,n.jsxs)(n.Fragment,{children:[(0,n.jsx)(t.h2,{id:`core-objective`,children:`Core objective`}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.code,{children:`fsm-core-async-op-worker`}),` (`,(0,n.jsx)(t.code,{children:`@pgfsm/async-worker`}),`) is a `,(0,n.jsxs)(t.strong,{children:[`standalone alternative
to `,(0,n.jsx)(t.code,{children:`fsm-async-worker-ts`})]}),` for async-operation-type async FSM operations across
polyglot (TypeScript/Python/Rust/Go) actors — not a passive service another
orchestrator's poll/claim/archive loop calls into.`]}),`
`,(0,n.jsx)(t.p,{children:`Concretely, it:`}),`
`,(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Accepts worker registrations`}),` — TS/Python/Rust/Go worker processes connect
over a Unix socket (the "sidecar") and announce which actors they serve
(`,(0,n.jsx)(t.code,{children:`SidecarGateway`}),`).`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Owns its own Postgres connection and poll loop`}),` — every 30 seconds
(default), asks Postgres which pending work matches its currently-registered
workers (`,(0,n.jsx)(t.code,{children:`claimPendingAsyncOperationEventsForWorkers`}),` — see the "PGMQ message
payload shape" section below), with zero dependency on any external
orchestrator's poll loop.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Dispatches and archives`}),` — for each claimed item, invokes the right worker
over the sidecar socket (`,(0,n.jsx)(t.code,{children:`sidecar.invoke()`}),`) and archives the result
(`,(0,n.jsx)(t.code,{children:`archiveEventFromFsmAsyncOperationTypeWorker`}),`), non-blocking, per actor.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Optionally exposes a client-facing gRPC/Connect API`}),` (`,(0,n.jsx)(t.code,{children:`Invoke`}),`,
`,(0,n.jsx)(t.code,{children:`ListRegisteredActors`}),`) — the `,(0,n.jsx)(t.em,{children:`original`}),` reason this package existed (a
gateway another orchestrator calls into), now secondary to (2)/(3) since this
process pulls its own work rather than waiting to be called.`]}),`
`]}),`
`,(0,n.jsxs)(t.p,{children:[`See `,(0,n.jsx)(t.code,{children:`../../GOAL.md`}),` for the full goal-vs-current-implementation comparison this
package is being built against.`]}),`
`,(0,n.jsx)(t.p,{children:`This package provides two CLIs:`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`CLI`}),(0,n.jsx)(t.th,{children:`Entry point`}),(0,n.jsx)(t.th,{children:`Role`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`async-operation-worker-gateway`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`src/cli/async-operation-worker-gateway.ts`})}),(0,n.jsx)(t.td,{children:`Long-running process: sidecar (worker registration) + gRPC/Connect server + 30s poll loop`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`async-operation-worker-gateway-ctl`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`src/cli/async-operation-worker-gateway-ctl.ts`})}),(0,n.jsxs)(t.td,{children:[`One-shot debug/test client — `,(0,n.jsx)(t.code,{children:`list`}),` or `,(0,n.jsx)(t.code,{children:`invoke`}),` against a running gateway, then exits`]})]})]})]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`prerequisites`,children:`Prerequisites`}),`
`,(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Deno`}),` — see `,(0,n.jsx)(t.code,{children:`.prototools`}),` at the repo root for the pinned version.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Database connection`}),` (only needed for the poll loop — see
`,(0,n.jsx)(t.code,{children:`--disable-poll-loop`}),` below) — one of:`,`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`.env`}),` file in the directory you run the CLI from, containing
`,(0,n.jsx)(t.code,{children:`DATABASE_URL=postgresql://...`})]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`--db-url`}),` / `,(0,n.jsx)(t.code,{children:`-d`}),` flag passed directly (takes precedence over `,(0,n.jsx)(t.code,{children:`.env`}),`)`]}),`
`]}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`At least one worker-sdk process`}),` to register actors and actually serve
invocations — see `,(0,n.jsx)(t.code,{children:`packages/fsm-proto-codegen/`}),`'s generated stubs, or
`,(0,n.jsx)(t.code,{children:`apps/fsm-core-example/worker-sdk-generated/<lang>/`}),` if `,(0,n.jsx)(t.code,{children:`fsm-compiler-ts`}),`'s
`,(0,n.jsx)(t.code,{children:`generate-async-logic`}),` has been run.`]}),`
`]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`async-operation-worker-gateway--gateway--sidecar--poll-loop`,children:`async-operation-worker-gateway — gateway + sidecar + poll loop`}),`
`,(0,n.jsxs)(t.p,{children:[`Starts the sidecar (accepts worker registrations over a Unix socket), the
client-facing gRPC/Connect server, and — unless disabled — the 30-second
async-op poll loop, all in one process sharing one `,(0,n.jsx)(t.code,{children:`SidecarGateway`}),` instance.`]}),`
`,(0,n.jsx)(t.h3,{id:`invocation`,children:`Invocation`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# From repo root`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` run`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --allow-all`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` packages/fsm-core-async-op-worker/src/cli/async-operation-worker-gateway.ts`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` [options]`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# From this package's own directory`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` task`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` gateway`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` [options]`})]})]})})}),`
`,(0,n.jsx)(t.h3,{id:`options`,children:`Options`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Flag`}),(0,n.jsx)(t.th,{children:`Alias`}),(0,n.jsx)(t.th,{children:`Required`}),(0,n.jsx)(t.th,{children:`Default`}),(0,n.jsx)(t.th,{children:`Description`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--bind <target>`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`-b`})}),(0,n.jsx)(t.td,{children:`no`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`unix:/tmp/pgfsm-activity-gateway.sock`})}),(0,n.jsxs)(t.td,{children:[`gRPC bind target — `,(0,n.jsx)(t.code,{children:`unix:<path>`}),` or `,(0,n.jsx)(t.code,{children:`host:port`})]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--sidecar-socket <path>`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`-s`})}),(0,n.jsx)(t.td,{children:`no`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`/tmp/pgfsm-activity-gateway-workers.sock`})}),(0,n.jsx)(t.td,{children:`Unix socket path workers connect to and register on`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--invoke-timeout-ms <ms>`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`-t`})}),(0,n.jsx)(t.td,{children:`no`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`10000`})}),(0,n.jsxs)(t.td,{children:[`Default per-invoke timeout, used by both the gRPC `,(0,n.jsx)(t.code,{children:`Invoke`}),` RPC and the poll loop's dispatches`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--db-url <url>`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`-d`})}),(0,n.jsxs)(t.td,{children:[`only if poll loop or `,(0,n.jsx)(t.code,{children:`--ensure-queue-on-register`}),` enabled`]}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`DATABASE_URL`}),` from `,(0,n.jsx)(t.code,{children:`.env`})]}),(0,n.jsx)(t.td,{children:`PostgreSQL connection string — one pool, shared by both features when both are enabled`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--poll-interval-ms <ms>`})}),(0,n.jsx)(t.td,{}),(0,n.jsx)(t.td,{children:`no`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`30000`})}),(0,n.jsx)(t.td,{children:`Async-op poll loop interval`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--disable-poll-loop`})}),(0,n.jsx)(t.td,{}),(0,n.jsx)(t.td,{children:`no`}),(0,n.jsx)(t.td,{children:`off (poll loop runs by default)`}),(0,n.jsxs)(t.td,{children:[`Run the gateway/sidecar only — no Postgres connection needed (unless `,(0,n.jsx)(t.code,{children:`--ensure-queue-on-register`}),`)`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--ensure-queue-on-register`})}),(0,n.jsx)(t.td,{}),(0,n.jsx)(t.td,{children:`no`}),(0,n.jsx)(t.td,{children:`off`}),(0,n.jsx)(t.td,{children:`Ensure a PGMQ queue exists for every actor a worker registers (see below)`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--help`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`-h`})}),(0,n.jsx)(t.td,{children:`—`}),(0,n.jsx)(t.td,{children:`—`}),(0,n.jsx)(t.td,{children:`Print help and exit`})]})]})]}),`
`,(0,n.jsxs)(t.blockquote,{children:[`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsxs)(t.strong,{children:[`Poll loop is on by default; `,(0,n.jsx)(t.code,{children:`--ensure-queue-on-register`}),` is opt-in.`]}),` If
either needs a DB connection and neither `,(0,n.jsx)(t.code,{children:`--db-url`}),` nor `,(0,n.jsx)(t.code,{children:`DATABASE_URL`}),` is set,
the process logs an error and exits `,(0,n.jsx)(t.code,{children:`1`}),` before starting anything.`]}),`
`]}),`
`,(0,n.jsx)(t.h3,{id:`examples`,children:`Examples`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Full standalone mode (default): gateway + sidecar + poll loop,`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# DATABASE_URL from .env`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` task`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` gateway`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Explicit db-url, custom poll interval`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` task`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` gateway`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --db-url`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` postgresql://postgres:postgres@127.0.0.1:54322/postgres`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --poll-interval-ms`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` 15000`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Gateway/sidecar only, no DB connection at all`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` task`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` gateway`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --disable-poll-loop`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Poll loop off, but still ensure queues exist on registration`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` task`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` gateway`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --disable-poll-loop`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --ensure-queue-on-register`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Custom bind/sidecar sockets (e.g. running two instances side by side)`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` task`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` gateway`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --bind`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` unix:/tmp/my-gateway.sock`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --sidecar-socket`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` /tmp/my-gateway-workers.sock`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --disable-poll-loop`})})]})})}),`
`,(0,n.jsx)(t.h3,{id:`startup-sequence`,children:`Startup sequence`}),`
`,(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Sidecar`}),` — binds the Unix socket workers register on
(`,(0,n.jsx)(t.code,{children:`SidecarGateway.start()`}),`). If `,(0,n.jsx)(t.code,{children:`--ensure-queue-on-register`}),` is set, every
actor a worker registers also triggers a PGMQ queue-ensure call (see below) —
fire-and-forget, doesn't block or fail registration itself.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Poll loop`}),` (unless `,(0,n.jsx)(t.code,{children:`--disable-poll-loop`}),`) — starts against the same
`,(0,n.jsx)(t.code,{children:`SidecarGateway`}),` instance, so it always dispatches to whichever workers are
currently registered.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`gRPC/Connect server`}),` — binds `,(0,n.jsx)(t.code,{children:`--bind`}),` and starts serving `,(0,n.jsx)(t.code,{children:`Invoke`}),` /
`,(0,n.jsx)(t.code,{children:`ListRegisteredActors`}),`.`]}),`
`]}),`
`,(0,n.jsxs)(t.h3,{id:`--ensure-queue-on-register-behavior`,children:[(0,n.jsx)(t.code,{children:`--ensure-queue-on-register`}),` behavior`]}),`
`,(0,n.jsxs)(t.p,{children:[`For every actor a worker registers, calls `,(0,n.jsx)(t.code,{children:`ensureAsyncOperationQueueForWorker`}),`
(`,(0,n.jsx)(t.code,{children:`fsm_core.ensure_async_operation_queue_for_worker_v2`}),` under the hood), which
ensures a PGMQ queue exists — idempotent, safe on every re-registration, not
just the first. `,(0,n.jsx)(t.code,{children:`asyncOperationType`}),` is always shortened to its first character;
when `,(0,n.jsx)(t.code,{children:`asyncOperationType`}),` is exactly `,(0,n.jsx)(t.code,{children:`"internalAsyncOperation"`}),`,
`,(0,n.jsx)(t.code,{children:`asyncOperationVersion`}),` is dropped entirely and `,(0,n.jsx)(t.code,{children:`asyncOperationLanguage`}),` is also
shortened to its first character:`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`asyncOperationType "internalAsyncOperation":  <parentFsmName>_<parentFsmVersion>_<asyncOperationType[0]>_<asyncOperationName>_<asyncOperationLanguage[0]>`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`otherwise:                         <parentFsmName>_<parentFsmVersion>_<asyncOperationType[0]>_<asyncOperationName>_<asyncOperationVersion>_<asyncOperationLanguage>`})})]})})}),`
`,(0,n.jsxs)(t.p,{children:[`Unlike the older `,(0,n.jsx)(t.code,{children:`sharedPromise_<asyncOperationName>_<asyncOperationVersion>`}),`
convention, this one is still unique per actor identity `,(0,n.jsx)(t.em,{children:`including language`}),` in
the `,(0,n.jsx)(t.code,{children:`"internalAsyncOperation"`}),` case — two workers of different languages never
share a queue, since no two of `,(0,n.jsx)(t.code,{children:`typescript`}),`/`,(0,n.jsx)(t.code,{children:`python`}),`/`,(0,n.jsx)(t.code,{children:`rust`}),`/`,(0,n.jsx)(t.code,{children:`go`}),` share a first
letter (`,(0,n.jsx)(t.code,{children:`t`}),`/`,(0,n.jsx)(t.code,{children:`p`}),`/`,(0,n.jsx)(t.code,{children:`r`}),`/`,(0,n.jsx)(t.code,{children:`g`}),`) today.`]}),`
`,(0,n.jsxs)(t.blockquote,{children:[`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`PGMQ enforces a hard 48-character queue name limit.`}),` The
`,(0,n.jsx)(t.code,{children:`"internalAsyncOperation"`}),` shortening is enough for typical identities —
verified: `,(0,n.jsx)(t.code,{children:`creditCheck_v01_i_checkReportsTable_t`}),` is 37 characters, well under
the limit, for a real long-name example that `,(0,n.jsx)(t.em,{children:`didn't`}),` fit before this change
(`,(0,n.jsx)(t.code,{children:`creditCheck_v01_i_checkReportsTable_v01_typescript`}),` was 50 characters). The
non-`,(0,n.jsx)(t.code,{children:`"internalAsyncOperation"`}),` path (`,(0,n.jsx)(t.code,{children:`sharedAsyncOperation`}),` etc.) still
carries the full `,(0,n.jsx)(t.code,{children:`asyncOperationVersion`}),` + `,(0,n.jsx)(t.code,{children:`asyncOperationLanguage`}),` and
remains more exposed to the limit — long `,(0,n.jsx)(t.code,{children:`parentFsmName`}),`/`,(0,n.jsx)(t.code,{children:`asyncOperationName`}),`
values can still exceed it either way. The queue-ensure call throws in that
case (logged as an error), but registration itself still succeeds; the actor
just won't have a queue.`]}),`
`]}),`
`,(0,n.jsx)(t.h3,{id:`poll-loop-behavior-when-enabled`,children:`Poll loop behavior (when enabled)`}),`
`,(0,n.jsxs)(t.p,{children:[`Every `,(0,n.jsx)(t.code,{children:`--poll-interval-ms`}),` (default 30s):`]}),`
`,(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsxs)(t.li,{children:[`Reads `,(0,n.jsx)(t.code,{children:`sidecar.listRegisteredActorIdentities()`}),` — if nothing is registered,
skips this tick entirely (no DB call).`]}),`
`,(0,n.jsxs)(t.li,{children:[`Calls `,(0,n.jsx)(t.code,{children:`claimPendingAsyncOperationEventsForWorkers(deps, workers)`}),`
(`,(0,n.jsx)(t.code,{children:`fsm_core.claim_pending_async_operation_events_for_workers_v2`}),` under the
hood) — for each registered worker identity, computes its queue name (same
rule as `,(0,n.jsx)(t.code,{children:`--ensure-queue-on-register`}),` above, via the shared
`,(0,n.jsx)(t.code,{children:`fsm_core.compute_async_operation_queue_name_v2`}),`), skips identities with no
existing queue, and reads up to one message (`,(0,n.jsx)(t.code,{children:`vt=30s`}),`) from each queue that
exists.`]}),`
`,(0,n.jsxs)(t.li,{children:[`For each claimed row: dispatches via `,(0,n.jsx)(t.code,{children:`sidecar.invoke()`}),`, then archives the
result via `,(0,n.jsx)(t.code,{children:`archiveEventFromFsmAsyncOperationTypeWorker()`}),` — fire-and-forget,
so one slow/failed dispatch never blocks another actor's dispatch or the next
poll tick.`]}),`
`]}),`
`,(0,n.jsx)(t.h4,{id:`pgmq-message-payload-shape`,children:`PGMQ message payload shape`}),`
`,(0,n.jsxs)(t.p,{children:[`The poll loop reads whatever `,(0,n.jsx)(t.code,{children:`pgmq.send()`}),` put in an internalAsyncOperation
actor's queue — same shape
`,(0,n.jsx)(t.code,{children:`fsm_core.send_event_to_async_operation_queue_with_event_logs_v2`}),` already
builds:`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`{`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "eventData"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: {`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`    "eventType"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"checkBureau"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`    "eventPayload"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: { `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`"ssn"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"123-45-6789"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`"applicantName"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"Jane Doe"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` },`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`    "actionType"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"invoke"`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  },`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "queueId"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"creditCheck_v01_i_checkBureau_t"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "queueFnName"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"checkBureau"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "queueType"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"internalAsyncOperation"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "queueVersion"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"v01"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "sendToParentQueueId"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"d88bbbf6-1083-4ec8-8e53-a8add4f69e72"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "sendToParentQueueType"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"fsm"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "sendToParentQueueIdEventName"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"xstate.done.actor.checkBureau"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "queueMsgId"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`1`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "queueMsgDelay"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`0`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`}`})})]})})}),`
`,(0,n.jsxs)(t.p,{children:[`Field mapping — only these fields feed the claimed row (identity fields
`,(0,n.jsx)(t.code,{children:`parentFsmName`}),`/`,(0,n.jsx)(t.code,{children:`parentFsmVersion`}),`/`,(0,n.jsx)(t.code,{children:`asyncOperationType`}),`/`,(0,n.jsx)(t.code,{children:`asyncOperationName`}),`/`,(0,n.jsx)(t.code,{children:`asyncOperationVersion`}),`/
`,(0,n.jsx)(t.code,{children:`asyncOperationLanguage`}),` come from the `,(0,n.jsx)(t.em,{children:`worker`}),` being iterated, not the
message):`]}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Message field`}),(0,n.jsx)(t.th,{children:`Claimed row field`}),(0,n.jsx)(t.th,{children:`Notes`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`eventData.eventPayload`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`input`})}),(0,n.jsx)(t.td,{children:`the actor's invoke input`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`eventData.actionType`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`eventActionType`})}),(0,n.jsx)(t.td,{})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`sendToParentQueueId`})}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`instanceId`}),` and `,(0,n.jsx)(t.code,{children:`sendToParentQueueId`})]}),(0,n.jsx)(t.td,{children:`the parent FSM instance UUID`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`sendToParentQueueIdEventName`})}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`eventName`}),` and `,(0,n.jsx)(t.code,{children:`sendToParentQueueIdEventName`})]}),(0,n.jsx)(t.td,{children:`raw value, not outcome-prefixed — see below`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`queueMsgDelay`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`eventDelay`})}),(0,n.jsxs)(t.td,{children:[`defaults to `,(0,n.jsx)(t.code,{children:`0`}),` if absent`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`(n/a)`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`msgId`})}),(0,n.jsxs)(t.td,{children:[`from the PGMQ message envelope itself (`,(0,n.jsx)(t.code,{children:`msg_id`}),`), not the payload`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`(n/a)`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`correlationId`})}),(0,n.jsxs)(t.td,{children:[`the message's own `,(0,n.jsx)(t.code,{children:`msg_id`}),`, stringified — the stored payload has no separate correlation id`]})]})]})]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.code,{children:`queueId`}),`/`,(0,n.jsx)(t.code,{children:`queueFnName`}),`/`,(0,n.jsx)(t.code,{children:`queueType`}),`/`,(0,n.jsx)(t.code,{children:`queueVersion`}),`/`,(0,n.jsx)(t.code,{children:`sendToParentQueueType`}),` are
not read by the claim function.`]}),`
`,(0,n.jsxs)(t.blockquote,{children:[`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Not computed:`}),` an outcome-dependent `,(0,n.jsx)(t.code,{children:`"xstate.done.actor."`}),` /
`,(0,n.jsx)(t.code,{children:`"xstate.error.actor."`}),` prefix on `,(0,n.jsx)(t.code,{children:`eventName`}),`. The claim function runs before
`,(0,n.jsx)(t.code,{children:`sidecar.invoke()`}),`, so it can't know the outcome yet — `,(0,n.jsx)(t.code,{children:`eventName`}),` in the
claimed row is always the raw `,(0,n.jsx)(t.code,{children:`sendToParentQueueIdEventName`}),` from the message.
Whether/how to outcome-prefix it before archiving is a `,(0,n.jsx)(t.code,{children:`dispatchAndArchive()`}),`
(TS-side) concern, not yet implemented.`]}),`
`]}),`
`,(0,n.jsxs)(t.p,{children:[`To enqueue a test message directly (bypasses
`,(0,n.jsx)(t.code,{children:`send_event_to_async_operation_queue_with_event_logs_v2`}),`'s FK requirement on a
real `,(0,n.jsx)(t.code,{children:`fsm_instance`}),` row — useful for testing the poll loop without standing up a
full FSM instance), once a queue exists (e.g. via `,(0,n.jsx)(t.code,{children:`--ensure-queue-on-register`}),`
or a direct call to `,(0,n.jsx)(t.code,{children:`ensure_async_operation_queue_for_worker_v2`}),`):`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`SELECT`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` pgmq`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`send`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'creditCheck_v01_i_checkBureau_t'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, jsonb_build_object(`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`    'eventData'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, jsonb_build_object(`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`        'eventType'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'checkBureau'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`        'eventPayload'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, jsonb_build_object(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'ssn'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'123-45-6789'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'applicantName'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'Jane Doe'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`),`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`        'actionType'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'invoke'`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    ),`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`    'sendToParentQueueId'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'d88bbbf6-1083-4ec8-8e53-a8add4f69e72'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`    'sendToParentQueueIdEventName'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'xstate.done.actor.checkBureau'`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`), `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`0`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`);`})]})]})})}),`
`,(0,n.jsx)(t.h4,{id:`sample-no-real-parent-api-sentinel`,children:`Sample: no real parent (API sentinel)`}),`
`,(0,n.jsxs)(t.p,{children:[`An internalAsyncOperation actor invoked with no real FSM instance waiting on the
result (e.g. triggered directly via the API) uses
`,(0,n.jsx)(t.code,{children:`fsm_core.api_system_queue_uuid()`}),` (`,(0,n.jsx)(t.code,{children:`00000000-0000-0000-0000-000000000001`}),`) as
`,(0,n.jsx)(t.code,{children:`sendToParentQueueId`}),` instead of a real `,(0,n.jsx)(t.code,{children:`fsm_instance`}),` id:`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`{`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "eventData"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: {`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`    "eventType"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"checkBureau"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`    "eventPayload"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: { `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`"ssn"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"123-45-6789"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`"applicantName"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"Jane Doe"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` },`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`    "actionType"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"invoke"`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  },`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "queueId"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"creditCheck_v01_i_checkBureau_t"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "queueFnName"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"checkBureau"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "queueType"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"internalAsyncOperation"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "queueVersion"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"v01"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "sendToParentQueueId"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"00000000-0000-0000-0000-000000000001"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "sendToParentQueueType"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"fsm"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "sendToParentQueueIdEventName"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"xstate.done.actor.checkBureau"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "queueMsgId"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`1`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "queueMsgDelay"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`0`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`}`})})]})})}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.code,{children:`archive_event_from_fsm_async_operation_type_worker_v2`}),` recognizes `,(0,n.jsx)(t.code,{children:`NULL`}),` and
both sentinel uuids — `,(0,n.jsx)(t.code,{children:`fsm_core.pg_system_queue_uuid()`}),` (`,(0,n.jsx)(t.code,{children:`...0000`}),`) and
`,(0,n.jsx)(t.code,{children:`fsm_core.api_system_queue_uuid()`}),` (`,(0,n.jsx)(t.code,{children:`...0001`}),`) — as "no real parent to notify"
and skips the parent-notify send, returning
`,(0,n.jsx)(t.code,{children:`send_to_parent_result: {"skipped": true, "reason": "no real parent to notify"}`}),`
instead of raising. Any other uuid is treated as a real parent FSM instance id
and the send is attempted as normal.`]}),`
`,(0,n.jsx)(t.p,{children:`To enqueue it directly for testing:`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`SELECT`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` pgmq`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`send`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'creditCheck_v01_i_checkBureau_t'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, jsonb_build_object(`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`    'eventData'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, jsonb_build_object(`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`        'eventType'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'checkBureau'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`        'eventPayload'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, jsonb_build_object(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'ssn'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'123-45-6789'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'applicantName'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'Jane Doe'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`),`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`        'actionType'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'invoke'`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    ),`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`    'sendToParentQueueId'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`fsm_core`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`api_system_queue_uuid`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`()::`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`text`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`    'sendToParentQueueIdEventName'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'xstate.done.actor.checkBureau'`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`), `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`0`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`);`})]})]})})}),`
`,(0,n.jsx)(t.h3,{id:`graceful-shutdown`,children:`Graceful shutdown`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Signal`}),(0,n.jsx)(t.th,{children:`Behaviour`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.strong,{children:`Ctrl+C once`}),` (SIGINT / SIGTERM)`]}),(0,n.jsx)(t.td,{children:`Stops accepting new gRPC connections, closes the sidecar and its Unix socket, closes the DB pool (if the poll loop was running)`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`Ctrl+C twice`})}),(0,n.jsxs)(t.td,{children:[`Force-exit (`,(0,n.jsx)(t.code,{children:`Deno.exit(0)`}),`)`]})]})]})]}),`
`,(0,n.jsx)(t.h3,{id:`environment-variables`,children:`Environment variables`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Variable`}),(0,n.jsx)(t.th,{children:`Description`})]})}),(0,n.jsx)(t.tbody,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`DATABASE_URL`})}),(0,n.jsxs)(t.td,{children:[`Fallback DB connection string for the poll loop (used when `,(0,n.jsx)(t.code,{children:`--db-url`}),` is not passed)`]})]})})]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`async-operation-worker-gateway-ctl--one-shot-debugtest-client`,children:`async-operation-worker-gateway-ctl — one-shot debug/test client`}),`
`,(0,n.jsxs)(t.p,{children:[`A thin debug/test client for the gateway's gRPC/Connect API — connects, calls
one RPC, prints the result, and exits. Does `,(0,n.jsx)(t.strong,{children:`not`}),` touch the sidecar socket or
Postgres directly; it only talks to a running `,(0,n.jsx)(t.code,{children:`async-operation-worker-gateway`}),`
process over its `,(0,n.jsx)(t.code,{children:`--bind`}),` target.`]}),`
`,(0,n.jsx)(t.h3,{id:`invocation-1`,children:`Invocation`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` run`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --allow-all`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` packages/fsm-core-async-op-worker/src/cli/async-operation-worker-gateway-ctl.ts`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` <`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`list`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`|`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`invoke`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`> [options]`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# From this package's own directory`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` task`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` gateway-ctl`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` <`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`list`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`|`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`invoke`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`> [options]`})]})]})})}),`
`,(0,n.jsx)(t.h3,{id:`commands`,children:`Commands`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Command`}),(0,n.jsx)(t.th,{children:`Description`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`list`})}),(0,n.jsxs)(t.td,{children:[`Calls `,(0,n.jsx)(t.code,{children:`ListRegisteredActors`}),` and prints the actor keys currently registered`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`invoke`})}),(0,n.jsxs)(t.td,{children:[`Calls `,(0,n.jsx)(t.code,{children:`Invoke`}),` for the given actor identity and prints the result`]})]})]})]}),`
`,(0,n.jsx)(t.h3,{id:`options-1`,children:`Options`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Flag`}),(0,n.jsx)(t.th,{children:`Required for`}),(0,n.jsx)(t.th,{children:`Default`}),(0,n.jsx)(t.th,{children:`Description`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--target <target>`})}),(0,n.jsx)(t.td,{children:`no`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`unix:/tmp/pgfsm-activity-gateway.sock`})}),(0,n.jsxs)(t.td,{children:[`gRPC target to connect to — must match the gateway's `,(0,n.jsx)(t.code,{children:`--bind`})]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--parent-fsm-name <name>`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`invoke`})}),(0,n.jsx)(t.td,{children:`—`}),(0,n.jsx)(t.td,{children:`Parent FSM name`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--parent-fsm-version <ver>`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`invoke`})}),(0,n.jsx)(t.td,{children:`—`}),(0,n.jsx)(t.td,{children:`Parent FSM version`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--async-operation-type <type>`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`invoke`})}),(0,n.jsx)(t.td,{children:`—`}),(0,n.jsxs)(t.td,{children:[`e.g. `,(0,n.jsx)(t.code,{children:`internalAsyncOperation`})]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--async-operation-name <name>`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`invoke`})}),(0,n.jsx)(t.td,{children:`—`}),(0,n.jsx)(t.td,{children:`Actor name`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--async-operation-version <ver>`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`invoke`})}),(0,n.jsx)(t.td,{children:`—`}),(0,n.jsx)(t.td,{children:`Actor version`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--async-operation-language <lang>`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`invoke`})}),(0,n.jsx)(t.td,{children:`—`}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`typescript`}),` | `,(0,n.jsx)(t.code,{children:`python`}),` | `,(0,n.jsx)(t.code,{children:`rust`}),` | `,(0,n.jsx)(t.code,{children:`go`})]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--input <json>`})}),(0,n.jsx)(t.td,{children:`no`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`null`})}),(0,n.jsx)(t.td,{children:`JSON-encoded input payload`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--instance-id <id>`})}),(0,n.jsx)(t.td,{children:`no`}),(0,n.jsx)(t.td,{children:`random UUID`}),(0,n.jsx)(t.td,{children:`Correlates the invocation to an FSM instance`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--correlation-id <id>`})}),(0,n.jsx)(t.td,{children:`no`}),(0,n.jsx)(t.td,{children:`random UUID`}),(0,n.jsx)(t.td,{children:`Free-form correlation id`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--timeout-ms <ms>`})}),(0,n.jsx)(t.td,{children:`no`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`5000`})}),(0,n.jsx)(t.td,{children:`Client-side timeout for this one call`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`--help`})}),(0,n.jsx)(t.td,{children:`—`}),(0,n.jsx)(t.td,{children:`—`}),(0,n.jsx)(t.td,{children:`Print help and exit`})]})]})]}),`
`,(0,n.jsxs)(t.p,{children:[`Identity flags match `,(0,n.jsx)(t.code,{children:`sidecar/protocol.ts`}),`'s `,(0,n.jsx)(t.code,{children:`actorKey()`}),` shape — the exact six
fields `,(0,n.jsx)(t.code,{children:`list`}),`'s output concatenates with `,(0,n.jsx)(t.code,{children:`@`}),`.`]}),`
`,(0,n.jsx)(t.h3,{id:`examples-1`,children:`Examples`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# List everything currently registered`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` task`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` gateway-ctl`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` list`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Invoke a specific actor`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` task`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` gateway-ctl`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` invoke`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --parent-fsm-name`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` creditCheck`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --parent-fsm-version`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` v01`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --async-operation-type`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` internalAsyncOperation`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --async-operation-name`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` checkBureau`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --async-operation-version`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` v01`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --async-operation-language`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` typescript`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --input`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` '{"ssn":"123"}'`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Against a non-default gateway target`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` task`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` gateway-ctl`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` list`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --target`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` unix:/tmp/my-gateway.sock`})]})]})})}),`
`,(0,n.jsxs)(t.p,{children:[`For `,(0,n.jsx)(t.code,{children:`invoke`}),` to actually return a result (not an error), a worker-sdk process
for that exact actor identity must currently be registered with the gateway —
check with `,(0,n.jsx)(t.code,{children:`list`}),` first if unsure. Each command runs once and the process exits
(`,(0,n.jsx)(t.code,{children:`0`}),` on success, `,(0,n.jsx)(t.code,{children:`1`}),` on error).`]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsxs)(t.h2,{id:`denojson-tasks`,children:[(0,n.jsx)(t.code,{children:`deno.json`}),` tasks`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`{`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  "tasks"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: {`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`    "gateway"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"deno run --allow-all src/cli/async-operation-worker-gateway.ts"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`    "gateway-ctl"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"deno run --allow-all src/cli/async-operation-worker-gateway-ctl.ts"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`    "check"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"deno check src/index.ts"`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  }`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`}`})})]})})}),`
`,(0,n.jsxs)(t.p,{children:[`Run from `,(0,n.jsx)(t.code,{children:`packages/fsm-core-async-op-worker/`}),`, each task takes the CLI's own
flags after the task name, e.g. `,(0,n.jsx)(t.code,{children:`deno task gateway --disable-poll-loop`}),`.
Equivalent direct invocations from the repo root:`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` run`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --allow-all`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` packages/fsm-core-async-op-worker/src/cli/async-operation-worker-gateway.ts`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` [options]`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` run`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --allow-all`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` packages/fsm-core-async-op-worker/src/cli/async-operation-worker-gateway-ctl.ts`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` <`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`list`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`|`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`invoke`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`> [options]`})]})]})})}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`exit-codes`,children:`Exit codes`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Code`}),(0,n.jsx)(t.th,{children:`Meaning`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`0`})}),(0,n.jsx)(t.td,{children:`Command completed (or long-running gateway process exited) successfully`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`1`})}),(0,n.jsxs)(t.td,{children:[`Invalid/missing required arguments, poll loop enabled with no DB URL, failed to bind a socket, or a `,(0,n.jsx)(t.code,{children:`gateway-ctl`}),` RPC call failed`]})]})]})]})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};