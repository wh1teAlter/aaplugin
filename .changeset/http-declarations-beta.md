---
---

Refine the current beta lifecycle and keep MCP HTTP-only. This change does not schedule package version bumps.

- Drain managed work and close sessions before publication.
- Replace committed with explicit publication states while retaining the existing BuildReport schema marker.
- Remove stdio MCP builds and the Execution SDK; retain Hooks and Node Runtime.
- Unify path checks, harden diagnostic safety, and validate platform contracts.

Beta API changes are applied directly without parallel legacy implementations. Lifecycle and Contributor API markers remain at 1; BuildReport schemaVersion remains at 1.
