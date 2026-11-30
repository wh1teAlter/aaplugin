import type {
  CanonicalProject,
  JsonObject,
  MetadataDispositionInput,
  PackageDocumentInput,
  PluginMetadata,
} from '@aaplugin/kit/sdk';
import type { AntigravityPlatformOptions, AntigravityPluginManifest } from '../types.js';

/** Antigravity Plugin 清单的稳定逻辑 Document ID。 */
export const PLUGIN_MANIFEST_ID = 'plugin-manifest';

/** Antigravity Plugin 清单相对于安装根的固定路径。 */
export const PLUGIN_MANIFEST_PATH = 'plugin.json';

/** Antigravity 官方 Plugin Manifest Schema URL。 */
export const PLUGIN_MANIFEST_SCHEMA = 'https://antigravity.google/schemas/v1/plugin.json';

/** Antigravity 允许的插件图标扩展名。 */
export const LOGO_EXTENSION_PATTERN: RegExp = /\.(?:png|svg|jpe?g|webp)$/iu;

/** Antigravity 要求的 lowercase kebab-case Plugin ID。 */
export const PLUGIN_NAME_PATTERN: RegExp = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** @returns 候选是否为非空字符串。 */
function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** @returns logo 路径是否为插件根目录内的安全图片相对路径。 */
export function isSafeLogoPath(value: unknown): value is string {
  if (!isNonEmptyString(value))
    return false;
  if (value.startsWith('/') || value.includes('\\') || value.includes('\0') || /^[a-z][a-z0-9+.-]*:/iu.test(value))
    return false;
  /** 去掉可选 ./ 前缀后校验路径段不包含父目录逃逸。 */
  const relative = value.startsWith('./') ? value.slice(2) : value;
  if (relative.length === 0 || relative.split('/').some(segment => segment === '' || segment === '.' || segment === '..'))
    return false;
  return LOGO_EXTENSION_PATTERN.test(relative);
}

/** 校验 Antigravity Platform 工厂只接受官方 Schema 确认的公开选项。 */
export function validatePlatformOptions(options: AntigravityPlatformOptions): void {
  /** allowed 是 Antigravity 工厂公开且经官方 Schema 验证的精确字段集合。 */
  const allowed = new Set(['strict', 'logo', 'suggestedPrompts', 'disabled']);
  for (const field of Object.keys(options)) {
    if (!allowed.has(field))
      throw new TypeError(`Unknown Antigravity Platform option "${field}".`);
  }
  if (options.strict !== undefined && typeof options.strict !== 'boolean')
    throw new TypeError('Antigravity strict must be a boolean.');
  if (options.disabled !== undefined && typeof options.disabled !== 'boolean')
    throw new TypeError('Antigravity disabled must be a boolean.');
  if (options.logo !== undefined && !isSafeLogoPath(options.logo))
    throw new TypeError('Antigravity logo must be a relative path inside the plugin ending in .png, .svg, .jpg, .jpeg, or .webp.');
  if (options.suggestedPrompts !== undefined
    && (!Array.isArray(options.suggestedPrompts)
      || options.suggestedPrompts.length === 0
      || options.suggestedPrompts.length > 3
      || options.suggestedPrompts.some(prompt => !isNonEmptyString(prompt)))) {
    throw new TypeError('Antigravity suggestedPrompts must contain 1 to 3 non-empty strings.');
  }
}

/** @returns 统一元数据和 Antigravity 选项组成的官方 Plugin Manifest。 */
function pluginManifest(
  project: CanonicalProject,
  options: Readonly<JsonObject>,
): AntigravityPluginManifest {
  /** metadata 已由 Core config resolver 完整验证。 */
  const metadata = project.metadata;
  return {
    $schema: PLUGIN_MANIFEST_SCHEMA,
    name: metadata.name,
    ...(metadata.displayName === undefined ? {} : { displayName: metadata.displayName }),
    version: metadata.version,
    description: metadata.description,
    ...(options.logo === undefined ? {} : { logo: options.logo as string }),
    ...(options.suggestedPrompts === undefined ? {} : { suggestedPrompts: options.suggestedPrompts as readonly string[] }),
    ...(options.disabled === undefined ? {} : { disabled: options.disabled as boolean }),
    ...(metadata.author === undefined
      ? {}
      : {
          author: {
            name: metadata.author.name,
            ...(metadata.author.email === undefined ? {} : { email: metadata.author.email }),
            ...(metadata.author.url === undefined ? {} : { url: metadata.author.url }),
          },
        }),
    ...(metadata.homepage === undefined ? {} : { homepage: metadata.homepage }),
    ...(metadata.repository === undefined ? {} : { repository: metadata.repository }),
    ...(metadata.license === undefined ? {} : { license: metadata.license }),
    ...(metadata.keywords.length === 0 ? {} : { keywords: metadata.keywords }),
  };
}

/** @returns 当前工程实际 metadata 的完整 emitted/omitted disposition。 */
function metadataDispositions(metadata: PluginMetadata): readonly MetadataDispositionInput[] {
  /** outputs 精确对应 Core 使用的字段粒度和最终 Manifest 位置。 */
  const outputs: [string, string][] = [
    ['name', `${PLUGIN_MANIFEST_PATH}/name`],
    ['version', `${PLUGIN_MANIFEST_PATH}/version`],
    ['description', `${PLUGIN_MANIFEST_PATH}/description`],
  ];
  for (const field of ['displayName', 'homepage', 'repository', 'license'] as const) {
    if (metadata[field] !== undefined)
      outputs.push([field, `${PLUGIN_MANIFEST_PATH}/${field}`]);
  }
  if (metadata.author !== undefined) {
    outputs.push(['author.name', `${PLUGIN_MANIFEST_PATH}/author/name`]);
    if (metadata.author.email !== undefined)
      outputs.push(['author.email', `${PLUGIN_MANIFEST_PATH}/author/email`]);
    if (metadata.author.url !== undefined)
      outputs.push(['author.url', `${PLUGIN_MANIFEST_PATH}/author/url`]);
  }
  if (metadata.keywords.length > 0)
    outputs.push(['keywords', `${PLUGIN_MANIFEST_PATH}/keywords`]);
  return Object.freeze(outputs.map(([field, output]) => Object.freeze({
    field,
    disposition: 'emitted' as const,
    output,
    reason: `Antigravity plugin.json supports ${field}.`,
  })));
}

/** 创建由 Core codec 序列化的完整 Antigravity Plugin Document。 */
export function createPluginDocument(input: {
  readonly project: CanonicalProject;
  readonly options: Readonly<JsonObject>;
}): {
  readonly document: PackageDocumentInput;
  readonly metadata: readonly MetadataDispositionInput[];
} {
  /** Antigravity 不需要 Manifest 字段贡献，Hooks/MCP/Agents 通过固定根目录和文件交付。 */
  const document: PackageDocumentInput = Object.freeze({
    id: PLUGIN_MANIFEST_ID,
    path: PLUGIN_MANIFEST_PATH,
    format: 'json',
    value: pluginManifest(input.project, input.options) as unknown as JsonObject,
    extensionPoints: Object.freeze([]),
  });
  return Object.freeze({ document, metadata: metadataDispositions(input.project.metadata) });
}
