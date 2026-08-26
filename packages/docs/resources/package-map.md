# Package map

## Framework

| Package | 可见性 | 责任 |
| --- | --- | --- |
| `@aaplugin/kit` | Public | CLI、作者 façade、`/sdk` Integration 契约、程序化 Project API 与 init；构建时内联 Core |
| `@aaplugin/core` | Private | Kernel、Resource Provider、Compiler/Module/Execution/Watch Host、Asset/Package Registry、兼容性、报告与 transaction |

## Official Platforms

`@aaplugin/platform-claude-code`、`-codex`、`-cursor`、`-antigravity`、`-opencode`、`-pi` 都是公开独立 package，并以主包为 peer。主包不提供官方集成 subpath 或重导出。

## Official Extensions

- `@aaplugin/extension-hooks`
- `@aaplugin/extension-mcp`

Extension package 同时拥有作者格式、Built State 和面向六个平台的官方 Contributor；Platform 不反向依赖 Extension。

## Repository-only consumers

| Workspace | 责任 |
| --- | --- |
| `@aaplugin/test` | 跨包 Vitest、tarball 和架构验证 |
| `@aaplugin/docs` | VitePress 与九个公开 package（含主包 `/sdk`）的 TypeDoc 生成 |
| `@aaplugin/playground` | 领域中立的全能力 packaging/template smoke |

Node Runtime 是 Core Framework Resource，因此没有 `@aaplugin/extension-node-runtime`。Docs 与 Playground 都是私有消费者，不进入 Changesets 或 release tarball。
