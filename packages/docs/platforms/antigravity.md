# Antigravity

## 安装与配置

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
      suggestedPrompts: ['Inspect this repository before making changes.'],
    }),
  ],
});
```

## Options

开放经官方 Plugin Schema（`https://antigravity.google/schemas/v1/plugin.json`）确认的平台选项：

- `strict?: boolean`：覆盖兼容性严格度。
- `logo?: string`：相对 Plugin 根目录的图标路径（`.svg`/`.png`/`.jpg`/`.jpeg`/`.webp`）。
- `suggestedPrompts?: readonly string[]`：1–3 条推荐启动提示词。
- `disabled?: boolean`：首次安装后是否默认禁用。

## 交付与兼容性

Plugin 根交付完整 `plugin.json`、`skills/`、`agents/` 以及可选 `hooks.json`、`mcp_config.json` 与 `runtime/`：

- **Skill**：native；支持 `disable-model-invocation: true`（`invocation.model === false`），不能禁用用户显式调用时报告 `invocation.user` degraded。
- **Command**：转为带插件前缀的显式 Skill（`skills/<plugin-name>-<id>/SKILL.md`）并设置 `disable-model-invocation: true`；`argumentHint` 不可用时报告 degraded。
- **Agent**：native（`agents/<id>.md`），自动映射模型档位（`inherit`/`flash`/`pro`）与工具白名单；支持 Extension 提交 `AntigravityPackageComponent`（`kind: 'native-agent'`）私有原生 Subagent。
- **Hooks**：支持 `SessionStart`、`PreToolUse`、`PostToolUse`、`Stop`，输出命名 Hook 组与相对路径命令，使用 Antigravity 原生 camelCase stdin 与 `injectSteps`/顶层 `decision` stdout 协议。
- **MCP**：远程 Streamable HTTP 写入 `mcp_config.json`，根据 `url` 自动推导传输类型并声明引用到的 `variables`。

## Runtime 与安装

Antigravity App、CLI 与 IDE 共享同一套插件规范和发现目录（全局 `~/.gemini/config/plugins/<name>/`、项目级 `.agents/plugins/<name>/`）。完整安装根为 `dist/antigravity/plugin/`：

```bash
agy plugin validate --strict ./dist/antigravity/plugin
agy plugin install ./dist/antigravity/plugin
agy plugin list --json
```

发布分支直接承载 Plugin 根。需要特定 Git ref 时，先 clone/checkout 对应分支再执行本地目录安装。

Runtime 位于 Plugin 的 `runtime/<id>/main.mjs`。从加载的 Skill 目录解析 `../../runtime/<id>/main.mjs`；若宿主未展示路径，通过 `agy plugin list --json` 按 Plugin 名称查实际安装根。调用 PATH `node` 时保持业务仓库 cwd。真实宿主安装/会话验收与框架测试分别记录。

[Antigravity Plugins 官方说明](https://antigravity.google/docs/plugins) · [Antigravity Build Plugins](https://antigravity.google/docs/build-plugins) · [Antigravity package API](/api/@aaplugin/platform-antigravity/)
