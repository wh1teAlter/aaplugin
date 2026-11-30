import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  defineExtension,
  resolveKernelConfig,
  runKernelBuildSession,
  type Extension,
  type PlatformContributor,
} from '@aaplugin/core';
import {
  antigravity,
  type AntigravityPackageComponent,
} from '../src/index.js';
import { PLUGIN_MANIFEST_PATH } from '../src/package/manifest.js';

/** 测试结束后统一删除的临时工程根目录。 */
const temporaryRoots: string[] = [];

/** 内部严格 Schema 和 Manifest Golden 的固定目录。 */
const goldenRoot = path.join(import.meta.dirname, 'golden');

/** 测试只读取的 Antigravity 官方 Schema 结构。 */
interface AntigravitySchemaFixture {
  /** 官方 Schema 是否禁止未声明字段。 */
  readonly additionalProperties: boolean;
  /** 官方 Schema 要求的必填字段。 */
  readonly required: readonly string[];
  /** 允许的根字段定义。 */
  readonly properties: Readonly<Record<string, unknown>>;
}

/** 创建包含最小配置占位符且登记清理的工程。 */
async function temporaryProject(): Promise<string> {
  /** 当前用例独占的工程根目录。 */
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aaplugin-antigravity-platform-'));
  temporaryRoots.push(root);
  await fs.mkdir(path.join(root, 'src'), { recursive: true });
  await fs.writeFile(path.join(root, 'aaplugin.config.ts'), 'export default {}\n');
  return root;
}

/** 写入原生 Skill、转换 Command、fallback Agent 和 Skill 辅助文件。 */
async function writeCompleteProject(root: string): Promise<void> {
  await fs.mkdir(path.join(root, 'src/commands'), { recursive: true });
  await fs.mkdir(path.join(root, 'src/skills/review/references'), { recursive: true });
  await fs.mkdir(path.join(root, 'src/agents'), { recursive: true });
  await fs.writeFile(path.join(root, 'src/commands/release.md'), `---
description: Prepare a release.
argumentHint: environment
---
Prepare release {{arguments}}.
`);
  await fs.writeFile(path.join(root, 'src/skills/review/SKILL.md'), '---\ndescription: Review a change.\n---\nReview the change.\n');
  await fs.writeFile(path.join(root, 'src/skills/review/references/checklist.md'), 'Review checklist.\n');
  await fs.writeFile(path.join(root, 'src/agents/reviewer.md'), `---
description: Review code.
model: capable
capabilities: [filesystem:read, search]
---
Review code.
`);
}

/** 执行只包含 Antigravity 的真实 Core BuildSession。 */
async function run(input: {
  readonly root: string;
  readonly platform?: ReturnType<typeof antigravity>;
  readonly extensions?: readonly Extension[];
  readonly command?: 'validate' | 'inspect' | 'build';
  readonly commit?: boolean;
}) {
  /** command 决定生命周期语义，commit 只允许 build 使用。 */
  const command = input.command ?? 'build';
  /** resolved 使用公开配置相同的 Kernel resolver。 */
  const resolved = resolveKernelConfig({
    name: 'release-tools',
    version: '1.2.3',
    description: 'Release workflow tools.',
    public: false,
    platforms: [input.platform ?? antigravity()],
    extensions: input.extensions ?? [],
  }, {
    projectRoot: input.root,
    configFile: path.join(input.root, 'aaplugin.config.ts'),
    command,
    mode: 'production',
  });
  expect(resolved.diagnostics).toEqual([]);
  return (await runKernelBuildSession({
    config: resolved.config!,
    frameworkVersion: 'test',
    commit: command === 'build' && (input.commit ?? true),
  })).report;
}

/** 创建向 Antigravity 根 Package 追加固定配置 Asset 的测试 Extension。 */
function rootContribution(input: {
  readonly id: string;
  readonly path: string;
  readonly bytes: string;
}): Extension {
  return defineExtension({
    id: input.id,
    apiVersion: '1',
    resourceRoots: [],
    /** 每轮创建独立的测试 Session。 */
    createSession: () => ({
      /** 空状态表示 Fixture 已发现。 */
      discover: () => ({}),
      /** capability 声明要求 Contributor 完整覆盖。 */
      validate: (_context, state) => ({
        state,
        subjects: [{ subject: `fixture:${input.id}`, capabilities: ['delivery'] }],
      }),
      /** bytes 只通过 Extension owner-scoped Asset Service 签发。 */
      build: async ({ assets }, state) => ({
        state: {
          state,
          asset: await assets.fromBytes({
            bytes: input.bytes,
            origin: { operation: 'antigravity-fixture', subjects: [`fixture:${input.id}`] },
          }),
        },
      }),
      contributors: [{
        platform: 'antigravity',
        platformApiVersion: '1',
        /** Contributor 只追加自己的根 Asset 并覆盖自己的 tuple。 */
        contribute: (_context, built) => ({
          assets: [{ path: input.path, asset: built.asset }],
          compatibility: [{
            subject: `fixture:${input.id}`,
            capability: 'delivery',
            level: 'native',
            reason: 'The fixture is delivered through the Antigravity Package contribution contract.',
          }],
        }),
      }],
    }),
  });
}

/** 创建 Antigravity 原生 Agent 的私有 Component contribution。 */
function nativeAgentContribution(id = 'observer'): Extension {
  const contributor: PlatformContributor<Record<string, never>, AntigravityPackageComponent> = {
    platform: 'antigravity',
    platformApiVersion: '1',
    contribute: () => ({
      components: [{
        subject: `fixture:${id}`,
        value: {
          kind: 'native-agent',
          id,
          description: 'Observe repository state.',
          body: 'Observe the repository without writing files.',
          model: 'capable',
          mainAgent: false,
          subagent: true,
          tools: ['view_file', 'grep_search'],
        },
      }],
      compatibility: [{
        subject: `fixture:${id}`, capability: 'delivery', level: 'native',
        reason: 'The fixture delivers a native Antigravity subagent.',
      }],
    }),
  };
  return defineExtension({
    id: 'private-component-fixture',
    apiVersion: '1',
    resourceRoots: [],
    createSession: () => ({
      discover: () => ({}),
      validate: (_context, state) => ({
        state, subjects: [{ subject: `fixture:${id}`, capabilities: ['delivery'] }],
      }),
      build: (_context, state) => ({ state }),
      contributors: [contributor],
    }),
  });
}

/** 创建无效的私有 Component contribution，用于验证 finalization 校验。 */
function invalidComponentContribution(): Extension {
  const contributor: PlatformContributor<Record<string, never>, { readonly kind: 'fixture-component' }> = {
    platform: 'antigravity',
    platformApiVersion: '1',
    contribute: () => ({
      components: [{ subject: 'fixture:invalid-component', value: { kind: 'fixture-component' } }],
      compatibility: [{
        subject: 'fixture:invalid-component', capability: 'delivery', level: 'native',
        reason: 'The fixture submits an invalid Component payload.',
      }],
    }),
  };
  return defineExtension({
    id: 'invalid-component-fixture',
    apiVersion: '1',
    resourceRoots: [],
    createSession: () => ({
      discover: () => ({}),
      validate: (_context, state) => ({
        state, subjects: [{ subject: 'fixture:invalid-component', capabilities: ['delivery'] }],
      }),
      build: (_context, state) => ({ state }),
      contributors: [contributor],
    }),
  });
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })));
});

describe('Antigravity Platform Package API', () => {
  it('emits the documented manifest, explicit Command Skills, and native Agents', async () => {
    /** root 包含 native Skill、transform Command 和 native Agent。 */
    const root = await temporaryProject();
    await writeCompleteProject(root);
    /** relaxed 允许 argumentHint 的显式降级。 */
    const report = await run({ root, platform: antigravity({ strict: false }) });
    /** 官方 Schema Fixture。 */
    const schema = JSON.parse(await fs.readFile(path.join(goldenRoot, 'plugin.schema.json'), 'utf8')) as AntigravitySchemaFixture;
    /** output 是 Antigravity 主 Plugin 根。 */
    const output = path.join(root, 'dist/antigravity/plugin');
    /** manifest 是 Core codec 物化并通过最终 validator 的对象。 */
    const manifest = JSON.parse(await fs.readFile(path.join(output, PLUGIN_MANIFEST_PATH), 'utf8')) as Record<string, unknown>;

    expect(report.success, JSON.stringify(report.diagnostics, null, 2)).toBe(true);
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required.every(field => Object.hasOwn(manifest, field))).toBe(true);
    expect(Object.keys(manifest).every(field => Object.hasOwn(schema.properties, field))).toBe(true);
    await expect(fs.readFile(path.join(output, PLUGIN_MANIFEST_PATH))).resolves.toEqual(
      await fs.readFile(path.join(goldenRoot, PLUGIN_MANIFEST_PATH)),
    );
    await expect(fs.readFile(path.join(output, 'skills/review/references/checklist.md'), 'utf8')).resolves.toBe('Review checklist.\n');
    const commandSkill = await fs.readFile(path.join(output, 'skills/release-tools-release/SKILL.md'), 'utf8');
    expect(commandSkill).toContain('disable-model-invocation: true');
    expect(commandSkill).toContain('the arguments supplied with this explicit invocation');
    const agentFile = await fs.readFile(path.join(output, 'agents/reviewer.md'), 'utf8');
    expect(agentFile).toContain('name: reviewer');
    expect(agentFile).toContain('model: pro');
    expect(agentFile).toContain('view_file');
    expect(agentFile).toContain('grep_search');
    await expect(fs.access(path.join(output, 'commands'))).rejects.toThrow();
    await expect(fs.access(path.join(output, 'skills/agent-reviewer'))).rejects.toThrow();
    expect(report.compatibility).toEqual(expect.arrayContaining([
      expect.objectContaining({ subject: 'skill:review', capability: 'component', level: 'native' }),
      expect.objectContaining({
        subject: 'command:release', capability: 'component', level: 'transform',
        transformation: 'explicit-skill:release-tools-release',
      }),
      expect.objectContaining({
        subject: 'agent:reviewer', capability: 'component', level: 'native',
      }),
    ]));
    expect(report.metadata).toContainEqual(expect.objectContaining({ field: 'version', disposition: 'emitted', output: 'plugin.json/version' }));
  });

  it('emits verified platform options (logo, suggestedPrompts, disabled) into plugin.json', async () => {
    const root = await temporaryProject();
    await fs.mkdir(path.join(root, 'src/skills/host'), { recursive: true });
    await fs.writeFile(path.join(root, 'src/skills/host/SKILL.md'), '---\ndescription: Host.\n---\nHost.\n');
    const report = await run({
      root,
      platform: antigravity({
        logo: 'assets/logo.svg',
        suggestedPrompts: ['Check readiness', 'Inspect repo'],
        disabled: true,
      }),
    });
    expect(report.success, JSON.stringify(report.diagnostics, null, 2)).toBe(true);
    const manifest = JSON.parse(await fs.readFile(path.join(root, 'dist/antigravity/plugin/plugin.json'), 'utf8')) as Record<string, unknown>;
    expect(manifest).toMatchObject({
      logo: 'assets/logo.svg',
      suggestedPrompts: ['Check readiness', 'Inspect repo'],
      disabled: true,
    });
  });

  it('rejects native/generated Skill identity collisions before Package creation', async () => {
    /** root 的 native Skill 占用 Command 最终生成的固定 ID。 */
    const root = await temporaryProject();
    await fs.mkdir(path.join(root, 'src/commands'), { recursive: true });
    await fs.mkdir(path.join(root, 'src/skills/release-tools-release'), { recursive: true });
    await fs.writeFile(path.join(root, 'src/commands/release.md'), '---\ndescription: Release.\n---\nRelease.\n');
    await fs.writeFile(path.join(root, 'src/skills/release-tools-release/SKILL.md'), '---\ndescription: Existing.\n---\nExisting.\n');
    /** report 必须在任何有歧义的 Skill Asset 签发前失败。 */
    const report = await run({ root, command: 'validate', commit: false });

    expect(report.success).toBe(false);
    expect(report.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ANTIGRAVITY_GENERATED_SKILL_ID_COLLISION', platform: 'antigravity', phase: 'package',
    }));
    expect(report.packages).toEqual([]);
  });

  it('accepts Hooks/MCP root contributions and rejects reserved path collisions', async () => {
    /** validRoot 只需要一个原生 Skill 作为 Plugin host。 */
    const validRoot = await temporaryProject();
    await fs.mkdir(path.join(validRoot, 'src/skills/host'), { recursive: true });
    await fs.writeFile(path.join(validRoot, 'src/skills/host/SKILL.md'), '---\ndescription: Host.\n---\nHost.\n');
    /** hooks 和 mcp 通过固定根路径 add-only 交付。 */
    const hooks = rootContribution({
      id: 'hooks-fixture',
      path: 'hooks.json',
      bytes: '{"aaplugin-hooks":{"SessionStart":[{"type":"command","command":"node ./hooks/start/handler.mjs antigravity"}]}}\n',
    });
    /** mcp 是独立 owner 的第二个根 Asset。 */
    const mcp = rootContribution({
      id: 'mcp-fixture',
      path: 'mcp_config.json',
      bytes: '{"mcpServers":{"docs":{"url":"https://example.com/mcp"}}}\n',
    });
    /** valid 必须通过 Antigravity 最终 JSON 对象校验。 */
    const valid = await run({ root: validRoot, extensions: [hooks, mcp] });
    expect(valid.success, JSON.stringify(valid.diagnostics, null, 2)).toBe(true);
    expect(valid.packages[0]?.assets).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: 'hooks.json', owner: 'extension:hooks-fixture' }),
      expect.objectContaining({ path: 'mcp_config.json', owner: 'extension:mcp-fixture' }),
    ]));

    /** collisionRoot 的 Extension 试图占用 Platform Document 保留路径。 */
    const collisionRoot = await temporaryProject();
    await fs.mkdir(path.join(collisionRoot, 'src/skills/host'), { recursive: true });
    await fs.writeFile(path.join(collisionRoot, 'src/skills/host/SKILL.md'), '---\ndescription: Host.\n---\nHost.\n');
    /** collision 由 Core Package path Registry 拒绝，不依赖 Contributor 顺序。 */
    const collision = await run({
      root: collisionRoot,
      command: 'validate',
      extensions: [rootContribution({ id: 'reserved-path', path: 'plugin.json', bytes: '{}\n' })],
      commit: false,
    });
    expect(collision.success).toBe(false);
    expect(collision.diagnostics).toContainEqual(expect.objectContaining({
      code: 'PLATFORM_CONTRIBUTION_FAILED', platform: 'antigravity', phase: 'contribute',
    }));
  });

  it('delivers valid private Native Agent contributions and rejects invalid or colliding ones', async () => {
    const root = await temporaryProject();
    await fs.mkdir(path.join(root, 'src/agents'), { recursive: true });
    await fs.writeFile(path.join(root, 'src/agents/reviewer.md'), '---\ndescription: Canonical.\n---\nCanonical.\n');
    const delivered = await run({ root, extensions: [nativeAgentContribution('observer')] });
    expect(delivered.success, JSON.stringify(delivered.diagnostics, null, 2)).toBe(true);
    const agentText = await fs.readFile(path.join(root, 'dist/antigravity/plugin/agents/observer.md'), 'utf8');
    expect(agentText).toContain('name: observer');
    expect(agentText).toContain('model: pro');
    expect(agentText).toContain('mainAgent: false');
    expect(agentText).toContain('subagent: true');

    const collision = await run({
      root, command: 'validate', commit: false, extensions: [nativeAgentContribution('reviewer')],
    });
    expect(collision.success).toBe(false);
    expect(collision.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ANTIGRAVITY_COMPONENT_CONTRIBUTION_COLLISION', phase: 'finalize', platform: 'antigravity',
    }));

    const invalid = await run({
      root, command: 'validate', commit: false, extensions: [invalidComponentContribution()],
    });
    expect(invalid.success).toBe(false);
    expect(invalid.packages).toEqual([]);
    expect(invalid.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ANTIGRAVITY_COMPONENT_CONTRIBUTION_INVALID', phase: 'finalize', platform: 'antigravity',
    }));
  });

  it('rejects malformed merged Extension configuration at the candidate boundary', async () => {
    /** root 包含合法 base Skill，错误只来自 Contribution wire bytes。 */
    const root = await temporaryProject();
    await fs.mkdir(path.join(root, 'src/skills/host'), { recursive: true });
    await fs.writeFile(path.join(root, 'src/skills/host/SKILL.md'), '---\ndescription: Host.\n---\nHost.\n');
    /** malformed hooks.json 是合法 JSON 但不是平台要求的对象。 */
    const malformed = rootContribution({ id: 'malformed-hooks', path: 'hooks.json', bytes: '[]\n' });
    /** report 必须由最终 Antigravity validator 产生稳定诊断。 */
    const report = await run({ root, command: 'validate', extensions: [malformed], commit: false });

    expect(report.success).toBe(false);
    expect(report.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ANTIGRAVITY_HOOK_CONFIG_INVALID', platform: 'antigravity', phase: 'platform-validate',
    }));

    /** 嵌套 Claude Code 风格的 SessionStart 必须在候选边界被拒绝。 */
    const nestedSessionStart = rootContribution({
      id: 'nested-hooks',
      path: 'hooks.json',
      bytes: '{"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"node ./hooks/a/handler.mjs antigravity"}]}]}}\n',
    });
    const nestedReport = await run({ root, command: 'validate', extensions: [nestedSessionStart], commit: false });
    expect(nestedReport.success).toBe(false);
    expect(nestedReport.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ANTIGRAVITY_HOOK_HANDLER_FIELD_UNKNOWN', platform: 'antigravity', phase: 'platform-validate',
    }));

    /** mcpRoot 验证合法 sidecar 容器中的嵌套 Server 字段。 */
    const mcpRoot = await temporaryProject();
    /** invalidMcp 的 headers 不是 Antigravity 协议要求的字符串映射。 */
    const invalidMcp = rootContribution({
      id: 'malformed-mcp', path: 'mcp_config.json',
      bytes: '{"mcpServers":{"docs":{"url":"https://example.com/mcp","headers":42}}}\n',
    });
    /** mcpReport 必须由最终 Candidate validator 拒绝。 */
    const mcpReport = await run({ root: mcpRoot, command: 'validate', extensions: [invalidMcp], commit: false });
    expect(mcpReport.success).toBe(false);
    expect(mcpReport.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ANTIGRAVITY_MCP_HEADERS_INVALID', platform: 'antigravity', phase: 'platform-validate',
    }));
  });

  it('rejects an unresolved Runtime import even in relaxed mode', async () => {
    /** 已声明 Runtime 支持，因此真实编译失败不能被 relaxed 掩盖。 */
    const root = await temporaryProject();
    await fs.mkdir(path.join(root, 'src/skills/host'), { recursive: true });
    await fs.mkdir(path.join(root, 'src/runtime'), { recursive: true });
    await fs.writeFile(path.join(root, 'src/skills/host/SKILL.md'), '---\ndescription: Host.\n---\nHost.\n');
    await fs.writeFile(path.join(root, 'src/runtime/cli.ts'), 'import "missing-runtime-package";\n');
    /** relaxed 不允许绕过编译失败。 */
    const report = await run({ root, platform: antigravity({ strict: false }) });

    expect(report.success).toBe(false);
    expect(report.runtimes).toEqual([{
      id: 'cli', kind: 'executable', location: { path: 'src/runtime/cli.ts' }, built: false,
    }]);
    expect(report.diagnostics).toContainEqual(expect.objectContaining({ code: 'NODE_RUNTIME_BUILD_FAILED' }));
    expect(report.packages.flatMap(unit => unit.assets).some(asset => asset.path.startsWith('runtime/'))).toBe(false);
  });

  it('rejects unknown factory and Component fields without raw escape hatches', async () => {
    expect(() => antigravity({ manifest: {} } as never)).toThrow('Unknown Antigravity Platform option');
    expect(() => antigravity({ logo: 'https://example.com/logo.svg' })).toThrow('Antigravity logo');
    expect(() => antigravity({ suggestedPrompts: ['a', 'b', 'c', 'd'] })).toThrow('Antigravity suggestedPrompts');
    /** root 的平台 namespace 包含未公开字段。 */
    const root = await temporaryProject();
    await fs.mkdir(path.join(root, 'src/skills/invalid'), { recursive: true });
    await fs.writeFile(path.join(root, 'src/skills/invalid/SKILL.md'), `---
description: Invalid field.
platforms:
  antigravity:
    raw: true
---
Do not build.
`);
    /** report 应保留 canonical namespace fieldPath。 */
    const report = await run({ root, command: 'validate', commit: false });
    expect(report.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ANTIGRAVITY_COMPONENT_FIELD_UNKNOWN',
      fieldPath: ['platforms', 'antigravity'],
    }));
  });
});
