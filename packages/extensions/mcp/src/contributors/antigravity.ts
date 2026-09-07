import type { ContributionContext, JsonValue, PlatformContributor } from '@aaplugin/kit/sdk';
import type { McpDeclaration, McpDeclarations } from '../types.js';
import {
  addJsonAsset,
  collector,
  finishContribution,
  mapValues,
  reportAuth,
  reportTransport,
  serverSubjects,
} from './common.js';

/** @returns Antigravity 远程 MCP descriptor。 */
function descriptor(server: McpDeclaration): JsonValue {
  /** values 保存公开 Header 与环境引用。 */
  const values = mapValues(server.definition.headers);
  /** headers 使用 Antigravity 的运行时环境插值。 */
  const headers: Record<string, string> = {
    ...values.literal,
    ...Object.fromEntries(Object.entries(values.environment).map(([key, name]) => [key, `\${${name}}`])),
  };
  if (server.definition.auth?.type === 'bearer')
    headers.Authorization = `Bearer \${${server.definition.auth.env}}`;
  return {
    type: 'http',
    url: server.definition.url,
    ...(Object.keys(headers).length === 0 ? {} : { headers }),
  };
}

/** Antigravity Contributor 只交付拥有稳定协议的远程 HTTP MCP。 */
export const antigravityContributor: PlatformContributor<McpDeclarations> = Object.freeze({
  platform: 'antigravity',
  platformApiVersion: '1',
  /** 生成 Antigravity remote-only MCP 配置。 */
  async contribute(context: ContributionContext, built: Readonly<McpDeclarations>) {
    /** output 汇聚当前 owner 的 Assets 和 compatibility。 */
    const output = collector();
    for (const server of built.servers) {
      reportTransport(output, server, 'native', 'Antigravity supports remote MCP transport.');
      /** 显式 scopes 无法进入 Antigravity 当前静态 descriptor。 */
      const losesScopes = server.definition.auth?.type === 'oauth' && server.definition.auth.scopes !== undefined;
      reportAuth(
        output,
        server,
        losesScopes ? 'degraded' : 'native',
        losesScopes
          ? 'Antigravity cannot preserve configured OAuth scopes in this descriptor.'
          : 'Antigravity preserves this MCP authentication policy.',
      );
    }
    if (built.servers.length === 0)
      return finishContribution(output);
    /** descriptors 只包含 remote Server。 */
    const descriptors = Object.fromEntries(built.servers.map(server => [server.id, descriptor(server)]));
    await addJsonAsset(context, output, 'mcp_config.json', { mcpServers: descriptors }, serverSubjects(built.servers));
    return finishContribution(output);
  },
});
