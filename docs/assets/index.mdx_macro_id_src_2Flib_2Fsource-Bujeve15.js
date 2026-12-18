import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`fsm_core`,description:`A finite state machine engine that runs entirely inside PostgreSQL -- states, transitions, guards, and event history as first-class database objects.`},i=`

A finite state machine engine that runs entirely inside PostgreSQL.

## What it does [#what-it-does]

\`fsm_core\` lets you define, run, and persist state machines as first-class
database objects. States, transitions, guards, and event history all live in
PostgreSQL — no application-side orchestration layer required.

A state machine is defined once as a JSON schema, compiled into the database,
and then driven by sending events through SQL functions. The database enforces
which transitions are valid, records every event, and keeps each instance at
exactly one state at a time.

## Where it is helpful [#where-it-is-helpful]

* **Workflow orchestration** — model multi-step business processes (approvals,
  onboarding, order fulfilment) entirely in the database so any client or
  service can participate without duplicating logic
* **Audit trails** — every state change and event is persisted automatically;
  replay or inspect the full history of any instance with a query
* **Concurrency safety** — advisory locks prevent two callers from advancing the
  same instance simultaneously, without requiring application-level coordination
* **Multiple execution models** — drive machines synchronously (direct call),
  asynchronously via a pgmq-backed worker queue, or through a promise/callback
  pattern — all from the same schema
* **Supabase compatible** — ships with RLS-aware grants and PostgREST-friendly
  function signatures so it works out of the box as a Supabase backend

## Requirements [#requirements]

| Dependency     | Minimum version | Notes                                              |
| -------------- | --------------- | -------------------------------------------------- |
| PostgreSQL     | 15              |                                                    |
| ltree          | 1.2             | bundled with PostgreSQL                            |
| pgmq           | 1.4.4           | must be installed separately                       |
| pg\\_jsonschema | 0.3.3           | installed automatically into the \`fsm_core\` schema |

## Installation [#installation]

### Via PGXN [#via-pgxn]

\`\`\`bash
pgxn install fsm_core
\`\`\`

Then in your database:

\`\`\`sql
CREATE EXTENSION ltree;
CREATE EXTENSION pgmq;
CREATE EXTENSION fsm_core;
\`\`\`

### Manual [#manual]

Download the PGXN zip (or build it locally with
\`npm run pgxnBuildAndPublish -- --version <x.y.z>\`) and apply the SQL files
inside in version order using \`psql\` or your migration tool of choice.

## Reference [#reference]

* [PG→TS function mapping](/docs/packages/database-src/reference/pg-ts-function-mapping)
* [Release workflow & migration naming](/docs/packages/database-src/guides/release)
* [Development setup](/docs/packages/database-src/guides/development)
* [Extension creation ADR](/docs/packages/database-src-extension/adr/extension-creation-approach-qa)
`,a={contents:[{heading:void 0,content:`A finite state machine engine that runs entirely inside PostgreSQL.`},{heading:`what-it-does`,content:`\`fsm_core\` lets you define, run, and persist state machines as first-class
database objects. States, transitions, guards, and event history all live in
PostgreSQL — no application-side orchestration layer required.`},{heading:`what-it-does`,content:`A state machine is defined once as a JSON schema, compiled into the database,
and then driven by sending events through SQL functions. The database enforces
which transitions are valid, records every event, and keeps each instance at
exactly one state at a time.`},{heading:`where-it-is-helpful`,content:`**Workflow orchestration** — model multi-step business processes (approvals,
onboarding, order fulfilment) entirely in the database so any client or
service can participate without duplicating logic`},{heading:`where-it-is-helpful`,content:`**Audit trails** — every state change and event is persisted automatically;
replay or inspect the full history of any instance with a query`},{heading:`where-it-is-helpful`,content:`**Concurrency safety** — advisory locks prevent two callers from advancing the
same instance simultaneously, without requiring application-level coordination`},{heading:`where-it-is-helpful`,content:`**Multiple execution models** — drive machines synchronously (direct call),
asynchronously via a pgmq-backed worker queue, or through a promise/callback
pattern — all from the same schema`},{heading:`where-it-is-helpful`,content:`**Supabase compatible** — ships with RLS-aware grants and PostgREST-friendly
function signatures so it works out of the box as a Supabase backend`},{heading:`requirements`,content:`Dependency`},{heading:`requirements`,content:`Minimum version`},{heading:`requirements`,content:`Notes`},{heading:`requirements`,content:`PostgreSQL`},{heading:`requirements`,content:`15`},{heading:`requirements`,content:`ltree`},{heading:`requirements`,content:`1.2`},{heading:`requirements`,content:`bundled with PostgreSQL`},{heading:`requirements`,content:`pgmq`},{heading:`requirements`,content:`1.4.4`},{heading:`requirements`,content:`must be installed separately`},{heading:`requirements`,content:`pg\\_jsonschema`},{heading:`requirements`,content:`0.3.3`},{heading:`requirements`,content:"installed automatically into the `fsm_core` schema"},{heading:`via-pgxn`,content:`Then in your database:`},{heading:`manual`,content:"Download the PGXN zip (or build it locally with\n`npm run pgxnBuildAndPublish -- --version <x.y.z>`) and apply the SQL files\ninside in version order using `psql` or your migration tool of choice."},{heading:`reference`,content:`PG→TS function mapping`},{heading:`reference`,content:`Release workflow & migration naming`},{heading:`reference`,content:`Development setup`},{heading:`reference`,content:`Extension creation ADR`}],headings:[{id:`what-it-does`,content:`What it does`},{id:`where-it-is-helpful`,content:`Where it is helpful`},{id:`requirements`,content:`Requirements`},{id:`installation`,content:`Installation`},{id:`via-pgxn`,content:`Via PGXN`},{id:`manual`,content:`Manual`},{id:`reference`,content:`Reference`}]},o=[{depth:2,url:`#what-it-does`,title:(0,n.jsx)(n.Fragment,{children:`What it does`})},{depth:2,url:`#where-it-is-helpful`,title:(0,n.jsx)(n.Fragment,{children:`Where it is helpful`})},{depth:2,url:`#requirements`,title:(0,n.jsx)(n.Fragment,{children:`Requirements`})},{depth:2,url:`#installation`,title:(0,n.jsx)(n.Fragment,{children:`Installation`})},{depth:3,url:`#via-pgxn`,title:(0,n.jsx)(n.Fragment,{children:`Via PGXN`})},{depth:3,url:`#manual`,title:(0,n.jsx)(n.Fragment,{children:`Manual`})},{depth:2,url:`#reference`,title:(0,n.jsx)(n.Fragment,{children:`Reference`})}];function s(e){let t={a:`a`,code:`code`,h2:`h2`,h3:`h3`,li:`li`,p:`p`,pre:`pre`,span:`span`,strong:`strong`,table:`table`,tbody:`tbody`,td:`td`,th:`th`,thead:`thead`,tr:`tr`,ul:`ul`,...e.components};return(0,n.jsxs)(n.Fragment,{children:[(0,n.jsx)(t.p,{children:`A finite state machine engine that runs entirely inside PostgreSQL.`}),`
`,(0,n.jsx)(t.h2,{id:`what-it-does`,children:`What it does`}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.code,{children:`fsm_core`}),` lets you define, run, and persist state machines as first-class
database objects. States, transitions, guards, and event history all live in
PostgreSQL — no application-side orchestration layer required.`]}),`
`,(0,n.jsx)(t.p,{children:`A state machine is defined once as a JSON schema, compiled into the database,
and then driven by sending events through SQL functions. The database enforces
which transitions are valid, records every event, and keeps each instance at
exactly one state at a time.`}),`
`,(0,n.jsx)(t.h2,{id:`where-it-is-helpful`,children:`Where it is helpful`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Workflow orchestration`}),` — model multi-step business processes (approvals,
onboarding, order fulfilment) entirely in the database so any client or
service can participate without duplicating logic`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Audit trails`}),` — every state change and event is persisted automatically;
replay or inspect the full history of any instance with a query`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Concurrency safety`}),` — advisory locks prevent two callers from advancing the
same instance simultaneously, without requiring application-level coordination`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Multiple execution models`}),` — drive machines synchronously (direct call),
asynchronously via a pgmq-backed worker queue, or through a promise/callback
pattern — all from the same schema`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Supabase compatible`}),` — ships with RLS-aware grants and PostgREST-friendly
function signatures so it works out of the box as a Supabase backend`]}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`requirements`,children:`Requirements`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Dependency`}),(0,n.jsx)(t.th,{children:`Minimum version`}),(0,n.jsx)(t.th,{children:`Notes`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`PostgreSQL`}),(0,n.jsx)(t.td,{children:`15`}),(0,n.jsx)(t.td,{})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`ltree`}),(0,n.jsx)(t.td,{children:`1.2`}),(0,n.jsx)(t.td,{children:`bundled with PostgreSQL`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`pgmq`}),(0,n.jsx)(t.td,{children:`1.4.4`}),(0,n.jsx)(t.td,{children:`must be installed separately`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`pg_jsonschema`}),(0,n.jsx)(t.td,{children:`0.3.3`}),(0,n.jsxs)(t.td,{children:[`installed automatically into the `,(0,n.jsx)(t.code,{children:`fsm_core`}),` schema`]})]})]})]}),`
`,(0,n.jsx)(t.h2,{id:`installation`,children:`Installation`}),`
`,(0,n.jsx)(t.h3,{id:`via-pgxn`,children:`Via PGXN`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`pgxn`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` install`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` fsm_core`})]})})})}),`
`,(0,n.jsx)(t.p,{children:`Then in your database:`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`CREATE`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` EXTENSION ltree;`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`CREATE`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` EXTENSION pgmq;`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`CREATE`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` EXTENSION fsm_core;`})]})]})})}),`
`,(0,n.jsx)(t.h3,{id:`manual`,children:`Manual`}),`
`,(0,n.jsxs)(t.p,{children:[`Download the PGXN zip (or build it locally with
`,(0,n.jsx)(t.code,{children:`npm run pgxnBuildAndPublish -- --version <x.y.z>`}),`) and apply the SQL files
inside in version order using `,(0,n.jsx)(t.code,{children:`psql`}),` or your migration tool of choice.`]}),`
`,(0,n.jsx)(t.h2,{id:`reference`,children:`Reference`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsx)(t.li,{children:(0,n.jsx)(t.a,{href:`/docs/packages/database-src/reference/pg-ts-function-mapping`,children:`PG→TS function mapping`})}),`
`,(0,n.jsx)(t.li,{children:(0,n.jsx)(t.a,{href:`/docs/packages/database-src/guides/release`,children:`Release workflow & migration naming`})}),`
`,(0,n.jsx)(t.li,{children:(0,n.jsx)(t.a,{href:`/docs/packages/database-src/guides/development`,children:`Development setup`})}),`
`,(0,n.jsx)(t.li,{children:(0,n.jsx)(t.a,{href:`/docs/packages/database-src-extension/adr/extension-creation-approach-qa`,children:`Extension creation ADR`})}),`
`]})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};