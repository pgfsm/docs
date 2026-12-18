import{r as e}from"./rolldown-runtime-hePW80VL.js";import{t}from"./jsx-runtime-NZYk81nU.js";var n=e(t()),r={title:`Extension Creation Approach Q&A`,description:`Exploratory Q&A comparing Rust/pgrx, SQL/PL/pgSQL, and C for building a Postgres extension.`},i=`

1. what is better choice ? should i use rust, c or SQL to make new extension

## The best choice depends on what your extension needs to do. For most modern developers, Rust (via pgrx) is the best overall choice because it matches C's raw speed while preventing the memory crashes that can take down an entire database. [#the-best-choice-depends-on-what-your-extension-needs-to-do-for-most-modern-developers-rust-via-pgrx-is-the-best-overall-choice-because-it-matches-cs-raw-speed-while-preventing-the-memory-crashes-that-can-take-down-an-entire-database]

## Comparison Matrix [#comparison-matrix]

| Choice         | Best For                                                             | Pros                                                        | Cons                                                            |
| -------------- | -------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------- |
| Rust (pgrx)    | Complex logic, third-party libraries, network/file I/O.              | 🦀 Native speed, total memory safety, excellent packaging.  | Binary size is larger, requires a Rust toolchain setup.         |
| SQL / PL/pgSQL | Wrapping existing queries, simple business logic, rapid prototyping. | 🐘 Zero setup, works out-of-the-box, no compilation needed. | Hard to optimize for heavy processing, cannot use system tools. |
| C Language     | Core database engine modifications, absolute lowest overhead.        | ⚡ Maximum speed, zero dependencies, ultimate flexibility.   | ⚠️ Easy to crash the entire Postgres server with a memory leak. |

***

## Detailed Breakdown## 1. Choose Rust if: You want safety without sacrificing speed [#detailed-breakdown-1-choose-rust-if-you-want-safety-without-sacrificing-speed]

Rust compiles down to native machine code, meaning it runs just as fast as C.
However, the Rust compiler guarantees thread and memory safety. If your
extension connects to external APIs, parses complex data formats (like
JSON/Protobuf), or does heavy computational math, Rust is the gold standard.

## 2. Choose SQL / PL/pgSQL if: You are combining native Postgres features [#2-choose-sql--plpgsql-if-you-are-combining-native-postgres-features]

If your extension is essentially a collection of pre-written functions, custom
data types built from existing primitives, or complex queries, write it in pure
SQL. There is no compilation step, and it is 100% portable across different
operating systems and cloud environments (like AWS RDS, which allows custom SQL
extensions but blocks C/Rust binaries).

## 3. Choose C if: You are extending Postgres internals [#3-choose-c-if-you-are-extending-postgres-internals]

## You should only use C if you are writing low-level patches for Postgres itself, such as creating custom background workers, hacking into the query planner, or rewriting storage engines. For anything else, the risk of a single null pointer or segmentation fault crashing your entire production database makes C hard to justify for new projects. [#you-should-only-use-c-if-you-are-writing-low-level-patches-for-postgres-itself-such-as-creating-custom-background-workers-hacking-into-the-query-planner-or-rewriting-storage-engines-for-anything-else-the-risk-of-a-single-null-pointer-or-segmentation-fault-crashing-your-entire-production-database-makes-c-hard-to-justify-for-new-projects]

To help you decide, let me know: What specific features or tasks will your
extension be performing? I can tell you exactly which language fits best.

2. which one is best when extension upgrade scripts are also important

SQL (or PL/pgSQL) is the easiest and best option when handling frequent
extension upgrade scripts is your top priority. Because upgrades require you to
explicitly write the specific schema changes and data migrations from version to
version, the choice of language changes how painful that workflow becomes. Here
is how each option impacts your upgrade experience:

## 1. SQL / PL/pgSQL (Easiest Upgrades) [#1-sql--plpgsql-easiest-upgrades]

* Perfect Alignment: PostgreSQL extensions fundamentally upgrade themselves by
  executing plain SQL scripts (foo--1.0.0--1.0.1.sql).
* Seamless Code-to-Script Mapping: Because your functions are already written in
  SQL, upgrading them is as simple as running a CREATE OR REPLACE FUNCTION
  statement inside your migration script.
* Zero Compilation Tracking: You do not have to worry about tracking binary
  signatures or matching compiled code with catalog definitions.

## 2. Rust / pgrx (Moderate Upgrades) [#2-rust--pgrx-moderate-upgrades]

* The "Out of Sync" Risk: When you change code in Rust, pgrx compiles a
  brand-new binary blob. However, Postgres will not know how to link to the new
  Rust functions until you manually write a .sql upgrade script that maps the
  SQL function names to the new internal Rust entry points.
* Extra Maintenance Step: You have to update your Rust source code and manually
  manage your SQL folder scripts simultaneously to keep them in perfect
  lockstep. If you forget to write the upgrade SQL script, Postgres will execute
  the old SQL definitions against the new binary, leading to errors.

## 3. C Language (Hardest Upgrades) [#3-c-language-hardest-upgrades]

* Manual Everything: Similar to Rust, changing a C function requires compiling a
  new shared library (.so or .dll).
* Dangerous Version Drift: If your upgrade script alters internal C struct
  definitions or changes data types, you have to write incredibly careful C code
  that can handle reading old on-disk data formats alongside new formats. One
  mistake in your migration code will cause a segmentation fault and crash the
  entire database server.

***

## Summary Recommendation [#summary-recommendation]

* Choose SQL if your extension mostly creates tables, views, and standard
  business logic functions, as writing upgrade scripts will be direct and
  frictionless.
* Choose Rust only if you absolutely need its high performance or libraries, but
  be prepared to spend extra time manually syncing your Rust function
  definitions with your SQL migration scripts every time you release a new
  version.

3. show practical template showing how a SQL upgrade script overrides an old
   function definition compared to how a Rust upgrade script manages binary
   symbol changes.

## Here is how the upgrade scripts differ in practice. Notice how the SQL script updates itself entirely within the database, while the Rust script must carefully bridge the gap between Postgres and a compiled binary. [#here-is-how-the-upgrade-scripts-differ-in-practice-notice-how-the-sql-script-updates-itself-entirely-within-the-database-while-the-rust-script-must-carefully-bridge-the-gap-between-postgres-and-a-compiled-binary]

## 1. The Pure SQL Extension Upgrade (Frictionless) [#1-the-pure-sql-extension-upgrade-frictionless]

In a pure SQL extension, your functions live entirely inside the database
catalog. Upgrading them requires no external linking.

## Version 1.0.0 (foo--1.0.0.sql) [#version-100-foo--100sql]

CREATE FUNCTION calculate\\_tax(subtotal numeric) RETURNS numeric AS $$
SELECT (subtotal \\* 0.05); -- Old 5% rate
$$

LANGUAGE SQL;

## Version 1.0.1 Upgrade Script (foo--1.0.0--1.0.1.sql) [#version-101-upgrade-script-foo--100--101sql]

To upgrade, you simply use native SQL commands to replace the function logic.

\\-- Simply overwrite the function logic directlyCREATE OR REPLACE FUNCTION
calculate\\_tax(subtotal numeric) RETURNS numeric AS $$
SELECT (subtotal \\* 0.07); -- New 7% rate
$$

LANGUAGE SQL;

***

## 2. The Rust / pgrx Extension Upgrade (Requires Mapping) [#2-the-rust--pgrx-extension-upgrade-requires-mapping]

In Rust, the database doesn't store your logic; it stores a pointer to a
compiled C-compatible function inside your .so or .dylib file. When you upgrade,
you have to tell Postgres to look at the new binary symbol.

## Version 1.0.0 (foo--1.0.0.sql - Auto-generated by pgrx) [#version-100-foo--100sql---auto-generated-by-pgrx]

\\-- Postgres maps 'calculate\\_tax' to the compiled symbol inside the 'foo'
binaryCREATE FUNCTION calculate\\_tax(subtotal numeric) RETURNS numeric AS
'MODULE\\_PATHNAME', 'calculate\\_tax\\_wrapper' LANGUAGE c IMMUTABLE STRICT;

## The Rust Code Change (v1.0.1) [#the-rust-code-change-v101]

You update your Rust code to calculate a 7% tax instead of 5%. When you compile,
pgrx creates a new binary wrapper symbol name behind the scenes (e.g.,
calculate\\_tax\\_v2\\_wrapper or it keeps the same name but alters the behavior).

## Version 1.0.1 Upgrade Script (foo--1.0.0--1.0.1.sql - Hand-written by you) [#version-101-upgrade-script-foo--100--101sql---hand-written-by-you]

Because Postgres functions linked to C/Rust binaries cannot always be updated
cleanly using CREATE OR REPLACE (especially if you change argument types or
internal return structures), you must explicitly drop and re-link the function
to the new module pathname.

\\-- 1. Drop the old binding to the old binary behaviorDROP FUNCTION
calculate\\_tax(numeric); -- 2. Re-create it to point to the freshly updated
binary logicCREATE FUNCTION calculate\\_tax(subtotal numeric) RETURNS numeric AS
'MODULE\\_PATHNAME', 'calculate\\_tax\\_wrapper' LANGUAGE c IMMUTABLE STRICT;

***
`,a={contents:[{heading:void 0,content:`what is better choice ? should i use rust, c or SQL to make new extension`},{heading:`comparison-matrix`,content:`Choice`},{heading:`comparison-matrix`,content:`Best For`},{heading:`comparison-matrix`,content:`Pros`},{heading:`comparison-matrix`,content:`Cons`},{heading:`comparison-matrix`,content:`Rust (pgrx)`},{heading:`comparison-matrix`,content:`Complex logic, third-party libraries, network/file I/O.`},{heading:`comparison-matrix`,content:`🦀 Native speed, total memory safety, excellent packaging.`},{heading:`comparison-matrix`,content:`Binary size is larger, requires a Rust toolchain setup.`},{heading:`comparison-matrix`,content:`SQL / PL/pgSQL`},{heading:`comparison-matrix`,content:`Wrapping existing queries, simple business logic, rapid prototyping.`},{heading:`comparison-matrix`,content:`🐘 Zero setup, works out-of-the-box, no compilation needed.`},{heading:`comparison-matrix`,content:`Hard to optimize for heavy processing, cannot use system tools.`},{heading:`comparison-matrix`,content:`C Language`},{heading:`comparison-matrix`,content:`Core database engine modifications, absolute lowest overhead.`},{heading:`comparison-matrix`,content:`⚡ Maximum speed, zero dependencies, ultimate flexibility.`},{heading:`comparison-matrix`,content:`⚠️ Easy to crash the entire Postgres server with a memory leak.`},{heading:`detailed-breakdown-1-choose-rust-if-you-want-safety-without-sacrificing-speed`,content:`Rust compiles down to native machine code, meaning it runs just as fast as C.
However, the Rust compiler guarantees thread and memory safety. If your
extension connects to external APIs, parses complex data formats (like
JSON/Protobuf), or does heavy computational math, Rust is the gold standard.`},{heading:`2-choose-sql--plpgsql-if-you-are-combining-native-postgres-features`,content:`If your extension is essentially a collection of pre-written functions, custom
data types built from existing primitives, or complex queries, write it in pure
SQL. There is no compilation step, and it is 100% portable across different
operating systems and cloud environments (like AWS RDS, which allows custom SQL
extensions but blocks C/Rust binaries).`},{heading:`you-should-only-use-c-if-you-are-writing-low-level-patches-for-postgres-itself-such-as-creating-custom-background-workers-hacking-into-the-query-planner-or-rewriting-storage-engines-for-anything-else-the-risk-of-a-single-null-pointer-or-segmentation-fault-crashing-your-entire-production-database-makes-c-hard-to-justify-for-new-projects`,content:`To help you decide, let me know: What specific features or tasks will your
extension be performing? I can tell you exactly which language fits best.`},{heading:`you-should-only-use-c-if-you-are-writing-low-level-patches-for-postgres-itself-such-as-creating-custom-background-workers-hacking-into-the-query-planner-or-rewriting-storage-engines-for-anything-else-the-risk-of-a-single-null-pointer-or-segmentation-fault-crashing-your-entire-production-database-makes-c-hard-to-justify-for-new-projects`,content:`which one is best when extension upgrade scripts are also important`},{heading:`you-should-only-use-c-if-you-are-writing-low-level-patches-for-postgres-itself-such-as-creating-custom-background-workers-hacking-into-the-query-planner-or-rewriting-storage-engines-for-anything-else-the-risk-of-a-single-null-pointer-or-segmentation-fault-crashing-your-entire-production-database-makes-c-hard-to-justify-for-new-projects`,content:`SQL (or PL/pgSQL) is the easiest and best option when handling frequent
extension upgrade scripts is your top priority. Because upgrades require you to
explicitly write the specific schema changes and data migrations from version to
version, the choice of language changes how painful that workflow becomes. Here
is how each option impacts your upgrade experience:`},{heading:`1-sql--plpgsql-easiest-upgrades`,content:`Perfect Alignment: PostgreSQL extensions fundamentally upgrade themselves by
executing plain SQL scripts (foo--1.0.0--1.0.1.sql).`},{heading:`1-sql--plpgsql-easiest-upgrades`,content:`Seamless Code-to-Script Mapping: Because your functions are already written in
SQL, upgrading them is as simple as running a CREATE OR REPLACE FUNCTION
statement inside your migration script.`},{heading:`1-sql--plpgsql-easiest-upgrades`,content:`Zero Compilation Tracking: You do not have to worry about tracking binary
signatures or matching compiled code with catalog definitions.`},{heading:`2-rust--pgrx-moderate-upgrades`,content:`The "Out of Sync" Risk: When you change code in Rust, pgrx compiles a
brand-new binary blob. However, Postgres will not know how to link to the new
Rust functions until you manually write a .sql upgrade script that maps the
SQL function names to the new internal Rust entry points.`},{heading:`2-rust--pgrx-moderate-upgrades`,content:`Extra Maintenance Step: You have to update your Rust source code and manually
manage your SQL folder scripts simultaneously to keep them in perfect
lockstep. If you forget to write the upgrade SQL script, Postgres will execute
the old SQL definitions against the new binary, leading to errors.`},{heading:`3-c-language-hardest-upgrades`,content:`Manual Everything: Similar to Rust, changing a C function requires compiling a
new shared library (.so or .dll).`},{heading:`3-c-language-hardest-upgrades`,content:`Dangerous Version Drift: If your upgrade script alters internal C struct
definitions or changes data types, you have to write incredibly careful C code
that can handle reading old on-disk data formats alongside new formats. One
mistake in your migration code will cause a segmentation fault and crash the
entire database server.`},{heading:`summary-recommendation`,content:`Choose SQL if your extension mostly creates tables, views, and standard
business logic functions, as writing upgrade scripts will be direct and
frictionless.`},{heading:`summary-recommendation`,content:`Choose Rust only if you absolutely need its high performance or libraries, but
be prepared to spend extra time manually syncing your Rust function
definitions with your SQL migration scripts every time you release a new
version.`},{heading:`summary-recommendation`,content:`show practical template showing how a SQL upgrade script overrides an old
function definition compared to how a Rust upgrade script manages binary
symbol changes.`},{heading:`1-the-pure-sql-extension-upgrade-frictionless`,content:`In a pure SQL extension, your functions live entirely inside the database
catalog. Upgrading them requires no external linking.`},{heading:`version-100-foo--100sql`,content:`CREATE FUNCTION calculate\\_tax(subtotal numeric) RETURNS numeric AS $$
SELECT (subtotal \\* 0.05); -- Old 5% rate
$$`},{heading:`version-100-foo--100sql`,content:`LANGUAGE SQL;`},{heading:`version-101-upgrade-script-foo--100--101sql`,content:`To upgrade, you simply use native SQL commands to replace the function logic.`},{heading:`version-101-upgrade-script-foo--100--101sql`,content:`\\-- Simply overwrite the function logic directlyCREATE OR REPLACE FUNCTION
calculate\\_tax(subtotal numeric) RETURNS numeric AS $$
SELECT (subtotal \\* 0.07); -- New 7% rate
$$`},{heading:`version-101-upgrade-script-foo--100--101sql`,content:`LANGUAGE SQL;`},{heading:`2-the-rust--pgrx-extension-upgrade-requires-mapping`,content:`In Rust, the database doesn't store your logic; it stores a pointer to a
compiled C-compatible function inside your .so or .dylib file. When you upgrade,
you have to tell Postgres to look at the new binary symbol.`},{heading:`version-100-foo--100sql---auto-generated-by-pgrx`,content:`\\-- Postgres maps 'calculate\\_tax' to the compiled symbol inside the 'foo'
binaryCREATE FUNCTION calculate\\_tax(subtotal numeric) RETURNS numeric AS
'MODULE\\_PATHNAME', 'calculate\\_tax\\_wrapper' LANGUAGE c IMMUTABLE STRICT;`},{heading:`the-rust-code-change-v101`,content:`You update your Rust code to calculate a 7% tax instead of 5%. When you compile,
pgrx creates a new binary wrapper symbol name behind the scenes (e.g.,
calculate\\_tax\\_v2\\_wrapper or it keeps the same name but alters the behavior).`},{heading:`version-101-upgrade-script-foo--100--101sql---hand-written-by-you`,content:`Because Postgres functions linked to C/Rust binaries cannot always be updated
cleanly using CREATE OR REPLACE (especially if you change argument types or
internal return structures), you must explicitly drop and re-link the function
to the new module pathname.`},{heading:`version-101-upgrade-script-foo--100--101sql---hand-written-by-you`,content:`\\-- 1. Drop the old binding to the old binary behaviorDROP FUNCTION
calculate\\_tax(numeric); -- 2. Re-create it to point to the freshly updated
binary logicCREATE FUNCTION calculate\\_tax(subtotal numeric) RETURNS numeric AS
'MODULE\\_PATHNAME', 'calculate\\_tax\\_wrapper' LANGUAGE c IMMUTABLE STRICT;`}],headings:[{id:`the-best-choice-depends-on-what-your-extension-needs-to-do-for-most-modern-developers-rust-via-pgrx-is-the-best-overall-choice-because-it-matches-cs-raw-speed-while-preventing-the-memory-crashes-that-can-take-down-an-entire-database`,content:`The best choice depends on what your extension needs to do. For most modern developers, Rust (via pgrx) is the best overall choice because it matches C's raw speed while preventing the memory crashes that can take down an entire database.`},{id:`comparison-matrix`,content:`Comparison Matrix`},{id:`detailed-breakdown-1-choose-rust-if-you-want-safety-without-sacrificing-speed`,content:`Detailed Breakdown## 1. Choose Rust if: You want safety without sacrificing speed`},{id:`2-choose-sql--plpgsql-if-you-are-combining-native-postgres-features`,content:`2\\. Choose SQL / PL/pgSQL if: You are combining native Postgres features`},{id:`3-choose-c-if-you-are-extending-postgres-internals`,content:`3\\. Choose C if: You are extending Postgres internals`},{id:`you-should-only-use-c-if-you-are-writing-low-level-patches-for-postgres-itself-such-as-creating-custom-background-workers-hacking-into-the-query-planner-or-rewriting-storage-engines-for-anything-else-the-risk-of-a-single-null-pointer-or-segmentation-fault-crashing-your-entire-production-database-makes-c-hard-to-justify-for-new-projects`,content:`You should only use C if you are writing low-level patches for Postgres itself, such as creating custom background workers, hacking into the query planner, or rewriting storage engines. For anything else, the risk of a single null pointer or segmentation fault crashing your entire production database makes C hard to justify for new projects.`},{id:`1-sql--plpgsql-easiest-upgrades`,content:`1\\. SQL / PL/pgSQL (Easiest Upgrades)`},{id:`2-rust--pgrx-moderate-upgrades`,content:`2\\. Rust / pgrx (Moderate Upgrades)`},{id:`3-c-language-hardest-upgrades`,content:`3\\. C Language (Hardest Upgrades)`},{id:`summary-recommendation`,content:`Summary Recommendation`},{id:`here-is-how-the-upgrade-scripts-differ-in-practice-notice-how-the-sql-script-updates-itself-entirely-within-the-database-while-the-rust-script-must-carefully-bridge-the-gap-between-postgres-and-a-compiled-binary`,content:`Here is how the upgrade scripts differ in practice. Notice how the SQL script updates itself entirely within the database, while the Rust script must carefully bridge the gap between Postgres and a compiled binary.`},{id:`1-the-pure-sql-extension-upgrade-frictionless`,content:`1\\. The Pure SQL Extension Upgrade (Frictionless)`},{id:`version-100-foo--100sql`,content:`Version 1.0.0 (foo--1.0.0.sql)`},{id:`version-101-upgrade-script-foo--100--101sql`,content:`Version 1.0.1 Upgrade Script (foo--1.0.0--1.0.1.sql)`},{id:`2-the-rust--pgrx-extension-upgrade-requires-mapping`,content:`2\\. The Rust / pgrx Extension Upgrade (Requires Mapping)`},{id:`version-100-foo--100sql---auto-generated-by-pgrx`,content:`Version 1.0.0 (foo--1.0.0.sql - Auto-generated by pgrx)`},{id:`the-rust-code-change-v101`,content:`The Rust Code Change (v1.0.1)`},{id:`version-101-upgrade-script-foo--100--101sql---hand-written-by-you`,content:`Version 1.0.1 Upgrade Script (foo--1.0.0--1.0.1.sql - Hand-written by you)`}]},o=[{depth:2,url:`#the-best-choice-depends-on-what-your-extension-needs-to-do-for-most-modern-developers-rust-via-pgrx-is-the-best-overall-choice-because-it-matches-cs-raw-speed-while-preventing-the-memory-crashes-that-can-take-down-an-entire-database`,title:(0,n.jsx)(n.Fragment,{children:`The best choice depends on what your extension needs to do. For most modern developers, Rust (via pgrx) is the best overall choice because it matches C's raw speed while preventing the memory crashes that can take down an entire database.`})},{depth:2,url:`#comparison-matrix`,title:(0,n.jsx)(n.Fragment,{children:`Comparison Matrix`})},{depth:2,url:`#detailed-breakdown-1-choose-rust-if-you-want-safety-without-sacrificing-speed`,title:(0,n.jsx)(n.Fragment,{children:`Detailed Breakdown## 1. Choose Rust if: You want safety without sacrificing speed`})},{depth:2,url:`#2-choose-sql--plpgsql-if-you-are-combining-native-postgres-features`,title:(0,n.jsx)(n.Fragment,{children:`2. Choose SQL / PL/pgSQL if: You are combining native Postgres features`})},{depth:2,url:`#3-choose-c-if-you-are-extending-postgres-internals`,title:(0,n.jsx)(n.Fragment,{children:`3. Choose C if: You are extending Postgres internals`})},{depth:2,url:`#you-should-only-use-c-if-you-are-writing-low-level-patches-for-postgres-itself-such-as-creating-custom-background-workers-hacking-into-the-query-planner-or-rewriting-storage-engines-for-anything-else-the-risk-of-a-single-null-pointer-or-segmentation-fault-crashing-your-entire-production-database-makes-c-hard-to-justify-for-new-projects`,title:(0,n.jsx)(n.Fragment,{children:`You should only use C if you are writing low-level patches for Postgres itself, such as creating custom background workers, hacking into the query planner, or rewriting storage engines. For anything else, the risk of a single null pointer or segmentation fault crashing your entire production database makes C hard to justify for new projects.`})},{depth:2,url:`#1-sql--plpgsql-easiest-upgrades`,title:(0,n.jsx)(n.Fragment,{children:`1. SQL / PL/pgSQL (Easiest Upgrades)`})},{depth:2,url:`#2-rust--pgrx-moderate-upgrades`,title:(0,n.jsx)(n.Fragment,{children:`2. Rust / pgrx (Moderate Upgrades)`})},{depth:2,url:`#3-c-language-hardest-upgrades`,title:(0,n.jsx)(n.Fragment,{children:`3. C Language (Hardest Upgrades)`})},{depth:2,url:`#summary-recommendation`,title:(0,n.jsx)(n.Fragment,{children:`Summary Recommendation`})},{depth:2,url:`#here-is-how-the-upgrade-scripts-differ-in-practice-notice-how-the-sql-script-updates-itself-entirely-within-the-database-while-the-rust-script-must-carefully-bridge-the-gap-between-postgres-and-a-compiled-binary`,title:(0,n.jsx)(n.Fragment,{children:`Here is how the upgrade scripts differ in practice. Notice how the SQL script updates itself entirely within the database, while the Rust script must carefully bridge the gap between Postgres and a compiled binary.`})},{depth:2,url:`#1-the-pure-sql-extension-upgrade-frictionless`,title:(0,n.jsx)(n.Fragment,{children:`1. The Pure SQL Extension Upgrade (Frictionless)`})},{depth:2,url:`#version-100-foo--100sql`,title:(0,n.jsx)(n.Fragment,{children:`Version 1.0.0 (foo--1.0.0.sql)`})},{depth:2,url:`#version-101-upgrade-script-foo--100--101sql`,title:(0,n.jsx)(n.Fragment,{children:`Version 1.0.1 Upgrade Script (foo--1.0.0--1.0.1.sql)`})},{depth:2,url:`#2-the-rust--pgrx-extension-upgrade-requires-mapping`,title:(0,n.jsx)(n.Fragment,{children:`2. The Rust / pgrx Extension Upgrade (Requires Mapping)`})},{depth:2,url:`#version-100-foo--100sql---auto-generated-by-pgrx`,title:(0,n.jsx)(n.Fragment,{children:`Version 1.0.0 (foo--1.0.0.sql - Auto-generated by pgrx)`})},{depth:2,url:`#the-rust-code-change-v101`,title:(0,n.jsx)(n.Fragment,{children:`The Rust Code Change (v1.0.1)`})},{depth:2,url:`#version-101-upgrade-script-foo--100--101sql---hand-written-by-you`,title:(0,n.jsx)(n.Fragment,{children:`Version 1.0.1 Upgrade Script (foo--1.0.0--1.0.1.sql - Hand-written by you)`})}];function s(e){let t={h2:`h2`,hr:`hr`,li:`li`,ol:`ol`,p:`p`,table:`table`,tbody:`tbody`,td:`td`,th:`th`,thead:`thead`,tr:`tr`,ul:`ul`,...e.components};return(0,n.jsxs)(n.Fragment,{children:[(0,n.jsxs)(t.ol,{children:[`
`,(0,n.jsx)(t.li,{children:`what is better choice ? should i use rust, c or SQL to make new extension`}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`the-best-choice-depends-on-what-your-extension-needs-to-do-for-most-modern-developers-rust-via-pgrx-is-the-best-overall-choice-because-it-matches-cs-raw-speed-while-preventing-the-memory-crashes-that-can-take-down-an-entire-database`,children:`The best choice depends on what your extension needs to do. For most modern developers, Rust (via pgrx) is the best overall choice because it matches C's raw speed while preventing the memory crashes that can take down an entire database.`}),`
`,(0,n.jsx)(t.h2,{id:`comparison-matrix`,children:`Comparison Matrix`}),`
`,(0,n.jsxs)(t.table,{children:[(0,n.jsx)(t.thead,{children:(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.th,{children:`Choice`}),(0,n.jsx)(t.th,{children:`Best For`}),(0,n.jsx)(t.th,{children:`Pros`}),(0,n.jsx)(t.th,{children:`Cons`})]})}),(0,n.jsxs)(t.tbody,{children:[(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`Rust (pgrx)`}),(0,n.jsx)(t.td,{children:`Complex logic, third-party libraries, network/file I/O.`}),(0,n.jsx)(t.td,{children:`🦀 Native speed, total memory safety, excellent packaging.`}),(0,n.jsx)(t.td,{children:`Binary size is larger, requires a Rust toolchain setup.`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`SQL / PL/pgSQL`}),(0,n.jsx)(t.td,{children:`Wrapping existing queries, simple business logic, rapid prototyping.`}),(0,n.jsx)(t.td,{children:`🐘 Zero setup, works out-of-the-box, no compilation needed.`}),(0,n.jsx)(t.td,{children:`Hard to optimize for heavy processing, cannot use system tools.`})]}),(0,n.jsxs)(t.tr,{children:[(0,n.jsx)(t.td,{children:`C Language`}),(0,n.jsx)(t.td,{children:`Core database engine modifications, absolute lowest overhead.`}),(0,n.jsx)(t.td,{children:`⚡ Maximum speed, zero dependencies, ultimate flexibility.`}),(0,n.jsx)(t.td,{children:`⚠️ Easy to crash the entire Postgres server with a memory leak.`})]})]})]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`detailed-breakdown-1-choose-rust-if-you-want-safety-without-sacrificing-speed`,children:`Detailed Breakdown## 1. Choose Rust if: You want safety without sacrificing speed`}),`
`,(0,n.jsx)(t.p,{children:`Rust compiles down to native machine code, meaning it runs just as fast as C.
However, the Rust compiler guarantees thread and memory safety. If your
extension connects to external APIs, parses complex data formats (like
JSON/Protobuf), or does heavy computational math, Rust is the gold standard.`}),`
`,(0,n.jsx)(t.h2,{id:`2-choose-sql--plpgsql-if-you-are-combining-native-postgres-features`,children:`2. Choose SQL / PL/pgSQL if: You are combining native Postgres features`}),`
`,(0,n.jsx)(t.p,{children:`If your extension is essentially a collection of pre-written functions, custom
data types built from existing primitives, or complex queries, write it in pure
SQL. There is no compilation step, and it is 100% portable across different
operating systems and cloud environments (like AWS RDS, which allows custom SQL
extensions but blocks C/Rust binaries).`}),`
`,(0,n.jsx)(t.h2,{id:`3-choose-c-if-you-are-extending-postgres-internals`,children:`3. Choose C if: You are extending Postgres internals`}),`
`,(0,n.jsx)(t.h2,{id:`you-should-only-use-c-if-you-are-writing-low-level-patches-for-postgres-itself-such-as-creating-custom-background-workers-hacking-into-the-query-planner-or-rewriting-storage-engines-for-anything-else-the-risk-of-a-single-null-pointer-or-segmentation-fault-crashing-your-entire-production-database-makes-c-hard-to-justify-for-new-projects`,children:`You should only use C if you are writing low-level patches for Postgres itself, such as creating custom background workers, hacking into the query planner, or rewriting storage engines. For anything else, the risk of a single null pointer or segmentation fault crashing your entire production database makes C hard to justify for new projects.`}),`
`,(0,n.jsx)(t.p,{children:`To help you decide, let me know: What specific features or tasks will your
extension be performing? I can tell you exactly which language fits best.`}),`
`,(0,n.jsxs)(t.ol,{start:`2`,children:[`
`,(0,n.jsx)(t.li,{children:`which one is best when extension upgrade scripts are also important`}),`
`]}),`
`,(0,n.jsx)(t.p,{children:`SQL (or PL/pgSQL) is the easiest and best option when handling frequent
extension upgrade scripts is your top priority. Because upgrades require you to
explicitly write the specific schema changes and data migrations from version to
version, the choice of language changes how painful that workflow becomes. Here
is how each option impacts your upgrade experience:`}),`
`,(0,n.jsx)(t.h2,{id:`1-sql--plpgsql-easiest-upgrades`,children:`1. SQL / PL/pgSQL (Easiest Upgrades)`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsx)(t.li,{children:`Perfect Alignment: PostgreSQL extensions fundamentally upgrade themselves by
executing plain SQL scripts (foo--1.0.0--1.0.1.sql).`}),`
`,(0,n.jsx)(t.li,{children:`Seamless Code-to-Script Mapping: Because your functions are already written in
SQL, upgrading them is as simple as running a CREATE OR REPLACE FUNCTION
statement inside your migration script.`}),`
`,(0,n.jsx)(t.li,{children:`Zero Compilation Tracking: You do not have to worry about tracking binary
signatures or matching compiled code with catalog definitions.`}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`2-rust--pgrx-moderate-upgrades`,children:`2. Rust / pgrx (Moderate Upgrades)`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsx)(t.li,{children:`The "Out of Sync" Risk: When you change code in Rust, pgrx compiles a
brand-new binary blob. However, Postgres will not know how to link to the new
Rust functions until you manually write a .sql upgrade script that maps the
SQL function names to the new internal Rust entry points.`}),`
`,(0,n.jsx)(t.li,{children:`Extra Maintenance Step: You have to update your Rust source code and manually
manage your SQL folder scripts simultaneously to keep them in perfect
lockstep. If you forget to write the upgrade SQL script, Postgres will execute
the old SQL definitions against the new binary, leading to errors.`}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`3-c-language-hardest-upgrades`,children:`3. C Language (Hardest Upgrades)`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsx)(t.li,{children:`Manual Everything: Similar to Rust, changing a C function requires compiling a
new shared library (.so or .dll).`}),`
`,(0,n.jsx)(t.li,{children:`Dangerous Version Drift: If your upgrade script alters internal C struct
definitions or changes data types, you have to write incredibly careful C code
that can handle reading old on-disk data formats alongside new formats. One
mistake in your migration code will cause a segmentation fault and crash the
entire database server.`}),`
`]}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`summary-recommendation`,children:`Summary Recommendation`}),`
`,(0,n.jsxs)(t.ul,{children:[`
`,(0,n.jsx)(t.li,{children:`Choose SQL if your extension mostly creates tables, views, and standard
business logic functions, as writing upgrade scripts will be direct and
frictionless.`}),`
`,(0,n.jsx)(t.li,{children:`Choose Rust only if you absolutely need its high performance or libraries, but
be prepared to spend extra time manually syncing your Rust function
definitions with your SQL migration scripts every time you release a new
version.`}),`
`]}),`
`,(0,n.jsxs)(t.ol,{start:`3`,children:[`
`,(0,n.jsx)(t.li,{children:`show practical template showing how a SQL upgrade script overrides an old
function definition compared to how a Rust upgrade script manages binary
symbol changes.`}),`
`]}),`
`,(0,n.jsx)(t.h2,{id:`here-is-how-the-upgrade-scripts-differ-in-practice-notice-how-the-sql-script-updates-itself-entirely-within-the-database-while-the-rust-script-must-carefully-bridge-the-gap-between-postgres-and-a-compiled-binary`,children:`Here is how the upgrade scripts differ in practice. Notice how the SQL script updates itself entirely within the database, while the Rust script must carefully bridge the gap between Postgres and a compiled binary.`}),`
`,(0,n.jsx)(t.h2,{id:`1-the-pure-sql-extension-upgrade-frictionless`,children:`1. The Pure SQL Extension Upgrade (Frictionless)`}),`
`,(0,n.jsx)(t.p,{children:`In a pure SQL extension, your functions live entirely inside the database
catalog. Upgrading them requires no external linking.`}),`
`,(0,n.jsx)(t.h2,{id:`version-100-foo--100sql`,children:`Version 1.0.0 (foo--1.0.0.sql)`}),`
`,(0,n.jsx)(t.p,{children:`CREATE FUNCTION calculate_tax(subtotal numeric) RETURNS numeric AS $$
SELECT (subtotal * 0.05); -- Old 5% rate
$$`}),`
`,(0,n.jsx)(t.p,{children:`LANGUAGE SQL;`}),`
`,(0,n.jsx)(t.h2,{id:`version-101-upgrade-script-foo--100--101sql`,children:`Version 1.0.1 Upgrade Script (foo--1.0.0--1.0.1.sql)`}),`
`,(0,n.jsx)(t.p,{children:`To upgrade, you simply use native SQL commands to replace the function logic.`}),`
`,(0,n.jsx)(t.p,{children:`-- Simply overwrite the function logic directlyCREATE OR REPLACE FUNCTION
calculate_tax(subtotal numeric) RETURNS numeric AS $$
SELECT (subtotal * 0.07); -- New 7% rate
$$`}),`
`,(0,n.jsx)(t.p,{children:`LANGUAGE SQL;`}),`
`,(0,n.jsx)(t.hr,{}),`
`,(0,n.jsx)(t.h2,{id:`2-the-rust--pgrx-extension-upgrade-requires-mapping`,children:`2. The Rust / pgrx Extension Upgrade (Requires Mapping)`}),`
`,(0,n.jsx)(t.p,{children:`In Rust, the database doesn't store your logic; it stores a pointer to a
compiled C-compatible function inside your .so or .dylib file. When you upgrade,
you have to tell Postgres to look at the new binary symbol.`}),`
`,(0,n.jsx)(t.h2,{id:`version-100-foo--100sql---auto-generated-by-pgrx`,children:`Version 1.0.0 (foo--1.0.0.sql - Auto-generated by pgrx)`}),`
`,(0,n.jsx)(t.p,{children:`-- Postgres maps 'calculate_tax' to the compiled symbol inside the 'foo'
binaryCREATE FUNCTION calculate_tax(subtotal numeric) RETURNS numeric AS
'MODULE_PATHNAME', 'calculate_tax_wrapper' LANGUAGE c IMMUTABLE STRICT;`}),`
`,(0,n.jsx)(t.h2,{id:`the-rust-code-change-v101`,children:`The Rust Code Change (v1.0.1)`}),`
`,(0,n.jsx)(t.p,{children:`You update your Rust code to calculate a 7% tax instead of 5%. When you compile,
pgrx creates a new binary wrapper symbol name behind the scenes (e.g.,
calculate_tax_v2_wrapper or it keeps the same name but alters the behavior).`}),`
`,(0,n.jsx)(t.h2,{id:`version-101-upgrade-script-foo--100--101sql---hand-written-by-you`,children:`Version 1.0.1 Upgrade Script (foo--1.0.0--1.0.1.sql - Hand-written by you)`}),`
`,(0,n.jsx)(t.p,{children:`Because Postgres functions linked to C/Rust binaries cannot always be updated
cleanly using CREATE OR REPLACE (especially if you change argument types or
internal return structures), you must explicitly drop and re-link the function
to the new module pathname.`}),`
`,(0,n.jsx)(t.p,{children:`-- 1. Drop the old binding to the old binary behaviorDROP FUNCTION
calculate_tax(numeric); -- 2. Re-create it to point to the freshly updated
binary logicCREATE FUNCTION calculate_tax(subtotal numeric) RETURNS numeric AS
'MODULE_PATHNAME', 'calculate_tax_wrapper' LANGUAGE c IMMUTABLE STRICT;`}),`
`,(0,n.jsx)(t.hr,{})]})}function c(e={}){let{wrapper:t}=e.components||{};return t?(0,n.jsx)(t,{...e,children:(0,n.jsx)(s,{...e})}):s(e)}export{i as _markdown,c as default,r as frontmatter,a as structuredData,o as toc};