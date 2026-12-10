# Codex

## 安装与配置

```bash
pnpm add -D @aaplugin/kit @aaplugin/platform-codex
```

```ts
import { defineConfig } from '@aaplugin/kit';
import codex from '@aaplugin/platform-codex';

export default defineConfig({
  name: 'my-plugin',
  version: '1.0.0',
  description: 'Reusable AI workflows.',
  platforms: [codex()],
});
```

## Options

- `strict?: boolean`：覆盖兼容性严格度。
- `interface?`：安装界面的描述、开发者、分类、URL、颜色、图标、截图和默认 prompt。
- `marketplace?`：可选 Marketplace 名称、展示名、分类和 installation policy。

所有字段都通过受控 Schema 校验，不接受任意 Manifest 透传。

## 交付与兼容性

主 Plugin 以 `.codex-plugin/plugin.json` 和 `skills/` 为核心：

- Canonical Skill 保持 native。
- Command 转换为 `skills/<plugin-name>-<id>`。参数占位符变成显式调用指导；`argumentHint` 无 UI 时为 degraded。
- Agent 转换为 `skills/agent-<id>` 的指导型 Skill，model/capabilities 只保留为文本，因此为 degraded。

存在 Agent 的工程默认 strict 会失败；只有明确接受这一降级时才使用 `codex({ strict: false })`。可选 Marketplace 写入 `.agents/plugins/marketplace.json`。

Marketplace 将每个插件放入 `./plugins/<plugin-name>`，使市场仓库的 Git 元数据留在安装目录之外。升级时，读取发布分支资源的脚本应从清单中对应条目的 `source.path` 解析插件目录。重新发布时递增插件版本，提醒已安装用户复核 Hook 信任状态。

Codex 当前不支持 Platform Component Contribution。非空私有 contribution 会在 finalization 失败，绝不会被伪装为 `agent-*` Skill。

## Runtime 与安装

Plugin 根为 `dist/codex/plugin/`。启用 Marketplace 后，将 `dist/codex/marketplace/` 内容放到发布分支根，使用 `codex plugin marketplace add OWNER/REPO --ref release-codex`、`codex plugin add my-plugin@my-marketplace` 安装；本地 Marketplace 同样可作为 add 的来源。命令已按 CLI 0.163.0 help 核对，该版本没有 `plugin validate`。

从加载 Skill 的来源目录解析 `../../runtime/<id>/main.mjs`，保留业务 cwd 并使用绝对路径执行 PATH `node`。Command 和 Agent 转换后的 Skill 也遵守该布局。Extension 可继续用自有私有角色文档提供内联执行说明，无需把角色改成公共 Skill。实际安装、发现和会话调用另行记录。

[Codex package API](/api/@aaplugin/platform-codex/)
