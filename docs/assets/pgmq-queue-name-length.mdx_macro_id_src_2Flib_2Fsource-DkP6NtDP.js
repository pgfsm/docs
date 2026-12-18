import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`Limitation: pgmq Queue Name Length (47 characters)`,description:`pgmq's internal table-name prefixing caps partitioned queue names at 47 characters, constraining FSM and async-operation naming conventions.`},i=`

## Root cause [#root-cause]

PostgreSQL identifiers are limited to **63 bytes**. pgmq internally prefixes
queue names when creating the backing table, consuming part of that budget:

| Queue type  | Internal table prefix | Prefix length | Max queue name length |
| ----------- | --------------------- | ------------- | --------------------- |
| Standard    | \`pgmq_q_\`             | 8 chars       | 55 chars              |
| Partitioned | \`template_pgmq_q_\`    | 16 chars      | **47 chars**          |

pgmq validates against the partitioned limit (the tighter one):

\`\`\`sql
-- packages/database-src/supabase/schemas/20241218134622_PGMQ_source.sql
IF length(queue_name) > 47 THEN
  RAISE EXCEPTION 'queue name is too long, maximum length is 47 characters';
END IF;
\`\`\`

## How queue names are built in fsm\\_core [#how-queue-names-are-built-in-fsm_core]

| FSM type                 | Queue name pattern                             | Example                                                        |
| ------------------------ | ---------------------------------------------- | -------------------------------------------------------------- |
| \`worker\` instance        | \`{fsm_instance_id}\` (UUID)                     | \`550e8400-e29b-41d4-a716-446655440000\` — 36 chars, always safe |
| \`internalAsyncOperation\` | \`{parentFsmName}_{parentFsmVersion}_{fsmName}\` | \`creditCheck_v01_verifyCredentials\`                            |
| \`sharedAsyncOperation\`   | \`sharedAsyncOperation_{fsmName}_{fsmVersion}\`  | \`sharedAsyncOperation_verifyCredentials_v01\`                   |

Source:
\`supabase/schemas/20250219134852_archive_from_fsm_instance_worker_v2.sql\`

## Where this limits FSM naming [#where-this-limits-fsm-naming]

\`internalAsyncOperation\` queues are the tightest: the name combines three
segments with two underscores.

\`\`\`
{parentFsmName} _ {parentFsmVersion} _ {fsmName}
                                               ^ must total ≤ 47 chars
\`\`\`

**Budget breakdown for \`internalAsyncOperation\` type:**

| Segment            | Chars used                | Budget consumed |
| ------------------ | ------------------------- | --------------- |
| \`parentFsmName\`    | variable                  | —               |
| \`_\` separator      | 1                         | —               |
| \`parentFsmVersion\` | variable (e.g. \`v01\` = 3) | —               |
| \`_\` separator      | 1                         | —               |
| \`fsmName\`          | variable                  | —               |
| **Total**          | **≤ 47**                  | **hard limit**  |

**Example that hits the limit:**

\`\`\`
longParentFsmName_v01_longPromiseFsmName
^^^^^^^^^^^^^^^^^     ^^^^^^^^^^^^^^^^^ 
      17 chars    + 3 +      17 chars   = 39 chars (ok)

veryLongParentFsmName_v01_veryLongPromiseName
      21 chars         + 3 +      21 chars   = 47 chars (exactly at limit)

veryLongParentFsmName_v01_veryLongPromiseNameX  ← 48 chars → runtime error
\`\`\`

## Impact [#impact]

* The error only surfaces **at runtime** when \`pgmq.create()\` is called — there
  is no client-side or compile-time validation.
* A failed queue creation causes the entire FSM instance operation to fail with
  a PostgreSQL exception.

## Mitigation [#mitigation]

* Keep \`fsmName\` and \`parentFsmName\` short — prefer abbreviated identifiers
  (e.g. \`ccCheck\` over \`creditCheck\`)
* Keep version strings short — \`v1\` rather than \`v1.0.0\`
* Add a naming convention rule: combined async-operation queue name
  (\`parentFsmName + _ + parentFsmVersion + _ + fsmName\`) must not exceed 47
  characters
* Future: add a check in the FSM compiler or
  \`create_async_op_queue_and_send_event_from_fsm_instance_id_v2\` to validate
  queue name length before calling \`pgmq.create()\`
`,a={contents:[{heading:`root-cause`,content:`PostgreSQL identifiers are limited to **63 bytes**. pgmq internally prefixes
queue names when creating the backing table, consuming part of that budget:`},{heading:`root-cause`,content:`Queue type`},{heading:`root-cause`,content:`Internal table prefix`},{heading:`root-cause`,content:`Prefix length`},{heading:`root-cause`,content:`Max queue name length`},{heading:`root-cause`,content:`Standard`},{heading:`root-cause`,content:"`pgmq_q_`"},{heading:`root-cause`,content:`8 chars`},{heading:`root-cause`,content:`55 chars`},{heading:`root-cause`,content:`Partitioned`},{heading:`root-cause`,content:"`template_pgmq_q_`"},{heading:`root-cause`,content:`16 chars`},{heading:`root-cause`,content:`**47 chars**`},{heading:`root-cause`,content:`pgmq validates against the partitioned limit (the tighter one):`},{heading:`how-queue-names-are-built-in-fsm_core`,content:`FSM type`},{heading:`how-queue-names-are-built-in-fsm_core`,content:`Queue name pattern`},{heading:`how-queue-names-are-built-in-fsm_core`,content:`Example`},{heading:`how-queue-names-are-built-in-fsm_core`,content:"`worker` instance"},{heading:`how-queue-names-are-built-in-fsm_core`,content:"`{fsm_instance_id}` (UUID)"},{heading:`how-queue-names-are-built-in-fsm_core`,content:"`550e8400-e29b-41d4-a716-446655440000` — 36 chars, always safe"},{heading:`how-queue-names-are-built-in-fsm_core`,content:"`internalAsyncOperation`"},{heading:`how-queue-names-are-built-in-fsm_core`,content:"`{parentFsmName}_{parentFsmVersion}_{fsmName}`"},{heading:`how-queue-names-are-built-in-fsm_core`,content:"`creditCheck_v01_verifyCredentials`"},{heading:`how-queue-names-are-built-in-fsm_core`,content:"`sharedAsyncOperation`"},{heading:`how-queue-names-are-built-in-fsm_core`,content:"`sharedAsyncOperation_{fsmName}_{fsmVersion}`"},{heading:`how-queue-names-are-built-in-fsm_core`,content:"`sharedAsyncOperation_verifyCredentials_v01`"},{heading:`how-queue-names-are-built-in-fsm_core`,content:"Source:\n`supabase/schemas/20250219134852_archive_from_fsm_instance_worker_v2.sql`"},{heading:`where-this-limits-fsm-naming`,content:"`internalAsyncOperation` queues are the tightest: the name combines three\nsegments with two underscores."},{heading:`where-this-limits-fsm-naming`,content:"**Budget breakdown for `internalAsyncOperation` type:**"},{heading:`where-this-limits-fsm-naming`,content:`Segment`},{heading:`where-this-limits-fsm-naming`,content:`Chars used`},{heading:`where-this-limits-fsm-naming`,content:`Budget consumed`},{heading:`where-this-limits-fsm-naming`,content:"`parentFsmName`"},{heading:`where-this-limits-fsm-naming`,content:`variable`},{heading:`where-this-limits-fsm-naming`,content:`—`},{heading:`where-this-limits-fsm-naming`,content:"`_` separator"},{heading:`where-this-limits-fsm-naming`,content:`1`},{heading:`where-this-limits-fsm-naming`,content:`—`},{heading:`where-this-limits-fsm-naming`,content:"`parentFsmVersion`"},{heading:`where-this-limits-fsm-naming`,content:"variable (e.g. `v01` = 3)"},{heading:`where-this-limits-fsm-naming`,content:`—`},{heading:`where-this-limits-fsm-naming`,content:"`_` separator"},{heading:`where-this-limits-fsm-naming`,content:`1`},{heading:`where-this-limits-fsm-naming`,content:`—`},{heading:`where-this-limits-fsm-naming`,content:"`fsmName`"},{heading:`where-this-limits-fsm-naming`,content:`variable`},{heading:`where-this-limits-fsm-naming`,content:`—`},{heading:`where-this-limits-fsm-naming`,content:`**Total**`},{heading:`where-this-limits-fsm-naming`,content:`**≤ 47**`},{heading:`where-this-limits-fsm-naming`,content:`**hard limit**`},{heading:`where-this-limits-fsm-naming`,content:`**Example that hits the limit:**`},{heading:`impact`,content:"The error only surfaces **at runtime** when `pgmq.create()` is called — there\nis no client-side or compile-time validation."},{heading:`impact`,content:`A failed queue creation causes the entire FSM instance operation to fail with
a PostgreSQL exception.`},{heading:`mitigation`,content:"Keep `fsmName` and `parentFsmName` short — prefer abbreviated identifiers\n(e.g. `ccCheck` over `creditCheck`)"},{heading:`mitigation`,content:"Keep version strings short — `v1` rather than `v1.0.0`"},{heading:`mitigation`,content:`Add a naming convention rule: combined async-operation queue name
(\`parentFsmName + _ + parentFsmVersion + _ + fsmName\`) must not exceed 47
characters`},{heading:`mitigation`,content:"Future: add a check in the FSM compiler or\n`create_async_op_queue_and_send_event_from_fsm_instance_id_v2` to validate\nqueue name length before calling `pgmq.create()`"}],headings:[{id:`root-cause`,content:`Root cause`},{id:`how-queue-names-are-built-in-fsm_core`,content:`How queue names are built in fsm_core`},{id:`where-this-limits-fsm-naming`,content:`Where this limits FSM naming`},{id:`impact`,content:`Impact`},{id:`mitigation`,content:`Mitigation`}]},o=[{depth:2,url:`#root-cause`,title:(0,n.jsx)(n.Fragment,{children:`Root cause`})},{depth:2,url:`#how-queue-names-are-built-in-fsm_core`,title:(0,n.jsx)(n.Fragment,{children:`How queue names are built in fsm_core`})},{depth:2,url:`#where-this-limits-fsm-naming`,title:(0,n.jsx)(n.Fragment,{children:`Where this limits FSM naming`})},{depth:2,url:`#impact`,title:(0,n.jsx)(n.Fragment,{children:`Impact`})},{depth:2,url:`#mitigation`,title:(0,n.jsx)(n.Fragment,{children:`Mitigation`})}];function s(e){let t={code:`code`,h2:`h2`,li:`li`,p:`p`,pre:`pre`,span:`span`,strong:`strong`,table:`table`,tbody:`tbody`,td:`td`,th:`th`,thead:`thead`,tr:`tr`,ul:`ul`,...e.components};return(0,n.jsxs)(n.Fragment,{children:[(0,n.jsx)(t.h2,{id:`root-cause`,children:`Root cause`}),`
`,(0,n.jsxs)(t.p,{children:[`PostgreSQL identifiers are limited to `,(0,n.jsx)(t.strong,{children:`63 bytes`}),`. pgmq internally prefixes
queue names when creating the backing table, consuming part of that budget:`]}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Queue type`}),(0,n.jsx)(t.th,{children:`Internal table prefix`}),(0,n.jsx)(t.th,{children:`Prefix length`}),(0,n.jsx)(t.th,{children:`Max queue name length`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Standard`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`pgmq_q_`})}),(0,n.jsx)(t.td,{children:`8 chars`}),(0,n.jsx)(t.td,{children:`55 chars`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Partitioned`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`template_pgmq_q_`})}),(0,n.jsx)(t.td,{children:`16 chars`}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`47 chars`})})]})]})]}),`
`,(0,n.jsx)(t.p,{children:`pgmq validates against the partitioned limit (the tighter one):`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`-- packages/database-src/supabase/schemas/20241218134622_PGMQ_source.sql`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`IF`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` length`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(queue_name) `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`>`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` 47`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` THEN`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`  RAISE EXCEPTION `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'queue name is too long, maximum length is 47 characters'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`END`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` IF`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]})]})})}),`
`,(0,n.jsx)(t.h2,{id:`how-queue-names-are-built-in-fsm_core`,children:`How queue names are built in fsm_core`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`FSM type`}),(0,n.jsx)(t.th,{children:`Queue name pattern`}),(0,n.jsx)(t.th,{children:`Example`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`worker`}),` instance`]}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`{fsm_instance_id}`}),` (UUID)`]}),(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`550e8400-e29b-41d4-a716-446655440000`}),` — 36 chars, always safe`]})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`internalAsyncOperation`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`{parentFsmName}_{parentFsmVersion}_{fsmName}`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`creditCheck_v01_verifyCredentials`})})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`sharedAsyncOperation`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`sharedAsyncOperation_{fsmName}_{fsmVersion}`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`sharedAsyncOperation_verifyCredentials_v01`})})]})]})]}),`
`,(0,n.jsxs)(t.p,{children:[`Source:
`,(0,n.jsx)(t.code,{children:`supabase/schemas/20250219134852_archive_from_fsm_instance_worker_v2.sql`})]}),`
`,(0,n.jsx)(t.h2,{id:`where-this-limits-fsm-naming`,children:`Where this limits FSM naming`}),`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.code,{children:`internalAsyncOperation`}),` queues are the tightest: the name combines three
segments with two underscores.`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`{parentFsmName} _ {parentFsmVersion} _ {fsmName}`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`                                               ^ must total ≤ 47 chars`})})]})})}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsxs)(t.strong,{children:[`Budget breakdown for `,(0,n.jsx)(t.code,{children:`internalAsyncOperation`}),` type:`]})}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Segment`}),(0,n.jsx)(t.th,{children:`Chars used`}),(0,n.jsx)(t.th,{children:`Budget consumed`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`parentFsmName`})}),(0,n.jsx)(t.td,{children:`variable`}),(0,n.jsx)(t.td,{children:`—`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`_`}),` separator`]}),(0,n.jsx)(t.td,{children:`1`}),(0,n.jsx)(t.td,{children:`—`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`parentFsmVersion`})}),(0,n.jsxs)(t.td,{children:[`variable (e.g. `,(0,n.jsx)(t.code,{children:`v01`}),` = 3)`]}),(0,n.jsx)(t.td,{children:`—`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsxs)(t.td,{children:[(0,n.jsx)(t.code,{children:`_`}),` separator`]}),(0,n.jsx)(t.td,{children:`1`}),(0,n.jsx)(t.td,{children:`—`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.code,{children:`fsmName`})}),(0,n.jsx)(t.td,{children:`variable`}),(0,n.jsx)(t.td,{children:`—`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`Total`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`≤ 47`})}),(0,n.jsx)(t.td,{children:(0,n.jsx)(t.strong,{children:`hard limit`})})]})]})]}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsx)(t.strong,{children:`Example that hits the limit:`})}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`longParentFsmName_v01_longPromiseFsmName`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`^^^^^^^^^^^^^^^^^     ^^^^^^^^^^^^^^^^^ `})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`      17 chars    + 3 +      17 chars   = 39 chars (ok)`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`veryLongParentFsmName_v01_veryLongPromiseName`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`      21 chars         + 3 +      21 chars   = 47 chars (exactly at limit)`})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{})}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`veryLongParentFsmName_v01_veryLongPromiseNameX  ← 48 chars → runtime error`})})]})})}),`
`,(0,n.jsx)(t.h2,{id:`impact`,children:`Impact`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`The error only surfaces `,(0,n.jsx)(t.strong,{children:`at runtime`}),` when `,(0,n.jsx)(t.code,{children:`pgmq.create()`}),` is called — there
is no client-side or compile-time validation.`]}),`
`,(0,n.jsx)(t.li,{children:`A failed queue creation causes the entire FSM instance operation to fail with
a PostgreSQL exception.`}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`mitigation`,children:`Mitigation`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`Keep `,(0,n.jsx)(t.code,{children:`fsmName`}),` and `,(0,n.jsx)(t.code,{children:`parentFsmName`}),` short — prefer abbreviated identifiers
(e.g. `,(0,n.jsx)(t.code,{children:`ccCheck`}),` over `,(0,n.jsx)(t.code,{children:`creditCheck`}),`)`]}),`
`,(0,n.jsxs)(t.li,{children:[`Keep version strings short — `,(0,n.jsx)(t.code,{children:`v1`}),` rather than `,(0,n.jsx)(t.code,{children:`v1.0.0`})]}),`
`,(0,n.jsxs)(t.li,{children:[`Add a naming convention rule: combined async-operation queue name
(`,(0,n.jsx)(t.code,{children:`parentFsmName + _ + parentFsmVersion + _ + fsmName`}),`) must not exceed 47
characters`]}),`
`,(0,n.jsxs)(t.li,{children:[`Future: add a check in the FSM compiler or
`,(0,n.jsx)(t.code,{children:`create_async_op_queue_and_send_event_from_fsm_instance_id_v2`}),` to validate
queue name length before calling `,(0,n.jsx)(t.code,{children:`pgmq.create()`})]}),`
`]})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};