import { promises as fs } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createProject, runProject } from './fixture.js';

describe('MCP Extension build and contributors', () => {
  it('emits HTTP declarations without compiling MCP runtime or leaking Secret values', async () => {
    /** HTTP 声明与环境引用的工程。 */
    const root = await createProject();
    /** 用可检测的 Secret 值证明构建阶段只保留变量名称。 */
    const secret = 'MUST_NOT_APPEAR_IN_BUILD_OUTPUT_9f6a';
    /** 完整提交双 Platform 交付单元的构建结果。 */
    const result = await runProject(
      { cwd: root, command: 'build', mode: 'production' },
      { DOCS_TOKEN: secret, DOCS_TENANT: secret },
    );
    expect(result.success).toBe(true);

    /** Claude Code wrapped MCP 清单。 */
    const claude = JSON.parse(await fs.readFile(
      path.join(root, 'dist/claude-code/plugin/.mcp.json'),
      'utf8',
    )) as Record<string, unknown>;
    /** Codex direct MCP 清单。 */
    const codex = JSON.parse(await fs.readFile(
      path.join(root, 'dist/codex/plugin/.mcp.json'),
      'utf8',
    )) as Record<string, unknown>;
    expect(claude).toHaveProperty('mcpServers.docs.headers.Authorization', 'Bearer ${DOCS_TOKEN}');
    expect(codex).toMatchObject({
      mcpServers: {
        docs: {
          url: 'https://mcp.example.com/mcp',
          bearer_token_env_var: 'DOCS_TOKEN',
          env_http_headers: { 'X-Tenant': 'DOCS_TENANT' },
          http_headers: { 'X-Client': 'aaplugin-test' },
        },
      },
    });
    expect(JSON.stringify({ result, claude, codex })).not.toContain(secret);

    for (const platform of ['claude-code', 'codex']) {
      await expect(fs.access(path.join(root, 'dist', platform, 'plugin/mcp'))).rejects.toThrow();
    }
    expect(result.packages.flatMap(unit => unit.assets)
      .filter(asset => asset.origin.type === 'compile' && asset.origin.owner === 'extension:mcp')).toEqual([]);
  });
});
