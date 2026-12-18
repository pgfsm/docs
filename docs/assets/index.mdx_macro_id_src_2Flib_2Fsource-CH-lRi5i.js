import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`pgFSM`,description:`A framework for running versioned finite state machines inside PostgreSQL.`},i=`

pgFSM is a framework for running versioned finite state machines inside
PostgreSQL. State machines are defined once as a JSON schema, compiled into
the database, and then driven forward by sending events through SQL
functions — PostgreSQL is the source of truth for every state, transition,
guard, and event in the system.

An out-of-band worker fleet drives instances forward without the database (or
any HTTP API) ever blocking on worker lifecycle: sync operation logic
(actions, guards, delays) runs inline, while async operation logic (actors)
is dispatched to polyglot (TypeScript/Python/Rust/Go) workers through an
Activity Gateway.

<Cards>
  <Card title="Getting Started" href="/docs/getting-started" />

  <Card title="Guides" href="/docs/guides/developer-guide" />

  <Card title="Architecture" href="/docs/architecture/schema-change-propagation" />

  <Card title="Packages" href="/docs/packages" />

  <Card title="Apps" href="/docs/apps" />
</Cards>
`,a={contents:[{heading:void 0,content:`pgFSM is a framework for running versioned finite state machines inside
PostgreSQL. State machines are defined once as a JSON schema, compiled into
the database, and then driven forward by sending events through SQL
functions — PostgreSQL is the source of truth for every state, transition,
guard, and event in the system.`},{heading:void 0,content:`An out-of-band worker fleet drives instances forward without the database (or
any HTTP API) ever blocking on worker lifecycle: sync operation logic
(actions, guards, delays) runs inline, while async operation logic (actors)
is dispatched to polyglot (TypeScript/Python/Rust/Go) workers through an
Activity Gateway.`},{heading:void 0,content:`<Card title="Getting Started" href="/docs/getting-started" />`},{heading:void 0,content:`<Card title="Guides" href="/docs/guides/developer-guide" />`},{heading:void 0,content:`<Card title="Architecture" href="/docs/architecture/schema-change-propagation" />`},{heading:void 0,content:`<Card title="Packages" href="/docs/packages" />`},{heading:void 0,content:`<Card title="Apps" href="/docs/apps" />`}],headings:[]},o=[];function s(e){let t={p:`p`,...e.components},{Card:r,Cards:i}=t;return r||l(`Card`,!0),i||l(`Cards`,!0),(0,n.jsxs)(n.Fragment,{children:[(0,n.jsx)(t.p,{children:`pgFSM is a framework for running versioned finite state machines inside
PostgreSQL. State machines are defined once as a JSON schema, compiled into
the database, and then driven forward by sending events through SQL
functions — PostgreSQL is the source of truth for every state, transition,
guard, and event in the system.`}),`
`,(0,n.jsx)(t.p,{children:`An out-of-band worker fleet drives instances forward without the database (or
any HTTP API) ever blocking on worker lifecycle: sync operation logic
(actions, guards, delays) runs inline, while async operation logic (actors)
is dispatched to polyglot (TypeScript/Python/Rust/Go) workers through an
Activity Gateway.`}),`
`,(0,n.jsxs)(i,{children:[(0,n.jsx)(r,{title:`Getting Started`,href:`/docs/getting-started`}),(0,n.jsx)(r,{title:`Guides`,href:`/docs/guides/developer-guide`}),(0,n.jsx)(r,{title:`Architecture`,href:`/docs/architecture/schema-change-propagation`}),(0,n.jsx)(r,{title:`Packages`,href:`/docs/packages`}),(0,n.jsx)(r,{title:`Apps`,href:`/docs/apps`})]})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}function l(e,t){throw Error(`Expected `+(t?`component`:`object`)+" `"+e+"` to be defined: you likely forgot to import, pass, or provide it.")}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};