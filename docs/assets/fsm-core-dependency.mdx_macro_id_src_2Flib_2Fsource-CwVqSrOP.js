import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`fsm_core_dependency Helper Project`,description:`Helper Python project for installing the pgxn CLI and downloading PostgreSQL extensions needed for fsm_core development.`},i=`

## fsm\\_core\\_dependency Helper Project [#fsm_core_dependency-helper-project]

This Python project provides helper scripts and utilities to:

* Install the \`pgxn\` CLI (PostgreSQL Extension Network client) in your
  environment.
* Use \`pgxn\` to download and install PostgreSQL extensions such as \`pgmq\` that
  are required for \`fsm_core\` extension development and testing.

### Purpose [#purpose]

Some PostgreSQL extensions (like \`pgmq\`) are not available by default and must
be installed from external sources. This project streamlines the process by:

* Automating the installation of the \`pgxn\` CLI using Python tools (e.g., pip,
  uv, or requirements.txt).
* Providing scripts or instructions to fetch and install extensions needed for
  FSM development.

### Usage [#usage]

#### 1. Add pgxnclient to your project (using uv): [#1-add-pgxnclient-to-your-project-using-uv]

\`\`\`sh
uv add pgxnclient
\`\`\`

#### 2. Activate your virtual environment: [#2-activate-your-virtual-environment]

\`\`\`sh
source .venv/bin/activate
\`\`\`

#### 3. Download the pgmq extension using pgxnclient: [#3-download-the-pgmq-extension-using-pgxnclient]

\`\`\`sh
pgxnclient download pgmq
\`\`\`

#### 4. Install pgmq extension specifying the pg\\_config path [#4-install-pgmq-extension-specifying-the-pg_config-path]

\`\`\`sh
pgxnclient install pgmq --pg_config "$HOME/.pgrx/15.18/pgrx-install/bin/pg_config"
\`\`\`

You can now use the downloaded pgmq extension files as needed for fsm\\_core
development.
`,a={contents:[{heading:`fsm_core_dependency-helper-project`,content:`This Python project provides helper scripts and utilities to:`},{heading:`fsm_core_dependency-helper-project`,content:"Install the `pgxn` CLI (PostgreSQL Extension Network client) in your\nenvironment."},{heading:`fsm_core_dependency-helper-project`,content:"Use `pgxn` to download and install PostgreSQL extensions such as `pgmq` that\nare required for `fsm_core` extension development and testing."},{heading:`purpose`,content:"Some PostgreSQL extensions (like `pgmq`) are not available by default and must\nbe installed from external sources. This project streamlines the process by:"},{heading:`purpose`,content:"Automating the installation of the `pgxn` CLI using Python tools (e.g., pip,\nuv, or requirements.txt)."},{heading:`purpose`,content:`Providing scripts or instructions to fetch and install extensions needed for
FSM development.`},{heading:`4-install-pgmq-extension-specifying-the-pg_config-path`,content:`You can now use the downloaded pgmq extension files as needed for fsm\\_core
development.`}],headings:[{id:`fsm_core_dependency-helper-project`,content:`fsm_core_dependency Helper Project`},{id:`purpose`,content:`Purpose`},{id:`usage`,content:`Usage`},{id:`1-add-pgxnclient-to-your-project-using-uv`,content:`1\\. Add pgxnclient to your project (using uv):`},{id:`2-activate-your-virtual-environment`,content:`2\\. Activate your virtual environment:`},{id:`3-download-the-pgmq-extension-using-pgxnclient`,content:`3\\. Download the pgmq extension using pgxnclient:`},{id:`4-install-pgmq-extension-specifying-the-pg_config-path`,content:`4\\. Install pgmq extension specifying the pg_config path`}]},o=[{depth:2,url:`#fsm_core_dependency-helper-project`,title:(0,n.jsx)(n.Fragment,{children:`fsm_core_dependency Helper Project`})},{depth:3,url:`#purpose`,title:(0,n.jsx)(n.Fragment,{children:`Purpose`})},{depth:3,url:`#usage`,title:(0,n.jsx)(n.Fragment,{children:`Usage`})},{depth:4,url:`#1-add-pgxnclient-to-your-project-using-uv`,title:(0,n.jsx)(n.Fragment,{children:`1. Add pgxnclient to your project (using uv):`})},{depth:4,url:`#2-activate-your-virtual-environment`,title:(0,n.jsx)(n.Fragment,{children:`2. Activate your virtual environment:`})},{depth:4,url:`#3-download-the-pgmq-extension-using-pgxnclient`,title:(0,n.jsx)(n.Fragment,{children:`3. Download the pgmq extension using pgxnclient:`})},{depth:4,url:`#4-install-pgmq-extension-specifying-the-pg_config-path`,title:(0,n.jsx)(n.Fragment,{children:`4. Install pgmq extension specifying the pg_config path`})}];function s(e){let t={code:`code`,h2:`h2`,h3:`h3`,h4:`h4`,li:`li`,p:`p`,pre:`pre`,span:`span`,ul:`ul`,...e.components};return(0,n.jsxs)(n.Fragment,{children:[(0,n.jsx)(t.h2,{id:`fsm_core_dependency-helper-project`,children:`fsm_core_dependency Helper Project`}),`
`,(0,n.jsx)(t.p,{children:`This Python project provides helper scripts and utilities to:`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`Install the `,(0,n.jsx)(t.code,{children:`pgxn`}),` CLI (PostgreSQL Extension Network client) in your
environment.`]}),`
`,(0,n.jsxs)(t.li,{children:[`Use `,(0,n.jsx)(t.code,{children:`pgxn`}),` to download and install PostgreSQL extensions such as `,(0,n.jsx)(t.code,{children:`pgmq`}),` that
are required for `,(0,n.jsx)(t.code,{children:`fsm_core`}),` extension development and testing.`]}),`
`]}),`
`,(0,n.jsx)(t.h3,{id:`purpose`,children:`Purpose`}),`
`,(0,n.jsxs)(t.p,{children:[`Some PostgreSQL extensions (like `,(0,n.jsx)(t.code,{children:`pgmq`}),`) are not available by default and must
be installed from external sources. This project streamlines the process by:`]}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`Automating the installation of the `,(0,n.jsx)(t.code,{children:`pgxn`}),` CLI using Python tools (e.g., pip,
uv, or requirements.txt).`]}),`
`,(0,n.jsx)(t.li,{children:`Providing scripts or instructions to fetch and install extensions needed for
FSM development.`}),`
`]}),`
`,(0,n.jsx)(t.h3,{id:`usage`,children:`Usage`}),`
`,(0,n.jsx)(t.h4,{id:`1-add-pgxnclient-to-your-project-using-uv`,children:`1. Add pgxnclient to your project (using uv):`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`uv`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` add`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgxnclient`})]})})})}),`
`,(0,n.jsx)(t.h4,{id:`2-activate-your-virtual-environment`,children:`2. Activate your virtual environment:`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`source`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` .venv/bin/activate`})]})})})}),`
`,(0,n.jsx)(t.h4,{id:`3-download-the-pgmq-extension-using-pgxnclient`,children:`3. Download the pgmq extension using pgxnclient:`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`pgxnclient`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` download`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgmq`})]})})})}),`
`,(0,n.jsx)(t.h4,{id:`4-install-pgmq-extension-specifying-the-pg_config-path`,children:`4. Install pgmq extension specifying the pg_config path`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`pgxnclient`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` install`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgmq`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --pg_config`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` "`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`$HOME`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`/.pgrx/15.18/pgrx-install/bin/pg_config"`})]})})})}),`
`,(0,n.jsx)(t.p,{children:`You can now use the downloaded pgmq extension files as needed for fsm_core
development.`})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};