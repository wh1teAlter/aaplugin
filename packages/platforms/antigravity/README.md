# @aaplugin/platform-antigravity

Antigravity Plugin Platform package for `aaplugin`.

```bash
pnpm add -D @aaplugin/kit @aaplugin/platform-antigravity
```

```ts
import { defineConfig } from '@aaplugin/kit';
import antigravity from '@aaplugin/platform-antigravity';

export default defineConfig({
  name: 'my-plugin',
  version: '1.0.0',
  description: 'Reusable AI workflows.',
  platforms: [
    antigravity({
      logo: 'assets/logo.svg',
      suggestedPrompts: [
        'Inspect this repository and summarize key workflows.',
      ],
    }),
  ],
});
```

The package exports the named `antigravity` factory, its manifest/option/component types (`AntigravityPlatformOptions`, `AntigravityPackageComponent`, `AntigravityNativeAgentComponent`, `AntigravityPluginManifest`), `PLATFORM_ID`, and `PLATFORM_API_VERSION`.

## Components and Manifest

- `plugin.json` emits the official Antigravity Plugin Manifest fields (`$schema`, `name`, `displayName`, `version`, `description`, `author`, `homepage`, `repository`, `license`, `keywords`, plus optional `logo`, `suggestedPrompts`, `disabled`).
- Canonical Skills are delivered natively to `skills/<id>/SKILL.md` with `disable-model-invocation: true` when `invocation.model` is `false`.
- Canonical Commands are transformed to plugin-prefixed explicit Skills (`skills/<plugin-name>-<id>/SKILL.md`) with `disable-model-invocation: true`.
- Canonical Agents and Extension `AntigravityPackageComponent` (`kind: 'native-agent'`) contributions are delivered natively to `agents/<id>.md` with model and tool allowlist mapping.

## Runtime and installation

Antigravity App, Antigravity CLI, and Antigravity IDE share the same plugin directory contract (`~/.gemini/config/plugins/<name>/` globally and `.agents/plugins/<name>/` per workspace).

The complete installation root is `dist/antigravity/plugin/`, containing `plugin.json`, `skills/`, optional `agents/`, `hooks.json`, `mcp_config.json`, and `runtime/`. Validate and install the full directory:

```bash
agy plugin validate --strict ./dist/antigravity/plugin
agy plugin install ./dist/antigravity/plugin
agy plugin list --json
```

Publish the Plugin root directly on a release branch. Fetch the desired branch before local installation:

```bash
git clone --single-branch --branch release-antigravity https://github.com/OWNER/REPO.git ./my-plugin-antigravity
agy plugin install ./my-plugin-antigravity
```

Runtime entries are at `runtime/<id>/main.mjs`. Resolve `../../runtime/<id>/main.mjs` from the loaded Skill directory, including `<plugin-name>-<command>` Skills. If the session does not provide the Skill source path, `agy plugin list --json` reports installed Plugin paths and component names. Run `node` with the quoted absolute Runtime path and the business repository as cwd.

Node must already be on PATH. AAPlugin targets Node 20 ESM; a product may require a higher version. Build/validate and independent Node execution do not prove a real Antigravity session has loaded and invoked the Skill.

Sources: [Plugins](https://antigravity.google/docs/plugins), [Build plugins](https://antigravity.google/docs/build-plugins), [Hooks](https://antigravity.google/docs/hooks).

## License

MIT
