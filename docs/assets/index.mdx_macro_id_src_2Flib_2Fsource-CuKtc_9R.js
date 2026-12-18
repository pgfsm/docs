import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`Design Specs`,description:`How design specs work, their lifecycle from Draft to Accepted/Implemented, and an index of current specs.`},i=`

Specs are the artifact of the **design / architecture** session path defined in
[\`AGENTS.md\`](https://github.com/pgfsm/fsm/blob/main/AGENTS.md). A spec captures a design decision *before*
implementation starts, so humans review the design — not a 3,000-line PR that
already committed to one.

Specs differ from ADRs (\`docs/adr/\`): a spec is a **proposal under review**; an
ADR is the **record of a decision already made and lived with**. A spec whose
decision proves durable and hard to reverse graduates to an ADR (usually by
condensing it after implementation has settled).

## Lifecycle [#lifecycle]

| Status          | Meaning                                                      |
| --------------- | ------------------------------------------------------------ |
| **Draft**       | Being written or under review in its spec-only PR            |
| **Accepted**    | Spec PR merged after human review; implementation may start  |
| **Implemented** | All implementation issues closed; links to the landed PRs    |
| **Superseded**  | Replaced by a later spec/ADR — header links to the successor |
| **Rejected**    | Reviewed and declined; kept for the record                   |

Flow:

1. Copy \`TEMPLATE.md\` to \`spec-NNN-short-slug.md\` (next free number), fill it
   in, status **Draft**.
2. Create a \`design\`-labeled issue and open a **spec-only PR** on a
   \`design/<issue>-slug\` branch. PR body: \`Spec: docs/specs/spec-NNN-....md\` and
   \`Closes #<issue>\`.
3. Review happens in the PR. Merging it flips the status to **Accepted** (update
   the header in the merge or a follow-up commit).
4. Cut implementation issues that link back to the spec; implementation PRs
   reference those issues as usual.
5. When implementation lands, set status **Implemented** and add links to the
   PRs. Graduate durable decisions to \`docs/adr/\`.

## Index [#index]

| Spec                                                                             | Title                                                 | Status   |
| -------------------------------------------------------------------------------- | ----------------------------------------------------- | -------- |
| [SPEC-002](/docs/architecture/specs/spec-002-proto-contracts-in-codegen-package) | Proto Contract Ownership Moves to \`fsm-proto-codegen\` | Accepted |
| [SPEC-003](/docs/architecture/specs/spec-003-pgcron-fsm-scheduler)               | Replace the fsmscheduler TS Process with pg\\_cron     | Accepted |

SPEC-001 (Polyglot Actor Workers for Compiled Languages via Local IPC) graduated
directly to
[ADR-003](/docs/architecture/adr/adr-003-fsm-async-operation-polyglot-actor-execution-model)
— see that ADR's "Supersedes" field.
`,a={contents:[{heading:void 0,content:`Specs are the artifact of the **design / architecture** session path defined in
\`AGENTS.md\`. A spec captures a design decision *before*
implementation starts, so humans review the design — not a 3,000-line PR that
already committed to one.`},{heading:void 0,content:`Specs differ from ADRs (\`docs/adr/\`): a spec is a **proposal under review**; an
ADR is the **record of a decision already made and lived with**. A spec whose
decision proves durable and hard to reverse graduates to an ADR (usually by
condensing it after implementation has settled).`},{heading:`lifecycle`,content:`Status`},{heading:`lifecycle`,content:`Meaning`},{heading:`lifecycle`,content:`**Draft**`},{heading:`lifecycle`,content:`Being written or under review in its spec-only PR`},{heading:`lifecycle`,content:`**Accepted**`},{heading:`lifecycle`,content:`Spec PR merged after human review; implementation may start`},{heading:`lifecycle`,content:`**Implemented**`},{heading:`lifecycle`,content:`All implementation issues closed; links to the landed PRs`},{heading:`lifecycle`,content:`**Superseded**`},{heading:`lifecycle`,content:`Replaced by a later spec/ADR — header links to the successor`},{heading:`lifecycle`,content:`**Rejected**`},{heading:`lifecycle`,content:`Reviewed and declined; kept for the record`},{heading:`lifecycle`,content:`Flow:`},{heading:`lifecycle`,content:"Copy `TEMPLATE.md` to `spec-NNN-short-slug.md` (next free number), fill it\nin, status **Draft**."},{heading:`lifecycle`,content:"Create a `design`-labeled issue and open a **spec-only PR** on a\n`design/<issue>-slug` branch. PR body: `Spec: docs/specs/spec-NNN-....md` and\n`Closes #<issue>`."},{heading:`lifecycle`,content:`Review happens in the PR. Merging it flips the status to **Accepted** (update
the header in the merge or a follow-up commit).`},{heading:`lifecycle`,content:`Cut implementation issues that link back to the spec; implementation PRs
reference those issues as usual.`},{heading:`lifecycle`,content:"When implementation lands, set status **Implemented** and add links to the\nPRs. Graduate durable decisions to `docs/adr/`."},{heading:`index`,content:`Spec`},{heading:`index`,content:`Title`},{heading:`index`,content:`Status`},{heading:`index`,content:`SPEC-002`},{heading:`index`,content:"Proto Contract Ownership Moves to `fsm-proto-codegen`"},{heading:`index`,content:`Accepted`},{heading:`index`,content:`SPEC-003`},{heading:`index`,content:`Replace the fsmscheduler TS Process with pg\\_cron`},{heading:`index`,content:`Accepted`},{heading:`index`,content:`SPEC-001 (Polyglot Actor Workers for Compiled Languages via Local IPC) graduated
directly to
ADR-003
— see that ADR's "Supersedes" field.`}],headings:[{id:`lifecycle`,content:`Lifecycle`},{id:`index`,content:`Index`}]},o=[{depth:2,url:`#lifecycle`,title:(0,n.jsx)(n.Fragment,{children:`Lifecycle`})},{depth:2,url:`#index`,title:(0,n.jsx)(n.Fragment,{children:`Index`})}];function s(e){let t={a:`a`,code:`code`,em:`em`,h2:`h2`,li:`li`,ol:`ol`,p:`p`,strong:`strong`,table:`table`,tbody:`tbody`,td:`td`,th:`th`,thead:`thead`,tr:`tr`,...e.components};return(0,n.jsxs)(n.Fragment,{children:[(0,n.jsxs)(t.p,{children:[`Specs are the artifact of the `,(0,n.jsx)(t.strong,{children:`design / architecture`}),` session path defined in
`,(0,n.jsx)(t.a,{href:`https://github.com/pgfsm/fsm/blob/main/AGENTS.md`,children:(0,n.jsx)(t.code,{children:`AGENTS.md`})}),`. A spec captures a design decision `,(0,n.jsx)(t.em,{children:`before`}),`
implementation starts, so humans review the design — not a 3,000-line PR that
already committed to one.`]}),`
`,(0,n.jsxs)(t.p,{children:[`Specs differ from ADRs (`,(0,n.jsx)(t.code,{children:`docs/adr/`}),`): a spec is a `,(0,n.jsx)(t.strong,{children:`proposal under review`}),`; an
ADR is the `,(0,n.jsx)(t.strong,{children:`record of a decision already made and lived with`}),`. A spec whose
decision proves durable and hard to reverse graduates to an ADR (usually by
condensing it after implementation has settled).`]}),`
`,(0,n.jsx)(t.h2,{id:`lifecycle`,children:`Lifecycle`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Status`}),(0,n.jsx)(t.th,{children:`Meaning`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`Draft`})}),(0,n.jsx)(t.td,{children:`Being written or under review in its spec-only PR`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`Accepted`})}),(0,n.jsx)(t.td,{children:`Spec PR merged after human review; implementation may start`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`Implemented`})}),(0,n.jsx)(t.td,{children:`All implementation issues closed; links to the landed PRs`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`Superseded`})}),(0,n.jsx)(t.td,{children:`Replaced by a later spec/ADR — header links to the successor`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`Rejected`})}),(0,n.jsx)(t.td,{children:`Reviewed and declined; kept for the record`})]})]})]}),`
`,(0,n.jsx)(t.p,{children:`Flow:`}),`
`,(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsxs)(t.li,{children:[`Copy `,(0,n.jsx)(t.code,{children:`TEMPLATE.md`}),` to `,(0,n.jsx)(t.code,{children:`spec-NNN-short-slug.md`}),` (next free number), fill it
in, status `,(0,n.jsx)(t.strong,{children:`Draft`}),`.`]}),`
`,(0,n.jsxs)(t.li,{children:[`Create a `,(0,n.jsx)(t.code,{children:`design`}),`-labeled issue and open a `,(0,n.jsx)(t.strong,{children:`spec-only PR`}),` on a
`,(0,n.jsx)(t.code,{children:`design/<issue>-slug`}),` branch. PR body: `,(0,n.jsx)(t.code,{children:`Spec: docs/specs/spec-NNN-....md`}),` and
`,(0,n.jsx)(t.code,{children:`Closes #<issue>`}),`.`]}),`
`,(0,n.jsxs)(t.li,{children:[`Review happens in the PR. Merging it flips the status to `,(0,n.jsx)(t.strong,{children:`Accepted`}),` (update
the header in the merge or a follow-up commit).`]}),`
`,(0,n.jsx)(t.li,{children:`Cut implementation issues that link back to the spec; implementation PRs
reference those issues as usual.`}),`
`,(0,n.jsxs)(t.li,{children:[`When implementation lands, set status `,(0,n.jsx)(t.strong,{children:`Implemented`}),` and add links to the
PRs. Graduate durable decisions to `,(0,n.jsx)(t.code,{children:`docs/adr/`}),`.`]}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`index`,children:`Index`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Spec`}),(0,n.jsx)(t.th,{children:`Title`}),(0,n.jsx)(t.th,{children:`Status`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.a,{href:`/docs/architecture/specs/spec-002-proto-contracts-in-codegen-package`,children:`SPEC-002`})}),(0,n.jsxs)(t.td,{children:[`Proto Contract Ownership Moves to `,(0,n.jsx)(t.code,{children:`fsm-proto-codegen`})]}),(0,n.jsx)(t.td,{children:`Accepted`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.a,{href:`/docs/architecture/specs/spec-003-pgcron-fsm-scheduler`,children:`SPEC-003`})}),(0,n.jsx)(t.td,{children:`Replace the fsmscheduler TS Process with pg_cron`}),(0,n.jsx)(t.td,{children:`Accepted`})]})]})]}),`
`,(0,n.jsxs)(t.p,{children:[`SPEC-001 (Polyglot Actor Workers for Compiled Languages via Local IPC) graduated
directly to
`,(0,n.jsx)(t.a,{href:`/docs/architecture/adr/adr-003-fsm-async-operation-polyglot-actor-execution-model`,children:`ADR-003`}),`
— see that ADR's "Supersedes" field.`]})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};