# @aaplugin/platform-opencode

## 1.0.0

### Major Release

- Promote OpenCode 1.x workspace overlay delivery to stable `1.0.0` with `@aaplugin/kit@^1.0.0`.
- Preserve the built-in `/init` by rendering the plugin command as `/<plugin-name>-init`. Report the generated name and reject conflicts. Remove the old generated `init.md` when upgrading an existing overlay.

## 1.0.0-beta.4

### Patch Changes

- Deliver Core-built Node Runtime beside workspace Skills and validate final Skill references. Document workspace overlay installation and explicit Node invocation.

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

- Added OpenCode workspace-overlay delivery with native Commands, Skills, and Subagents.
- Added Platform-owned native Subagent contributions without fabricating a Plugin Manifest.
- Added verified Hooks plus remote HTTP and bundled local stdio MCP delivery.
- Added explicit unsupported reporting for Plugin-local Node Runtime delivery.
