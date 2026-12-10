# Hooks Extension

## 安装与启用

```bash
pnpm add -D @aaplugin/extension-hooks
```

```ts
import { defineConfig } from '@aaplugin/kit';
import hooks from '@aaplugin/extension-hooks';
import claudeCode from '@aaplugin/platform-claude-code';

export default defineConfig({
  name: 'my-plugin',
  version: '1.0.0',
  description: 'Reusable AI workflows.',
  platforms: [claudeCode()],
  extensions: [hooks()],
});
```

`hooks({ include: ['policy'] })` 可以只构建指定的小写 kebab-case ID。

## 作者格式

```ts
// src/hooks/policy/hook.ts
import type { Hook } from '@aaplugin/extension-hooks';

export default {
  event: 'PreToolUse',
  matcher: 'Bash|Write|Edit',
  timeout: 10,
  async run(input, context) {
    return input.toolName === 'Bash'
      ? { decision: 'allow' }
      : { decision: 'deny', reason: `Denied on ${context.platform}.` };
  },
} satisfies Hook<'PreToolUse'>;
```

Portable events 是 `SessionStart`、`SessionEnd`、`UserPromptSubmit`、`PreToolUse`、`PermissionRequest`、`PostToolUse`、`PreCompact`、`PostCompact`、`SubagentStart`、`SubagentStop`、`Stop`。平台专属事件必须写成 `{ platform, name }`。

## 运行与安全边界

Extension 通过 Core `portable-node` Compiler 把每个 handler bundle 一次为自包含 Node 20 ESM。经过验证的平台 wire profile 与 runner 一同进入 Bundle，负责目标 stdin schema、camelCase 转换、root/data 映射和 stdout 协议；Contributor 不再补写相邻运行时 JavaScript。共享 runner 限制输入输出为 1 MiB、捕获顶层错误并只发稳定错误码。

作者不能声明 shell command、绝对 executable、HTTP callback 或其他原始目标协议。第三方依赖进入 bundle 时生成相邻 `THIRD_PARTY_LICENSES.txt`。

事件/字段兼容性见[完整矩阵](/resources/compatibility-matrix)。strict 模式拒绝 degraded/unsupported；relaxed 也只会生成验证过的 handler。

## 启动上下文

Cursor 的 `sessionStart` 优先使用明确的工作目录，缺失时从唯一的 `workspace_roots` 条目解析。多个根目录无法消歧时，`input.cwd` 为空。宿主从顶层 `additional_context` 读取提示。

OpenCode 1.x 自动发现 `.opencode/plugins/aaplugin-hooks.js`。合并覆盖层时，检查并移除旧版生成的同名 `.mjs` 文件和手动注册项。OpenCode 2 使用另一套插件注册 API。

两种桥接均显式调用 PATH 中的 `node`，并把子进程 cwd 与语义 `input.cwd` 绑定到业务 workspace。OpenCode 为每个会话共享一次启动工作，在 `experimental.chat.system.transform` 中等待并注入对应上下文；同一输出不重复追加，删除会话或关闭实例后不注入迟到结果。`continue` 不会阻断 SessionStart。

Pi 通过隐藏的 `pi.sendMessage` 交付 `additionalContext`，并设置 `triggerTurn: false`。重载或恢复时，当前分支有效上下文中同插件、同 Hook 最近一条消息内容相同就跳过发送。两种桥接限制输入、stdout 与 stderr，缺少 Node、超时或损坏输出使用固定错误码。生成模块与子进程测试不能代替真实宿主会话验收。

[Hooks package API](/api/@aaplugin/extension-hooks/)
