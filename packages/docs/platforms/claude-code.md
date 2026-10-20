# Claude Code

## 安装与配置

```bash
pnpm add -D @aaplugin/kit @aaplugin/platform-claude-code
```

```ts
import { defineConfig } from '@aaplugin/kit';
import claudeCode from '@aaplugin/platform-claude-code';

export default defineConfig({
  name: 'my-plugin',
  version: '1.0.0',
  description: 'Reusable AI workflows.',
  platforms: [claudeCode()],
});
```

## Options

- `strict?: boolean`：覆盖全局兼容性严格度。
- `defaultEnabled?: boolean`：写入 Claude Code Plugin Manifest。
- `marketplace?: { name?, owner?, category?, tags? }`：额外生成自包含 Marketplace。省略时只生成 Plugin。

```ts
claudeCode({
  marketplace: {
    owner: { name: 'Example Team' },
    category: 'Developer Tools',
    tags: ['workflow'],
  },
})
```

## 交付与兼容性

主 Plugin 包含 `.claude-plugin/plugin.json`、`commands/`、`skills/` 与 `agents/`。Command 的 `{{arguments}}` 转为原生 `$ARGUMENTS`；三类 Component 均为 native。

Hooks/MCP 由独立 Extension Contributor 向 Manifest 的受控扩展点写入。Platform 本身不 import Extension package。配置 `marketplace` 时还生成 `.claude-plugin/marketplace.json`，并继承已经验证的完整主 Plugin Asset。

可信 Extension 也可通过本 package 的 `ClaudePackageComponent` 交付私有原生 Agent。Claude Code 在 finalization 自己校验 payload、处理与 canonical Agent 的命名冲突、生成 `agents/<id>.md` 并受控写入 `agents` Manifest 字段；Extension 不能直接写这些路径或 Manifest。

## Runtime 与安装

本地 Plugin 根为 `dist/claude-code/plugin/`，可用 `claude --plugin-dir ./dist/claude-code/plugin` 加载，并用 `claude plugin validate ./dist/claude-code/plugin --json --strict` 校验 Manifest。启用 Marketplace 后，将 `dist/claude-code/marketplace/` 内容发布为分支根，再运行 `claude plugin marketplace add OWNER/REPO#release-claude-code` 和 `claude plugin install my-plugin@my-marketplace`。

Runtime 位于 Plugin 的 `runtime/<id>/main.mjs`。根据宿主给出的 Skill base directory 解析 `../../runtime/<id>/main.mjs`，使用带引号的绝对路径调用 PATH `node`，cwd 保持业务仓库。完整安装需保留隐藏 Manifest、Runtime 和许可证。Manifest validator、框架候选测试与真实 agent 会话分别验收。

[Claude Code package API](/api/@aaplugin/platform-claude-code/)
