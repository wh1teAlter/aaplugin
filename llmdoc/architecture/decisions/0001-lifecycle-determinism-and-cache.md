# ADR-0001: Session completion, publication facts and determinism

- Status: Accepted
- Date: 2026-08-08
- Updated: 2026-09-07
- Applies to: lifecycle API / BuildReport

## Context

The former afterSwap close placed Integration behavior inside rollback. Work-directory cleanup could also overwrite an already published result. Early Promise.all rejection let sibling Contributors outlive Session cleanup. The user approved breaking changes and HTTP-only MCP.

## Decision

1. Every Integration callback owns revocable SDK services. Stop accepting work when the callback completes, drain all started operations, then return to Core. Fan-out waits for all outcomes and orders failures by input slot. Arbitrary same-process JavaScript is not a terminable sandbox.
2. Close every initialized Session exactly once in reverse order before publication. Close receives a frozen completed/failed/aborted reason and optional safe failure summary. Individual close failures do not prevent remaining close calls, but prevent publication. There is no afterCommit callback.
3. One environment coordinator owns configuration, construction and housekeeping for Project/Dev. Prepare reports and Watch snapshots before the transaction; keep Core Asset storage alive through stage revalidation.
4. Publication is not-requested, not-published, published or recovery-required. Housekeeping failures after publication are warnings. Dev watch-health reports readiness separately without rewriting publication facts.
5. MCP accepts HTTP declarations only; builds do not compile/start servers, connect to endpoints or resolve secret references. Remove local stdio and the Execution SDK. Hooks/Runtime retain the Core Compiler.
6. Diagnostics snapshot safe data, locate unknown keys at their safe parent, and use full canonical JSON to complete ordering. Redaction never reads environment values and cannot infer arbitrary unmarked passwords.
7. Every Dev round performs a complete build; no cross-round output cache. A future cache still requires versioned fingerprints, replayable state/effects, complete discovery, recovery and clean-build equivalence tests.
8. During beta, change the single current contract directly without incrementing package, lifecycle API or BuildReport schema versions for breaking changes. Keep lifecycle/Contributor API and BuildReport schema at `1`; do not maintain a legacy adapter. CLI envelopes and persistent transaction/lock formats keep their existing independent versions.

## Consequences

Third-party Integrations and report consumers must follow the current beta contract; an unchanged API/schema marker does not promise compatibility across beta revisions. Keep Core/Platform/Extension ownership without a general scheduler. Persistent disk faults can prevent rollback and require recovery. Multiple renames do not promise a gap-free view for external readers.

## Evidence

- packages/core/src/services/managed-work.ts
- packages/core/src/lifecycle/build-environment.ts
- packages/core/src/lifecycle/build-session.ts
- packages/core/src/output/transaction.ts
- packages/core/test/lifecycle/architecture-regression.test.ts
