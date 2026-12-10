# @aaplugin/platform-pi

## 1.0.0

### Major Release

- Promote Pi package delivery to stable `1.0.0` with `@aaplugin/kit@^1.0.0`.
- Render the `compact` prompt as `/<plugin-name>-compact` so it can run alongside Pi’s built-in `/compact`. Report the generated name and reject conflicts.

## 1.0.0-beta.4

### Patch Changes

- Declare Core-built Node Runtime support, validate final Skill references, and document the complete installation root and Runtime invocation contract.

## 1.0.0-beta.3

### Patch Changes

- Stop writing Claude Code's auto-loaded `hooks/hooks.json` into `plugin.json`. The conventional file is still emitted; `manifest.hooks` is only for additional hook files.

  Cursor still requires an explicit `hooks` field. Codex already omitted it.

- Updated dependencies
  - @aaplugin/kit@1.0.0-beta.3

## 1.0.0-beta.2

### Patch Changes

- e95d654: Prepare the next beta with lifecycle correctness fixes and HTTP-only MCP.

  - Drain managed work and close sessions before publication.
  - Replace committed with explicit publication states while retaining the existing BuildReport schema marker.
  - Remove stdio MCP builds and the Execution SDK; retain Hooks and Node Runtime.
  - Unify path checks, harden diagnostic safety, and validate platform contracts.
  - Correct Claude Code component references and Codex manifest, Hooks, MCP, and Skill output contracts.

  Beta API changes are applied directly without parallel legacy implementations. Lifecycle and Contributor API markers remain at 1; BuildReport schemaVersion remains at 1.

- Updated dependencies [e95d654]
  - @aaplugin/kit@1.0.0-beta.2

## 1.0.0-beta.1

### Initial Release

- Added real Pi npm Package delivery with native Skills.
- Added deterministic Command-to-Prompt conversion and explicit Agent guidance degradation.
- Added verified portable Hook delivery with per-event compatibility reporting.
- Added strict rejection of unsupported Node Runtime, MCP, and private Platform Component delivery.
