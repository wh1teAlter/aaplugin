# Cursor

## 安装与配置

```bash
pnpm add -D @aaplugin/kit @aaplugin/platform-cursor
```

```ts
import { defineConfig } from '@aaplugin/kit';
import cursor from '@aaplugin/platform-cursor';

export default defineConfig({
  name: 'my-plugin',
  version: '1.0.0',
  description: 'Reusable AI workflows.',
  platforms: [cursor()],
});
```

## Options

`CursorPlatformOptions` 支持 `strict`、`publisher`、`logo`、`category`、`tags` 和按客户端 ID 映射的 `minClientVersions`。Logo 只能是安全相对路径或合法远程 URL。

## 交付与兼容性

Plugin 包含 `.cursor-plugin/plugin.json`、`commands/`、`skills/` 与 `agents/`。三类 Component 都有原生表示，但字段仍逐项报告：

- Command `argumentHint` 在目标 UI 不可表达时 degraded。
- Skill 无法关闭显式 user invocation 时 degraded。
- Agent model 或 capability 无法精确强制时 degraded。

Hooks/MCP 的具体事件或 transport 支持由对应 Extension Contributor 报告，Platform 只提供受控 Manifest 扩展点。

可信 Extension 可通过 `CursorPackageComponent` 交付私有原生 Subagent。Cursor 在 finalization 校验 payload、处理 canonical Agent 的命名冲突、生成 `agents/<id>.md` 并受控写入 `agents` glob；Extension 不能直接 patch Plugin Manifest。

## Runtime 与安装

完整 Plugin 根为 `dist/cursor/plugin/`，包含隐藏的 `.cursor-plugin`。本地安装放入 `~/.cursor/plugins/local/<plugin-name>/` 后重新加载窗口，并在 Customize 检查组件。发布分支可以直接承载 Plugin 根；首次安装可将该分支 clone 到上述本地目录。目标宿主策略需要允许本地 Plugin import；不要用指向目录外的 symlink。

从已加载 Skill 的来源目录解析 `../../runtime/<id>/main.mjs`，在业务仓库 cwd 中调用带引号绝对路径的 PATH `node`。本地安装路径也可作为已知 Plugin 根；不能把配置中的变量替换等同于普通 shell 环境变量。Runtime 交付要求完整 Skill 目录布局，根 `SKILL.md` fallback 无法满足标准相对路径时会失败。框架和子进程验证不代表已完成 Cursor 会话验收。

[Cursor 官方安装说明](https://cursor.com/docs/plugins) · [Cursor package API](/api/@aaplugin/platform-cursor/)
