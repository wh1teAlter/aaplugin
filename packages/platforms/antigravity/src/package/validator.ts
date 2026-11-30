import { promises as fs } from 'node:fs';
import { validateNodeRuntimeSkillReferences } from '@aaplugin/kit/sdk';
import path from 'node:path';
import type { JsonValue, ValidatePackageContext } from '@aaplugin/kit/sdk';
import { isSafeLogoPath, PLUGIN_MANIFEST_PATH, PLUGIN_NAME_PATTERN } from './manifest.js';

/** Antigravity validator 只消费 SDK 的最终 Package candidate Context。 */
type PlatformValidateContext = ValidatePackageContext;

/** Antigravity plugin.json 官方 Schema 允许的顶层字段集合。 */
const MANIFEST_FIELDS = new Set([
  '$schema', 'name', 'displayName', 'version', 'description', 'disabled', 'logo',
  'suggestedPrompts', 'skills', 'author', 'homepage', 'repository', 'license', 'keywords', 'extensions',
]);

/** Antigravity author 对象允许的字段集合。 */
const AUTHOR_FIELDS = new Set(['name', 'email', 'url']);

/** Antigravity 使用 matcher + hooks 分组的工具 Hook 事件。 */
const GROUPED_HOOK_EVENTS = new Set(['PreToolUse', 'PostToolUse']);

/** Antigravity 使用扁平 handler 数组的生命周期 Hook 事件。 */
const FLAT_HOOK_EVENTS = new Set(['SessionStart', 'PreInvocation', 'PostInvocation', 'Stop']);

/** Antigravity Hook matcher 分组允许的字段。 */
const HOOK_GROUP_FIELDS = new Set(['matcher', 'hooks']);

/** Antigravity command Hook Handler 允许的字段。 */
const HOOK_HANDLER_FIELDS = new Set(['type', 'command', 'timeout']);

/** Antigravity 远程 MCP descriptor 允许的字段（transport 由 url 推导，不接受 type）。 */
const MCP_SERVER_FIELDS = new Set(['url', 'headers', 'variables', 'oauth']);

/** Antigravity MCP variable 条目允许的字段。 */
const MCP_VARIABLE_FIELDS = new Set(['name', 'title', 'description', 'link']);

/** Extension 配置中的稳定 MCP Server ID。 */
const MCP_SERVER_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** JSON 对象的运行时只读索引类型。 */
type JsonRecord = Record<string, JsonValue>;

/** @returns 未知 JSON 值是否为非数组对象。 */
function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** @returns 值是否为非空字符串。 */
function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * 向 Core 提交 Antigravity 候选校验错误。
 *
 * @param context Platform validatePackage 生命周期上下文。
 * @param code 稳定诊断码。
 * @param message 不包含宿主绝对路径的错误信息。
 */
function report(
  context: PlatformValidateContext,
  code: string,
  message: string,
  fieldPath?: readonly (string | number)[],
): void {
  context.diagnostics.report({ code, severity: 'error', message, ...(fieldPath === undefined ? {} : { fieldPath }) });
}

/** 校验 Antigravity 官方 `plugin.json` Manifest 结构。 */
function validateManifest(context: PlatformValidateContext, value: unknown): void {
  if (!isRecord(value)) {
    report(context, 'ANTIGRAVITY_MANIFEST_INVALID', 'plugin.json must be a JSON object.');
    return;
  }
  for (const field of Object.keys(value)) {
    if (!MANIFEST_FIELDS.has(field))
      report(context, 'ANTIGRAVITY_MANIFEST_INVALID', `plugin.json contains unsupported field "${field}".`, [field]);
  }
  if (!isNonEmptyString(value.name) || !PLUGIN_NAME_PATTERN.test(value.name))
    report(context, 'ANTIGRAVITY_MANIFEST_INVALID', 'plugin.json name must be a non-empty lowercase kebab-case string.', ['name']);
  if (value.version !== undefined && !isNonEmptyString(value.version))
    report(context, 'ANTIGRAVITY_MANIFEST_INVALID', 'plugin.json version must be a non-empty string.', ['version']);
  if (value.description !== undefined && !isNonEmptyString(value.description))
    report(context, 'ANTIGRAVITY_MANIFEST_INVALID', 'plugin.json description must be a non-empty string.', ['description']);
  if (value.displayName !== undefined && !isNonEmptyString(value.displayName))
    report(context, 'ANTIGRAVITY_MANIFEST_INVALID', 'plugin.json displayName must be a non-empty string.', ['displayName']);
  if (value.disabled !== undefined && typeof value.disabled !== 'boolean')
    report(context, 'ANTIGRAVITY_MANIFEST_INVALID', 'plugin.json disabled must be a boolean.', ['disabled']);
  if (value.logo !== undefined && !isSafeLogoPath(value.logo))
    report(context, 'ANTIGRAVITY_MANIFEST_INVALID', 'plugin.json logo must be a relative image path inside the plugin.', ['logo']);
  if (value.suggestedPrompts !== undefined
    && (!Array.isArray(value.suggestedPrompts)
      || value.suggestedPrompts.length > 3
      || value.suggestedPrompts.some(prompt => !isNonEmptyString(prompt)))) {
    report(context, 'ANTIGRAVITY_MANIFEST_INVALID', 'plugin.json suggestedPrompts must contain up to 3 non-empty strings.', ['suggestedPrompts']);
  }
  if (value.author !== undefined) {
    if (typeof value.author === 'string') {
      if (!isNonEmptyString(value.author))
        report(context, 'ANTIGRAVITY_MANIFEST_INVALID', 'plugin.json author must be a non-empty string or object.', ['author']);
    } else if (isRecord(value.author)) {
      for (const field of Object.keys(value.author)) {
        if (!AUTHOR_FIELDS.has(field))
          report(context, 'ANTIGRAVITY_MANIFEST_INVALID', `plugin.json author contains unsupported field "${field}".`, ['author', field]);
      }
      if (value.author.name !== undefined && !isNonEmptyString(value.author.name))
        report(context, 'ANTIGRAVITY_MANIFEST_INVALID', 'plugin.json author.name must be a non-empty string.', ['author', 'name']);
    } else {
      report(context, 'ANTIGRAVITY_MANIFEST_INVALID', 'plugin.json author must be a string or object.', ['author']);
    }
  }
  if (value.keywords !== undefined && (!Array.isArray(value.keywords) || value.keywords.some(item => !isNonEmptyString(item))))
    report(context, 'ANTIGRAVITY_MANIFEST_INVALID', 'plugin.json keywords must contain non-empty strings.', ['keywords']);
}

/** 校验单个 Antigravity command Hook Handler 对象。 */
function validateHookHandler(
  context: PlatformValidateContext,
  handler: unknown,
  handlerPath: readonly (string | number)[],
): void {
  if (!isRecord(handler)) {
    report(context, 'ANTIGRAVITY_HOOK_HANDLER_INVALID', 'Hook handlers must be objects.', handlerPath);
    return;
  }
  for (const field of Object.keys(handler)) {
    if (!HOOK_HANDLER_FIELDS.has(field))
      report(context, 'ANTIGRAVITY_HOOK_HANDLER_FIELD_UNKNOWN', 'Generated configuration contains an unsupported field or event.', handlerPath);
  }
  if (handler.type !== undefined && handler.type !== 'command')
    report(context, 'ANTIGRAVITY_HOOK_COMMAND_INVALID', 'Hook handler type must be command.', handlerPath);
  if (typeof handler.command !== 'string' || handler.command.trim().length === 0)
    report(context, 'ANTIGRAVITY_HOOK_COMMAND_INVALID', 'Hook handlers must declare a non-empty command.', handlerPath);
  else if (handler.command.includes('ANTIGRAVITY_PLUGIN_ROOT'))
    report(context, 'ANTIGRAVITY_HOOK_COMMAND_INVALID', 'Hook commands must use relative paths or PLUGIN_ROOT rather than ANTIGRAVITY_PLUGIN_ROOT.', handlerPath);
  if (handler.timeout !== undefined && (typeof handler.timeout !== 'number' || !Number.isInteger(handler.timeout) || handler.timeout <= 0))
    report(context, 'ANTIGRAVITY_HOOK_COMMAND_INVALID', 'Hook handler timeout must be a positive integer.', [...handlerPath, 'timeout']);
}

/** 校验 Antigravity 根 `hooks.json` 的完整命名 Hook 组协议。 */
function validateHooks(context: PlatformValidateContext, value: unknown): void {
  if (!isRecord(value)) {
    report(context, 'ANTIGRAVITY_HOOK_CONFIG_INVALID', 'hooks.json must be a JSON object mapping hook names to specs.');
    return;
  }
  for (const [hookName, spec] of Object.entries(value)) {
    /** 当前命名 hook 组的字段路径。 */
    const hookPath = [hookName];
    if (!isNonEmptyString(hookName) || !isRecord(spec)) {
      report(context, 'ANTIGRAVITY_HOOK_CONFIG_INVALID', 'Each top-level entry in hooks.json must map a hook name to an object.', hookPath);
      continue;
    }
    for (const [event, entries] of Object.entries(spec)) {
      if (event === 'enabled') {
        if (typeof entries !== 'boolean')
          report(context, 'ANTIGRAVITY_HOOK_CONFIG_INVALID', 'Hook enabled flag must be a boolean.', [...hookPath, 'enabled']);
        continue;
      }
      /** 当前事件在命名 hook 组中的字段路径。 */
      const eventPath = [...hookPath, event];
      if (FLAT_HOOK_EVENTS.has(event)) {
        if (!Array.isArray(entries) || entries.length === 0) {
          report(context, 'ANTIGRAVITY_HOOK_HANDLERS_INVALID', 'Flat Hook events must contain command handlers.', eventPath);
          continue;
        }
        for (const [handlerIndex, handler] of entries.entries())
          validateHookHandler(context, handler, [...eventPath, handlerIndex]);
        continue;
      }
      if (GROUPED_HOOK_EVENTS.has(event)) {
        if (!Array.isArray(entries) || entries.length === 0) {
          report(context, 'ANTIGRAVITY_HOOK_GROUPS_INVALID', 'Tool Hook events must contain matcher groups.', eventPath);
          continue;
        }
        for (const [groupIndex, group] of entries.entries()) {
          /** 当前 matcher 分组的字段路径。 */
          const groupPath = [...eventPath, groupIndex];
          if (!isRecord(group)) {
            report(context, 'ANTIGRAVITY_HOOK_GROUP_INVALID', 'Hook matcher groups must be objects.', groupPath);
            continue;
          }
          for (const field of Object.keys(group)) {
            if (!HOOK_GROUP_FIELDS.has(field))
              report(context, 'ANTIGRAVITY_HOOK_GROUP_FIELD_UNKNOWN', 'Generated configuration contains an unsupported field or event.', groupPath);
          }
          if (group.matcher !== undefined && typeof group.matcher !== 'string')
            report(context, 'ANTIGRAVITY_HOOK_MATCHER_INVALID', 'Hook matcher must be a string.', [...groupPath, 'matcher']);
          if (!Array.isArray(group.hooks) || group.hooks.length === 0) {
            report(context, 'ANTIGRAVITY_HOOK_HANDLERS_INVALID', 'Hook groups must contain command handlers.', [...groupPath, 'hooks']);
            continue;
          }
          for (const [handlerIndex, handler] of group.hooks.entries())
            validateHookHandler(context, handler, [...groupPath, 'hooks', handlerIndex]);
        }
        continue;
      }
      report(context, 'ANTIGRAVITY_HOOK_EVENT_UNKNOWN', 'Generated configuration contains an unsupported field or event.', hookPath);
    }
  }
}

/** 校验 Antigravity 根 `mcp_config.json` 的 remote-only MCP 协议。 */
function validateMcp(context: PlatformValidateContext, value: unknown): void {
  if (!isRecord(value) || Object.keys(value).some(field => field !== 'mcpServers') || !isRecord(value.mcpServers)) {
    report(context, 'ANTIGRAVITY_MCP_CONFIG_INVALID', 'mcp_config.json must contain only an mcpServers mapping.', ['mcpServers']);
    return;
  }
  for (const [id, candidate] of Object.entries(value.mcpServers)) {
    /** 当前 MCP Server 的字段路径。 */
    const serverPath = ['mcpServers', id];
    if (!MCP_SERVER_ID_PATTERN.test(id) || !isRecord(candidate)) {
      report(context, 'ANTIGRAVITY_MCP_SERVER_INVALID', 'MCP Server ids must use lowercase kebab-case and map to objects.', serverPath);
      continue;
    }
    for (const field of Object.keys(candidate)) {
      if (!MCP_SERVER_FIELDS.has(field))
        report(context, 'ANTIGRAVITY_MCP_FIELD_UNKNOWN', 'Generated configuration contains an unsupported field or event.', serverPath);
    }
    if (typeof candidate.url !== 'string') {
      report(context, 'ANTIGRAVITY_MCP_URL_INVALID', 'MCP url must be an HTTP(S) URL without credentials.', [...serverPath, 'url']);
    } else {
      try {
        /** 远程 MCP URL 不得包含用户信息。 */
        const url = new URL(candidate.url);
        if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username !== '' || url.password !== '')
          throw new TypeError('unsafe');
      } catch {
        report(context, 'ANTIGRAVITY_MCP_URL_INVALID', 'MCP url must be an HTTP(S) URL without credentials.', [...serverPath, 'url']);
      }
    }
    if (candidate.headers !== undefined
      && (!isRecord(candidate.headers)
        || Object.entries(candidate.headers).some(([key, header]) => key.trim().length === 0 || typeof header !== 'string'))) {
      report(context, 'ANTIGRAVITY_MCP_HEADERS_INVALID', 'MCP headers must map non-empty names to string values.', [...serverPath, 'headers']);
    }
    if (candidate.variables !== undefined) {
      if (!Array.isArray(candidate.variables)) {
        report(context, 'ANTIGRAVITY_MCP_VARIABLES_INVALID', 'MCP variables must be an array of variable descriptors.', [...serverPath, 'variables']);
      } else {
        for (const [index, variable] of candidate.variables.entries()) {
          const variablePath = [...serverPath, 'variables', index];
          if (!isRecord(variable) || !isNonEmptyString(variable.name)
            || Object.keys(variable).some(field => !MCP_VARIABLE_FIELDS.has(field))) {
            report(context, 'ANTIGRAVITY_MCP_VARIABLES_INVALID', 'Each MCP variable must declare a non-empty name and only documented fields.', variablePath);
          }
        }
      }
    }
  }
}

/**
 * 校验 Antigravity Manifest、Skill/Agent 目录和可选 Extension 配置。
 *
 * @param context Platform 提供的已物化候选交付单元。
 */
export async function validateAntigravityPackage(context: PlatformValidateContext): Promise<void> {
  validateNodeRuntimeSkillReferences(context, { skillsDirectory: 'skills' });
  /** 当前候选 Package 的规范 Asset 路径集合。 */
  const assets = new Set(context.candidate.unit.assets.map(asset => asset.path));
  try {
    /** plugin.json 必须满足官方 Antigravity Plugin Manifest Schema。 */
    const value: unknown = JSON.parse(await fs.readFile(path.join(context.candidate.root, PLUGIN_MANIFEST_PATH), 'utf8'));
    validateManifest(context, value);
  } catch {
    report(context, 'ANTIGRAVITY_MANIFEST_READ_FAILED', 'plugin.json must contain a valid JSON object.');
  }
  /** path 表示当前可选平台配置，存在时必须满足对应完整协议。 */
  for (const assetPath of ['hooks.json', 'mcp_config.json']) {
    if (!assets.has(assetPath))
      continue;
    try {
      /** Extension 配置由其 Contributor 生成，但仍由 Platform 做最终协议校验。 */
      const value: unknown = JSON.parse(await fs.readFile(path.join(context.candidate.root, assetPath), 'utf8'));
      if (assetPath === 'hooks.json')
        validateHooks(context, value);
      else
        validateMcp(context, value);
    } catch {
      report(context, 'ANTIGRAVITY_EXTENSION_CONFIG_INVALID', `${assetPath} must contain a JSON object.`);
    }
  }
  if ([...assets].some(asset => asset.startsWith('commands/')))
    report(context, 'ANTIGRAVITY_UNDOCUMENTED_RESOURCE', 'Commands must be transformed into the documented skills/ tree.');
}
