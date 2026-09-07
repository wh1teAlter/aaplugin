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

/** @returns Codex 原生 MCP descriptor。 */
function descriptor(server: McpDeclaration): JsonValue {
  /** definition 是平台中立 MCP 描述。 */
  const definition = server.definition;
  /** Codex 为字面量和环境引用 Header 提供独立字段。 */
  const values = mapValues(definition.headers);
  return {
    url: definition.url,
    ...(definition.auth?.type === 'bearer' ? { bearer_token_env_var: definition.auth.env } : {}),
    ...(definition.auth?.type === 'oauth' && definition.auth.scopes !== undefined ? { scopes: definition.auth.scopes } : {}),
    ...(Object.keys(values.literal).length === 0 ? {} : { http_headers: values.literal }),
    ...(Object.keys(values.environment).length === 0 ? {} : { env_http_headers: values.environment }),
  };
}

/** Codex Contributor 交付 Streamable HTTP MCP。 */
export const codexContributor: PlatformContributor<McpDeclarations> = Object.freeze({
  platform: 'codex',
  platformApiVersion: '1',
  /** 生成 Codex HTTP MCP 配置。 */
  async contribute(context: ContributionContext, built: Readonly<McpDeclarations>) {
    /** output 汇聚当前 owner 的 Assets 和 compatibility。 */
    const output = collector();
    for (const server of built.servers) {
      reportTransport(output, server, 'native', 'Codex supports this MCP transport.');
      reportAuth(output, server, 'native', 'Codex preserves this MCP authentication policy.');
    }
    if (built.servers.length === 0)
      return finishContribution(output);
    /** descriptors 按已稳定排序的 Built State 创建。 */
    const descriptors = Object.fromEntries(built.servers.map(server => [server.id, descriptor(server)]));
    await addJsonAsset(context, output, '.mcp.json', { mcpServers: descriptors }, serverSubjects(built.servers));
    return finishContribution(output, [{ document: 'plugin-manifest', path: ['mcpServers'], value: './.mcp.json' }]);
  },
});
