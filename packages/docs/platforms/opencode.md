# OpenCode

## 安装与配置

```bash
pnpm add -D @aaplugin/kit @aaplugin/platform-opencode
```

```ts
import { defineConfig } from '@aaplugin/kit';
import openCode from '@aaplugin/platform-opencode';

export default defineConfig({
  name: 'my-plugin',
  version: '1.0.0',
  description: 'Reusable AI workflows.',
  platforms: [openCode({ workspace: { schema: true } })],
});
```

## Options

- `strict?: boolean`：覆盖兼容性严格度。
- `workspace.schema?: boolean`：在按需生成的 `opencode.json` 中写入官方 JSON Schema URL。

不开放任意 workspace JSON 透传。

## 交付与兼容性

OpenCode 产生 workspace 主 Package，而不是安装型 Plugin：

```text
.opencode/commands/
.opencode/skills/
.opencode/agents/
opencode.json              # 有配置或 Extension 内容时生成
```

Command、Skill、Agent 都有原生 workspace 表示。Canonical capabilities 会转换为 OpenCode tools/permission 字段；无法精确固定 model 时按字段报告 degraded。HTTP MCP 可由官方 Contributor 加入 workspace 配置。

为保留内置 `/init`，同名命令生成 `/<插件名>-init`，与已有命令重名时构建失败。升级工作区覆盖层前检查本地修改，移除旧版生成的 `.opencode/commands/init.md`。

可信 Extension 可通过 `OpenCodePackageComponent` 交付私有原生 workspace Subagent。OpenCode 在 finalization 校验 payload、处理 canonical Agent 的命名冲突并生成 `.opencode/agents/<id>.md`；该能力不创建或 patch `opencode.json`。

## Runtime 与安装

交付根为 `dist/opencode/workspace/`。将其作为项目文件合入业务仓库根，保留 `.opencode/` 隐藏目录和 Public 文件；已有资源与 `opencode.json` 必须先处理冲突，不能整体替换业务仓库。发布分支可承载这个完整 overlay，Git clone 用于取得指定版本。OpenCode 的 npm plugin 安装并不安装整套 workspace 资源，因此没有在此承诺一个整包 Git-ref 安装命令。

Runtime 位于 `.opencode/runtime/<id>/main.mjs`，与 `.opencode/skills/` 同级。从 Skill 解析 `../../runtime/<id>/main.mjs`，或从实际业务仓库根解析配置目录中的 Runtime；不要默认任意 shell 子目录就是仓库根。桥接显式执行 PATH `node`，不把 OpenCode 可执行文件当成 Node。SessionStart 的会话上下文通过 system transform 交付。真实宿主发现/会话验证另行记录。

[OpenCode Plugins](https://opencode.ai/docs/plugins/) · [OpenCode package API](/api/@aaplugin/platform-opencode/)
