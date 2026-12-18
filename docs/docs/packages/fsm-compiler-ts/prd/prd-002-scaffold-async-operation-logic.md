# PRD-002 — Scaffold async operation logic (actors / `invoke` objects) (/docs/packages/fsm-compiler-ts/prd/prd-002-scaffold-async-operation-logic)



**Package:** `@pgfsm/compiler` (`packages/fsm-compiler-ts`) &#x2A;*Status:**
Partially implemented — see [Gaps](#gaps) and [TODO.md](/docs/packages/fsm-compiler-ts/todo/todo).
&#x2A;*Related:**
[PRD-001 — Design your FSM JSON schema](/docs/packages/fsm-compiler-ts/prd/prd-001-design-fsm-json-schema).

## Summary [#summary]

Once an `fsm.json` exists, the compiler scaffolds **base (stub) code** for the
machine's **async operation logic** — the actors named by each state's `invoke`
objects. This is part of §2 ("Scaffold FSM operation") of the root
[`DEVELOPER.md`](/docs/guides/developer-guide), the same section that covers sync
operation-logic scaffolding (PRD-003). The developer fills in the generated
stubs; the `asyncOperationWorkerlet` / promise worker later executes them.

## Background [#background]

An **actor** is a long-running async operation invoked when a state is entered
(`invoke.src`). Unlike sync operation logic (actions/guards/delays, PRD-003),
each actor runs in its own queue and process and reports back with
`xstate.done.actor.<id>` / `xstate.error.actor.<id>`.

Actors are split conceptually into:

* **Internal actors** — implemented and run inside this project.
* **External actors** — implemented and run by another service/fleet.

Stubs are written into `<lang>/actors/` — the language is chosen per actor from
its invoke object's `asyncOperationLanguage` (`typescript`, `python`, `rust`,
`go`).

## Goals [#goals]

* Generate one file per invoke object at `<lang>/actors/<src>/<src>.<ext>`.
* Emit stubs whose signature matches how the worker actually invokes an actor.
* Route each actor to its `asyncOperationLanguage` folder
  (`typescript`/`python`/`rust`/`go`).

## Non-goals [#non-goals]

* Implementing actor bodies (developer's job).
* Sync operation logic — actions/guards/delays (covered by PRD-003).
* Validating/loading the filled-in stubs (covered by
  [PRD-004](/docs/packages/fsm-compiler-ts/prd/prd-004-validate-async-operation-logic)).
* Running actors — the `asyncOperationWorkerlet` / promise worker stage.

## Requirements [#requirements]

### R1 — Generate actor stubs from `fsm.json` [#r1--generate-actor-stubs-from-fsmjson]

```bash
deno run --allow-all packages/fsm-compiler-ts/src/cli/index.ts \
  -c generate-async-logic \
  -f apps/fsm-core-example/fsm
```

* Walks every versioned folder, reads `fsm.json`, extracts actor references via
  `extractFsmPluginRefs`, and writes **one file per invoke** at
  `<lang>/actors/<src>/<src>.<ext>` (a subfolder named after the actor `src`, in
  the actor's `asyncOperationLanguage` folder). Each file exports one function
  named after the actor `src`.
* Deduplicates by language + sanitized `src` (`${lang}/${src}`) — actors
  differing in `src` get their own files. Note: this means two invokes that
  share a `src` but differ in `asyncOperationType`/`asyncOperationVersion`
  currently collapse into the same file (see [TODO.md](/docs/packages/fsm-compiler-ts/todo/todo), PRD-002
  dedup-key gap).

**Status:** ✅ Implemented — `generateAsyncOperationLogicFromFolders`
(`src/generate-async-operation-logic.ts`) using shared templates in
`src/operation-logic-scaffold.ts`, wired to the `generate-async-logic` command.

### R2 — Correct actor stub signature [#r2--correct-actor-stub-signature]

The worker invokes an actor as a single-argument async function:

```ts
// how the worker calls it (fsmasyncoperationworker-helper.ts)
const result = await actorFn(eventPayload); // (input) => Promise<output>
```

So a generated actor stub should be:

```ts
export function checkBureau(
  input: {/* payload */},
): Promise<unknown> {
  // TODO: implement actor logic
  return Promise.resolve(/* ... */);
}
```

**Status:** ❌ Not implemented — the generator emits
`export function <src>(context: any, event: any) { /* TODO */ }` (returns void),
which does **not** match the `(input) => Promise` calling convention. See
[Gaps](#gaps) #1.

### R3 — Internal vs external actors [#r3--internal-vs-external-actors]

Each `invoke` object should be scaffolded according to whether its actor is
internal (stub generated here) or external (owned by another fleet — reference
only, not a local stub).

**Status:** ❌ Not implemented — `extractFsmPluginRefs` now collects
`{ src, asyncOperationType?, asyncOperationVersion?, asyncOperationLanguage? }`
but carries no ownership signal, so the generator emits a local stub for every
`src` regardless of ownership. See [Gaps](#gaps) #2.

### R4 — Language-keyed scaffolding [#r4--language-keyed-scaffolding]

Each `invoke` object's `asyncOperationLanguage`
(`typescript | python | rust | go`) selects the target folder so a single
machine can spread actors across runtimes.

**Status:** ✅ Implemented — `generate-async-logic` writes one file per invoke
into the actor's `asyncOperationLanguage` folder (`typescript`, `python`,
`rust`, `go`). Actors with an unsupported `asyncOperationLanguage` are skipped
with a warning.

## Gaps [#gaps]

Tracked in [TODO.md](/docs/packages/fsm-compiler-ts/todo/todo):

1. **Actor stub signature mismatch** — generator emits `(context, event)`
   returning void; actors are invoked as `actorFn(input): Promise<output>` (per
   `processFSMAsyncOperationQueueMessage`). Emit an async single-`input` stub
   returning `Promise`.
2. **No internal/external actor distinction** — actor refs now carry
   `asyncOperationLanguage` but no ownership signal, so external actors still
   get local stubs they should not. Carry an ownership signal on the invoke
   object and skip local stub generation for external actors.
3. ✅ &#x2A;*Language-keyed scaffolding (resolved)** — `generate-async-logic` writes
   one file per invoke, routed by `asyncOperationLanguage`
   (`typescript`/`python`/`rust`/`go`).
4. **Regeneration overwrites implementations** — `writeActorFile`
   (`src/operation-logic-scaffold.ts`) writes each actor file with
   `Deno.writeTextFile`, truncating any hand-written body. Make generation
   idempotent: skip files that already exist (or merge) rather than overwriting.

## Acceptance criteria [#acceptance-criteria]

* `generate-async-logic` produces one actor stub per unique `invoke.src`. ✅
* Generated actor stubs are async, take a single `input`, and return a `Promise`
  — matching the worker's calling convention. ❌ pending gap 1.
* External actors are not given local stubs. ❌ pending gap 2.
* The target language(s) are chosen from each invoke object's
  `asyncOperationLanguage`. ✅
* Re-running `generate-async-logic` does not clobber implemented actor bodies.
  ❌ pending gap 4.
