# @aaplugin/platform-codex

## 2.0.0

### Major Changes

- Move Codex Marketplace plugins from the repository root to `plugins/<plugin-name>/`. This keeps the marketplace's Git metadata out of installed plugins and prevents Git index updates from invalidating hook trust.
- Update scripts that read files from a Marketplace distribution to resolve them relative to the plugin entry's `source.path` in `.agents/plugins/marketplace.json`. Publish a new plugin version so existing installations receive the new layout.

## 1.0.0

### Major Release

- Promote verified Codex Plugin and Marketplace delivery to stable `1.0.0`.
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

- Added installable Codex Plugin Packages with native Skills.
- Added deterministic Command conversion to `<plugin-name>-<command-id>` Skills and explicit Agent guidance degradation.
- Added Plugin-local Node 20 ESM Runtime delivery plus official Hooks and MCP contribution points.
- Added strict rejection of unsupported private Platform Component contributions.
