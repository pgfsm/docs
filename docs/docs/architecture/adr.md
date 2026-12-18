# Architecture Decision Records (/docs/architecture/adr)



ADRs are kept close to the code they govern. This index links to all ADRs across
the monorepo.

## Cross-cutting (this folder) [#cross-cutting-this-folder]

| ADR                                                                                          | Title                                                                                                             | Status                                                                  |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| [ADR-001](/docs/architecture/adr/adr-001-logging-library)                                    | Logging Library — LogTape for @pgfsm/worker, @pgfsm/db, @pgfsm/compiler                                           | Accepted                                                                |
| [ADR-002](/docs/architecture/adr/adr-002-fsm-sync-operation-worker-execution-model)          | FSM Worker Execution Model Evolution (Stages 1–3) — covers process model and dispatch strategy                    | Current (Stage 3 active)                                                |
| [ADR-003](/docs/architecture/adr/adr-003-fsm-async-operation-polyglot-actor-execution-model) | Polyglot Actor Execution Model — activity-tier architecture & compiled-language IPC (supersedes KB-001, SPEC-001) | Architecture: Current. IPC decision: Decided, not yet implemented (#55) |

## packages/database-src [#packagesdatabase-src]

| ADR                                                                               | Title                                               | Status   |
| --------------------------------------------------------------------------------- | --------------------------------------------------- | -------- |
| [ADR-001](/docs/packages/database-src/adr/adr-001-rls-policy)                     | Do Not Use PostgreSQL Row Security Policies (RLS)   | Accepted |
| [ADR-002](/docs/packages/database-src/adr/adr-002-nodejs-npm-pinned-supabase-cli) | Node.js + npm, with a Pinned `supabase` CLI Version | Accepted |

## packages/database-src-extension [#packagesdatabase-src-extension]

| ADR                                                                                           | Title                                                 | Status   |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------- | -------- |
| [ADR-001](/docs/packages/database-src-extension/adr/adr-001-language-to-use-for-pg-extension) | Use SQL/PL/pgSQL for PostgreSQL Extension Development | Accepted |
