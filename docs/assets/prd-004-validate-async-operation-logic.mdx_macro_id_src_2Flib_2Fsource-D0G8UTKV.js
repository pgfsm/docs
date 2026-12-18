import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`PRD-004 — Validate async operation logic`,description:`Product requirements for validating that implemented async operation logic matches its fsm.json declarations.`},i=`

**Package:** \`@pgfsm/compiler\` (\`packages/fsm-compiler-ts\`) &#x2A;*Status:**
Implemented — see [Gaps](#gaps) and [TODO.md](/docs/packages/fsm-compiler-ts/todo/todo). &#x2A;*Related:**
[PRD-002 — Scaffold async operation logic](/docs/packages/fsm-compiler-ts/prd/prd-002-scaffold-async-operation-logic),
[PRD-005 — Validate sync operation logic](/docs/packages/fsm-compiler-ts/prd/prd-005-validate-sync-operation-logic).

## Summary [#summary]

Once the actor stubs scaffolded in PRD-002 are filled in, this stage
**validates** that each async operation-logic module actually exports its named
function. This is part of §3 ("Validate operation logic") of the root
[\`DEVELOPER.md\`](/docs/guides/developer-guide).

## Background [#background]

**Async operation logic** is the set of actors named by each state's \`invoke\`
objects (\`invoke.src\`). Each actor is authored in the language declared by its
\`asyncOperationLanguage\` and lives in \`<lang>/actors/<src>/\`;
\`sharedAsyncOperation\` modules are the reusable dependency modules those actors
build on.

This stage confirms each filled-in actor / async module exports the named
function with the expected shape, per its \`asyncOperationLanguage\`.

| Concern  | Function                              | Module                                     |
| -------- | ------------------------------------- | ------------------------------------------ |
| Validate | \`validateAsyncOperationFromFoldersV2\` | \`src/validate-async-operation-logic-v2.ts\` |

## Goals [#goals]

* Validate that every async operation-logic module exports its named function,
  routed by \`asyncOperationLanguage\` (\`typescript\`/\`python\`/\`rust\`/\`go\`).
* Fail loudly when any async module is missing or does not export its function.

## Non-goals [#non-goals]

* Scaffolding the actor stubs (PRD-002).
* Sync operation logic — actions/guards/delays (PRD-005).
* Running actors — the \`asyncOperationWorkerlet\` / promise worker stage.

## Requirements [#requirements]

### R1 — Validate async modules per \`asyncOperationLanguage\` [#r1--validate-async-modules-per-asyncoperationlanguage]

\`\`\`bash
deno run --allow-all packages/fsm-compiler-ts/src/cli/index.ts \\
  -c validate-async-operation \\
  -f apps/fsm-core-example/fsm \\
  -w sharedAsyncOperation \\
  --skip-dirs carVitals,creditCheck,taskMachineConfig
\`\`\`

\`validateAsyncOperationFromFoldersV2\` walks each requested language's \`actors/\`
directory (extracted via \`extractFsmPluginRefs\`) and for each actor calls the
appropriate language runtime to verify the named function is defined in the
actor file:

| Language     | Checker script             | Runtime invoked                                          |
| ------------ | -------------------------- | -------------------------------------------------------- |
| \`typescript\` | \`src/checkers/check_fn.ts\` | \`deno run --allow-all check_fn.ts <file> <fn>\`           |
| \`python\`     | \`src/checkers/check_fn.py\` | \`python3 check_fn.py <file> <fn>\`                        |
| \`go\`         | \`src/checkers/check_fn.go\` | compiled once with \`go build\`, binary cached per process |
| \`rust\`       | \`src/checkers/check_fn.rs\` | compiled once with \`rustc\`, binary cached per process    |

Each checker script exits 0 if the function is found, 1 if not, 2 on bad
arguments or parse/import error. For Rust and Go, the binary is compiled on
first use and reused for subsequent actors in the same process.

Actors with an unsupported \`asyncOperationLanguage\` are skipped with a warning.

**Status:** ✅ Implemented — \`validateAsyncOperationFromFoldersV2\`
(\`src/validate-async-operation-logic-v2.ts\`), wired to the
\`validate-async-operation\` command. This validates each invoke's actor per its
own \`asyncOperationLanguage\` folder directly — it is not scoped to
\`sharedAsyncOperation\` dependency modules only.

### R1a — Language filter (\`--lang\`) [#r1a--language-filter---lang]

\`\`\`bash
# Validate TypeScript actors only
deno run --allow-all packages/fsm-compiler-ts/src/cli/index.ts \\
  -c validate-async-operation \\
  -f apps/fsm-core-example/fsm \\
  -w sharedAsyncOperation \\
  --skip-dirs carVitals,creditCheck,taskMachineConfig \\
  --lang typescript

# Multiple languages
deno run --allow-all packages/fsm-compiler-ts/src/cli/index.ts \\
  -c validate-async-operation \\
  -f apps/fsm-core-example/fsm \\
  -w sharedAsyncOperation \\
  --skip-dirs carVitals,creditCheck,taskMachineConfig \\
  --lang typescript,python
\`\`\`

The \`--lang\` flag (comma-separated) restricts which \`asyncOperationLanguage\`
actors are validated. Omit \`--lang\` to validate all languages present.

**Status:** ✅ Implemented — \`runtimeLanguages: OperationLang[] = []\` parameter
on \`validateAsyncOperationFromFoldersV2\`; wired to the \`--lang\` CLI flag.

### R2 — Shape (arity) validation [#r2--shape-arity-validation]

Validation confirms each name is a \`function\` via \`typeof\` but does **not**
check its arity or signature, so an actor whose stub signature does not match
the worker's \`(input) => Promise<output>\` calling convention (PRD-002, gap 1)
still passes. See [Gap 1](#gaps).

## Gaps [#gaps]

Tracked in [TODO.md](/docs/packages/fsm-compiler-ts/todo/todo):

1. **\`typeof\`-only validation** — no arity/signature check, so actor stubs with
   the wrong signature (PRD-002, gap 1) still validate. Validate the
   \`(input) => Promise\` shape, not just that the export is a function.

## Acceptance criteria [#acceptance-criteria]

* \`validate-async-operation\` reports, per actor, whether its
  \`asyncOperationLanguage\` module exports the named function. ✅
* Each language's runtime is called to confirm function presence — not just file
  existence. ✅ (\`deno run\` / \`python3\` / \`go build\` → binary / \`rustc\` →
  binary)
* \`--lang\` restricts which languages are validated; omitting it validates all.
  ✅
* Each invoke's actor is validated per its own \`asyncOperationLanguage\`, not
  just \`sharedAsyncOperation\` dependency modules. ✅
* Stubs whose signature does not match the worker's calling convention are
  reported as failures. ❌ pending gap 1.
`,a={contents:[{heading:void 0,content:"**Package:** `@pgfsm/compiler` (`packages/fsm-compiler-ts`) &#x2A;*Status:**\nImplemented — see Gaps and TODO.md. &#x2A;*Related:**\nPRD-002 — Scaffold async operation logic,\nPRD-005 — Validate sync operation logic."},{heading:`summary`,content:`Once the actor stubs scaffolded in PRD-002 are filled in, this stage
**validates** that each async operation-logic module actually exports its named
function. This is part of §3 ("Validate operation logic") of the root
\`DEVELOPER.md\`.`},{heading:`background`,content:"**Async operation logic** is the set of actors named by each state's `invoke`\nobjects (`invoke.src`). Each actor is authored in the language declared by its\n`asyncOperationLanguage` and lives in `<lang>/actors/<src>/`;\n`sharedAsyncOperation` modules are the reusable dependency modules those actors\nbuild on."},{heading:`background`,content:"This stage confirms each filled-in actor / async module exports the named\nfunction with the expected shape, per its `asyncOperationLanguage`."},{heading:`background`,content:`Concern`},{heading:`background`,content:`Function`},{heading:`background`,content:`Module`},{heading:`background`,content:`Validate`},{heading:`background`,content:"`validateAsyncOperationFromFoldersV2`"},{heading:`background`,content:"`src/validate-async-operation-logic-v2.ts`"},{heading:`goals`,content:"Validate that every async operation-logic module exports its named function,\nrouted by `asyncOperationLanguage` (`typescript`/`python`/`rust`/`go`)."},{heading:`goals`,content:`Fail loudly when any async module is missing or does not export its function.`},{heading:`non-goals`,content:`Scaffolding the actor stubs (PRD-002).`},{heading:`non-goals`,content:`Sync operation logic — actions/guards/delays (PRD-005).`},{heading:`non-goals`,content:"Running actors — the `asyncOperationWorkerlet` / promise worker stage."},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"`validateAsyncOperationFromFoldersV2` walks each requested language's `actors/`\ndirectory (extracted via `extractFsmPluginRefs`) and for each actor calls the\nappropriate language runtime to verify the named function is defined in the\nactor file:"},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:`Language`},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:`Checker script`},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:`Runtime invoked`},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"`typescript`"},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"`src/checkers/check_fn.ts`"},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"`deno run --allow-all check_fn.ts <file> <fn>`"},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"`python`"},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"`src/checkers/check_fn.py`"},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"`python3 check_fn.py <file> <fn>`"},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"`go`"},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"`src/checkers/check_fn.go`"},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"compiled once with `go build`, binary cached per process"},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"`rust`"},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"`src/checkers/check_fn.rs`"},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"compiled once with `rustc`, binary cached per process"},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:`Each checker script exits 0 if the function is found, 1 if not, 2 on bad
arguments or parse/import error. For Rust and Go, the binary is compiled on
first use and reused for subsequent actors in the same process.`},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"Actors with an unsupported `asyncOperationLanguage` are skipped with a warning."},{heading:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"**Status:** ✅ Implemented — `validateAsyncOperationFromFoldersV2`\n(`src/validate-async-operation-logic-v2.ts`), wired to the\n`validate-async-operation` command. This validates each invoke's actor per its\nown `asyncOperationLanguage` folder directly — it is not scoped to\n`sharedAsyncOperation` dependency modules only."},{heading:`r1a--language-filter---lang`,content:"The `--lang` flag (comma-separated) restricts which `asyncOperationLanguage`\nactors are validated. Omit `--lang` to validate all languages present."},{heading:`r1a--language-filter---lang`,content:"**Status:** ✅ Implemented — `runtimeLanguages: OperationLang[] = []` parameter\non `validateAsyncOperationFromFoldersV2`; wired to the `--lang` CLI flag."},{heading:`r2--shape-arity-validation`,content:"Validation confirms each name is a `function` via `typeof` but does **not**\ncheck its arity or signature, so an actor whose stub signature does not match\nthe worker's `(input) => Promise<output>` calling convention (PRD-002, gap 1)\nstill passes. See Gap 1."},{heading:`gaps`,content:`Tracked in TODO.md:`},{heading:`gaps`,content:"**`typeof`-only validation** — no arity/signature check, so actor stubs with\nthe wrong signature (PRD-002, gap 1) still validate. Validate the\n`(input) => Promise` shape, not just that the export is a function."},{heading:`acceptance-criteria`,content:"`validate-async-operation` reports, per actor, whether its\n`asyncOperationLanguage` module exports the named function. ✅"},{heading:`acceptance-criteria`,content:"Each language's runtime is called to confirm function presence — not just file\nexistence. ✅ (`deno run` / `python3` / `go build` → binary / `rustc` →\nbinary)"},{heading:`acceptance-criteria`,content:"`--lang` restricts which languages are validated; omitting it validates all.\n✅"},{heading:`acceptance-criteria`,content:"Each invoke's actor is validated per its own `asyncOperationLanguage`, not\njust `sharedAsyncOperation` dependency modules. ✅"},{heading:`acceptance-criteria`,content:`Stubs whose signature does not match the worker's calling convention are
reported as failures. ❌ pending gap 1.`}],headings:[{id:`summary`,content:`Summary`},{id:`background`,content:`Background`},{id:`goals`,content:`Goals`},{id:`non-goals`,content:`Non-goals`},{id:`requirements`,content:`Requirements`},{id:`r1--validate-async-modules-per-asyncoperationlanguage`,content:"R1 — Validate async modules per `asyncOperationLanguage`"},{id:`r1a--language-filter---lang`,content:"R1a — Language filter (`--lang`)"},{id:`r2--shape-arity-validation`,content:`R2 — Shape (arity) validation`},{id:`gaps`,content:`Gaps`},{id:`acceptance-criteria`,content:`Acceptance criteria`}]},o=[{depth:2,url:`#summary`,title:(0,n.jsx)(n.Fragment,{children:`Summary`})},{depth:2,url:`#background`,title:(0,n.jsx)(n.Fragment,{children:`Background`})},{depth:2,url:`#goals`,title:(0,n.jsx)(n.Fragment,{children:`Goals`})},{depth:2,url:`#non-goals`,title:(0,n.jsx)(n.Fragment,{children:`Non-goals`})},{depth:2,url:`#requirements`,title:(0,n.jsx)(n.Fragment,{children:`Requirements`})},{depth:3,url:`#r1--validate-async-modules-per-asyncoperationlanguage`,title:(0,n.jsxs)(n.Fragment,{children:[`R1 — Validate async modules per `,(0,n.jsx)(`code`,{children:`asyncOperationLanguage`})]})},{depth:3,url:`#r1a--language-filter---lang`,title:(0,n.jsxs)(n.Fragment,{children:[`R1a — Language filter (`,(0,n.jsx)(`code`,{children:`--lang`}),`)`]})},{depth:3,url:`#r2--shape-arity-validation`,title:(0,n.jsx)(n.Fragment,{children:`R2 — Shape (arity) validation`})},{depth:2,url:`#gaps`,title:(0,n.jsx)(n.Fragment,{children:`Gaps`})},{depth:2,url:`#acceptance-criteria`,title:(0,n.jsx)(n.Fragment,{children:`Acceptance criteria`})}];function s(e){let t={a:`a`,code:`code`,h2:`h2`,h3:`h3`,li:`li`,ol:`ol`,p:`p`,pre:`pre`,span:`span`,strong:`strong`,table:`table`,tbody:`tbody`,td:`td`,th:`th`,thead:`thead`,tr:`tr`,ul:`ul`,...e.components};return(0,n.jsxs)(n.Fragment,{children:[(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Package:`}),` `,(0,n.jsx)(t.code,{children:`@pgfsm/compiler`}),` (`,(0,n.jsx)(t.code,{children:`packages/fsm-compiler-ts`}),`) `,(0,n.jsx)(t.strong,{children:`Status:`}),`
Implemented — see `,(0,n.jsx)(t.a,{href:`#gaps`,children:`Gaps`}),` and `,(0,n.jsx)(t.a,{href:`/docs/packages/fsm-compiler-ts/todo/todo`,children:`TODO.md`}),`. `,(0,n.jsx)(t.strong,{children:`Related:`}),`
`,(0,n.jsx)(t.a,{href:`/docs/packages/fsm-compiler-ts/prd/prd-002-scaffold-async-operation-logic`,children:`PRD-002 — Scaffold async operation logic`}),`,
`,(0,n.jsx)(t.a,{href:`/docs/packages/fsm-compiler-ts/prd/prd-005-validate-sync-operation-logic`,children:`PRD-005 — Validate sync operation logic`}),`.`]}),`
`,(0,n.jsx)(t.h2,{id:`summary`,children:`Summary`}),`
`,(0,n.jsxs)(t.p,{children:[`Once the actor stubs scaffolded in PRD-002 are filled in, this stage
`,(0,n.jsx)(t.strong,{children:`validates`}),` that each async operation-logic module actually exports its named
function. This is part of §3 ("Validate operation logic") of the root
`,(0,n.jsx)(t.a,{href:`/docs/guides/developer-guide`,children:(0,n.jsx)(t.code,{children:`DEVELOPER.md`})}),`.`]}),`
`,(0,n.jsx)(t.h2,{id:`background`,children:`Background`}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Async operation logic`}),` is the set of actors named by each state's `,(0,n.jsx)(t.code,{children:`invoke`}),`
objects (`,(0,n.jsx)(t.code,{children:`invoke.src`}),`). Each actor is authored in the language declared by its
`,(0,n.jsx)(t.code,{children:`asyncOperationLanguage`}),` and lives in `,(0,n.jsx)(t.code,{children:`<lang>/actors/<src>/`}),`;
`,(0,n.jsx)(t.code,{children:`sharedAsyncOperation`}),` modules are the reusable dependency modules those actors
build on.`]}),`
`,(0,n.jsxs)(t.p,{children:[`This stage confirms each filled-in actor / async module exports the named
function with the expected shape, per its `,(0,n.jsx)(t.code,{children:`asyncOperationLanguage`}),`.`]}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Concern`}),(0,n.jsx)(t.th,{children:`Function`}),(0,n.jsx)(t.th,{children:`Module`})]})}),(0,n.jsx)(t.tbody,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Validate`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`validateAsyncOperationFromFoldersV2`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`src/validate-async-operation-logic-v2.ts`})})]})})]}),`
`,(0,n.jsx)(t.h2,{id:`goals`,children:`Goals`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`Validate that every async operation-logic module exports its named function,
routed by `,(0,n.jsx)(t.code,{children:`asyncOperationLanguage`}),` (`,(0,n.jsx)(t.code,{children:`typescript`}),`/`,(0,n.jsx)(t.code,{children:`python`}),`/`,(0,n.jsx)(t.code,{children:`rust`}),`/`,(0,n.jsx)(t.code,{children:`go`}),`).`]}),`
`,(0,n.jsx)(t.li,{children:`Fail loudly when any async module is missing or does not export its function.`}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`non-goals`,children:`Non-goals`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsx)(t.li,{children:`Scaffolding the actor stubs (PRD-002).`}),`
`,(0,n.jsx)(t.li,{children:`Sync operation logic — actions/guards/delays (PRD-005).`}),`
`,(0,n.jsxs)(t.li,{children:[`Running actors — the `,(0,n.jsx)(t.code,{children:`asyncOperationWorkerlet`}),` / promise worker stage.`]}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`requirements`,children:`Requirements`}),`
`,(0,n.jsxs)(t.h3,{id:`r1--validate-async-modules-per-asyncoperationlanguage`,children:[`R1 — Validate async modules per `,(0,n.jsx)(t.code,{children:`asyncOperationLanguage`})]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` run`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --allow-all`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` packages/fsm-compiler-ts/src/cli/index.ts`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  -c`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` validate-async-operation`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  -f`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` apps/fsm-core-example/fsm`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  -w`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` sharedAsyncOperation`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --skip-dirs`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` carVitals,creditCheck,taskMachineConfig`})]})]})})}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.code,{children:`validateAsyncOperationFromFoldersV2`}),` walks each requested language's `,(0,n.jsx)(t.code,{children:`actors/`}),`
directory (extracted via `,(0,n.jsx)(t.code,{children:`extractFsmPluginRefs`}),`) and for each actor calls the
appropriate language runtime to verify the named function is defined in the
actor file:`]}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Language`}),(0,n.jsx)(t.th,{children:`Checker script`}),(0,n.jsx)(t.th,{children:`Runtime invoked`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`typescript`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`src/checkers/check_fn.ts`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`deno run --allow-all check_fn.ts <file> <fn>`})})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`python`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`src/checkers/check_fn.py`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`python3 check_fn.py <file> <fn>`})})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`go`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`src/checkers/check_fn.go`})}),(0,n.jsxs)(t.td,{children:[`compiled once with `,(0,n.jsx)(t.code,{children:`go build`}),`, binary cached per process`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`rust`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`src/checkers/check_fn.rs`})}),(0,n.jsxs)(t.td,{children:[`compiled once with `,(0,n.jsx)(t.code,{children:`rustc`}),`, binary cached per process`]})]})]})]}),`
`,(0,n.jsx)(t.p,{children:`Each checker script exits 0 if the function is found, 1 if not, 2 on bad
arguments or parse/import error. For Rust and Go, the binary is compiled on
first use and reused for subsequent actors in the same process.`}),`
`,(0,n.jsxs)(t.p,{children:[`Actors with an unsupported `,(0,n.jsx)(t.code,{children:`asyncOperationLanguage`}),` are skipped with a warning.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Status:`}),` ✅ Implemented — `,(0,n.jsx)(t.code,{children:`validateAsyncOperationFromFoldersV2`}),`
(`,(0,n.jsx)(t.code,{children:`src/validate-async-operation-logic-v2.ts`}),`), wired to the
`,(0,n.jsx)(t.code,{children:`validate-async-operation`}),` command. This validates each invoke's actor per its
own `,(0,n.jsx)(t.code,{children:`asyncOperationLanguage`}),` folder directly — it is not scoped to
`,(0,n.jsx)(t.code,{children:`sharedAsyncOperation`}),` dependency modules only.`]}),`
`,(0,n.jsxs)(t.h3,{id:`r1a--language-filter---lang`,children:[`R1a — Language filter (`,(0,n.jsx)(t.code,{children:`--lang`}),`)`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Validate TypeScript actors only`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` run`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --allow-all`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` packages/fsm-compiler-ts/src/cli/index.ts`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  -c`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` validate-async-operation`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  -f`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` apps/fsm-core-example/fsm`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  -w`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` sharedAsyncOperation`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --skip-dirs`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` carVitals,creditCheck,taskMachineConfig`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --lang`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` typescript`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Multiple languages`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`deno`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` run`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --allow-all`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` packages/fsm-compiler-ts/src/cli/index.ts`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  -c`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` validate-async-operation`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  -f`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` apps/fsm-core-example/fsm`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  -w`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` sharedAsyncOperation`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --skip-dirs`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` carVitals,creditCheck,taskMachineConfig`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` \\`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`  --lang`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` typescript,python`})]})]})})}),`
`,(0,n.jsxs)(t.p,{children:[`The `,(0,n.jsx)(t.code,{children:`--lang`}),` flag (comma-separated) restricts which `,(0,n.jsx)(t.code,{children:`asyncOperationLanguage`}),`
actors are validated. Omit `,(0,n.jsx)(t.code,{children:`--lang`}),` to validate all languages present.`]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Status:`}),` ✅ Implemented — `,(0,n.jsx)(t.code,{children:`runtimeLanguages: OperationLang[] = []`}),` parameter
on `,(0,n.jsx)(t.code,{children:`validateAsyncOperationFromFoldersV2`}),`; wired to the `,(0,n.jsx)(t.code,{children:`--lang`}),` CLI flag.`]}),`
`,(0,n.jsx)(t.h3,{id:`r2--shape-arity-validation`,children:`R2 — Shape (arity) validation`}),`
`,(0,n.jsxs)(t.p,{children:[`Validation confirms each name is a `,(0,n.jsx)(t.code,{children:`function`}),` via `,(0,n.jsx)(t.code,{children:`typeof`}),` but does `,(0,n.jsx)(t.strong,{children:`not`}),`
check its arity or signature, so an actor whose stub signature does not match
the worker's `,(0,n.jsx)(t.code,{children:`(input) => Promise<output>`}),` calling convention (PRD-002, gap 1)
still passes. See `,(0,n.jsx)(t.a,{href:`#gaps`,children:`Gap 1`}),`.`]}),`
`,(0,n.jsx)(t.h2,{id:`gaps`,children:`Gaps`}),`
`,(0,n.jsxs)(t.p,{children:[`Tracked in `,(0,n.jsx)(t.a,{href:`/docs/packages/fsm-compiler-ts/todo/todo`,children:`TODO.md`}),`:`]}),`
`,(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsxs)(t.strong,{children:[(0,n.jsx)(t.code,{children:`typeof`}),`-only validation`]}),` — no arity/signature check, so actor stubs with
the wrong signature (PRD-002, gap 1) still validate. Validate the
`,(0,n.jsx)(t.code,{children:`(input) => Promise`}),` shape, not just that the export is a function.`]}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`acceptance-criteria`,children:`Acceptance criteria`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`validate-async-operation`}),` reports, per actor, whether its
`,(0,n.jsx)(t.code,{children:`asyncOperationLanguage`}),` module exports the named function. ✅`]}),`
`,(0,n.jsxs)(t.li,{children:[`Each language's runtime is called to confirm function presence — not just file
existence. ✅ (`,(0,n.jsx)(t.code,{children:`deno run`}),` / `,(0,n.jsx)(t.code,{children:`python3`}),` / `,(0,n.jsx)(t.code,{children:`go build`}),` → binary / `,(0,n.jsx)(t.code,{children:`rustc`}),` →
binary)`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`--lang`}),` restricts which languages are validated; omitting it validates all.
✅`]}),`
`,(0,n.jsxs)(t.li,{children:[`Each invoke's actor is validated per its own `,(0,n.jsx)(t.code,{children:`asyncOperationLanguage`}),`, not
just `,(0,n.jsx)(t.code,{children:`sharedAsyncOperation`}),` dependency modules. ✅`]}),`
`,(0,n.jsx)(t.li,{children:`Stubs whose signature does not match the worker's calling convention are
reported as failures. ❌ pending gap 1.`}),`
`]})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};