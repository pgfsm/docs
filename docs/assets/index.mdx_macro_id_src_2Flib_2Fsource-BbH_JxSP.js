import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`fsm-logging-ts — Shared Logging Foundation`,description:`The single owner of logging config for the repo, wrapping LogTape with one configurator and a shared category vocabulary.`},i=`

The single owner of logging config for the repo. A leaf package (depends only on
\`@logtape/*\`) that wraps [LogTape](https://logtape.org) with one configurator, a
shared category vocabulary, and a console sink that renders attached data in the
most readable shape (table / dir / log).

## What it does [#what-it-does]

* \`configureLogging(opts)\` — the one process-wide LogTape configurator
* \`CATEGORY\` — canonical namespaces (\`api\`, \`worker\`, \`db\`, \`compiler\`,
  \`fsmlet\`) so every package speaks the same category vocabulary
* \`LogLevel\` — LogTape's severities plus \`"silent"\` (routed to a noop sink)
* A console sink (\`getTableConsoleSink\`) that formats the message line with
  LogTape's built-in ANSI/text formatters, and renders values attached via
  \`table()\` / \`dir()\` / \`inspect()\` as \`console.table\` / \`console.dir\`
* Optional OpenTelemetry sink alongside the console (\`otel: true\`)

## The golden rule [#the-golden-rule]

**\`configureLogging()\` is called exactly once per process, at the entry point.**
Calling LogTape's \`configure()\` twice in one process throws.

* **Apps/CLIs configure** — each composition root (API \`deno.ts\`, each worker/
  compiler CLI, test files) resolves levels from its own validated env and calls
  \`configureLogging()\` once.
* **Libraries never configure** — they only \`getLogger([CATEGORY.x, ...])\` from
  \`@logtape/logtape\`. A library that is also a CLI (e.g. the compiler)
  configures only when it is the process root, never on import.
* **Env is read at the composition root**, not here — this package is
  env-agnostic and takes explicit levels (dependency injection).

## Configuring at an entry point [#configuring-at-an-entry-point]

\`\`\`typescript
import {
  CATEGORY,
  configureLogging,
  isTerminal,
  type LogLevel,
} from "@pgfsm/logging";

// Resolve levels from your OWN validated env, then configure once.
await configureLogging({
  levels: {
    [CATEGORY.api]: "info",
    [CATEGORY.worker]: "debug",
    [CATEGORY.db]: "warning",
    [CATEGORY.compiler]: "silent", // routed to a noop sink — nothing emitted
  },
  otel: true, // optional; OTLP endpoint read by the OTel SDK from env
});
\`\`\`

Only the categories you list are configured. To add a category's logs to a
process, add \`[CATEGORY.x]: level\` to that entry point's call — do **not** add a
second \`configure()\`. \`isTerminal\` is exported so a root can, e.g., force
\`"debug"\` on a TTY.

## Logging in a library [#logging-in-a-library]

Libraries import nothing from this package except \`CATEGORY\` — they use
LogTape's \`getLogger\` directly:

\`\`\`typescript
import { getLogger } from "@logtape/logtape";
import { CATEGORY } from "@pgfsm/logging";

const logger = getLogger([CATEGORY.compiler, "validate"]);

logger.info("Validated {count} folders", { count: 12 });
\`\`\`

## Rendering data: table / dir / inspect [#rendering-data-table--dir--inspect]

Attach a value with an opt-in helper as the second argument to a log call. Each
returns a LogTape *properties* object, so it merges with normal structured
fields. The sink renders the attached value beneath the message line **on a
TTY**; piped/non-TTY output emits it as a single greppable JSON line instead.

\`\`\`typescript
import { dir, inspect, table } from "@pgfsm/logging";

// force a table — flat object prints as key/value rows
logger.info(
  "Database config",
  table({ host: "localhost", port: 5432, ssl: true }),
);

// narrow the columns (2nd arg): array columns, or a flat-object key allow-list
logger.info("Results", table(rows, ["id", "name"]));

// force console.dir with full depth — best for nested objects
logger.info(
  "Incoming request",
  dir({ method: "POST", body: { name: "Alice" } }),
);

// let the sink decide from the value's shape (see table below)
logger.info("Users", inspect(users));
\`\`\`

Use \`table()\` when you want a specific mode or to narrow columns; otherwise you
can rely on the auto behavior below.

### Auto-render from a bare property (no helper) [#auto-render-from-a-bare-property-no-helper]

You don't have to wrap data in a helper at all. Any **extra** property — one
whose value is a non-primitive (array/object) and that is **not** interpolated
into the message template — is auto-rendered beneath the line with its key as a
label, using the same shape decision as \`inspect()\`:

\`\`\`typescript
logger.info("All folder validation results ({count}):", {
  count: allFolderResults.length,
  allFolderResults,
});
\`\`\`

\`\`\`text
All folder validation results (5):
allFolderResults
┌───────┬──────────┬────────────┐
│ (idx) │ fsmName  │ fsmVersion │
│  ...  │   ...    │    ...     │
└───────┴──────────┴────────────┘
\`\`\`

Rules that keep this from becoming noisy:

* **Interpolated properties are skipped.** \`count\` is referenced as \`{count}\` in
  the template, so it renders inline (\`(5)\`) and is not tabled. This means the
  common \`logger.error("failed: {error}", { error: err })\` pattern shows the
  error in the message line only — never double-rendered.
* **Scalars are skipped.** Only arrays/objects auto-render; a bare
  \`requestId:
  "abc"\` stays in the structured record (for OTel/files). Put
  scalars you want on-screen in the message template via \`{placeholder}\`.
* **TTY only.** Auto-render is for interactive terminals; piped output leaves
  extra properties in the record for structured sinks and doesn't echo them.

Reach for the explicit \`table()\` / \`dir()\` / \`inspect()\` helpers when you need
to force a mode, narrow columns, or render a value that *is* also interpolated.

### Decision table (\`inspect\` / auto mode) [#decision-table-inspect--auto-mode]

| Value                               | Rendered with                    |
| ----------------------------------- | -------------------------------- |
| Array (of objects or of primitives) | \`console.table\`                  |
| Flat object (all primitive values)  | \`console.table\` (key/value rows) |
| Nested object                       | \`console.dir({ depth: null })\`   |
| string / number / boolean           | \`console.log\`                    |

\`table()\` and \`dir()\` force their mode; \`inspect()\` applies the table above. On
a non-TTY, the attached value is emitted as one JSON line regardless of mode.

## Why a custom sink [#why-a-custom-sink]

LogTape's built-in \`getConsoleSink\` dispatches only to
\`console.log/info/warn/error\` (chosen by log level) — it can never call
\`console.table\` or \`console.dir\`. So the shape-based routing needs a custom
sink. Everything else reuses the library: the message line comes from LogTape's
built-in \`getAnsiColorFormatter\` (TTY) / \`getTextFormatter\` (non-TTY).

## Key files [#key-files]

| File                | Purpose                                                  |
| ------------------- | -------------------------------------------------------- |
| \`src/configure.ts\`  | \`configureLogging()\` — the one process-wide configurator |
| \`src/sink.ts\`       | Console sink: built-in formatter + table/dir/log routing |
| \`src/render.ts\`     | \`table()\` / \`dir()\` / \`inspect()\` payload builders       |
| \`src/categories.ts\` | \`CATEGORY\` namespace constants                           |
| \`src/types.ts\`      | \`LogLevel\` (LogTape severities + \`"silent"\`)             |
| \`src/index.ts\`      | Public barrel exports                                    |
`,a={contents:[{heading:void 0,content:`The single owner of logging config for the repo. A leaf package (depends only on
\`@logtape/*\`) that wraps LogTape with one configurator, a
shared category vocabulary, and a console sink that renders attached data in the
most readable shape (table / dir / log).`},{heading:`what-it-does`,content:"`configureLogging(opts)` — the one process-wide LogTape configurator"},{heading:`what-it-does`,content:"`CATEGORY` — canonical namespaces (`api`, `worker`, `db`, `compiler`,\n`fsmlet`) so every package speaks the same category vocabulary"},{heading:`what-it-does`,content:'`LogLevel` — LogTape\'s severities plus `"silent"` (routed to a noop sink)'},{heading:`what-it-does`,content:"A console sink (`getTableConsoleSink`) that formats the message line with\nLogTape's built-in ANSI/text formatters, and renders values attached via\n`table()` / `dir()` / `inspect()` as `console.table` / `console.dir`"},{heading:`what-it-does`,content:"Optional OpenTelemetry sink alongside the console (`otel: true`)"},{heading:`the-golden-rule`,content:"**`configureLogging()` is called exactly once per process, at the entry point.**\nCalling LogTape's `configure()` twice in one process throws."},{heading:`the-golden-rule`,content:"**Apps/CLIs configure** — each composition root (API `deno.ts`, each worker/\ncompiler CLI, test files) resolves levels from its own validated env and calls\n`configureLogging()` once."},{heading:`the-golden-rule`,content:"**Libraries never configure** — they only `getLogger([CATEGORY.x, ...])` from\n`@logtape/logtape`. A library that is also a CLI (e.g. the compiler)\nconfigures only when it is the process root, never on import."},{heading:`the-golden-rule`,content:`**Env is read at the composition root**, not here — this package is
env-agnostic and takes explicit levels (dependency injection).`},{heading:`configuring-at-an-entry-point`,content:"Only the categories you list are configured. To add a category's logs to a\nprocess, add `[CATEGORY.x]: level` to that entry point's call — do **not** add a\nsecond `configure()`. `isTerminal` is exported so a root can, e.g., force\n`\"debug\"` on a TTY."},{heading:`logging-in-a-library`,content:"Libraries import nothing from this package except `CATEGORY` — they use\nLogTape's `getLogger` directly:"},{heading:`rendering-data-table--dir--inspect`,content:`Attach a value with an opt-in helper as the second argument to a log call. Each
returns a LogTape *properties* object, so it merges with normal structured
fields. The sink renders the attached value beneath the message line **on a
TTY**; piped/non-TTY output emits it as a single greppable JSON line instead.`},{heading:`rendering-data-table--dir--inspect`,content:"Use `table()` when you want a specific mode or to narrow columns; otherwise you\ncan rely on the auto behavior below."},{heading:`auto-render-from-a-bare-property-no-helper`,content:`You don't have to wrap data in a helper at all. Any **extra** property — one
whose value is a non-primitive (array/object) and that is **not** interpolated
into the message template — is auto-rendered beneath the line with its key as a
label, using the same shape decision as \`inspect()\`:`},{heading:`auto-render-from-a-bare-property-no-helper`,content:`Rules that keep this from becoming noisy:`},{heading:`auto-render-from-a-bare-property-no-helper`,content:'**Interpolated properties are skipped.** `count` is referenced as `{count}` in\nthe template, so it renders inline (`(5)`) and is not tabled. This means the\ncommon `logger.error("failed: {error}", { error: err })` pattern shows the\nerror in the message line only — never double-rendered.'},{heading:`auto-render-from-a-bare-property-no-helper`,content:'**Scalars are skipped.** Only arrays/objects auto-render; a bare\n`requestId:\n"abc"` stays in the structured record (for OTel/files). Put\nscalars you want on-screen in the message template via `{placeholder}`.'},{heading:`auto-render-from-a-bare-property-no-helper`,content:`**TTY only.** Auto-render is for interactive terminals; piped output leaves
extra properties in the record for structured sinks and doesn't echo them.`},{heading:`auto-render-from-a-bare-property-no-helper`,content:"Reach for the explicit `table()` / `dir()` / `inspect()` helpers when you need\nto force a mode, narrow columns, or render a value that *is* also interpolated."},{heading:`decision-table-inspect--auto-mode`,content:`Value`},{heading:`decision-table-inspect--auto-mode`,content:`Rendered with`},{heading:`decision-table-inspect--auto-mode`,content:`Array (of objects or of primitives)`},{heading:`decision-table-inspect--auto-mode`,content:"`console.table`"},{heading:`decision-table-inspect--auto-mode`,content:`Flat object (all primitive values)`},{heading:`decision-table-inspect--auto-mode`,content:"`console.table` (key/value rows)"},{heading:`decision-table-inspect--auto-mode`,content:`Nested object`},{heading:`decision-table-inspect--auto-mode`,content:"`console.dir({ depth: null })`"},{heading:`decision-table-inspect--auto-mode`,content:`string / number / boolean`},{heading:`decision-table-inspect--auto-mode`,content:"`console.log`"},{heading:`decision-table-inspect--auto-mode`,content:"`table()` and `dir()` force their mode; `inspect()` applies the table above. On\na non-TTY, the attached value is emitted as one JSON line regardless of mode."},{heading:`why-a-custom-sink`,content:"LogTape's built-in `getConsoleSink` dispatches only to\n`console.log/info/warn/error` (chosen by log level) — it can never call\n`console.table` or `console.dir`. So the shape-based routing needs a custom\nsink. Everything else reuses the library: the message line comes from LogTape's\nbuilt-in `getAnsiColorFormatter` (TTY) / `getTextFormatter` (non-TTY)."},{heading:`key-files`,content:`File`},{heading:`key-files`,content:`Purpose`},{heading:`key-files`,content:"`src/configure.ts`"},{heading:`key-files`,content:"`configureLogging()` — the one process-wide configurator"},{heading:`key-files`,content:"`src/sink.ts`"},{heading:`key-files`,content:`Console sink: built-in formatter + table/dir/log routing`},{heading:`key-files`,content:"`src/render.ts`"},{heading:`key-files`,content:"`table()` / `dir()` / `inspect()` payload builders"},{heading:`key-files`,content:"`src/categories.ts`"},{heading:`key-files`,content:"`CATEGORY` namespace constants"},{heading:`key-files`,content:"`src/types.ts`"},{heading:`key-files`,content:'`LogLevel` (LogTape severities + `"silent"`)'},{heading:`key-files`,content:"`src/index.ts`"},{heading:`key-files`,content:`Public barrel exports`}],headings:[{id:`what-it-does`,content:`What it does`},{id:`the-golden-rule`,content:`The golden rule`},{id:`configuring-at-an-entry-point`,content:`Configuring at an entry point`},{id:`logging-in-a-library`,content:`Logging in a library`},{id:`rendering-data-table--dir--inspect`,content:`Rendering data: table / dir / inspect`},{id:`auto-render-from-a-bare-property-no-helper`,content:`Auto-render from a bare property (no helper)`},{id:`decision-table-inspect--auto-mode`,content:"Decision table (`inspect` / auto mode)"},{id:`why-a-custom-sink`,content:`Why a custom sink`},{id:`key-files`,content:`Key files`}]},o=[{depth:2,url:`#what-it-does`,title:(0,n.jsx)(n.Fragment,{children:`What it does`})},{depth:2,url:`#the-golden-rule`,title:(0,n.jsx)(n.Fragment,{children:`The golden rule`})},{depth:2,url:`#configuring-at-an-entry-point`,title:(0,n.jsx)(n.Fragment,{children:`Configuring at an entry point`})},{depth:2,url:`#logging-in-a-library`,title:(0,n.jsx)(n.Fragment,{children:`Logging in a library`})},{depth:2,url:`#rendering-data-table--dir--inspect`,title:(0,n.jsx)(n.Fragment,{children:`Rendering data: table / dir / inspect`})},{depth:3,url:`#auto-render-from-a-bare-property-no-helper`,title:(0,n.jsx)(n.Fragment,{children:`Auto-render from a bare property (no helper)`})},{depth:3,url:`#decision-table-inspect--auto-mode`,title:(0,n.jsxs)(n.Fragment,{children:[`Decision table (`,(0,n.jsx)(`code`,{children:`inspect`}),` / auto mode)`]})},{depth:2,url:`#why-a-custom-sink`,title:(0,n.jsx)(n.Fragment,{children:`Why a custom sink`})},{depth:2,url:`#key-files`,title:(0,n.jsx)(n.Fragment,{children:`Key files`})}];function s(e){let t={a:`a`,code:`code`,em:`em`,h2:`h2`,h3:`h3`,li:`li`,p:`p`,pre:`pre`,span:`span`,strong:`strong`,table:`table`,tbody:`tbody`,td:`td`,th:`th`,thead:`thead`,tr:`tr`,ul:`ul`,...e.components};return(0,n.jsxs)(n.Fragment,{children:[(0,n.jsxs)(t.p,{children:[`The single owner of logging config for the repo. A leaf package (depends only on
`,(0,n.jsx)(t.code,{children:`@logtape/*`}),`) that wraps `,(0,n.jsx)(t.a,{href:`https://logtape.org`,children:`LogTape`}),` with one configurator, a
shared category vocabulary, and a console sink that renders attached data in the
most readable shape (table / dir / log).`]}),`
`,(0,n.jsx)(t.h2,{id:`what-it-does`,children:`What it does`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`configureLogging(opts)`}),` — the one process-wide LogTape configurator`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`CATEGORY`}),` — canonical namespaces (`,(0,n.jsx)(t.code,{children:`api`}),`, `,(0,n.jsx)(t.code,{children:`worker`}),`, `,(0,n.jsx)(t.code,{children:`db`}),`, `,(0,n.jsx)(t.code,{children:`compiler`}),`,
`,(0,n.jsx)(t.code,{children:`fsmlet`}),`) so every package speaks the same category vocabulary`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`LogLevel`}),` — LogTape's severities plus `,(0,n.jsx)(t.code,{children:`"silent"`}),` (routed to a noop sink)`]}),`
`,(0,n.jsxs)(t.li,{children:[`A console sink (`,(0,n.jsx)(t.code,{children:`getTableConsoleSink`}),`) that formats the message line with
LogTape's built-in ANSI/text formatters, and renders values attached via
`,(0,n.jsx)(t.code,{children:`table()`}),` / `,(0,n.jsx)(t.code,{children:`dir()`}),` / `,(0,n.jsx)(t.code,{children:`inspect()`}),` as `,(0,n.jsx)(t.code,{children:`console.table`}),` / `,(0,n.jsx)(t.code,{children:`console.dir`})]}),`
`,(0,n.jsxs)(t.li,{children:[`Optional OpenTelemetry sink alongside the console (`,(0,n.jsx)(t.code,{children:`otel: true`}),`)`]}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`the-golden-rule`,children:`The golden rule`}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsxs)(t.strong,{children:[(0,n.jsx)(t.code,{children:`configureLogging()`}),` is called exactly once per process, at the entry point.`]}),`
Calling LogTape's `,(0,n.jsx)(t.code,{children:`configure()`}),` twice in one process throws.`]}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Apps/CLIs configure`}),` — each composition root (API `,(0,n.jsx)(t.code,{children:`deno.ts`}),`, each worker/
compiler CLI, test files) resolves levels from its own validated env and calls
`,(0,n.jsx)(t.code,{children:`configureLogging()`}),` once.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Libraries never configure`}),` — they only `,(0,n.jsx)(t.code,{children:`getLogger([CATEGORY.x, ...])`}),` from
`,(0,n.jsx)(t.code,{children:`@logtape/logtape`}),`. A library that is also a CLI (e.g. the compiler)
configures only when it is the process root, never on import.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Env is read at the composition root`}),`, not here — this package is
env-agnostic and takes explicit levels (dependency injection).`]}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`configuring-at-an-entry-point`,children:`Configuring at an entry point`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M1.125 0C.502 0 0 .502 0 1.125v21.75C0 23.498.502 24 1.125 24h21.75c.623 0 1.125-.502 1.125-1.125V1.125C24 .502 23.498 0 22.875 0zm17.363 9.75c.612 0 1.154.037 1.627.111a6.38 6.38 0 0 1 1.306.34v2.458a3.95 3.95 0 0 0-.643-.361 5.093 5.093 0 0 0-.717-.26 5.453 5.453 0 0 0-1.426-.2c-.3 0-.573.028-.819.086a2.1 2.1 0 0 0-.623.242c-.17.104-.3.229-.393.374a.888.888 0 0 0-.14.49c0 .196.053.373.156.529.104.156.252.304.443.444s.423.276.696.41c.273.135.582.274.926.416.47.197.892.407 1.266.628.374.222.695.473.963.753.268.279.472.598.614.957.142.359.214.776.214 1.253 0 .657-.125 1.21-.373 1.656a3.033 3.033 0 0 1-1.012 1.085 4.38 4.38 0 0 1-1.487.596c-.566.12-1.163.18-1.79.18a9.916 9.916 0 0 1-1.84-.164 5.544 5.544 0 0 1-1.512-.493v-2.63a5.033 5.033 0 0 0 3.237 1.2c.333 0 .624-.03.872-.09.249-.06.456-.144.623-.25.166-.108.29-.234.373-.38a1.023 1.023 0 0 0-.074-1.089 2.12 2.12 0 0 0-.537-.5 5.597 5.597 0 0 0-.807-.444 27.72 27.72 0 0 0-1.007-.436c-.918-.383-1.602-.852-2.053-1.405-.45-.553-.676-1.222-.676-2.005 0-.614.123-1.141.369-1.582.246-.441.58-.804 1.004-1.089a4.494 4.494 0 0 1 1.47-.629 7.536 7.536 0 0 1 1.77-.201zm-15.113.188h9.563v2.166H9.506v9.646H6.789v-9.646H3.375z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`import`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` {`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  CATEGORY,`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  configureLogging,`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  isTerminal,`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`  type`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` LogLevel,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`} `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`from`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` "@pgfsm/logging"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// Resolve levels from your OWN validated env, then configure once.`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`await`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:` configureLogging`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`({`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  levels: {`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    [`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`CATEGORY`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.api]: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"info"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    [`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`CATEGORY`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.worker]: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"debug"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    [`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`CATEGORY`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.db]: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"warning"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`    [`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`CATEGORY`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.compiler]: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"silent"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// routed to a noop sink — nothing emitted`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  },`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  otel: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`true`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// optional; OTLP endpoint read by the OTel SDK from env`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`});`})})]})})}),`
`,(0,n.jsxs)(t.p,{children:[`Only the categories you list are configured. To add a category's logs to a
process, add `,(0,n.jsx)(t.code,{children:`[CATEGORY.x]: level`}),` to that entry point's call — do `,(0,n.jsx)(t.strong,{children:`not`}),` add a
second `,(0,n.jsx)(t.code,{children:`configure()`}),`. `,(0,n.jsx)(t.code,{children:`isTerminal`}),` is exported so a root can, e.g., force
`,(0,n.jsx)(t.code,{children:`"debug"`}),` on a TTY.`]}),`
`,(0,n.jsx)(t.h2,{id:`logging-in-a-library`,children:`Logging in a library`}),`
`,(0,n.jsxs)(t.p,{children:[`Libraries import nothing from this package except `,(0,n.jsx)(t.code,{children:`CATEGORY`}),` — they use
LogTape's `,(0,n.jsx)(t.code,{children:`getLogger`}),` directly:`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M1.125 0C.502 0 0 .502 0 1.125v21.75C0 23.498.502 24 1.125 24h21.75c.623 0 1.125-.502 1.125-1.125V1.125C24 .502 23.498 0 22.875 0zm17.363 9.75c.612 0 1.154.037 1.627.111a6.38 6.38 0 0 1 1.306.34v2.458a3.95 3.95 0 0 0-.643-.361 5.093 5.093 0 0 0-.717-.26 5.453 5.453 0 0 0-1.426-.2c-.3 0-.573.028-.819.086a2.1 2.1 0 0 0-.623.242c-.17.104-.3.229-.393.374a.888.888 0 0 0-.14.49c0 .196.053.373.156.529.104.156.252.304.443.444s.423.276.696.41c.273.135.582.274.926.416.47.197.892.407 1.266.628.374.222.695.473.963.753.268.279.472.598.614.957.142.359.214.776.214 1.253 0 .657-.125 1.21-.373 1.656a3.033 3.033 0 0 1-1.012 1.085 4.38 4.38 0 0 1-1.487.596c-.566.12-1.163.18-1.79.18a9.916 9.916 0 0 1-1.84-.164 5.544 5.544 0 0 1-1.512-.493v-2.63a5.033 5.033 0 0 0 3.237 1.2c.333 0 .624-.03.872-.09.249-.06.456-.144.623-.25.166-.108.29-.234.373-.38a1.023 1.023 0 0 0-.074-1.089 2.12 2.12 0 0 0-.537-.5 5.597 5.597 0 0 0-.807-.444 27.72 27.72 0 0 0-1.007-.436c-.918-.383-1.602-.852-2.053-1.405-.45-.553-.676-1.222-.676-2.005 0-.614.123-1.141.369-1.582.246-.441.58-.804 1.004-1.089a4.494 4.494 0 0 1 1.47-.629 7.536 7.536 0 0 1 1.77-.201zm-15.113.188h9.563v2.166H9.506v9.646H6.789v-9.646H3.375z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`import`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` { getLogger } `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`from`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` "@logtape/logtape"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`import`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` { CATEGORY } `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`from`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` "@pgfsm/logging"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`const`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` logger`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:` getLogger`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`([`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`CATEGORY`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.compiler, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"validate"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`]);`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`logger.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`info`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"Validated {count} folders"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, { count: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`12`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` });`})]})]})})}),`
`,(0,n.jsx)(t.h2,{id:`rendering-data-table--dir--inspect`,children:`Rendering data: table / dir / inspect`}),`
`,(0,n.jsxs)(t.p,{children:[`Attach a value with an opt-in helper as the second argument to a log call. Each
returns a LogTape `,(0,n.jsx)(t.em,{children:`properties`}),` object, so it merges with normal structured
fields. The sink renders the attached value beneath the message line `,(0,n.jsx)(t.strong,{children:`on a
TTY`}),`; piped/non-TTY output emits it as a single greppable JSON line instead.`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M1.125 0C.502 0 0 .502 0 1.125v21.75C0 23.498.502 24 1.125 24h21.75c.623 0 1.125-.502 1.125-1.125V1.125C24 .502 23.498 0 22.875 0zm17.363 9.75c.612 0 1.154.037 1.627.111a6.38 6.38 0 0 1 1.306.34v2.458a3.95 3.95 0 0 0-.643-.361 5.093 5.093 0 0 0-.717-.26 5.453 5.453 0 0 0-1.426-.2c-.3 0-.573.028-.819.086a2.1 2.1 0 0 0-.623.242c-.17.104-.3.229-.393.374a.888.888 0 0 0-.14.49c0 .196.053.373.156.529.104.156.252.304.443.444s.423.276.696.41c.273.135.582.274.926.416.47.197.892.407 1.266.628.374.222.695.473.963.753.268.279.472.598.614.957.142.359.214.776.214 1.253 0 .657-.125 1.21-.373 1.656a3.033 3.033 0 0 1-1.012 1.085 4.38 4.38 0 0 1-1.487.596c-.566.12-1.163.18-1.79.18a9.916 9.916 0 0 1-1.84-.164 5.544 5.544 0 0 1-1.512-.493v-2.63a5.033 5.033 0 0 0 3.237 1.2c.333 0 .624-.03.872-.09.249-.06.456-.144.623-.25.166-.108.29-.234.373-.38a1.023 1.023 0 0 0-.074-1.089 2.12 2.12 0 0 0-.537-.5 5.597 5.597 0 0 0-.807-.444 27.72 27.72 0 0 0-1.007-.436c-.918-.383-1.602-.852-2.053-1.405-.45-.553-.676-1.222-.676-2.005 0-.614.123-1.141.369-1.582.246-.441.58-.804 1.004-1.089a4.494 4.494 0 0 1 1.47-.629 7.536 7.536 0 0 1 1.77-.201zm-15.113.188h9.563v2.166H9.506v9.646H6.789v-9.646H3.375z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`import`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` { dir, inspect, table } `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`from`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` "@pgfsm/logging"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// force a table — flat object prints as key/value rows`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`logger.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`info`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`  "Database config"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`  table`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`({ host: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"localhost"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, port: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`5432`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, ssl: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`true`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` }),`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`);`})}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// narrow the columns (2nd arg): array columns, or a flat-object key allow-list`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`logger.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`info`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"Results"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`table`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(rows, [`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"id"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"name"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`]));`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// force console.dir with full depth — best for nested objects`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`logger.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`info`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`  "Incoming request"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`  dir`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`({ method: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"POST"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, body: { name: `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"Alice"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` } }),`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`);`})}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`// let the sink decide from the value's shape (see table below)`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`logger.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`info`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"Users"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`inspect`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(users));`})]})]})})}),`
`,(0,n.jsxs)(t.p,{children:[`Use `,(0,n.jsx)(t.code,{children:`table()`}),` when you want a specific mode or to narrow columns; otherwise you
can rely on the auto behavior below.`]}),`
`,(0,n.jsx)(t.h3,{id:`auto-render-from-a-bare-property-no-helper`,children:`Auto-render from a bare property (no helper)`}),`
`,(0,n.jsxs)(t.p,{children:[`You don't have to wrap data in a helper at all. Any `,(0,n.jsx)(t.strong,{children:`extra`}),` property — one
whose value is a non-primitive (array/object) and that is `,(0,n.jsx)(t.strong,{children:`not`}),` interpolated
into the message template — is auto-rendered beneath the line with its key as a
label, using the same shape decision as `,(0,n.jsx)(t.code,{children:`inspect()`}),`:`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M1.125 0C.502 0 0 .502 0 1.125v21.75C0 23.498.502 24 1.125 24h21.75c.623 0 1.125-.502 1.125-1.125V1.125C24 .502 23.498 0 22.875 0zm17.363 9.75c.612 0 1.154.037 1.627.111a6.38 6.38 0 0 1 1.306.34v2.458a3.95 3.95 0 0 0-.643-.361 5.093 5.093 0 0 0-.717-.26 5.453 5.453 0 0 0-1.426-.2c-.3 0-.573.028-.819.086a2.1 2.1 0 0 0-.623.242c-.17.104-.3.229-.393.374a.888.888 0 0 0-.14.49c0 .196.053.373.156.529.104.156.252.304.443.444s.423.276.696.41c.273.135.582.274.926.416.47.197.892.407 1.266.628.374.222.695.473.963.753.268.279.472.598.614.957.142.359.214.776.214 1.253 0 .657-.125 1.21-.373 1.656a3.033 3.033 0 0 1-1.012 1.085 4.38 4.38 0 0 1-1.487.596c-.566.12-1.163.18-1.79.18a9.916 9.916 0 0 1-1.84-.164 5.544 5.544 0 0 1-1.512-.493v-2.63a5.033 5.033 0 0 0 3.237 1.2c.333 0 .624-.03.872-.09.249-.06.456-.144.623-.25.166-.108.29-.234.373-.38a1.023 1.023 0 0 0-.074-1.089 2.12 2.12 0 0 0-.537-.5 5.597 5.597 0 0 0-.807-.444 27.72 27.72 0 0 0-1.007-.436c-.918-.383-1.602-.852-2.053-1.405-.45-.553-.676-1.222-.676-2.005 0-.614.123-1.141.369-1.582.246-.441.58-.804 1.004-1.089a4.494 4.494 0 0 1 1.47-.629 7.536 7.536 0 0 1 1.77-.201zm-15.113.188h9.563v2.166H9.506v9.646H6.789v-9.646H3.375z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`logger.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`info`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`"All folder validation results ({count}):"`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`, {`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  count: allFolderResults.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`length`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`,`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  allFolderResults,`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`});`})})]})})}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`All folder validation results (5):`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`allFolderResults`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`┌───────┬──────────┬────────────┐`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│ (idx) │ fsmName  │ fsmVersion │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`│  ...  │   ...    │    ...     │`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`└───────┴──────────┴────────────┘`})})]})})}),`
`,(0,n.jsx)(t.p,{children:`Rules that keep this from becoming noisy:`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Interpolated properties are skipped.`}),` `,(0,n.jsx)(t.code,{children:`count`}),` is referenced as `,(0,n.jsx)(t.code,{children:`{count}`}),` in
the template, so it renders inline (`,(0,n.jsx)(t.code,{children:`(5)`}),`) and is not tabled. This means the
common `,(0,n.jsx)(t.code,{children:`logger.error("failed: {error}", { error: err })`}),` pattern shows the
error in the message line only — never double-rendered.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Scalars are skipped.`}),` Only arrays/objects auto-render; a bare
`,(0,n.jsx)(t.code,{children:`requestId: "abc"`}),` stays in the structured record (for OTel/files). Put
scalars you want on-screen in the message template via `,(0,n.jsx)(t.code,{children:`{placeholder}`}),`.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`TTY only.`}),` Auto-render is for interactive terminals; piped output leaves
extra properties in the record for structured sinks and doesn't echo them.`]}),`
`]}),`
`,(0,n.jsxs)(t.p,{children:[`Reach for the explicit `,(0,n.jsx)(t.code,{children:`table()`}),` / `,(0,n.jsx)(t.code,{children:`dir()`}),` / `,(0,n.jsx)(t.code,{children:`inspect()`}),` helpers when you need
to force a mode, narrow columns, or render a value that `,(0,n.jsx)(t.em,{children:`is`}),` also interpolated.`]}),`
`,(0,n.jsxs)(t.h3,{id:`decision-table-inspect--auto-mode`,children:[`Decision table (`,(0,n.jsx)(t.code,{children:`inspect`}),` / auto mode)`]}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Value`}),(0,n.jsx)(t.th,{children:`Rendered with`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Array (of objects or of primitives)`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`console.table`})})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Flat object (all primitive values)`}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`console.table`}),` (key/value rows)`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Nested object`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`console.dir({ depth: null })`})})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`string / number / boolean`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`console.log`})})]})]})]}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.code,{children:`table()`}),` and `,(0,n.jsx)(t.code,{children:`dir()`}),` force their mode; `,(0,n.jsx)(t.code,{children:`inspect()`}),` applies the table above. On
a non-TTY, the attached value is emitted as one JSON line regardless of mode.`]}),`
`,(0,n.jsx)(t.h2,{id:`why-a-custom-sink`,children:`Why a custom sink`}),`
`,(0,n.jsxs)(t.p,{children:[`LogTape's built-in `,(0,n.jsx)(t.code,{children:`getConsoleSink`}),` dispatches only to
`,(0,n.jsx)(t.code,{children:`console.log/info/warn/error`}),` (chosen by log level) — it can never call
`,(0,n.jsx)(t.code,{children:`console.table`}),` or `,(0,n.jsx)(t.code,{children:`console.dir`}),`. So the shape-based routing needs a custom
sink. Everything else reuses the library: the message line comes from LogTape's
built-in `,(0,n.jsx)(t.code,{children:`getAnsiColorFormatter`}),` (TTY) / `,(0,n.jsx)(t.code,{children:`getTextFormatter`}),` (non-TTY).`]}),`
`,(0,n.jsx)(t.h2,{id:`key-files`,children:`Key files`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`File`}),(0,n.jsx)(t.th,{children:`Purpose`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`src/configure.ts`})}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`configureLogging()`}),` — the one process-wide configurator`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`src/sink.ts`})}),(0,n.jsx)(t.td,{children:`Console sink: built-in formatter + table/dir/log routing`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`src/render.ts`})}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`table()`}),` / `,(0,n.jsx)(t.code,{children:`dir()`}),` / `,(0,n.jsx)(t.code,{children:`inspect()`}),` payload builders`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`src/categories.ts`})}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`CATEGORY`}),` namespace constants`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`src/types.ts`})}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`LogLevel`}),` (LogTape severities + `,(0,n.jsx)(t.code,{children:`"silent"`}),`)`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`src/index.ts`})}),(0,n.jsx)(t.td,{children:`Public barrel exports`})]})]})]})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};