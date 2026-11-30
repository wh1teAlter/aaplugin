# @aaplugin/platform-antigravity

## 1.0.0

### Major Release

- Align `plugin.json` with the official Antigravity Plugin JSON Schema (`https://antigravity.google/schemas/v1/plugin.json`), emitting full project metadata plus `logo`, `suggestedPrompts`, and `disabled` options.
- Deliver canonical Agents and Extension `AntigravityPackageComponent` (`kind: 'native-agent'`) contributions natively to `agents/<id>.md` with model tier and tool allowlist mapping.
- Transform canonical Commands to plugin-prefixed explicit Skills (`skills/<plugin-name>-<id>/SKILL.md`) with `disable-model-invocation: true`, and support `disable-model-invocation: true` on native Skills.
- Update candidate validation for Antigravity's named Hook groups (`SessionStart`, `PreInvocation`, `PostInvocation`, `Stop`, `PreToolUse`, `PostToolUse`) and remote HTTP MCP descriptors (`url`, `headers`, `variables`, `oauth`).
- Verified against `agy plugin validate --strict` and promoted to stable `1.0.0`.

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

- Added installable Antigravity Plugin Packages with native Skills.
- Added deterministic Command-to-Skill conversion and explicit Agent guidance degradation.
- Added verified Hooks and remote MCP contributions with per-capability compatibility reporting.
- Added strict rejection of unsupported Node Runtime, local stdio MCP, and private Platform Component delivery.
