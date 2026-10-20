# Antigravity CLI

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
  platforms: [antigravity({ strict: false })],
});
```

## Options

当前只开放 `strict?: boolean`。官方公开 Manifest 契约尚未确认的字段不会被猜测性写入。

## 交付与兼容性

Plugin 根使用最小 `plugin.json` 和 `skills/`：

- Skill 是 native；不能表达 invocation 开关时按字段报告 degraded。
- Command 转成带固定前缀的显式 Skill；argument hint UI 不可用时 degraded。
- Agent 转成指导型 Skill，model/capabilities 无法强制，因此 degraded。

除 `name` 外，统一元数据会按实际声明报告 omitted 与 warning，而不是写入未经确认的 Manifest 字段。包含 Agent 的工程需要显式审查 strict 策略。

Antigravity 当前不支持 Platform Component Contribution。非空私有 contribution 会在 finalization 失败，绝不会被伪装为 Skill。

## Runtime 与安装

本 Platform 的适用范围是 Antigravity CLI Plugin；App/IDE 的目录与同步机制需独立验证。完整安装根为 `dist/antigravity/plugin/`，使用 `agy plugin install ./dist/antigravity/plugin` 安装，`agy plugin list --json` 查看安装路径与组件。

发布分支直接承载 Plugin 根。需要特定 Git ref 时，先 clone/checkout 对应分支再执行本地目录安装，不假设未确认的 URL ref 参数。

Runtime 位于 Plugin 的 `runtime/<id>/main.mjs`。从加载的 Skill 目录解析 `../../runtime/<id>/main.mjs`；若宿主未展示路径，通过 `agy plugin list --json` 按 Plugin 名称查实际安装根。调用 PATH `node` 时保持业务仓库 cwd。原生、Command 转换和 Agent 指导 Skill 都使用同一目录关系。真实 CLI 安装/会话验收与框架测试分别记录。

[Antigravity CLI 官方说明](https://antigravity.google/docs/plugins?app=cli) · [Antigravity package API](/api/@aaplugin/platform-antigravity/)
