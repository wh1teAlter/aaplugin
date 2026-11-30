# @aaplugin/kit

## 1.0.0

### Major Release

- Promote the verified AAPlugin core framework, CLI, SDK, and ecosystem version snapshot to stable `1.0.0`.

## 1.0.0-beta.4

### Patch Changes

- Support Platform-declared Node Runtime placement and six official deliveries. Validate Runtime Asset identity, permissions and final Skill references while preserving one Core compilation and deterministic output.

## 1.0.0-beta.3

### Patch Changes

- Stop writing Claude Code's auto-loaded `hooks/hooks.json` into `plugin.json`. The conventional file is still emitted; `manifest.hooks` is only for additional hook files.

  Cursor still requires an explicit `hooks` field. Codex already omitted it.

## 1.0.0-beta.2

### Patch Changes

- e95d654: Prepare the next beta with lifecycle correctness fixes and HTTP-only MCP.

  - Drain managed work and close sessions before publication.
  - Replace committed with explicit publication states while retaining the existing BuildReport schema marker.
  - Remove stdio MCP builds and the Execution SDK; retain Hooks and Node Runtime.
  - Unify path checks, harden diagnostic safety, and validate platform contracts.
  - Correct Claude Code component references and Codex manifest, Hooks, MCP, and Skill output contracts.

  Beta API changes are applied directly without parallel legacy implementations. Lifecycle and Contributor API markers remain at 1; BuildReport schemaVersion remains at 1.

## 1.0.0-beta.1

### Initial Release

- Introduced the independent Rolldown-based AAPlugin framework, author API, Integration SDK, Project API, and CLI.
- Added canonical Command, Skill, Agent, Public, and built-in Node Runtime discovery with validation and compatibility reporting.
- Added the fixed Platform/Extension lifecycle, Core-managed compilation and execution services, deterministic Asset provenance, and transactional output replacement.
- Added `init`, `validate`, `inspect`, `build`, and `dev` workflows with explicit independently installed Platform and Extension packages.
- Standardized repository tooling and generated projects on the official TypeScript 6 package.
