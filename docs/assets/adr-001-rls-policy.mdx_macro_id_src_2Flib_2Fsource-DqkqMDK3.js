import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`ADR-001: Do Not Use PostgreSQL Row Security Policies (RLS) in fsm_core`,description:`Decision not to use PostgreSQL Row Level Security policies in fsm_core.`},i=`

**Status:** Accepted &#x2A;*Date:** 2026-06-08

***

## Context [#context]

PostgreSQL's Row Level Security (RLS) feature allows attaching \`CREATE POLICY\`
rules to tables so that each row is filtered based on the current database role.
When RLS is enabled on a table, every query against that table is silently
filtered by the active policy — providing database-enforced, per-row access
control.

The question arose: should \`fsm_core\` enable RLS on its internal tables to
enforce row-level access control?

Key facts about the \`fsm_core\` access model:

* All behavior is exposed through PL/pgSQL functions (e.g.,
  \`create_fsm_instance\`, \`send_event_to_fsm\`, \`get_fsm_instance_state\`). No
  table is directly accessible to application users.
* Tables (\`fsm_type\`, \`fsm_instance\`, \`fsm_event\`, etc.) are internal
  implementation details — callers interact only with functions.
* Functions use \`SECURITY DEFINER\`, meaning they execute as the extension owner,
  not the calling role. Row access always happens as the owner, bypassing any
  per-role filtering.
* Tenant/user isolation is enforced at the API layer
  (\`apps/fsm-core-ts-hono-deno/\`) and within function logic, not at the database
  row level.

***

## Decision [#decision]

We will **not** use \`CREATE POLICY\` / Row Level Security on any tables in
\`fsm_core\`.

***

## Consequences [#consequences]

### Positive [#positive]

* **No per-row evaluation overhead** — RLS policies are evaluated for every
  qualifying row in every query. Since \`fsm_core\` functions query internal
  tables heavily, adding policies would impose a constant runtime cost with no
  security benefit.
* **Single access-control layer** — Security stays at the function boundary
  (\`GRANT EXECUTE\` on specific functions). Two overlapping layers (function
  ACL + RLS) would add complexity without adding protection.
* **Simpler mental model** — "Access to \`fsm_core\` = ability to call its
  functions." No hidden row filtering to reason about when debugging.
* **No silent lockout risk** — A misconfigured \`USING\` clause in an RLS policy
  returns zero rows without an error, making bugs extremely hard to diagnose.
  This risk is eliminated entirely.

### Negative / Trade-offs [#negative--trade-offs]

* If a future change directly exposes a table (e.g., a Supabase PostgREST view
  or a raw \`SELECT\` grant), there are no row-level guards in place. Such an
  exposure must be caught at code review.
* Multi-tenant row isolation remains the responsibility of the application layer
  and function logic.

***

## Alternatives Considered [#alternatives-considered]

| Option                                                       | Why Not Selected                                                                                                                                                                                                                                     |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Enable RLS on all \`fsm_core\` tables                          | Tables are not directly accessible to callers; \`SECURITY DEFINER\` functions already execute as the extension owner, bypassing any per-role RLS policy. Adding RLS would duplicate access guards and add query overhead with no security gain.        |
| Enable RLS on \`fsm_instance\` only (per-tenant isolation)     | FSM instances are already scoped by \`fsm_name\` inside function logic. Application-layer isolation (API auth + request scoping) is the correct enforcement point; a DB-level policy would add overhead and a second, inconsistent isolation boundary. |
| Superuser bypass makes RLS ineffective for privilege control | PostgreSQL superusers and roles with \`BYPASSRLS\` always bypass policies. Since \`fsm_core\` runs as a superuser-owned extension, RLS cannot be used for privilege-elevation protection in this context.                                                |

***

## Sources [#sources]

* PostgreSQL Documentation — Row Security Policies:
  [https://www.postgresql.org/docs/current/ddl-rowsecurity.html](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
* PostgreSQL Documentation — CREATE POLICY:
  [https://www.postgresql.org/docs/current/sql-createpolicy.html](https://www.postgresql.org/docs/current/sql-createpolicy.html)
`,a={contents:[{heading:void 0,content:`**Status:** Accepted &#x2A;*Date:** 2026-06-08`},{heading:`context`,content:`PostgreSQL's Row Level Security (RLS) feature allows attaching \`CREATE POLICY\`
rules to tables so that each row is filtered based on the current database role.
When RLS is enabled on a table, every query against that table is silently
filtered by the active policy — providing database-enforced, per-row access
control.`},{heading:`context`,content:"The question arose: should `fsm_core` enable RLS on its internal tables to\nenforce row-level access control?"},{heading:`context`,content:"Key facts about the `fsm_core` access model:"},{heading:`context`,content:"All behavior is exposed through PL/pgSQL functions (e.g.,\n`create_fsm_instance`, `send_event_to_fsm`, `get_fsm_instance_state`). No\ntable is directly accessible to application users."},{heading:`context`,content:"Tables (`fsm_type`, `fsm_instance`, `fsm_event`, etc.) are internal\nimplementation details — callers interact only with functions."},{heading:`context`,content:`Functions use \`SECURITY DEFINER\`, meaning they execute as the extension owner,
not the calling role. Row access always happens as the owner, bypassing any
per-role filtering.`},{heading:`context`,content:`Tenant/user isolation is enforced at the API layer
(\`apps/fsm-core-ts-hono-deno/\`) and within function logic, not at the database
row level.`},{heading:`decision`,content:"We will **not** use `CREATE POLICY` / Row Level Security on any tables in\n`fsm_core`."},{heading:`positive`,content:`**No per-row evaluation overhead** — RLS policies are evaluated for every
qualifying row in every query. Since \`fsm_core\` functions query internal
tables heavily, adding policies would impose a constant runtime cost with no
security benefit.`},{heading:`positive`,content:`**Single access-control layer** — Security stays at the function boundary
(\`GRANT EXECUTE\` on specific functions). Two overlapping layers (function
ACL + RLS) would add complexity without adding protection.`},{heading:`positive`,content:'**Simpler mental model** — "Access to `fsm_core` = ability to call its\nfunctions." No hidden row filtering to reason about when debugging.'},{heading:`positive`,content:`**No silent lockout risk** — A misconfigured \`USING\` clause in an RLS policy
returns zero rows without an error, making bugs extremely hard to diagnose.
This risk is eliminated entirely.`},{heading:`negative--trade-offs`,content:`If a future change directly exposes a table (e.g., a Supabase PostgREST view
or a raw \`SELECT\` grant), there are no row-level guards in place. Such an
exposure must be caught at code review.`},{heading:`negative--trade-offs`,content:`Multi-tenant row isolation remains the responsibility of the application layer
and function logic.`},{heading:`alternatives-considered`,content:`Option`},{heading:`alternatives-considered`,content:`Why Not Selected`},{heading:`alternatives-considered`,content:"Enable RLS on all `fsm_core` tables"},{heading:`alternatives-considered`,content:"Tables are not directly accessible to callers; `SECURITY DEFINER` functions already execute as the extension owner, bypassing any per-role RLS policy. Adding RLS would duplicate access guards and add query overhead with no security gain."},{heading:`alternatives-considered`,content:"Enable RLS on `fsm_instance` only (per-tenant isolation)"},{heading:`alternatives-considered`,content:"FSM instances are already scoped by `fsm_name` inside function logic. Application-layer isolation (API auth + request scoping) is the correct enforcement point; a DB-level policy would add overhead and a second, inconsistent isolation boundary."},{heading:`alternatives-considered`,content:`Superuser bypass makes RLS ineffective for privilege control`},{heading:`alternatives-considered`,content:"PostgreSQL superusers and roles with `BYPASSRLS` always bypass policies. Since `fsm_core` runs as a superuser-owned extension, RLS cannot be used for privilege-elevation protection in this context."},{heading:`sources`,content:`PostgreSQL Documentation — Row Security Policies:
https\\://www\\.postgresql.org/docs/current/ddl-rowsecurity.html`},{heading:`sources`,content:`PostgreSQL Documentation — CREATE POLICY:
https\\://www\\.postgresql.org/docs/current/sql-createpolicy.html`}],headings:[{id:`context`,content:`Context`},{id:`decision`,content:`Decision`},{id:`consequences`,content:`Consequences`},{id:`positive`,content:`Positive`},{id:`negative--trade-offs`,content:`Negative / Trade-offs`},{id:`alternatives-considered`,content:`Alternatives Considered`},{id:`sources`,content:`Sources`}]},o=[{depth:2,url:`#context`,title:(0,n.jsx)(n.Fragment,{children:`Context`})},{depth:2,url:`#decision`,title:(0,n.jsx)(n.Fragment,{children:`Decision`})},{depth:2,url:`#consequences`,title:(0,n.jsx)(n.Fragment,{children:`Consequences`})},{depth:3,url:`#positive`,title:(0,n.jsx)(n.Fragment,{children:`Positive`})},{depth:3,url:`#negative--trade-offs`,title:(0,n.jsx)(n.Fragment,{children:`Negative / Trade-offs`})},{depth:2,url:`#alternatives-considered`,title:(0,n.jsx)(n.Fragment,{children:`Alternatives Considered`})},{depth:2,url:`#sources`,title:(0,n.jsx)(n.Fragment,{children:`Sources`})}];function s(e){let t={a:`a`,code:`code`,h2:`h2`,h3:`h3`,hr:`hr`,li:`li`,p:`p`,strong:`strong`,table:`table`,tbody:`tbody`,td:`td`,th:`th`,thead:`thead`,tr:`tr`,ul:`ul`,...e.components};return(0,n.jsxs)(n.Fragment,{children:[(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Status:`}),` Accepted `,(0,n.jsx)(t.strong,{children:`Date:`}),` 2026-06-08`]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`context`,children:`Context`}),`
`,(0,n.jsxs)(t.p,{children:[`PostgreSQL's Row Level Security (RLS) feature allows attaching `,(0,n.jsx)(t.code,{children:`CREATE POLICY`}),`
rules to tables so that each row is filtered based on the current database role.
When RLS is enabled on a table, every query against that table is silently
filtered by the active policy — providing database-enforced, per-row access
control.`]}),`
`,(0,n.jsxs)(t.p,{children:[`The question arose: should `,(0,n.jsx)(t.code,{children:`fsm_core`}),` enable RLS on its internal tables to
enforce row-level access control?`]}),`
`,(0,n.jsxs)(t.p,{children:[`Key facts about the `,(0,n.jsx)(t.code,{children:`fsm_core`}),` access model:`]}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`All behavior is exposed through PL/pgSQL functions (e.g.,
`,(0,n.jsx)(t.code,{children:`create_fsm_instance`}),`, `,(0,n.jsx)(t.code,{children:`send_event_to_fsm`}),`, `,(0,n.jsx)(t.code,{children:`get_fsm_instance_state`}),`). No
table is directly accessible to application users.`]}),`
`,(0,n.jsxs)(t.li,{children:[`Tables (`,(0,n.jsx)(t.code,{children:`fsm_type`}),`, `,(0,n.jsx)(t.code,{children:`fsm_instance`}),`, `,(0,n.jsx)(t.code,{children:`fsm_event`}),`, etc.) are internal
implementation details — callers interact only with functions.`]}),`
`,(0,n.jsxs)(t.li,{children:[`Functions use `,(0,n.jsx)(t.code,{children:`SECURITY DEFINER`}),`, meaning they execute as the extension owner,
not the calling role. Row access always happens as the owner, bypassing any
per-role filtering.`]}),`
`,(0,n.jsxs)(t.li,{children:[`Tenant/user isolation is enforced at the API layer
(`,(0,n.jsx)(t.code,{children:`apps/fsm-core-ts-hono-deno/`}),`) and within function logic, not at the database
row level.`]}),`
`]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`decision`,children:`Decision`}),`
`,(0,n.jsxs)(t.p,{children:[`We will `,(0,n.jsx)(t.strong,{children:`not`}),` use `,(0,n.jsx)(t.code,{children:`CREATE POLICY`}),` / Row Level Security on any tables in
`,(0,n.jsx)(t.code,{children:`fsm_core`}),`.`]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`consequences`,children:`Consequences`}),`
`,(0,n.jsx)(t.h3,{id:`positive`,children:`Positive`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`No per-row evaluation overhead`}),` — RLS policies are evaluated for every
qualifying row in every query. Since `,(0,n.jsx)(t.code,{children:`fsm_core`}),` functions query internal
tables heavily, adding policies would impose a constant runtime cost with no
security benefit.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Single access-control layer`}),` — Security stays at the function boundary
(`,(0,n.jsx)(t.code,{children:`GRANT EXECUTE`}),` on specific functions). Two overlapping layers (function
ACL + RLS) would add complexity without adding protection.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Simpler mental model`}),` — "Access to `,(0,n.jsx)(t.code,{children:`fsm_core`}),` = ability to call its
functions." No hidden row filtering to reason about when debugging.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`No silent lockout risk`}),` — A misconfigured `,(0,n.jsx)(t.code,{children:`USING`}),` clause in an RLS policy
returns zero rows without an error, making bugs extremely hard to diagnose.
This risk is eliminated entirely.`]}),`
`]}),`
`,(0,n.jsx)(t.h3,{id:`negative--trade-offs`,children:`Negative / Trade-offs`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`If a future change directly exposes a table (e.g., a Supabase PostgREST view
or a raw `,(0,n.jsx)(t.code,{children:`SELECT`}),` grant), there are no row-level guards in place. Such an
exposure must be caught at code review.`]}),`
`,(0,n.jsx)(t.li,{children:`Multi-tenant row isolation remains the responsibility of the application layer
and function logic.`}),`
`]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`alternatives-considered`,children:`Alternatives Considered`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Option`}),(0,n.jsx)(t.th,{children:`Why Not Selected`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsxs)(t.td,{children:[`Enable RLS on all `,(0,n.jsx)(t.code,{children:`fsm_core`}),` tables`]}),(0,n.jsxs)(t.td,{children:[`Tables are not directly accessible to callers; `,(0,n.jsx)(t.code,{children:`SECURITY DEFINER`}),` functions already execute as the extension owner, bypassing any per-role RLS policy. Adding RLS would duplicate access guards and add query overhead with no security gain.`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsxs)(t.td,{children:[`Enable RLS on `,(0,n.jsx)(t.code,{children:`fsm_instance`}),` only (per-tenant isolation)`]}),(0,n.jsxs)(t.td,{children:[`FSM instances are already scoped by `,(0,n.jsx)(t.code,{children:`fsm_name`}),` inside function logic. Application-layer isolation (API auth + request scoping) is the correct enforcement point; a DB-level policy would add overhead and a second, inconsistent isolation boundary.`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Superuser bypass makes RLS ineffective for privilege control`}),(0,n.jsxs)(t.td,{children:[`PostgreSQL superusers and roles with `,(0,n.jsx)(t.code,{children:`BYPASSRLS`}),` always bypass policies. Since `,(0,n.jsx)(t.code,{children:`fsm_core`}),` runs as a superuser-owned extension, RLS cannot be used for privilege-elevation protection in this context.`]})]})]})]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`sources`,children:`Sources`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`PostgreSQL Documentation — Row Security Policies:
`,(0,n.jsx)(t.a,{href:`https://www.postgresql.org/docs/current/ddl-rowsecurity.html`,children:`https://www.postgresql.org/docs/current/ddl-rowsecurity.html`})]}),`
`,(0,n.jsxs)(t.li,{children:[`PostgreSQL Documentation — CREATE POLICY:
`,(0,n.jsx)(t.a,{href:`https://www.postgresql.org/docs/current/sql-createpolicy.html`,children:`https://www.postgresql.org/docs/current/sql-createpolicy.html`})]}),`
`]})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};