# @aaplugin/extension-mcp

## 1.0.0-beta.4

### Patch Changes

- Align Antigravity `mcp_config.json` remote HTTP server descriptors with `agy plugin validate --strict`: omit the unsupported `type: "http"` field and declare referenced `${VAR}` environment placeholders in `variables`.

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

- Added declarative remote Streamable HTTP MCP servers with build-time-safe environment references.
- Added complete local stdio MCP implementations bundled once through Core as self-contained Node 20 ESM.
- Added bounded `initialize` and `tools/list` smoke verification plus deterministic third-party license delivery.
- Added official Platform Contributors that emit only verified transports and explicitly report unsupported combinations.
