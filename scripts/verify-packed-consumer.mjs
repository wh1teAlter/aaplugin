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
  const cursor = JSON.parse(await fs.readFile(path.join(consumer, 'dist/cursor/plugin/mcp.json'), 'utf8'));
  assert.deepEqual(Object.keys(cursor.mcpServers), ['oauth-docs', 'protected-docs', 'public-docs']);
  process.stdout.write('Packed consumer passed: nine installed packages, six platforms, HTTP MCP, Hooks/Runtime, two deterministic builds.\n');
} finally {
  await fs.rm(temporary, { recursive: true, force: true });
}
