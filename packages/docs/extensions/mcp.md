# MCP Extension

## 安装与启用

```bash
pnpm add -D @aaplugin/extension-mcp
```

```ts
import { defineConfig } from '@aaplugin/kit';
import mcp from '@aaplugin/extension-mcp';
import claudeCode from '@aaplugin/platform-claude-code';

export default defineConfig({
  name: 'my-plugin',
  version: '1.0.0',
  description: 'Reusable AI workflows.',
  platforms: [claudeCode()],
  extensions: [mcp()],
});
```

`mcp({ include: ['docs'] })` 可以只构建指定 Server。

## Remote HTTP

```ts
// src/mcp/docs/mcp.ts
import type { McpServer } from '@aaplugin/extension-mcp';

export default {
  transport: 'http',
  url: 'https://example.com/mcp',
  auth: { type: 'bearer', env: 'DOCS_TOKEN' },
  headers: { 'X-Tenant': { env: 'TENANT_ID' } },
} satisfies McpServer;
```

Secret 只用 `{ env }` 引用，构建过程不会读取值。Production endpoint 必须 HTTPS；development 仅允许 loopback HTTP。

## 能力范围与迁移

只支持 HTTP 声明。构建校验声明和平台配置，不连接服务、不读取 Secret、不编译或启动服务；服务运行正确性由服务提供方验证。原 stdio 描述和 MCP compile 选项会明确报错，外部 command/args stdio 也不受支持。

HTTP 在 Claude Code、Codex、Cursor、Antigravity、OpenCode 原生，Pi unsupported。共享 Compiler、Hooks 和 Core Node Runtime 不受影响。

[MCP package API](/api/@aaplugin/extension-mcp/)
