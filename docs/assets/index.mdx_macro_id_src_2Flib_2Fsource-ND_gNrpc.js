import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`FSM Postgres Extension`,description:`An unadopted Rust/pgrx PostgreSQL extension explored as an alternative to the SQL/PL/pgSQL migrations in database-src.`},i=`

## FSM Postgres Extension [#fsm-postgres-extension]

> **Not currently used.** The project uses SQL/PL/pgSQL migrations in
> \`packages/database-src/\` instead. This Rust/pgrx extension was explored but
> not adopted — see the
> [Extension Language ADR](/docs/packages/database-src-extension/adr/adr-001-language-to-use-for-pg-extension)
> for the decision rationale.

This project is a PostgreSQL extension for FSM (Finite State Machine) built with
Rust via pgrx.

### About [#about]

The extension provides custom functionality to support FSM operations directly
within a PostgreSQL database environment.

### Getting Started [#getting-started]

1. **Initialize pgrx:**

   * Follow the instructions in \`pgrx-help.md\` to initialize pgrx for your
     desired PostgreSQL version. For example:
     \`\`\`sh
     cargo pgrx init --pg15 'download'
     \`\`\`
   * The \`download\` option sets up PostgreSQL in your \`$HOME/.pgrx\` directory.
   * To re-create the pg15 environment, use:
     \`\`\`sh
     cargo pgrx init --pg15 'download' --force
     \`\`\`

   #### Managing pgrx environments [#managing-pgrx-environments]

   * Check the status of your pgrx-managed PostgreSQL instances:
     \`\`\`sh
     cargo pgrx status
     \`\`\`
   * Stop the instance:
     \`\`\`sh
     cargo pgrx stop
     \`\`\`
   * Start the instance:
     \`\`\`sh
     cargo pgrx start
     \`\`\`
   * Get the installed PostgreSQL version for pg15:
     \`\`\`sh
     cargo pgrx info version pg15
     # Output: 15.18
     \`\`\`
   * Get the installation path for pg15:
     \`\`\`sh
     cargo pgrx info path pg15
     # Output: $HOME/.pgrx/15.18/pgrx-install
     \`\`\`
   * Get the pg\\_config path for pg15:
     \`\`\`sh
     cargo pgrx info pg-config pg15
     # Output: $HOME/.pgrx/15.18/pgrx-install/bin/pg_config
     \`\`\`

   #### Connect to pg15 and check extensions [#connect-to-pg15-and-check-extensions]

   * Connect to the pg15 instance using pgrx:
     \`\`\`sh
     cargo pgrx connect
     \`\`\`
     This opens a psql session connected to your local pg15 instance.

   * To check installed extensions in your database, run in psql:
     \`\`\`sql
     SELECT * FROM pg_extension;
     \`\`\`

   * To see available extension versions (e.g., for fsm):
     \`\`\`sql
     SELECT * FROM pg_available_extension_versions WHERE name LIKE '%fsm%';
     \`\`\`

2. **Create a new extension:**
   * Use the following command to scaffold a new extension:
     \`\`\`sh
     cargo pgrx new fsm_core
     \`\`\`

### Daily Development Workflow [#daily-development-workflow]

#### Prerequisites [#prerequisites]

Before starting the extension in a development environment, ensure the following
PostgreSQL extensions are available:

1. **Dependencies:**
   * \`fsm_core\` depends on the \`ltree\` and \`pgmq\` extensions.
2. **ltree:**
   * \`ltree\` is available on most PostgreSQL servers as a built-in extension.
     You can usually install it with:
     \`\`\`sql
     CREATE EXTENSION ltree;
     \`\`\`
3. **pgmq:**
   * \`pgmq\` is not installed by default. There are several ways to install it:

   * **a. Install via the \`pgxn\` CLI:** See the detailed instructions in the
     \`fsm_core_dependency/README.md\` file for installing the \`pgxn\` CLI and
     using it to install extensions like \`pgmq\`.

     Alternatively, you can use \`uvx\` to run \`pgxnclient\` directly from your
     Python environment:

     **Examples:**

     \`\`\`sh
     # Download the pgmq extension package
     uvx pgxnclient download pgmq

     # Show help for install command
     uvx pgxnclient install --help

     # Install pgmq extension specifying the pg_config path
     uvx pgxnclient install pgmq --pg_config "$HOME/.pgrx/15.18/pgrx-install/bin/pg_config"
     \`\`\`

     * **b. Clone and build from source:** Clone the \`pgmq\` repository, build
       it, and place the resulting files into your PostgreSQL extension
       directory. See the [pgmq GitHub repo](https://github.com/tembo-io/pgmq)
       for build instructions.

     * **c. Download and install via SQL:**
       1. Download the \`pgmq\` SQL file from the
          [pgmq releases page](https://github.com/tembo-io/pgmq/releases), or
          use the provided shell script to automate this process.
       2. **Automated download:**
          * Use the \`download_pgmq.sh\` script provided in the \`fsm_core\`
            directory to download the required \`pgmq.sql\` file for a specific
            version.
          * The script takes the desired pgmq version as an argument (e.g.,
            \`v1.11.0\`).
          * It will download the SQL file from the official pgmq GitHub
            repository and place it in the \`sql\` folder next to
            \`fsm_core--1.0-base-pgmq-v1.11.0.sql\`.
          * Example usage:
            \`\`\`sh
            ./download_pgmq.sh --PGMQ_VERSION "v1.11.0"
            \`\`\`
          * This will download:
            [https://github.com/pgmq/pgmq/blob/v1.11.0/pgmq-extension/sql/pgmq.sql](https://github.com/pgmq/pgmq/blob/v1.11.0/pgmq-extension/sql/pgmq.sql)
            and save it as \`fsm_core--1.0-base-pgmq-v1.11.0\` in the \`sql\`
            directory.

***

To run and test your extension during development:

1. **Start the extension in a development environment:**
   \`\`\`sh
   cargo pgrx run
   \`\`\`
   This command launches a local PostgreSQL instance with your extension
   installed and gives you a \`psql\` session. You can verify the extension is
   available by running:
   \`\`\`sql
   SELECT * FROM pg_extension;
   SELECT * FROM pg_available_extension_versions WHERE name = 'fsm_core';
   \`\`\`

2. **Load the extension in psql:**
   \`\`\`sql
   CREATE EXTENSION fsm_core CASCADE;
   SELECT hello_fsm_core();
   SELECT fsm_core.hello('BOB');
   \`\`\`
   * \`CREATE EXTENSION fsm_core CASCADE;\` loads your extension and, with
     CASCADE, will also load any extensions required by your SQL file (such as
     \`ltree\` and \`pgmq\`).
   * \`SELECT hello_fsm_core();\` runs a sample function provided by the
     extension, implemented in Rust.
   * \`SELECT fsm_core.hello('BOB');\` runs a sample function provided by the
     extension, implemented in SQL.

3. **Package the extension**

   \`\`\`sh
   cargo pgrx package --pg-config "$HOME/.pgrx/15.18/pgrx-install/bin/pg_config"
   \`\`\`

Refer to your extension's source code for more available functions and usage
examples.

### Technology [#technology]

* **Language:** Rust
* **Toolchain:** [cargo-pgrx](https://github.com/pgcentralfoundation/pgrx) (Rust
  toolchain for building PostgreSQL extensions)

***

For more details on building and using this extension, refer to the official cargo-pgrx documentation and the project source code.

### Rust Version Management [#rust-version-management]

The Rust version is managed by \`.prototools\`, which is created using the command:

\`\`\`
proto install rust --pin local
\`\`\`

## This ensures consistent Rust versioning across development environments. [#this-ensures-consistent-rust-versioning-across-development-environments]

### Testing [#testing]

See [\`TESTING.md\`](/docs/packages/database-src-extension/testing) for the full testing guide covering pgrx unit
tests, pg\\_regress, interactive smoke tests, and how to build and validate the
packaged extension.
`,a={contents:[{heading:`fsm-postgres-extension`,content:`> **Not currently used.** The project uses SQL/PL/pgSQL migrations in
> \`packages/database-src/\` instead. This Rust/pgrx extension was explored but
> not adopted — see the
> Extension Language ADR
> for the decision rationale.`},{heading:`fsm-postgres-extension`,content:`This project is a PostgreSQL extension for FSM (Finite State Machine) built with
Rust via pgrx.`},{heading:`about`,content:`The extension provides custom functionality to support FSM operations directly
within a PostgreSQL database environment.`},{heading:`getting-started`,content:`**Initialize pgrx:**`},{heading:`getting-started`,content:"Follow the instructions in `pgrx-help.md` to initialize pgrx for your\ndesired PostgreSQL version. For example:"},{heading:`getting-started`,content:"The `download` option sets up PostgreSQL in your `$HOME/.pgrx` directory."},{heading:`getting-started`,content:`To re-create the pg15 environment, use:`},{heading:`managing-pgrx-environments`,content:`Check the status of your pgrx-managed PostgreSQL instances:`},{heading:`managing-pgrx-environments`,content:`Stop the instance:`},{heading:`managing-pgrx-environments`,content:`Start the instance:`},{heading:`managing-pgrx-environments`,content:`Get the installed PostgreSQL version for pg15:`},{heading:`managing-pgrx-environments`,content:`Get the installation path for pg15:`},{heading:`managing-pgrx-environments`,content:`Get the pg\\_config path for pg15:`},{heading:`connect-to-pg15-and-check-extensions`,content:`Connect to the pg15 instance using pgrx:`},{heading:`connect-to-pg15-and-check-extensions`,content:`This opens a psql session connected to your local pg15 instance.`},{heading:`connect-to-pg15-and-check-extensions`,content:`To check installed extensions in your database, run in psql:`},{heading:`connect-to-pg15-and-check-extensions`,content:`To see available extension versions (e.g., for fsm):`},{heading:`connect-to-pg15-and-check-extensions`,content:`**Create a new extension:**`},{heading:`connect-to-pg15-and-check-extensions`,content:`Use the following command to scaffold a new extension:`},{heading:`prerequisites`,content:`Before starting the extension in a development environment, ensure the following
PostgreSQL extensions are available:`},{heading:`prerequisites`,content:`**Dependencies:**`},{heading:`prerequisites`,content:"`fsm_core` depends on the `ltree` and `pgmq` extensions."},{heading:`prerequisites`,content:`**ltree:**`},{heading:`prerequisites`,content:"`ltree` is available on most PostgreSQL servers as a built-in extension.\nYou can usually install it with:"},{heading:`prerequisites`,content:`**pgmq:**`},{heading:`prerequisites`,content:"`pgmq` is not installed by default. There are several ways to install it:"},{heading:`prerequisites`,content:"**a. Install via the `pgxn` CLI:** See the detailed instructions in the\n`fsm_core_dependency/README.md` file for installing the `pgxn` CLI and\nusing it to install extensions like `pgmq`."},{heading:`prerequisites`,content:"Alternatively, you can use `uvx` to run `pgxnclient` directly from your\nPython environment:"},{heading:`prerequisites`,content:`**Examples:**`},{heading:`prerequisites`,content:`**b. Clone and build from source:** Clone the \`pgmq\` repository, build
it, and place the resulting files into your PostgreSQL extension
directory. See the pgmq GitHub repo
for build instructions.`},{heading:`prerequisites`,content:`**c. Download and install via SQL:**`},{heading:`prerequisites`,content:`Download the \`pgmq\` SQL file from the
pgmq releases page, or
use the provided shell script to automate this process.`},{heading:`prerequisites`,content:`**Automated download:**`},{heading:`prerequisites`,content:"Use the `download_pgmq.sh` script provided in the `fsm_core`\ndirectory to download the required `pgmq.sql` file for a specific\nversion."},{heading:`prerequisites`,content:"The script takes the desired pgmq version as an argument (e.g.,\n`v1.11.0`)."},{heading:`prerequisites`,content:"It will download the SQL file from the official pgmq GitHub\nrepository and place it in the `sql` folder next to\n`fsm_core--1.0-base-pgmq-v1.11.0.sql`."},{heading:`prerequisites`,content:`Example usage:`},{heading:`prerequisites`,content:"This will download:\nhttps\\://github.com/pgmq/pgmq/blob/v1.11.0/pgmq-extension/sql/pgmq.sql\nand save it as `fsm_core--1.0-base-pgmq-v1.11.0` in the `sql`\ndirectory."},{heading:`prerequisites`,content:`To run and test your extension during development:`},{heading:`prerequisites`,content:`**Start the extension in a development environment:**`},{heading:`prerequisites`,content:`This command launches a local PostgreSQL instance with your extension
installed and gives you a \`psql\` session. You can verify the extension is
available by running:`},{heading:`prerequisites`,content:`**Load the extension in psql:**`},{heading:`prerequisites`,content:"`CREATE EXTENSION fsm_core CASCADE;` loads your extension and, with\nCASCADE, will also load any extensions required by your SQL file (such as\n`ltree` and `pgmq`)."},{heading:`prerequisites`,content:"`SELECT hello_fsm_core();` runs a sample function provided by the\nextension, implemented in Rust."},{heading:`prerequisites`,content:"`SELECT fsm_core.hello('BOB');` runs a sample function provided by the\nextension, implemented in SQL."},{heading:`prerequisites`,content:`**Package the extension**`},{heading:`prerequisites`,content:`Refer to your extension's source code for more available functions and usage
examples.`},{heading:`technology`,content:`**Language:** Rust`},{heading:`technology`,content:`**Toolchain:** cargo-pgrx (Rust
toolchain for building PostgreSQL extensions)`},{heading:`technology`,content:`For more details on building and using this extension, refer to the official cargo-pgrx documentation and the project source code.`},{heading:`rust-version-management`,content:"The Rust version is managed by `.prototools`, which is created using the command:"},{heading:`testing`,content:`See \`TESTING.md\` for the full testing guide covering pgrx unit
tests, pg\\_regress, interactive smoke tests, and how to build and validate the
packaged extension.`}],headings:[{id:`fsm-postgres-extension`,content:`FSM Postgres Extension`},{id:`about`,content:`About`},{id:`getting-started`,content:`Getting Started`},{id:`managing-pgrx-environments`,content:`Managing pgrx environments`},{id:`connect-to-pg15-and-check-extensions`,content:`Connect to pg15 and check extensions`},{id:`daily-development-workflow`,content:`Daily Development Workflow`},{id:`prerequisites`,content:`Prerequisites`},{id:`technology`,content:`Technology`},{id:`rust-version-management`,content:`Rust Version Management`},{id:`this-ensures-consistent-rust-versioning-across-development-environments`,content:`This ensures consistent Rust versioning across development environments.`},{id:`testing`,content:`Testing`}]},o=[{depth:2,url:`#fsm-postgres-extension`,title:(0,n.jsx)(n.Fragment,{children:`FSM Postgres Extension`})},{depth:3,url:`#about`,title:(0,n.jsx)(n.Fragment,{children:`About`})},{depth:3,url:`#getting-started`,title:(0,n.jsx)(n.Fragment,{children:`Getting Started`})},{depth:4,url:`#managing-pgrx-environments`,title:(0,n.jsx)(n.Fragment,{children:`Managing pgrx environments`})},{depth:4,url:`#connect-to-pg15-and-check-extensions`,title:(0,n.jsx)(n.Fragment,{children:`Connect to pg15 and check extensions`})},{depth:3,url:`#daily-development-workflow`,title:(0,n.jsx)(n.Fragment,{children:`Daily Development Workflow`})},{depth:4,url:`#prerequisites`,title:(0,n.jsx)(n.Fragment,{children:`Prerequisites`})},{depth:3,url:`#technology`,title:(0,n.jsx)(n.Fragment,{children:`Technology`})},{depth:3,url:`#rust-version-management`,title:(0,n.jsx)(n.Fragment,{children:`Rust Version Management`})},{depth:2,url:`#this-ensures-consistent-rust-versioning-across-development-environments`,title:(0,n.jsx)(n.Fragment,{children:`This ensures consistent Rust versioning across development environments.`})},{depth:3,url:`#testing`,title:(0,n.jsx)(n.Fragment,{children:`Testing`})}];function s(e){let t={a:`a`,blockquote:`blockquote`,code:`code`,h2:`h2`,h3:`h3`,h4:`h4`,hr:`hr`,li:`li`,ol:`ol`,p:`p`,pre:`pre`,span:`span`,strong:`strong`,ul:`ul`,...e.components};return(0,n.jsxs)(n.Fragment,{children:[(0,n.jsx)(t.h2,{id:`fsm-postgres-extension`,children:`FSM Postgres Extension`}),`
`,(0,n.jsxs)(t.blockquote,{children:[`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`Not currently used.`}),` The project uses SQL/PL/pgSQL migrations in
`,(0,n.jsx)(t.code,{children:`packages/database-src/`}),` instead. This Rust/pgrx extension was explored but
not adopted — see the
`,(0,n.jsx)(t.a,{href:`/docs/packages/database-src-extension/adr/adr-001-language-to-use-for-pg-extension`,children:`Extension Language ADR`}),`
for the decision rationale.`]}),`
`]}),`
`,(0,n.jsx)(t.p,{children:`This project is a PostgreSQL extension for FSM (Finite State Machine) built with
Rust via pgrx.`}),`
`,(0,n.jsx)(t.h3,{id:`about`,children:`About`}),`
`,(0,n.jsx)(t.p,{children:`The extension provides custom functionality to support FSM operations directly
within a PostgreSQL database environment.`}),`
`,(0,n.jsx)(t.h3,{id:`getting-started`,children:`Getting Started`}),`
`,(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsx)(t.p,{children:(0,n.jsx)(t.strong,{children:`Initialize pgrx:`})}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`Follow the instructions in `,(0,n.jsx)(t.code,{children:`pgrx-help.md`}),` to initialize pgrx for your
desired PostgreSQL version. For example:`,`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`cargo`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgrx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` init`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --pg15`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` 'download'`})]})})})}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`The `,(0,n.jsx)(t.code,{children:`download`}),` option sets up PostgreSQL in your `,(0,n.jsx)(t.code,{children:`$HOME/.pgrx`}),` directory.`]}),`
`,(0,n.jsxs)(t.li,{children:[`To re-create the pg15 environment, use:`,`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`cargo`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgrx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` init`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --pg15`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` 'download'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --force`})]})})})}),`
`]}),`
`]}),`
`,(0,n.jsx)(t.h4,{id:`managing-pgrx-environments`,children:`Managing pgrx environments`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`Check the status of your pgrx-managed PostgreSQL instances:`,`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`cargo`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgrx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` status`})]})})})}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`Stop the instance:`,`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`cargo`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgrx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` stop`})]})})})}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`Start the instance:`,`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`cargo`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgrx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` start`})]})})})}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`Get the installed PostgreSQL version for pg15:`,`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`cargo`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgrx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` info`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` version`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pg15`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Output: 15.18`})})]})})}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`Get the installation path for pg15:`,`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`cargo`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgrx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` info`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` path`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pg15`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Output: $HOME/.pgrx/15.18/pgrx-install`})})]})})}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`Get the pg_config path for pg15:`,`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`cargo`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgrx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` info`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pg-config`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pg15`})]}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Output: $HOME/.pgrx/15.18/pgrx-install/bin/pg_config`})})]})})}),`
`]}),`
`]}),`
`,(0,n.jsx)(t.h4,{id:`connect-to-pg15-and-check-extensions`,children:`Connect to pg15 and check extensions`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsx)(t.p,{children:`Connect to the pg15 instance using pgrx:`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`cargo`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgrx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` connect`})]})})})}),`
`,(0,n.jsx)(t.p,{children:`This opens a psql session connected to your local pg15 instance.`}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsx)(t.p,{children:`To check installed extensions in your database, run in psql:`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`SELECT`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` *`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` FROM`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` pg_extension;`})]})})})}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsx)(t.p,{children:`To see available extension versions (e.g., for fsm):`}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`SELECT`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` *`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` FROM`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` pg_available_extension_versions `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`WHERE`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` name`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` LIKE`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` '%fsm%'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]})})})}),`
`]}),`
`]}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsx)(t.p,{children:(0,n.jsx)(t.strong,{children:`Create a new extension:`})}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`Use the following command to scaffold a new extension:`,`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`cargo`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgrx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` new`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` fsm_core`})]})})})}),`
`]}),`
`]}),`
`]}),`
`]}),`
`,(0,n.jsx)(t.h3,{id:`daily-development-workflow`,children:`Daily Development Workflow`}),`
`,(0,n.jsx)(t.h4,{id:`prerequisites`,children:`Prerequisites`}),`
`,(0,n.jsx)(t.p,{children:`Before starting the extension in a development environment, ensure the following
PostgreSQL extensions are available:`}),`
`,(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Dependencies:`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`fsm_core`}),` depends on the `,(0,n.jsx)(t.code,{children:`ltree`}),` and `,(0,n.jsx)(t.code,{children:`pgmq`}),` extensions.`]}),`
`]}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`ltree:`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`ltree`}),` is available on most PostgreSQL servers as a built-in extension.
You can usually install it with:`,`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`CREATE`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` EXTENSION ltree;`})]})})})}),`
`]}),`
`]}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`pgmq:`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.code,{children:`pgmq`}),` is not installed by default. There are several ways to install it:`]}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsxs)(t.strong,{children:[`a. Install via the `,(0,n.jsx)(t.code,{children:`pgxn`}),` CLI:`]}),` See the detailed instructions in the
`,(0,n.jsx)(t.code,{children:`fsm_core_dependency/README.md`}),` file for installing the `,(0,n.jsx)(t.code,{children:`pgxn`}),` CLI and
using it to install extensions like `,(0,n.jsx)(t.code,{children:`pgmq`}),`.`]}),`
`,(0,n.jsxs)(t.p,{children:[`Alternatively, you can use `,(0,n.jsx)(t.code,{children:`uvx`}),` to run `,(0,n.jsx)(t.code,{children:`pgxnclient`}),` directly from your
Python environment:`]}),`
`,(0,n.jsx)(t.p,{children:(0,n.jsx)(t.strong,{children:`Examples:`})}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Download the pgmq extension package`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`uvx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgxnclient`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` download`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgmq`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Show help for install command`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`uvx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgxnclient`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` install`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --help`})]}),`
`,(0,n.jsx)(t.span,{className:`line`}),`
`,(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{style:{"--shiki-light":`#6A737D`,"--shiki-dark":`#6A737D`},children:`# Install pgmq extension specifying the pg_config path`})}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`uvx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgxnclient`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` install`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgmq`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --pg_config`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` "`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`$HOME`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`/.pgrx/15.18/pgrx-install/bin/pg_config"`})]})]})})}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsxs)(t.p,{children:[(0,n.jsx)(t.strong,{children:`b. Clone and build from source:`}),` Clone the `,(0,n.jsx)(t.code,{children:`pgmq`}),` repository, build
it, and place the resulting files into your PostgreSQL extension
directory. See the `,(0,n.jsx)(t.a,{href:`https://github.com/tembo-io/pgmq`,children:`pgmq GitHub repo`}),`
for build instructions.`]}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsx)(t.p,{children:(0,n.jsx)(t.strong,{children:`c. Download and install via SQL:`})}),`
`,(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsxs)(t.li,{children:[`Download the `,(0,n.jsx)(t.code,{children:`pgmq`}),` SQL file from the
`,(0,n.jsx)(t.a,{href:`https://github.com/tembo-io/pgmq/releases`,children:`pgmq releases page`}),`, or
use the provided shell script to automate this process.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Automated download:`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[`Use the `,(0,n.jsx)(t.code,{children:`download_pgmq.sh`}),` script provided in the `,(0,n.jsx)(t.code,{children:`fsm_core`}),`
directory to download the required `,(0,n.jsx)(t.code,{children:`pgmq.sql`}),` file for a specific
version.`]}),`
`,(0,n.jsxs)(t.li,{children:[`The script takes the desired pgmq version as an argument (e.g.,
`,(0,n.jsx)(t.code,{children:`v1.11.0`}),`).`]}),`
`,(0,n.jsxs)(t.li,{children:[`It will download the SQL file from the official pgmq GitHub
repository and place it in the `,(0,n.jsx)(t.code,{children:`sql`}),` folder next to
`,(0,n.jsx)(t.code,{children:`fsm_core--1.0-base-pgmq-v1.11.0.sql`}),`.`]}),`
`,(0,n.jsxs)(t.li,{children:[`Example usage:`,`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`./download_pgmq.sh`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --PGMQ_VERSION`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` "v1.11.0"`})]})})})}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`This will download:
`,(0,n.jsx)(t.a,{href:`https://github.com/pgmq/pgmq/blob/v1.11.0/pgmq-extension/sql/pgmq.sql`,children:`https://github.com/pgmq/pgmq/blob/v1.11.0/pgmq-extension/sql/pgmq.sql`}),`
and save it as `,(0,n.jsx)(t.code,{children:`fsm_core--1.0-base-pgmq-v1.11.0`}),` in the `,(0,n.jsx)(t.code,{children:`sql`}),`
directory.`]}),`
`]}),`
`]}),`
`]}),`
`]}),`
`]}),`
`]}),`
`]}),`
`]}),`
`]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.p,{children:`To run and test your extension during development:`}),`
`,(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsx)(t.p,{children:(0,n.jsx)(t.strong,{children:`Start the extension in a development environment:`})}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`cargo`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgrx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` run`})]})})})}),`
`,(0,n.jsxs)(t.p,{children:[`This command launches a local PostgreSQL instance with your extension
installed and gives you a `,(0,n.jsx)(t.code,{children:`psql`}),` session. You can verify the extension is
available by running:`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`SELECT`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` *`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` FROM`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` pg_extension;`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`SELECT`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` *`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` FROM`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` pg_available_extension_versions `}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`WHERE`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` name`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:` =`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` 'fsm_core'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`;`})]})]})})}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsx)(t.p,{children:(0,n.jsx)(t.strong,{children:`Load the extension in psql:`})}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsxs)(t.code,{children:[(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`CREATE`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` EXTENSION fsm_core CASCADE;`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`SELECT`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:` hello_fsm_core();`})]}),`
`,(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#D73A49`,"--shiki-dark":`#F97583`},children:`SELECT`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` fsm_core`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`.`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:`hello`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`(`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`'BOB'`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`);`})]})]})})}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`CREATE EXTENSION fsm_core CASCADE;`}),` loads your extension and, with
CASCADE, will also load any extensions required by your SQL file (such as
`,(0,n.jsx)(t.code,{children:`ltree`}),` and `,(0,n.jsx)(t.code,{children:`pgmq`}),`).`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`SELECT hello_fsm_core();`}),` runs a sample function provided by the
extension, implemented in Rust.`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.code,{children:`SELECT fsm_core.hello('BOB');`}),` runs a sample function provided by the
extension, implemented in SQL.`]}),`
`]}),`
`]}),`
`,(0,n.jsxs)(t.li,{children:[`
`,(0,n.jsx)(t.p,{children:(0,n.jsx)(t.strong,{children:`Package the extension`})}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="m 4,4 a 1,1 0 0 0 -0.7070312,0.2929687 1,1 0 0 0 0,1.4140625 L 8.5859375,11 3.2929688,16.292969 a 1,1 0 0 0 0,1.414062 1,1 0 0 0 1.4140624,0 l 5.9999998,-6 a 1.0001,1.0001 0 0 0 0,-1.414062 L 4.7070312,4.2929687 A 1,1 0 0 0 4,4 Z m 8,14 a 1,1 0 0 0 -1,1 1,1 0 0 0 1,1 h 8 a 1,1 0 0 0 1,-1 1,1 0 0 0 -1,-1 z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsxs)(t.span,{className:`line`,children:[(0,n.jsx)(t.span,{style:{"--shiki-light":`#6F42C1`,"--shiki-dark":`#B392F0`},children:`cargo`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` pgrx`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` package`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#005CC5`,"--shiki-dark":`#79B8FF`},children:` --pg-config`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:` "`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#24292E`,"--shiki-dark":`#E1E4E8`},children:`$HOME`}),(0,n.jsx)(t.span,{style:{"--shiki-light":`#032F62`,"--shiki-dark":`#9ECBFF`},children:`/.pgrx/15.18/pgrx-install/bin/pg_config"`})]})})})}),`
`]}),`
`]}),`
`,(0,n.jsx)(t.p,{children:`Refer to your extension's source code for more available functions and usage
examples.`}),`
`,(0,n.jsx)(t.h3,{id:`technology`,children:`Technology`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Language:`}),` Rust`]}),`
`,(0,n.jsxs)(t.li,{children:[(0,n.jsx)(t.strong,{children:`Toolchain:`}),` `,(0,n.jsx)(t.a,{href:`https://github.com/pgcentralfoundation/pgrx`,children:`cargo-pgrx`}),` (Rust
toolchain for building PostgreSQL extensions)`]}),`
`]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.p,{children:`For more details on building and using this extension, refer to the official cargo-pgrx documentation and the project source code.`}),`
`,(0,n.jsx)(t.h3,{id:`rust-version-management`,children:`Rust Version Management`}),`
`,(0,n.jsxs)(t.p,{children:[`The Rust version is managed by `,(0,n.jsx)(t.code,{children:`.prototools`}),`, which is created using the command:`]}),`
`,(0,n.jsx)(n.Fragment,{children:(0,n.jsx)(t.pre,{className:`shiki shiki-themes github-light github-dark`,style:{"--shiki-light":`#24292e`,"--shiki-dark":`#e1e4e8`,"--shiki-light-bg":`#fff`,"--shiki-dark-bg":`#24292e`},tabIndex:`0`,icon:`<svg viewBox="0 0 24 24"><path d="M 6,1 C 4.354992,1 3,2.354992 3,4 v 16 c 0,1.645008 1.354992,3 3,3 h 12 c 1.645008,0 3,-1.354992 3,-3 V 8 7 A 1.0001,1.0001 0 0 0 20.707031,6.2929687 l -5,-5 A 1.0001,1.0001 0 0 0 15,1 h -1 z m 0,2 h 7 v 3 c 0,1.645008 1.354992,3 3,3 h 3 v 11 c 0,0.564129 -0.435871,1 -1,1 H 6 C 5.4358712,21 5,20.564129 5,20 V 4 C 5,3.4358712 5.4358712,3 6,3 Z M 15,3.4140625 18.585937,7 H 16 C 15.435871,7 15,6.5641288 15,6 Z" fill="currentColor" /></svg>`,children:(0,n.jsx)(t.code,{children:(0,n.jsx)(t.span,{className:`line`,children:(0,n.jsx)(t.span,{children:`proto install rust --pin local`})})})})}),`
`,(0,n.jsx)(t.h2,{id:`this-ensures-consistent-rust-versioning-across-development-environments`,children:`This ensures consistent Rust versioning across development environments.`}),`
`,(0,n.jsx)(t.h3,{id:`testing`,children:`Testing`}),`
`,(0,n.jsxs)(t.p,{children:[`See `,(0,n.jsx)(t.a,{href:`/docs/packages/database-src-extension/testing`,children:(0,n.jsx)(t.code,{children:`TESTING.md`})}),` for the full testing guide covering pgrx unit
tests, pg_regress, interactive smoke tests, and how to build and validate the
packaged extension.`]})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};