# Pi

## 安装与配置

```bash
pnpm add -D @aaplugin/kit @aaplugin/platform-pi
```

```ts
import { defineConfig } from '@aaplugin/kit';
import pi from '@aaplugin/platform-pi';

export default defineConfig({
  name: 'my-plugin',
  version: '1.0.0',
  description: 'Reusable AI workflows.',
  platforms: [pi({ package: { image: './assets/cover.png' } })],
});
```

## Options

- `strict?: boolean`：覆盖兼容性严格度。
- `package.image?: string`：相对 package 根或远程展示图片。
- `package.video?: string`：远程演示视频 URL。

## 交付与兼容性

Pi 产生带 `package.json` 的 npm 主 Package：

- Command 转换到 `prompts/<id>.md`。为保留 Pi 的内置 `/compact`，同名命令生成 `/<插件名>-compact`，与已有命令重名时构建失败。
- Skill 进入 `skills/<id>/SKILL.md`，为 native。
- Agent 转为指导型 `skills/agent-<id>`，model/capabilities 不能强制，因此 degraded。

Pi 不支持 MCP transport，官方 MCP Contributor 会报告 unsupported，而不会伪造客户端行为。

Pi 当前不支持 Platform Component Contribution。非空私有 contribution 会在 finalization 失败，绝不会被伪装为指导型 Skill。

## Runtime 与安装

完整安装根为 `dist/pi/package/`。支持 `pi install ./dist/pi/package`、`pi install git:github.com/OWNER/REPO@release-pi` 和 `pi install npm:my-plugin@1.0.0`。Git 分支根应直接包含生成的 package 内容，无需为 Git 安装另建 npm 发布流程。

Pi 向模型提供 Skill 的路径；据此解析 `../../runtime/<id>/main.mjs`，在业务仓库 cwd 中调用带引号绝对路径的 PATH `node`。Runtime 旁的许可证和 package discovery 文件必须一起安装。产品可以要求比 Node 20 编译目标更高的版本；作者 workspace 的 engines 不会自动复制进生成 Manifest。

私有角色可由 Extension 交付为自有 Markdown 和调用说明；它们不必公开为 Skill，也不代表独立 Agent 隔离。SessionStart 提示通过隐藏消息进入上下文，`triggerTurn: false` 保持无自动模型轮次。Node 执行测试和真实 Pi 安装/发现/会话验证分别记录。

[Pi Packages](https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/packages.md) · [Pi package API](/api/@aaplugin/platform-pi/)
