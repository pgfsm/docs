# Design Specs (/docs/architecture/specs)



Specs are the artifact of the **design / architecture** session path defined in
[`AGENTS.md`](https://github.com/pgfsm/fsm/blob/main/AGENTS.md). A spec captures a design decision *before*
implementation starts, so humans review the design — not a 3,000-line PR that
already committed to one.

Specs differ from ADRs (`docs/adr/`): a spec is a **proposal under review**; an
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

1. Copy `TEMPLATE.md` to `spec-NNN-short-slug.md` (next free number), fill it
   in, status **Draft**.
2. Create a `design`-labeled issue and open a **spec-only PR** on a
   `design/<issue>-slug` branch. PR body: `Spec: docs/specs/spec-NNN-....md` and
   `Closes #<issue>`.
3. Review happens in the PR. Merging it flips the status to **Accepted** (update
   the header in the merge or a follow-up commit).
4. Cut implementation issues that link back to the spec; implementation PRs
   reference those issues as usual.
5. When implementation lands, set status **Implemented** and add links to the
   PRs. Graduate durable decisions to `docs/adr/`.

## Index [#index]

| Spec                                                                             | Title                                                 | Status   |
| -------------------------------------------------------------------------------- | ----------------------------------------------------- | -------- |
| [SPEC-002](/docs/architecture/specs/spec-002-proto-contracts-in-codegen-package) | Proto Contract Ownership Moves to `fsm-proto-codegen` | Accepted |
| [SPEC-003](/docs/architecture/specs/spec-003-pgcron-fsm-scheduler)               | Replace the fsmscheduler TS Process with pg\_cron     | Accepted |

SPEC-001 (Polyglot Actor Workers for Compiled Languages via Local IPC) graduated
directly to
[ADR-003](/docs/architecture/adr/adr-003-fsm-async-operation-polyglot-actor-execution-model)
— see that ADR's "Supersedes" field.
