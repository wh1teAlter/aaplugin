import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** 当前 monorepo 根目录，用于读取工作流、清单与稳定文档。 */
const root = fileURLToPath(new URL('../../../..', import.meta.url));

/**
 * 读取仓库根目录下的 UTF-8 文件。
 *
 * @param relativePath 仓库相对路径。
 * @returns 文件内容。
 */
async function read(relativePath: string): Promise<string> {
  return fs.readFile(path.join(root, relativePath), 'utf8');
}

/** 递归收集稳定内容表面的文本文件，不包含 TypeDoc/VitePress 生成目录。 */
async function collectContentFiles(relativePath: string): Promise<string[]> {
  const directory = path.join(root, relativePath);
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name, 'en'))) {
    const generatedVitePressCache = relativePath === 'packages/docs/.vitepress' && entry.name === 'cache';
    if (entry.name === 'api' || entry.name === 'dist' || entry.name === 'node_modules' || generatedVitePressCache)
      continue;
    const child = path.join(relativePath, entry.name);
    if (entry.isDirectory())
      files.push(...await collectContentFiles(child));
    else if (entry.isFile() && /\.(?:css|md|mdx|json|mts|ts|svg)$/u.test(entry.name))
      files.push(child);
  }
  return files;
}

describe('repository release and documentation guards', () => {
  it('pins the AAPlugin executable identity at source boundaries', async () => {
    /** 主包清单是 CLI binary 身份的唯一发布入口。 */
    const manifest = JSON.parse(await read('packages/aaplugin/package.json')) as {
      bin?: Record<string, string>;
    };
    /** Core 与 Hooks 的源代码共同定义默认配置、报告和生成运行时命名。 */
    const [project, report, hooks] = await Promise.all([
      read('packages/core/src/project/project.ts'),
      read('packages/core/src/package/report-builder.ts'),
      read('packages/extensions/hooks/src/constants.ts'),
    ]);

    expect(manifest.bin).toEqual({ aaplugin: './dist/cli.mjs' });
    expect(project).toContain(`configRelative = 'aaplugin.config.ts'`);
    expect(report).toContain('schemaVersion: 1');
    expect(report).toContain(`name: 'aaplugin'`);
    expect(hooks).toContain(`HOOK_WIRE_MODULE_ID = 'aaplugin:hook-wire'`);
    expect(hooks).toContain(`HOOK_RUNTIME_BASENAME = 'aaplugin-hooks'`);
  });

  it('keeps stable content surfaces on the current project identity', async () => {
    /** 新独立项目需要统一审查的稳定内容根。 */
    const contentRoots = [
      'llmdoc',
      'packages/docs',
      'packages/playground',
    ];
    /** 公开包 README、CHANGELOG、LICENSE 与根许可证共同构成发布内容表面。 */
    const explicitFiles = [
      'LICENSE',
      'README.md',
      'README.zh-CN.md',
      'packages/aaplugin/README.md',
      'packages/aaplugin/CHANGELOG.md',
      'packages/aaplugin/LICENSE',
      'packages/platforms/claude-code/README.md',
      'packages/platforms/claude-code/CHANGELOG.md',
      'packages/platforms/claude-code/LICENSE',
      'packages/platforms/codex/README.md',
      'packages/platforms/codex/CHANGELOG.md',
      'packages/platforms/codex/LICENSE',
      'packages/platforms/cursor/README.md',
      'packages/platforms/cursor/CHANGELOG.md',
      'packages/platforms/cursor/LICENSE',
      'packages/platforms/antigravity/README.md',
      'packages/platforms/antigravity/CHANGELOG.md',
      'packages/platforms/antigravity/LICENSE',
      'packages/platforms/opencode/README.md',
      'packages/platforms/opencode/CHANGELOG.md',
      'packages/platforms/opencode/LICENSE',
      'packages/platforms/pi/README.md',
      'packages/platforms/pi/CHANGELOG.md',
      'packages/platforms/pi/LICENSE',
      'packages/extensions/hooks/README.md',
      'packages/extensions/hooks/CHANGELOG.md',
      'packages/extensions/hooks/LICENSE',
      'packages/extensions/mcp/README.md',
      'packages/extensions/mcp/CHANGELOG.md',
      'packages/extensions/mcp/LICENSE',
    ];
    const files = [...explicitFiles, ...await Promise.all(contentRoots.map(collectContentFiles)).then(groups => groups.flat())];
    const source = (await Promise.all(files.map(read))).join('\n');
    expect(files).toContain('packages/docs/guide/why-aaplugin.md');
    expect(files).toContain('packages/docs/public/aaplugin-logo.svg');
    expect(files).toContain('packages/playground/aaplugin.config.ts');
    expect(source).toContain('wh1teAlter');
    expect(source).toContain('aaplugin');
  });

  it('keeps nine independently versioned packages manually publishable', async () => {
    /** 九个公开包的清单路径。 */
    const packageFiles = [
      'packages/aaplugin/package.json',
      'packages/platforms/claude-code/package.json',
      'packages/platforms/codex/package.json',
      'packages/platforms/cursor/package.json',
      'packages/platforms/antigravity/package.json',
      'packages/platforms/opencode/package.json',
      'packages/platforms/pi/package.json',
      'packages/extensions/hooks/package.json',
      'packages/extensions/mcp/package.json',
    ];
    /** 九个公开包解析后的发布字段。 */
    const manifests = await Promise.all(packageFiles.map(async file => JSON.parse(await read(file)) as {
      name: string;
      version: string;
      private?: boolean;
      publishConfig?: { access?: string; provenance?: boolean };
    }));
    /** Changesets 不再声明固定版本发布组。 */
    const changeset = JSON.parse(await read('.changeset/config.json')) as { fixed: string[][] };

    expect(manifests.map(manifest => manifest.name)).toEqual([
      '@aaplugin/kit',
      '@aaplugin/platform-claude-code',
      '@aaplugin/platform-codex',
      '@aaplugin/platform-cursor',
      '@aaplugin/platform-antigravity',
      '@aaplugin/platform-opencode',
      '@aaplugin/platform-pi',
      '@aaplugin/extension-hooks',
      '@aaplugin/extension-mcp',
    ]);
    expect(manifests.every(manifest => manifest.private !== true)).toBe(true);
    expect(manifests.every(manifest => manifest.publishConfig?.access === 'public')).toBe(true);
    expect(manifests.every(manifest => manifest.publishConfig?.provenance === undefined)).toBe(true);
    expect(changeset.fixed).toEqual([]);
  });

  it('keeps pull-request checks, version PRs, and stable publication separate', async () => {
    /** 四条有意保持单一职责的发行工作流。 */
    const [lint, typecheck, changelog, release] = await Promise.all([
      read('.github/workflows/lint.yml'),
      read('.github/workflows/typecheck.yml'),
      read('.github/workflows/changelog.yml'),
      read('.github/workflows/release.yml'),
    ]);
    /** 根命令定义本地 beta 与手工 stable 的同一发布边界。 */
    const manifest = JSON.parse(await read('package.json')) as { scripts?: Record<string, string> };

    expect(lint).toContain('pull_request:');
    expect(lint).toContain('pnpm run lint');
    expect(lint).not.toMatch(/(?:pnpm|npm) publish|NPM_TOKEN|changesets\/action/u);
    expect(typecheck).toContain('pull_request:');
    expect(typecheck).toContain('pnpm run typecheck');
    expect(typecheck).not.toMatch(/(?:pnpm|npm) publish|NPM_TOKEN|changesets\/action/u);

    expect(changelog).toContain('push:');
    expect(changelog).toContain('branches: [main]');
    expect(changelog).toContain('changesets/action@v1');
    expect(changelog).toContain('version: pnpm run version-packages');
    expect(changelog).not.toMatch(/(?:pnpm|npm) publish|NPM_TOKEN/u);

    expect(release).toContain('workflow_dispatch:');
    expect(release).not.toMatch(/\b(?:pull_request|push):/u);
    expect(release).toContain('pnpm run release');
    expect(release).toContain('NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}');

    /** build/dev/publish 都必须选中新名称主包；pnpm 对空 filter 会静默零退出。 */
    const mainPackageScripts = ['build', 'dev', 'publish:beta:dry-run', 'publish:beta', 'release'] as const;
    /** 同时支持带引号和不带引号的 scoped package filter。 */
    const mainPackageFilter = /--filter(?:=|\s+)(?:['"])?@aaplugin\/kit(?:['"])?(?=\s|$)/u;
    /** 独立旧包名 filter 必须被所有入口拒绝。 */
    const oldMainPackageFilter = /--filter(?:=|\s+)(?:['"])?aaplugin(?:['"])?(?=\s|$)/u;
    for (const scriptName of mainPackageScripts) {
      /** 当前根脚本的完整 shell 命令。 */
      const script = manifest.scripts?.[scriptName] ?? '';
      expect(script).toMatch(mainPackageFilter);
      expect(script).not.toMatch(oldMainPackageFilter);
    }

    /** 三条发布命令必须选择完全相同的九包集合。 */
    const publicPublishCommand = 'pnpm -r --filter \'@aaplugin/kit\' --filter \'@aaplugin/platform-*\' --filter \'@aaplugin/extension-*\' publish';
    expect(manifest.scripts?.['publish:beta:dry-run']).toContain(publicPublishCommand);
    expect(manifest.scripts?.['publish:beta']).toContain(publicPublishCommand);
    expect(manifest.scripts?.release).toContain(publicPublishCommand);
    expect(manifest.scripts?.['publish:beta']).toContain('--tag latest');
    expect(manifest.scripts?.release).toContain('--tag latest');
    expect(manifest.scripts?.['publish:beta']).toContain('--ignore-scripts');
    expect(manifest.scripts?.release).toContain('--ignore-scripts');
  });

  it('separates the repository Node toolchain from published runtime support', async () => {
    /** 根工具链和九个公开包的精确清单路径。 */
    const files = [
      'package.json',
      'packages/aaplugin/package.json',
      'packages/platforms/claude-code/package.json',
      'packages/platforms/codex/package.json',
      'packages/platforms/cursor/package.json',
      'packages/platforms/antigravity/package.json',
      'packages/platforms/opencode/package.json',
      'packages/platforms/pi/package.json',
      'packages/extensions/hooks/package.json',
      'packages/extensions/mcp/package.json',
    ];
    /** 当前根与公开 manifest 的 engine/dependency 边界。 */
    const [repository, main, ...integrations] = await Promise.all(files.map(async file => JSON.parse(await read(file)) as {
      engines?: { node?: string };
      dependencies?: Record<string, string>;
    }));

    expect(repository.engines?.node).toBe('^22.18.0 || >=24.11.0');
    for (const manifest of [main, ...integrations])
      expect(manifest.engines?.node).toBe('^20.19.0 || ^22.13.0 || >=23.5.0');
    expect(main.dependencies?.commander).toBe('14.0.1');
  });
});
