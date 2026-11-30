/** Antigravity Agent 支持的抽象或原生模型档位。 */
export type AntigravityAgentModel = 'inherit' | 'fast' | 'capable' | 'flash_lite' | 'flash' | 'pro';

/** Antigravity Agent 支持的终端命令自动执行策略。 */
export type AntigravityCommandExecutionPolicy = 'off' | 'auto' | 'eager' | 'sandbox';

/** 创建 Antigravity Platform 时可声明的公开选项。 */
export interface AntigravityPlatformOptions {
  /** 覆盖当前 Platform 的兼容性严格度。 */
  readonly strict?: boolean;
  /** 相对于 Plugin 根目录的 1:1 图标路径（.svg/.png/.jpg/.jpeg/.webp）。 */
  readonly logo?: string;
  /** 详情页展示的推荐启动提示词，最多 3 条。 */
  readonly suggestedPrompts?: readonly string[];
  /** 首次安装后是否默认处于禁用状态。 */
  readonly disabled?: boolean;
}

/** Antigravity Platform 允许 Extension 在 finalization 提交的私有 Component 联合。 */
export type AntigravityPackageComponent = AntigravityNativeAgentComponent;

/**
 * Antigravity 原生 Custom Agent / Subagent 的 Platform-owned contribution 数据。
 *
 * 每个字段的运行时校验、名称冲突、frontmatter 和安装路径都由本 Platform 独立拥有。
 */
export type AntigravityNativeAgentComponent = import('@aaplugin/kit/sdk').JsonObject & Readonly<{
  readonly kind: 'native-agent';
  readonly id: string;
  readonly description: string;
  readonly body: string;
  readonly model?: AntigravityAgentModel;
  readonly mainAgent?: boolean;
  readonly subagent?: boolean;
  readonly tools?: readonly string[];
  readonly commandExecutionPolicy?: AntigravityCommandExecutionPolicy;
  readonly skills?: readonly string[];
  readonly inheritMcp?: boolean;
  readonly inheritCustomizations?: boolean;
}>;

/** Antigravity 官方 Plugin Manifest 的受控结构。 */
export interface AntigravityPluginManifest {
  /** 官方 JSON Schema URI。 */
  readonly $schema?: string;
  /** 稳定 Plugin ID（小写 kebab-case）。 */
  readonly name: string;
  /** 人类可读展示名。 */
  readonly displayName?: string;
  /** Plugin 语义版本。 */
  readonly version: string;
  /** Plugin 说明。 */
  readonly description: string;
  /** 相对 Plugin 根目录的图标路径。 */
  readonly logo?: string;
  /** 推荐启动提示词（最多 3 条）。 */
  readonly suggestedPrompts?: readonly string[];
  /** 是否默认禁用。 */
  readonly disabled?: boolean;
  /** 发布者归属信息。 */
  readonly author?: {
    readonly name: string;
    readonly email?: string;
    readonly url?: string;
  };
  /** 项目主页。 */
  readonly homepage?: string;
  /** 源码仓库 URL。 */
  readonly repository?: string;
  /** SPDX 许可证标识。 */
  readonly license?: string;
  /** 搜索关键词。 */
  readonly keywords?: readonly string[];
}
