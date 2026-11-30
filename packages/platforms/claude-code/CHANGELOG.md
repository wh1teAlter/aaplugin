# @aaplugin/platform-claude-code

## 1.0.0

### Major Release

- Promote verified Claude Code Plugin and Marketplace delivery to stable `1.0.0`.
- Updated dependencies: `@aaplugin/kit@^1.0.0`.

## 1.0.0-beta.4

### Patch Changes

- Validate Runtime references in final Skills and document complete Plugin/Marketplace installation and invocation. Preserve the existing Runtime layout.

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

- Added installable Claude Code Plugin Packages with native Commands, Skills, and Agents.
- Added Plugin-local Node 20 ESM Runtime delivery and validated Hooks/MCP Document extension points.
- Added optional self-contained Marketplace distributions derived from project metadata.
- Added Platform-owned native Agent contributions with strict schema, path, collision, and final-candidate validation.
