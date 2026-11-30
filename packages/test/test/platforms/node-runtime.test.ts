import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runProject } from '@aaplugin/kit';
import { CompilerHost, type CompilerService } from '@aaplugin/core';

/** 测试通过真实公开包构建入口加载配置中的 Platform。 */
const repository = path.resolve(import.meta.dirname, '../../../..');
/** 每个官方交付的主单元和 Runtime 位置。 */
const deliveries = {
  'claude-code': { unit: 'plugin', directory: 'runtime' },
  'codex': { unit: 'plugin', directory: 'runtime' },
  'cursor': { unit: 'plugin', directory: 'runtime' },
  'antigravity': { unit: 'plugin', directory: 'runtime' },
  'opencode': { unit: 'workspace', directory: '.opencode/runtime' },
  'pi': { unit: 'package', directory: 'runtime' },
} as const;
/** 当前测试创建的独占临时工程。 */
const roots: string[] = [];
/** 模块入口验证使用有超时和输出上限的原生 Node 子进程。 */
const execute = promisify(execFile);

/** 创建包含两个 Skill、两类 Runtime 和真实第三方许可证的消费工程。 */
async function fixture(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aaplugin-runtime-delivery-'));
  roots.push(root);
  for (const directory of ['src/skills/primary', 'src/skills/secondary', 'src/runtime', 'node_modules/runtime-fixture', 'business'])
    await fs.mkdir(path.join(root, directory), { recursive: true });
  /** 配置只按包名导入；真实 tarball 安装由独立 consumer gate 验证。 */
  for (const name of ['kit', ...Object.keys(deliveries).map(platform => `platform-${platform}`)]) {
    const packageRoot = path.join(root, 'node_modules/@aaplugin', name);
    const sourceRoot = name === 'kit'
      ? path.join(repository, 'packages/aaplugin/dist')
      : path.join(repository, 'packages/platforms', name.slice('platform-'.length), 'dist');
    await fs.mkdir(packageRoot, { recursive: true });
    await fs.writeFile(path.join(packageRoot, 'package.json'), JSON.stringify({
      name: `@aaplugin/${name}`, version: '1.0.0', type: 'module',
      exports: name === 'kit' ? { '.': './index.mjs', './sdk': './sdk.mjs' } : './index.mjs',
    }));
    await fs.writeFile(path.join(packageRoot, 'index.mjs'), `export * from ${JSON.stringify(path.join(sourceRoot, 'index.mjs'))};${name === 'kit' ? '' : ` export { default } from ${JSON.stringify(path.join(sourceRoot, 'index.mjs'))};`}\n`);
    if (name === 'kit')
      await fs.writeFile(path.join(packageRoot, 'sdk.mjs'), `export * from ${JSON.stringify(path.join(sourceRoot, 'sdk.mjs'))};\n`);
  }
  for (const skill of ['primary', 'secondary']) {
    await fs.writeFile(path.join(root, `src/skills/${skill}/SKILL.md`), `---\ndescription: Invoke the bundled tool.\n---\nResolve ../../runtime/tool/main.mjs from this Skill.\n`);
  }
  await fs.writeFile(path.join(root, 'business/marker.txt'), 'business-workspace');
  await fs.writeFile(path.join(root, 'src/runtime/tool.ts'), `
import { readFileSync } from 'node:fs';
import { answer } from 'runtime-fixture';
let input = '';
for await (const chunk of process.stdin) input += chunk;
process.stdout.write(JSON.stringify({ answer, request: JSON.parse(input).request, marker: readFileSync('marker.txt', 'utf8') }) + '\\n');
`);
  await fs.writeFile(path.join(root, 'src/runtime/library.ts'), `export { answer } from 'runtime-fixture';\n`);
  await fs.writeFile(path.join(root, 'node_modules/runtime-fixture/package.json'), JSON.stringify({
    name: 'runtime-fixture', version: '1.0.0', type: 'module', main: './index.js', license: 'MIT',
  }));
  await fs.writeFile(path.join(root, 'node_modules/runtime-fixture/index.js'), 'export const answer = 42;\n');
  await fs.copyFile(path.join(repository, 'LICENSE'), path.join(root, 'node_modules/runtime-fixture/LICENSE'));
  await fs.writeFile(path.join(root, 'aaplugin.config.ts'), `
${Object.keys(deliveries).map((platform, index) => `import platform${index} from '@aaplugin/platform-${platform}';`).join('\n')}
export default {
  name: 'runtime-delivery', version: '1.0.0', description: 'Runtime delivery fixture.',
  platforms: [${Object.keys(deliveries).map((_, index) => `platform${index}()`).join(', ')}],
  runtime: { entries: { tool: { entry: 'tool.ts' }, library: { entry: 'library.ts', kind: 'module' } } },
};
`);
  return root;
}

/** 运行交付的 executable，保持 cwd 为业务仓库而不是安装目录。 */
async function request(file: string, cwd: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [file], { cwd, timeout: 5_000, maxBuffer: 64 * 1024 }, (error, stdout, stderr) => {
      if (error !== null) {
        reject(error);
        return;
      }
      try {
        expect(stderr).toBe('');
        resolve(JSON.parse(stdout));
      } catch (failure) {
        reject(failure);
      }
    });
    child.stdin!.end(JSON.stringify({ request: 'ping' }));
  });
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })));
});

describe('Node Runtime delivery through the public Project API', () => {
  it.each(Object.keys(deliveries) as (keyof typeof deliveries)[])('executes %s entries with correct placement, modes and licenses in strict mode', async (platform) => {
    const root = await fixture();
    const report = await runProject({ cwd: root, command: 'build', platforms: [platform] });
    expect(report.success, JSON.stringify(report.diagnostics)).toBe(true);
    expect(report.compatibility.filter(entry => entry.subject.startsWith('runtime:')))
      .toEqual(expect.arrayContaining(['library', 'tool'].map(id => expect.objectContaining({ subject: `runtime:${id}`, level: 'native' }))));
    const delivery = deliveries[platform];
    const packageRoot = path.join(root, 'dist', platform, delivery.unit);
    const main = path.join(packageRoot, delivery.directory, 'tool/main.mjs');
    expect((await fs.lstat(main)).mode & 0o777).toBe(0o755);
    expect(await request(main, path.join(root, 'business'))).toEqual({ answer: 42, request: 'ping', marker: 'business-workspace' });
    const library = path.join(packageRoot, delivery.directory, 'library/main.mjs');
    expect((await fs.lstat(library)).mode & 0o777).toBe(0o644);
    const imported = await execute(process.execPath, ['--input-type=module', '--eval', `const module = await import(${JSON.stringify(pathToFileURL(library).href)}); process.stdout.write(JSON.stringify(module.answer));`], { timeout: 5_000 });
    expect(imported.stdout).toBe('42');
    for (const entry of ['tool', 'library'])
      expect(await fs.readFile(path.join(packageRoot, delivery.directory, entry, 'THIRD_PARTY_LICENSES.txt'), 'utf8')).toContain('runtime-fixture');
    for (const asset of report.packages[0]!.assets.filter(asset => asset.path.endsWith('/SKILL.md'))) {
      const reference = path.resolve(packageRoot, path.dirname(asset.path), '../../runtime/tool/main.mjs');
      expect(reference).toBe(main);
      expect((await fs.lstat(reference)).isFile()).toBe(true);
    }
  });

  it('shares Runtime bytes and preserves deterministic old-platform units when the selection expands', async () => {
    const root = await fixture();
    const original = await runProject({ cwd: root, command: 'build', platforms: ['claude-code', 'codex'] });
    const expanded = await runProject({ cwd: root, command: 'build' });
    const repeated = await runProject({ cwd: root, command: 'build' });
    const validated = await runProject({ cwd: root, command: 'validate' });
    expect(original.success && expanded.success && repeated.success && validated.success).toBe(true);
    expect(expanded.packages.filter(unit => unit.platform === 'claude-code' || unit.platform === 'codex')).toEqual(original.packages);
    expect(repeated).toEqual(expanded);
    expect(validated.packages).toEqual(expanded.packages);
    for (const suffix of ['tool/main.mjs', 'library/main.mjs', 'tool/THIRD_PARTY_LICENSES.txt', 'library/THIRD_PARTY_LICENSES.txt']) {
      const entries = expanded.packages.map(unit => unit.assets.find(asset => asset.path.endsWith(`/${suffix}`))!);
      expect(entries).toHaveLength(6);
      expect(new Set(entries.map(entry => entry.sha256)).size).toBe(1);
      expect(entries.every(entry => entry.owner === 'framework:node-runtime')).toBe(true);
    }
    expect(JSON.stringify(expanded)).not.toContain(root);
  });

  it('delivers to a third-party directory without a Platform-name branch', async () => {
    const root = await fixture();
    await fs.rm(path.join(root, 'src/skills'), { recursive: true });
    await fs.writeFile(path.join(root, 'aaplugin.config.ts'), `
import { definePlatform } from '@aaplugin/kit/sdk';
export default {
  name: 'custom-runtime', version: '1.0.0', description: 'Custom Runtime placement.',
  runtime: { entries: { tool: { entry: 'tool.ts' } } },
  platforms: [definePlatform({
    id: 'custom-target', apiVersion: '1', deliveryType: 'workspace',
    capabilities: { nodeRuntime: { target: 'node20', format: 'esm', root: 'plugin', directory: 'tools/node' } },
    createSession: () => ({
      createPackage: () => ({ documents: [], assets: [], compatibility: [], metadata: ['name', 'version', 'description'].map(field => ({ field, disposition: 'omitted', reason: 'The fixture has no Manifest.' })) }),
      finalizePackage: () => ({ id: 'workspace', type: 'workspace' }),
      validatePackage: () => {},
    }),
  })],
};
`);
    const report = await runProject({ cwd: root, command: 'build' });
    expect(report.success, JSON.stringify(report.diagnostics)).toBe(true);
    expect(await request(path.join(root, 'dist/custom-target/workspace/tools/node/tool/main.mjs'), path.join(root, 'business')))
      .toEqual({ answer: 42, request: 'ping', marker: 'business-workspace' });
  });

  it('rejects a Runtime directory incompatible with delivered Skills and preserves the previous output', async () => {
    const root = await fixture();
    const original = await runProject({ cwd: root, command: 'build', platforms: ['opencode'] });
    expect(original.success).toBe(true);
    const main = path.join(root, 'dist/opencode/workspace/.opencode/runtime/tool/main.mjs');
    const previous = await fs.readFile(main);
    const config = await fs.readFile(path.join(root, 'aaplugin.config.ts'), 'utf8');
    await fs.writeFile(path.join(root, 'aaplugin.config.ts'), `
import { definePlatform } from '@aaplugin/kit/sdk';
function misplaced(platform) {
  return definePlatform({
    id: platform.id, apiVersion: platform.apiVersion, deliveryType: platform.deliveryType, options: platform.options,
    capabilities: { nodeRuntime: { target: 'node20', format: 'esm', root: 'plugin', directory: 'runtime' } },
    createSession: context => platform.createSession(context),
  });
}
${config.replace('platform4()', 'misplaced(platform4())')}
`);
    for (const command of ['validate', 'build'] as const) {
      const report = await runProject({ cwd: root, command, platforms: ['opencode'] });
      expect(report.success).toBe(false);
      expect(report.diagnostics).toContainEqual(expect.objectContaining({ code: 'RUNTIME_SKILL_REFERENCE_INVALID', platform: 'opencode' }));
      expect(await fs.readFile(main)).toEqual(previous);
    }
  });

  it('submits one shared Core Runtime compile job for all selected Platforms', async () => {
    const root = await fixture();
    const original = CompilerHost.prototype.service;
    let jobs = 0;
    const spy = vi.spyOn(CompilerHost.prototype, 'service').mockImplementation(async function (this: CompilerHost, owner: string) {
      const compiler = await original.call(this, owner);
      if (owner !== 'framework:node-runtime')
        return compiler;
      const observed: CompilerService = {
        engine: compiler.engine,
        compile: (job) => {
          jobs += 1;
          return compiler.compile(job);
        },
      };
      return Object.freeze(observed);
    });
    try {
      const report = await runProject({ cwd: root, command: 'build' });
      expect(report.success).toBe(true);
      expect(jobs).toBe(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('checks transformed Command and Agent Skills against the actual Runtime', async () => {
    const root = await fixture();
    await fs.mkdir(path.join(root, 'src/commands'));
    await fs.mkdir(path.join(root, 'src/agents'));
    await fs.writeFile(path.join(root, 'src/commands/check.md'), '---\ndescription: Check the project.\n---\nCheck the project.\n');
    await fs.writeFile(path.join(root, 'src/agents/reviewer.md'), '---\ndescription: Review the project.\n---\nReview the project.\n');
    const config = await fs.readFile(path.join(root, 'aaplugin.config.ts'), 'utf8');
    await fs.writeFile(path.join(root, 'aaplugin.config.ts'), config.replace('  name: \'runtime-delivery\'', '  build: { strict: false },\n  name: \'runtime-delivery\''));
    const report = await runProject({ cwd: root, command: 'build' });
    expect(report.success, JSON.stringify(report.diagnostics)).toBe(true);
    for (const unit of report.packages) {
      const skills = unit.assets.filter(asset => asset.path.endsWith('/SKILL.md'));
      const expectedCount = unit.platform === 'codex' ? 4 : unit.platform === 'antigravity' || unit.platform === 'pi' ? 3 : 2;
      expect(skills).toHaveLength(expectedCount);
      const runtime = unit.assets.find(asset => asset.path.endsWith('/tool/main.mjs'))!;
      for (const skill of skills)
        expect(path.posix.join(path.posix.dirname(skill.path), '../../runtime/tool/main.mjs')).toBe(runtime.path);
    }
  });

  it('validates discoverable Skill files added after canonical discovery', async () => {
    const root = await fixture();
    const config = await fs.readFile(path.join(root, 'aaplugin.config.ts'), 'utf8');
    await fs.writeFile(path.join(root, 'aaplugin.config.ts'), `
import { defineExtension } from '@aaplugin/kit/sdk';
const extra = defineExtension({
  id: 'extra-files', apiVersion: '1', resourceRoots: [],
  createSession: () => ({
    discover: () => ({}),
    validate: () => ({ state: {}, subjects: [{ subject: 'fixture:extra', capabilities: ['delivery'] }] }),
    build: () => ({ state: {} }),
    contributors: [{ platform: 'pi', platformApiVersion: '1', async contribute({ assets }) {
      const asset = await assets.fromBytes({ bytes: '---\\nname: nested\\ndescription: Nested fixture.\\n---\\nNested.\\n', origin: { operation: 'fixture-file', subjects: ['fixture:extra'] } });
      return { assets: [{ path: 'skills/extra/nested/SKILL.md', asset }], compatibility: [{ subject: 'fixture:extra', capability: 'delivery', level: 'native', reason: 'Fixture file delivery.' }] };
    } }],
  }),
});
${config.replace('  name: \'runtime-delivery\'', '  extensions: [extra],\n  name: \'runtime-delivery\'')}
`);
    const report = await runProject({ cwd: root, command: 'validate', platforms: ['pi'] });
    expect(report.success).toBe(false);
    expect(report.diagnostics).toContainEqual(expect.objectContaining({
      code: 'RUNTIME_SKILL_REFERENCE_INVALID', location: { path: 'skills/extra/nested/SKILL.md' },
    }));
  });

  it('does not silently accept Cursor root-Skill fallback with an incompatible Runtime reference', async () => {
    const root = await fixture();
    await fs.rm(path.join(root, 'src/skills'), { recursive: true });
    await fs.mkdir(path.join(root, 'public'));
    await fs.writeFile(path.join(root, 'public/SKILL.md'), '---\nname: root-skill\ndescription: Root Skill.\n---\nUse ../../runtime/tool/main.mjs.\n');
    const report = await runProject({ cwd: root, command: 'validate', platforms: ['cursor'] });
    expect(report.success).toBe(false);
    expect(report.diagnostics).toContainEqual(expect.objectContaining({ code: 'RUNTIME_SKILL_REFERENCE_INVALID', location: { path: 'SKILL.md' } }));
  });

  it.each(['.agents', '.claude'])('checks OpenCode compatibility Skill discovery in %s', async (directory) => {
    const root = await fixture();
    const skill = `${directory}/skills/extra/SKILL.md`;
    await fs.mkdir(path.join(root, 'public', path.dirname(skill)), { recursive: true });
    await fs.writeFile(path.join(root, 'public', skill), '---\nname: extra\ndescription: Extra Skill.\n---\nUse the Runtime.\n');
    const report = await runProject({ cwd: root, command: 'validate', platforms: ['opencode'] });
    expect(report.success).toBe(false);
    expect(report.diagnostics).toContainEqual(expect.objectContaining({ code: 'RUNTIME_SKILL_REFERENCE_INVALID', location: { path: skill } }));
  });
});
