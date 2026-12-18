import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`fsm-async-worker-ts`,description:`The superseded predecessor to fsm-core-async-op-worker, kept runnable for reference.`},i=`

\`fsm-async-worker-ts\` was the original async-operation worker. It is
superseded by
[fsm-core-async-op-worker](/docs/packages/fsm-core-async-op-worker) — kept
runnable for now, but no new work should target it. Unlike the current
gateway, it followed the same kube-style node-agent/scheduler split as the
FSM Sync-Operation Worker, and registered itself in its own DB tables
(\`async_operation_meta\`, \`async_operation_workerlet\`) rather than in-memory
over a sidecar socket.

See the
[Developer Guide's superseded \`fsm-async-worker-ts\` appendix](/docs/guides/developer-guide#appendix-superseded-fsm-async-worker-ts)
for the full comparison against \`fsm-core-async-op-worker\`, and the
[CLI usage guide](/docs/packages/fsm-async-worker-ts/guides/cli-usage) for
this package's own CLIs.
`,a={contents:[{heading:void 0,content:`\`fsm-async-worker-ts\` was the original async-operation worker. It is
superseded by
fsm-core-async-op-worker — kept
runnable for now, but no new work should target it. Unlike the current
gateway, it followed the same kube-style node-agent/scheduler split as the
FSM Sync-Operation Worker, and registered itself in its own DB tables
(\`async_operation_meta\`, \`async_operation_workerlet\`) rather than in-memory
over a sidecar socket.`},{heading:void 0,content:`See the
Developer Guide's superseded \`fsm-async-worker-ts\` appendix
for the full comparison against \`fsm-core-async-op-worker\`, and the
CLI usage guide for
this package's own CLIs.`}],headings:[]},o=[];function s(e){let t={a:`a`,code:`code`,p:`p`,...e.components};return(0,n.jsxs)(n.Fragment,{children:[(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.code,{children:`fsm-async-worker-ts`}),` was the original async-operation worker. It is
superseded by
`,(0,n.jsx)(t.a,{href:`/docs/packages/fsm-core-async-op-worker`,children:`fsm-core-async-op-worker`}),` — kept
runnable for now, but no new work should target it. Unlike the current
gateway, it followed the same kube-style node-agent/scheduler split as the
FSM Sync-Operation Worker, and registered itself in its own DB tables
(`,(0,n.jsx)(t.code,{children:`async_operation_meta`}),`, `,(0,n.jsx)(t.code,{children:`async_operation_workerlet`}),`) rather than in-memory
over a sidecar socket.`]}),`
`,(0,n.jsxs)(t.p,{children:[`See the
`,(0,n.jsxs)(t.a,{href:`/docs/guides/developer-guide#appendix-superseded-fsm-async-worker-ts`,children:[`Developer Guide's superseded `,(0,n.jsx)(t.code,{children:`fsm-async-worker-ts`}),` appendix`]}),`
for the full comparison against `,(0,n.jsx)(t.code,{children:`fsm-core-async-op-worker`}),`, and the
`,(0,n.jsx)(t.a,{href:`/docs/packages/fsm-async-worker-ts/guides/cli-usage`,children:`CLI usage guide`}),` for
this package's own CLIs.`]})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};