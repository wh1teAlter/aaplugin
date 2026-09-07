/** Header 值的公开字面量来源。 */
export interface LiteralValueSource {
  /** 明确允许进入构建产物的非敏感字符串。 */
  readonly value: string;
}

/** Header 值的运行时环境变量来源。 */
export interface EnvironmentValueSource {
  /** 只进入产物的环境变量名称；构建阶段不会读取对应值。 */
  readonly env: string;
}

/** MCP Header 字段可使用的两种互斥来源。 */
export type ValueSource = LiteralValueSource | EnvironmentValueSource;

/** 不需要认证的远程 MCP 声明。 */
export interface NoMcpAuth {
  /** 明确关闭认证。 */
  readonly type: 'none';
}

/** 由安装平台完成授权流程的 OAuth 声明。 */
export interface OAuthMcpAuth {
  /** 使用平台原生 OAuth 支持。 */
  readonly type: 'oauth';
  /** 请求的非空 OAuth Scope。 */
  readonly scopes?: readonly string[];
}

/** 从宿主环境读取 Token 的 Bearer 认证声明。 */
export interface BearerMcpAuth {
  /** 使用 Bearer Token。 */
  readonly type: 'bearer';
  /** 运行时读取 Token 的环境变量名称。 */
  readonly env: string;
}

/** 规范远程 MCP 支持的认证策略。 */
export type McpAuth = NoMcpAuth | OAuthMcpAuth | BearerMcpAuth;

/** 远程 HTTP MCP Server 的平台中立静态描述。 */
export interface HttpMcpServer {
  /** 固定为远程 HTTP 传输。 */
  readonly transport: 'http';
  /** Server 的完整 HTTPS 或开发期 loopback URL。 */
  readonly url: string;
  /** 无认证、OAuth 或 Bearer 环境变量认证。 */
  readonly auth?: McpAuth;
  /** 公开字面量或运行时环境变量 Header。 */
  readonly headers?: Readonly<Record<string, ValueSource>>;
}

/** MCP 仅接受远程 HTTP 的静态声明。 */
export type McpServer = HttpMcpServer;

/** Contributor 只读取服务身份与已验证声明，不持有发现阶段 SourceRef。 */
export interface McpDeclaration {
  readonly id: string;
  readonly definition: McpServer;
}

/** 所有平台共享同一组纯数据 HTTP 声明。 */
export interface McpDeclarations {
  readonly servers: readonly McpDeclaration[];
}
