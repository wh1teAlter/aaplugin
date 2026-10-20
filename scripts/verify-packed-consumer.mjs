import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { publicPackageManifestPaths } from './public-packages.mjs';

/** 真实安装九个公开 tarball，避免 workspace alias 和手工依赖代理掩盖发布错误。 */
const execute = promisify(execFile);
const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'aaplugin-packed-consumer-'));
const consumer = path.join(temporary, 'consumer');
const packages = path.join(temporary, 'packages');
const cache = path.join(temporary, 'cache');
const environment = { ...process.env, CI: 'true', npm_config_cache: cache };

/** 对真实安装后的六平台 Runtime 检查布局、模式、引用和执行结果。 */
async function verifyRuntimes(report, projectRoot, id, input, expected) {
  const primary = report.packages.filter(unit => unit.role === 'primary');
  assert.equal(primary.length, 6);
  const hashes = new Set();
  for (const unit of primary) {
    const directory = unit.platform === 'opencode' ? '.opencode/runtime' : 'runtime';
    const relative = `${directory}/${id}/main.mjs`;
    const asset = unit.assets.find(asset => asset.path === relative);
    assert(asset, `${unit.platform} is missing its expected Runtime.`);
    assert.equal(asset.owner, 'framework:node-runtime');
    assert.equal(asset.mode, 0o755);
    hashes.add(asset.sha256);
    const packageRoot = path.join(projectRoot, 'dist', unit.platform, unit.id);
    const file = path.join(packageRoot, relative);
    assert.equal((await fs.stat(file)).mode & 0o777, 0o755);
    for (const skill of unit.assets.filter(asset => asset.path.endsWith('/SKILL.md')))
      assert.equal(path.resolve(packageRoot, path.dirname(skill.path), `../../runtime/${id}/main.mjs`), file);
    const execution = execute(process.execPath, [file], { cwd: projectRoot, timeout: 10_000, maxBuffer: 1024 * 1024 });
    execution.child.stdin.end(input);
    const { stdout, stderr } = await execution;
    assert.equal(stderr, '');
    assert.deepEqual(JSON.parse(stdout), expected);
  }
  assert.equal(hashes.size, 1, 'Packed Runtime bytes differ across Platforms.');
}

try {
  await fs.mkdir(consumer);
  await fs.mkdir(packages);
  const dependencies = {};
  for (const manifestPath of publicPackageManifestPaths) {
    const packageRoot = path.dirname(path.join(repository, manifestPath));
    const manifest = JSON.parse(await fs.readFile(path.join(packageRoot, 'package.json'), 'utf8'));
    await execute('pnpm', ['pack', '--pack-destination', packages], {
      cwd: packageRoot, env: environment, timeout: 120_000, maxBuffer: 4 * 1024 * 1024,
    });
    const filename = manifest.name.replace('@', '').replace('/', '-') + '-' + manifest.version + '.tgz';
    await fs.access(path.join(packages, filename));
    dependencies[manifest.name] = 'file:' + path.join(packages, filename);
  }
  await fs.writeFile(path.join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies }));
  await execute('pnpm', ['install', '--ignore-scripts', '--store-dir', path.join(temporary, 'store'), '--config.cache-dir=' + cache], {
    cwd: consumer, env: environment, timeout: 120_000, maxBuffer: 4 * 1024 * 1024,
  });
  for (const entry of ['src', 'public', 'aaplugin.config.ts'])
    await fs.cp(path.join(repository, 'packages/playground', entry), path.join(consumer, entry), { recursive: true });

  const cli = path.join(consumer, 'node_modules/@aaplugin/kit/dist/cli.mjs');
  const reports = [];
  for (let round = 0; round < 2; round += 1) {
    const { stdout } = await execute(process.execPath, [cli, 'build', '--json'], {
      cwd: consumer, env: environment, timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
    });
    const report = JSON.parse(stdout);
    assert.equal(report.schemaVersion, 1);
    assert.equal(report.success, true);
    assert.equal(report.publication, 'published');
    assert.equal(report.platforms.length, 6);
    assert(report.platforms.every(platform => platform.success));
    const assets = report.packages.flatMap(unit => unit.assets);
    assert(!assets.some(asset => asset.origin.type === 'compile' && asset.origin.owner === 'extension:mcp'));
    assert(assets.some(asset => asset.origin.type === 'compile' && asset.origin.owner === 'extension:hooks'));
    assert(assets.some(asset => asset.origin.type === 'compile' && asset.origin.owner === 'framework:node-runtime'));
    reports.push(report);
  }
  assert.deepEqual(reports[0], reports[1]);
  await verifyRuntimes(reports[0], consumer, 'playground', '', { framework: 'aaplugin', status: 'ready' });
  const cursor = JSON.parse(await fs.readFile(path.join(consumer, 'dist/cursor/plugin/mcp.json'), 'utf8'));
  assert.deepEqual(Object.keys(cursor.mcpServers), ['oauth-docs', 'protected-docs', 'public-docs']);

  /** 全能力 Playground 的已知降级不能代替独立的默认 strict 验收。 */
  const strictProject = path.join(consumer, 'strict-runtime');
  await fs.mkdir(path.join(strictProject, 'src/skills/host'), { recursive: true });
  await fs.mkdir(path.join(strictProject, 'src/runtime'), { recursive: true });
  await fs.writeFile(path.join(strictProject, 'package.json'), JSON.stringify({ name: 'strict-runtime-consumer', version: '1.0.0', private: true, type: 'module' }));
  await fs.writeFile(path.join(strictProject, 'src/skills/host/SKILL.md'), '---\ndescription: Invoke the Runtime.\n---\nResolve ../../runtime/probe/main.mjs from this Skill.\n');
  await fs.writeFile(path.join(strictProject, 'src/runtime/probe.ts'), `import process from 'node:process';\nlet input = ''; for await (const chunk of process.stdin) input += chunk; process.stdout.write(JSON.stringify({ request: JSON.parse(input).request, ok: true }) + '\\n');\n`);
  const platforms = ['claude-code', 'codex', 'cursor', 'antigravity', 'opencode', 'pi'];
  await fs.writeFile(path.join(strictProject, 'aaplugin.config.ts'), `
${platforms.map((id, index) => `import platform${index} from '@aaplugin/platform-${id}';`).join('\n')}
export default { name: 'packed-runtime', version: '1.0.0', description: 'Strict packed Runtime.', platforms: [${platforms.map((_, index) => `platform${index}()`).join(', ')}] };
`);
  const strictReports = [];
  for (const command of ['build', 'validate']) {
    const { stdout } = await execute(process.execPath, [cli, command, '--json'], {
      cwd: strictProject, env: environment, timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
    });
    const report = JSON.parse(stdout);
    assert.equal(report.success, true);
    assert.equal(report.compatibility.filter(entry => entry.subject === 'runtime:probe' && entry.level === 'native').length, 6);
    strictReports.push(report);
  }
  assert.deepEqual(strictReports[0].packages, strictReports[1].packages);
  await verifyRuntimes(strictReports[0], strictProject, 'probe', '{"request":"ping"}', { request: 'ping', ok: true });
  process.stdout.write('Packed consumer passed: nine installed packages, six Runtime executions, default strict build/validate, HTTP MCP, Hooks, two deterministic Playground builds.\n');
} finally {
  await fs.rm(temporary, { recursive: true, force: true });
}
