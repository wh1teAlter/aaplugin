import {
  markdownWithFrontmatter,
  type AgentCapability,
  type AssetService,
  type CanonicalProject,
  type CompatibilityInput,
  type DiagnosticService,
  type PackageAssetInput,
  type PlatformComponentValidationContext,
} from '@aaplugin/kit/sdk';
import type {
  AntigravityAgentModel,
  AntigravityCommandExecutionPolicy,
  AntigravityNativeAgentComponent,
} from '../types.js';

/** 三类 Component 允许的 Antigravity 专属字段。 */
const FIELDS = Object.freeze({
  command: new Set<string>(),
  skill: new Set<string>(),
  agent: new Set([
    'model', 'mainAgent', 'subagent', 'tools',
    'commandExecutionPolicy', 'skills', 'inheritMcp', 'inheritCustomizations',
  ]),
});

/** Antigravity 原生模型档位与抽象档位白名单。 */
export const AGENT_MODELS = new Set<string>(['inherit', 'fast', 'capable', 'flash_lite', 'flash', 'pro']);

/** Antigravity 命令自动执行策略白名单。 */
export const COMMAND_EXECUTION_POLICIES = new Set<string>(['off', 'auto', 'eager', 'sandbox']);

/** 最终 Antigravity Skill 命名空间中的一项规范来源。 */
interface GeneratedSkillIdentity {
  readonly id: string;
  readonly subject: string;
}

/** Antigravity base Package 的 Component 转换结果。 */
export interface AntigravityComponentPackage {
  readonly assets: readonly PackageAssetInput[];
  readonly compatibility: readonly CompatibilityInput[];
}

/** Antigravity Native Agent renderer 的已验证 Platform-owned 输入。 */
export interface AntigravityAgentDocumentInput {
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
}

/** @returns 值是否为非空字符串。 */
function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** @returns 值是否为唯一非空字符串数组。 */
function stringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every(nonEmpty) && new Set(value).size === value.length;
}

/** 报告带 canonical Frontmatter 路径的 Antigravity 字段错误。 */
function fieldError(context: PlatformComponentValidationContext, field: string, message: string): void {
  context.diagnostics.report({
    code: 'ANTIGRAVITY_COMPONENT_FIELD_INVALID',
    severity: 'error',
    message,
    fieldPath: ['platforms', 'antigravity', field],
  });
}

/** 校验 Antigravity Component namespace，不允许 raw Frontmatter 逃逸。 */
export function validateAntigravityComponent(context: PlatformComponentValidationContext): void {
  /** fields 是 Scanner 已复制冻结的平台 namespace。 */
  const fields = context.component.platforms.antigravity ?? {};
  /** allowed 由 canonical Component kind 决定。 */
  const allowed = FIELDS[context.component.kind];
  for (const field of Object.keys(fields)) {
    if (!allowed.has(field)) {
      context.diagnostics.report({
        code: 'ANTIGRAVITY_COMPONENT_FIELD_UNKNOWN',
        severity: 'error',
        message: 'Platform Component contains an unsupported field.',
        fieldPath: ['platforms', 'antigravity'],
      });
    }
  }
  if (fields.model !== undefined && (typeof fields.model !== 'string' || !AGENT_MODELS.has(fields.model)))
    fieldError(context, 'model', 'model must be inherit, fast, capable, flash_lite, flash, or pro.');
  if (fields.commandExecutionPolicy !== undefined
    && (typeof fields.commandExecutionPolicy !== 'string' || !COMMAND_EXECUTION_POLICIES.has(fields.commandExecutionPolicy))) {
    fieldError(context, 'commandExecutionPolicy', 'commandExecutionPolicy must be off, auto, eager, or sandbox.');
  }
  for (const field of ['mainAgent', 'subagent', 'inheritMcp', 'inheritCustomizations']) {
    if (fields[field] !== undefined && typeof fields[field] !== 'boolean')
      fieldError(context, field, `${field} must be boolean.`);
  }
  for (const field of ['tools', 'skills']) {
    if (fields[field] !== undefined && !stringArray(fields[field]))
      fieldError(context, field, `${field} must contain unique non-empty strings.`);
  }
}

/** @returns canonical Command 的默认 plugin-prefixed Antigravity Skill ID。 */
export function commandSkillId(project: CanonicalProject, commandId: string): string {
  return `${project.metadata.name}-${commandId}`;
}

/** @returns 全部占用 Antigravity Skill 命名空间的规范来源。 */
function generatedSkillIdentities(project: CanonicalProject): readonly GeneratedSkillIdentity[] {
  return Object.freeze([
    ...project.skills.map(skill => Object.freeze({ id: skill.id, subject: `skill:${skill.id}` })),
    ...project.commands.map(command => Object.freeze({
      id: commandSkillId(project, command.id), subject: `command:${command.id}`,
    })),
  ]);
}

/** 在任何 Asset 签发前拒绝 native/generated Skill ID 的 exact、case 或 NFC 冲突。 */
export function validateGeneratedSkillIds(project: CanonicalProject, diagnostics: DiagnosticService): boolean {
  /** owners 使用最严格目标文件系统的 NFC/case-fold key。 */
  const owners = new Map<string, GeneratedSkillIdentity>();
  /** valid 允许调用方在命名空间有歧义时完全跳过 Asset 创建。 */
  let valid = true;
  for (const identity of generatedSkillIdentities(project)) {
    /** canonical ID 当前为 ASCII，显式规范化仍固定未来来源的边界。 */
    const key = identity.id.normalize('NFC').toLowerCase();
    /** owner 是先占用相同最终 ID 的规范来源。 */
    const owner = owners.get(key);
    if (owner !== undefined) {
      valid = false;
      diagnostics.report({
        code: 'ANTIGRAVITY_GENERATED_SKILL_ID_COLLISION',
        severity: 'error',
        message: `${owner.subject} and ${identity.subject} both generate Antigravity Skill ID "${identity.id}".`,
        hint: 'Rename one canonical Component so every native and generated Skill ID is unique.',
      });
    } else {
      owners.set(key, identity);
    }
  }
  return valid;
}

/** @returns 抽象或原生模型档位对应的 Antigravity 原生模型名。 */
export function antigravityModel(model: AntigravityAgentModel): 'inherit' | 'flash_lite' | 'flash' | 'pro' {
  if (model === 'fast')
    return 'flash';
  if (model === 'capable')
    return 'pro';
  return model;
}

/** @returns Agent portable capabilities 的保守 Antigravity 原生工具白名单。 */
function antigravityTools(capabilities: readonly AgentCapability[]): readonly string[] | undefined {
  if (capabilities.length === 0)
    return undefined;
  /** result 去重多项 capability 指向的相同工具。 */
  const result = new Set<string>();
  /** mapping 固定 portable capability 到 Antigravity 原生工具的最小授权集合。 */
  const mapping: Record<AgentCapability, readonly string[]> = {
    'filesystem:read': ['view_file', 'list_dir', 'find_by_name', 'grep_search'],
    'filesystem:write': ['write_to_file', 'replace_file_content', 'multi_replace_file_content'],
    'search': ['find_by_name', 'grep_search'],
    'shell': ['run_command'],
    'network': ['search_web', 'read_url_content'],
    'delegate': ['invoke_subagent'],
  };
  for (const capability of capabilities) {
    for (const tool of mapping[capability])
      result.add(tool);
  }
  return Object.freeze([...result].sort());
}

/** 以 Antigravity 原生 Custom Agent / Subagent frontmatter 渲染 Agent。 */
export function renderAntigravityAgent(input: AntigravityAgentDocumentInput): string {
  return markdownWithFrontmatter({
    name: input.id,
    description: input.description,
    ...(input.model === undefined ? {} : { model: antigravityModel(input.model) }),
    ...(input.mainAgent === undefined ? {} : { mainAgent: input.mainAgent }),
    ...(input.subagent === undefined ? {} : { subagent: input.subagent }),
    ...(input.commandExecutionPolicy === undefined ? {} : { commandExecutionPolicy: input.commandExecutionPolicy }),
    ...(input.tools !== undefined && input.tools.length > 0 ? { tools: input.tools } : {}),
    ...(input.skills !== undefined && input.skills.length > 0 ? { skills: input.skills } : {}),
    ...(input.inheritMcp === undefined ? {} : { inheritMcp: input.inheritMcp }),
    ...(input.inheritCustomizations === undefined ? {} : { inheritCustomizations: input.inheritCustomizations }),
  }, input.body);
}

/** 将 Antigravity 私有 Component 映射为同一 Agent renderer 输入。 */
export function antigravityNativeAgentDocument(component: AntigravityNativeAgentComponent): AntigravityAgentDocumentInput {
  return Object.freeze({
    id: component.id,
    description: component.description,
    body: component.body,
    ...(component.model === undefined ? {} : { model: component.model }),
    ...(component.mainAgent === undefined ? {} : { mainAgent: component.mainAgent }),
    ...(component.subagent === undefined ? {} : { subagent: component.subagent }),
    ...(component.tools === undefined ? {} : { tools: component.tools }),
    ...(component.commandExecutionPolicy === undefined ? {} : { commandExecutionPolicy: component.commandExecutionPolicy }),
    ...(component.skills === undefined ? {} : { skills: component.skills }),
    ...(component.inheritMcp === undefined ? {} : { inheritMcp: component.inheritMcp }),
    ...(component.inheritCustomizations === undefined ? {} : { inheritCustomizations: component.inheritCustomizations }),
  });
}

/** 把 canonical Commands、Skills 与 Agents 转换为 Antigravity Skills 与原生 Agents。 */
export async function createAntigravityComponents(
  project: CanonicalProject,
  assets: AssetService,
): Promise<AntigravityComponentPackage> {
  /** output 只包含 Platform 自有 bytes 和 Core 授权的 Skill auxiliary refs。 */
  const output: PackageAssetInput[] = [];
  /** compatibility 精确描述每个 Component 的原生或转换语义。 */
  const compatibility: CompatibilityInput[] = [];
  for (const skill of project.skills) {
    /** Skill 主文档使用 Antigravity 原生 Skill 结构与模型隐式调用开关。 */
    const asset = await assets.fromBytes({
      bytes: markdownWithFrontmatter({
        name: skill.id,
        description: skill.description,
        ...(!skill.invocation.model ? { 'disable-model-invocation': true } : {}),
      }, skill.body),
      origin: { operation: 'component-skill', subjects: [`skill:${skill.id}`] },
    });
    output.push(Object.freeze({ path: `skills/${skill.id}/SKILL.md`, asset }));
    for (const auxiliary of skill.auxiliaryFiles)
      output.push(Object.freeze({ path: `skills/${skill.id}/${auxiliary.path}`, asset: auxiliary.asset }));
    compatibility.push(Object.freeze({
      subject: `skill:${skill.id}`,
      capability: 'component',
      level: 'native',
      reason: 'Antigravity Plugins support Skills natively.',
    }));
    if (!skill.invocation.user) {
      compatibility.push(Object.freeze({
        subject: `skill:${skill.id}`,
        capability: 'invocation.user',
        level: 'degraded',
        transformation: 'explicit-invocation-remains',
        reason: 'Antigravity Skill metadata cannot disable explicit user invocation.',
      }));
    }
  }
  for (const command of project.commands) {
    /** Command 使用 Plugin 前缀避免跨 Plugin 全局 Skill 碰撞，并禁止模型隐式误触发。 */
    const id = commandSkillId(project, command.id);
    /** 显式 Skill 通过调用指引保留 Command 参数语义。 */
    const asset = await assets.fromBytes({
      bytes: markdownWithFrontmatter(
        {
          'name': id,
          'description': command.description,
          'disable-model-invocation': true,
        },
        command.body.replaceAll('{{arguments}}', 'the arguments supplied with this explicit invocation'),
      ),
      origin: { operation: 'component-command', subjects: [`command:${command.id}`] },
    });
    output.push(Object.freeze({ path: `skills/${id}/SKILL.md`, asset }));
    compatibility.push(Object.freeze({
      subject: `command:${command.id}`,
      capability: 'component',
      level: 'transform',
      transformation: `explicit-skill:${id}`.toLowerCase(),
      reason: 'Antigravity Plugins expose reusable prompt workflows as explicit Skills.',
    }));
    if (command.body.includes('{{arguments}}')) {
      compatibility.push(Object.freeze({
        subject: `command:${command.id}`,
        capability: 'arguments',
        level: 'transform',
        transformation: 'explicit-invocation-guidance',
        reason: 'Antigravity Skills receive arguments through the invoking prompt.',
      }));
    }
    if (command.argumentHint !== undefined) {
      compatibility.push(Object.freeze({
        subject: `command:${command.id}`,
        capability: 'argument-hint',
        level: 'degraded',
        transformation: 'argument-hint-omitted',
        reason: 'Antigravity Skills have no verified Command argument hint field.',
      }));
    }
  }
  for (const agent of project.agents) {
    /** fields 可显式覆盖 portable model/capabilities 或补充 Antigravity Agent 字段。 */
    const fields = agent.platforms.antigravity ?? {};
    const model = typeof fields.model === 'string' && AGENT_MODELS.has(fields.model)
      ? fields.model as AntigravityAgentModel
      : agent.model;
    const tools = stringArray(fields.tools) ? fields.tools : antigravityTools(agent.capabilities);
    const skills = stringArray(fields.skills) ? fields.skills : undefined;
    const commandExecutionPolicy = typeof fields.commandExecutionPolicy === 'string'
      && COMMAND_EXECUTION_POLICIES.has(fields.commandExecutionPolicy)
      ? fields.commandExecutionPolicy as AntigravityCommandExecutionPolicy
      : undefined;
    const mainAgent = typeof fields.mainAgent === 'boolean' ? fields.mainAgent : undefined;
    const subagent = typeof fields.subagent === 'boolean' ? fields.subagent : undefined;
    const inheritMcp = typeof fields.inheritMcp === 'boolean' ? fields.inheritMcp : undefined;
    const inheritCustomizations = typeof fields.inheritCustomizations === 'boolean' ? fields.inheritCustomizations : undefined;
    /** 原生 Agent Markdown 由 Platform owner 签发到 agents/<id>.md。 */
    const asset = await assets.fromBytes({
      bytes: renderAntigravityAgent({
        id: agent.id,
        description: agent.description,
        body: agent.body,
        model,
        ...(mainAgent === undefined ? {} : { mainAgent }),
        ...(subagent === undefined ? {} : { subagent }),
        ...(tools === undefined ? {} : { tools }),
        ...(commandExecutionPolicy === undefined ? {} : { commandExecutionPolicy }),
        ...(skills === undefined ? {} : { skills }),
        ...(inheritMcp === undefined ? {} : { inheritMcp }),
        ...(inheritCustomizations === undefined ? {} : { inheritCustomizations }),
      }),
      origin: { operation: 'component-agent', subjects: [`agent:${agent.id}`] },
    });
    output.push(Object.freeze({ path: `agents/${agent.id}.md`, asset }));
    compatibility.push(Object.freeze({
      subject: `agent:${agent.id}`,
      capability: 'component',
      level: 'native',
      reason: 'Antigravity Plugins support custom Agents and Subagents natively.',
    }));
  }
  return Object.freeze({ assets: Object.freeze(output), compatibility: Object.freeze(compatibility) });
}
