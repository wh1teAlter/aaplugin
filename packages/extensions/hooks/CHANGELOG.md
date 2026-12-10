# @aaplugin/extension-hooks

## 1.0.1

### Patch Changes

- Resolve the Cursor session directory from a single workspace root and return native top-level `additional_context`.
- Emit `.opencode/plugins/aaplugin-hooks.js` for OpenCode 1.x discovery. Remove any previous generated `.mjs` bridge when upgrading an overlay.
- Use the current Pi session context to suppress duplicate startup messages across extension reloads.

## 1.0.0

### Major Release

- Fix Antigravity Hook delivery to match the official Antigravity contract: emit named `aaplugin-hooks` group with flat handler arrays for `SessionStart`/`Stop`, grouped matcher arrays for `PreToolUse`/`PostToolUse`, relative `./hooks/<id>/handler.mjs` commands, and `timeout` support.
- Fix Antigravity runtime wire profile to resolve `PLUGIN_ROOT`/`PLUGIN_DATA`, normalize camelCase protojson inputs without `INPUT_KEY_COLLISION` (mapping `conversationId`, `workspacePaths[0]`, `toolCall`, and `continuationActive`), and emit native Antigravity stdout (`injectSteps`, top-level `PreToolUse` `decision`/`overwrite`, `{}` for `PostToolUse`, and `Stop` `decision: "continue"`).
- Align Antigravity supported events (`SessionStart`, `PreToolUse`, `PostToolUse`, `Stop`), verified against `agy plugin validate --strict`, and promote `@aaplugin/extension-hooks` to stable `1.0.0`.

## 1.0.0-beta.4

### Patch Changes

- Deliver OpenCode and Pi SessionStart context through their documented host channels. Use PATH Node and the business workspace, isolate concurrent sessions, and bound subprocess input, output and failure handling.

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

- Added typed portable Hook authoring for eleven lifecycle events plus explicitly scoped Platform-only events.
- Added Core-managed, single-build Node 20 ESM handlers with bounded I/O, stable error codes, deterministic licenses, and no author-defined wire protocol.
- Added six official unordered Platform Contributors with native, transformed, degraded, and unsupported event reporting.
- Added empty-source behavior that emits no runtime Asset, Package field, or compatibility noise.
