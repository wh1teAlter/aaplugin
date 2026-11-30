import {
  definePlatform,
  type ContributedPackageComponent,
  type FinalizationAssetService,
  type JsonObject,
  type PackageAssetInput,
  type Platform,
} from '@aaplugin/kit/sdk';
import {
  AGENT_MODELS,
  antigravityNativeAgentDocument,
  COMMAND_EXECUTION_POLICIES,
  createAntigravityComponents,
  renderAntigravityAgent,
  validateAntigravityComponent,
  validateGeneratedSkillIds,
} from './package/components.js';
import {
  createPluginDocument,
  validatePlatformOptions,
} from './package/manifest.js';
import type {
  AntigravityAgentModel,
  AntigravityCommandExecutionPolicy,
  AntigravityNativeAgentComponent,
  AntigravityPackageComponent,
  AntigravityPlatformOptions,
  AntigravityPluginManifest,
} from './types.js';
import { validateAntigravityPackage } from './package/validator.js';

export type {
  AntigravityAgentModel,
  AntigravityCommandExecutionPolicy,
  AntigravityNativeAgentComponent,
  AntigravityPackageComponent,
  AntigravityPlatformOptions,
  AntigravityPluginManifest,
};

/** Antigravity Platform 的稳定开放 ID。 */
export const PLATFORM_ID = 'antigravity' as const;

/** Antigravity Platform 实现的 Core API 版本。 */
export const PLATFORM_API_VERSION = '1' as const;

/** Antigravity Agent ID 接受的小写 kebab-case 格式。 */
const STABLE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** Platform-owned payload errors remain distinguishable from unexpected implementation failures. */
class AntigravityComponentContributionError extends Error {
  constructor(
    readonly category: 'invalid' | 'collision',
    message: string,
  ) {
    super(message);
    this.name = 'AntigravityComponentContributionError';
  }
}

/** @returns 值是否为唯一非空字符串数组。 */
function isUniqueNonEmptyStrings(value: unknown): value is readonly string[] {
  return Array.isArray(value)
    && value.every(item => typeof item === 'string' && item.trim().length > 0)
    && new Set(value).size === value.length;
}

/** 解析 Antigravity 自己拥有的 Native Agent payload schema。 */
function nativeAgent(value: unknown): AntigravityNativeAgentComponent {
  if (typeof value !== 'object' || value === null || Array.isArray(value)
    || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)
    || Object.getOwnPropertySymbols(value).length > 0) {
    throw new TypeError('Antigravity Platform Component must be a plain object.');
  }
  const allowed = new Set([
    'kind', 'id', 'description', 'body', 'model', 'mainAgent', 'subagent',
    'tools', 'commandExecutionPolicy', 'skills', 'inheritMcp', 'inheritCustomizations',
  ]);
  const fields = Object.getOwnPropertyDescriptors(value);
  for (const [field, descriptor] of Object.entries(fields)) {
    if (!allowed.has(field))
      throw new TypeError(`Unknown Antigravity Platform Component field "${field}".`);
    if (!('value' in descriptor) || descriptor.enumerable !== true)
      throw new TypeError(`Antigravity Platform Component.${field} must be an enumerable data property.`);
  }
  const input = value as Record<string, unknown>;
  if (input.kind !== 'native-agent')
    throw new TypeError('Antigravity Platform Component kind must be native-agent.');
  if (typeof input.id !== 'string' || !STABLE_ID.test(input.id))
    throw new TypeError('Antigravity Platform Component id must use lowercase kebab-case.');
  if (typeof input.description !== 'string' || input.description.trim().length === 0 || /[\r\n\t\0]/u.test(input.description))
    throw new TypeError('Antigravity Platform Component description must be a non-empty stable single-line string.');
  if (typeof input.body !== 'string' || input.body.trim().length === 0)
    throw new TypeError('Antigravity Platform Component body must be non-empty.');
  if (input.model !== undefined && (typeof input.model !== 'string' || !AGENT_MODELS.has(input.model)))
    throw new TypeError('Antigravity Platform Component model must be inherit, fast, capable, flash_lite, flash, or pro.');
  if (input.commandExecutionPolicy !== undefined
    && (typeof input.commandExecutionPolicy !== 'string' || !COMMAND_EXECUTION_POLICIES.has(input.commandExecutionPolicy))) {
    throw new TypeError('Antigravity Platform Component commandExecutionPolicy must be off, auto, eager, or sandbox.');
  }
  for (const field of ['mainAgent', 'subagent', 'inheritMcp', 'inheritCustomizations']) {
    if (input[field] !== undefined && typeof input[field] !== 'boolean')
      throw new TypeError(`Antigravity Platform Component ${field} must be boolean.`);
  }
  for (const field of ['tools', 'skills']) {
    if (input[field] !== undefined && !isUniqueNonEmptyStrings(input[field]))
      throw new TypeError(`Antigravity Platform Component ${field} must contain unique non-empty strings.`);
  }
  return input as AntigravityNativeAgentComponent;
}

/** Antigravity Agent namespace follows target filesystem case/NFC collision semantics. */
function agentCollisionKey(id: string): string {
  return id.normalize('NFC').toLowerCase();
}

/** 将 Antigravity private payload 解析、校验并渲染为 Platform-owned Agent Assets。 */
async function contributedAgents(
  components: readonly ContributedPackageComponent<AntigravityPackageComponent>[],
  canonicalIds: readonly string[],
  assets: FinalizationAssetService,
): Promise<readonly PackageAssetInput[]> {
  const occupied = new Map(canonicalIds.map(id => [agentCollisionKey(id), `canonical Agent "${id}"`]));
  let parsed: readonly { readonly component: AntigravityNativeAgentComponent; readonly origin: ContributedPackageComponent<AntigravityPackageComponent>['origin'] }[];
  try {
    parsed = components.map(component => Object.freeze({ component: nativeAgent(component.value), origin: component.origin }));
  } catch (error) {
    if (!(error instanceof TypeError))
      throw error;
    throw new AntigravityComponentContributionError('invalid', error.message);
  }
  for (const { component } of parsed) {
    const key = agentCollisionKey(component.id);
    const existing = occupied.get(key);
    if (existing !== undefined) {
      throw new AntigravityComponentContributionError(
        'collision',
        `Antigravity Native Agent "${component.id}" collides with ${existing}.`,
      );
    }
    occupied.set(key, `contributed Native Agent "${component.id}"`);
  }
  const output: PackageAssetInput[] = [];
  for (const { component, origin } of [...parsed].sort((left, right) => left.component.id < right.component.id ? -1 : left.component.id > right.component.id ? 1 : 0)) {
    const asset = await assets.fromBytes({
      bytes: renderAntigravityAgent(antigravityNativeAgentDocument(component)),
      origin: { operation: 'platform-component-agent', subjects: [origin.subject], componentOrigins: [origin] },
    });
    output.push(Object.freeze({ path: `agents/${component.id}.md`, asset }));
  }
  return Object.freeze(output);
}

/** 创建只通过 Package API 交付 Antigravity Plugin 的 Platform。 */
export function antigravity(options: AntigravityPlatformOptions = {}): Platform<JsonObject, AntigravityPackageComponent> {
  validatePlatformOptions(options);
  /** strict 由 Core 解释，其余选项复制、深冻后进入 Platform Session。 */
  const { strict, ...platformOptions } = options;
  return definePlatform<JsonObject, AntigravityPackageComponent>({
    id: PLATFORM_ID,
    apiVersion: PLATFORM_API_VERSION,
    deliveryType: 'plugin',
    capabilities: { nodeRuntime: { target: 'node20', format: 'esm', root: 'plugin' } },
    ...(strict === undefined ? {} : { strict }),
    options: platformOptions as unknown as JsonObject,
    createSession({ options: sessionOptions }) {
      return {
        validateComponent: validateAntigravityComponent,
        /** 在 Asset 创建前完成最终 Skill namespace 校验。 */
        async createPackage({ project, assets, diagnostics }) {
          /** idsValid 防止 collision 诊断后继续签发有歧义的 Assets。 */
          const idsValid = validateGeneratedSkillIds(project, diagnostics);
          /** components 只在最终命名空间无冲突时创建。 */
          const components = idsValid
            ? await createAntigravityComponents(project, assets)
            : { assets: Object.freeze([]), compatibility: Object.freeze([]) };
          /** manifest 始终使用 Core codec 生成完整官方 Document。 */
          const manifest = createPluginDocument({ project, options: sessionOptions });
          return {
            documents: [manifest.document],
            assets: components.assets,
            compatibility: components.compatibility,
            metadata: manifest.metadata,
          };
        },
        /** Antigravity 完整拥有 Native Agent render 与 collision policy；宿主自动发现 agents/*.md。 */
        async finalizePackage({ project, package: mergedPackage, assets, diagnostics }) {
          let contributed: readonly PackageAssetInput[];
          try {
            contributed = await contributedAgents(mergedPackage.components, project.agents.map(agent => agent.id), assets);
          } catch (error) {
            if (!(error instanceof AntigravityComponentContributionError))
              throw error;
            diagnostics.report({
              code: error.category === 'collision'
                ? 'ANTIGRAVITY_COMPONENT_CONTRIBUTION_COLLISION'
                : 'ANTIGRAVITY_COMPONENT_CONTRIBUTION_INVALID',
              severity: 'error',
              message: error.message,
            });
            return { id: 'plugin', type: 'plugin' as const };
          }
          return {
            id: 'plugin',
            type: 'plugin' as const,
            ...(contributed.length === 0 ? {} : { assets: contributed }),
          };
        },
        validatePackage: validateAntigravityPackage,
      };
    },
  });
}

export default antigravity;
