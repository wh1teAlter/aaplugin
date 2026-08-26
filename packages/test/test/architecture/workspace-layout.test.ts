import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** Workspace 边界测试读取的仓库绝对根目录。 */
const root = fileURLToPath(new URL('../../../..', import.meta.url));

/** 六个官方 Platform 的目录名与公开包名。 */
const platformPackages = [
  ['claude-code', '@aaplugin/platform-claude-code'],
  ['codex', '@aaplugin/platform-codex'],
  ['cursor', '@aaplugin/platform-cursor'],
  ['antigravity', '@aaplugin/platform-antigravity'],
  ['opencode', '@aaplugin/platform-opencode'],
  ['pi', '@aaplugin/platform-pi'],
] as const;

/** 九个独立版本的正式公开包清单路径。 */
const publicPackageFiles = [
  'packages/aaplugin/package.json',
  ...platformPackages.map(([directory]) => `packages/platforms/${directory}/package.json`),
  'packages/extensions/hooks/package.json',
  'packages/extensions/mcp/package.json',
] as const;

/** Workspace 边界断言需要读取的 package.json 字段。 */
interface PackageManifest {
  name: string;
  version: string;
  private?: boolean;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
}

/**
 * 读取仓库内一个 JSON 文件。
 *
 * @param relativePath 仓库相对路径。
 * @returns 解析后的 JSON 值。
 */
async function readJson<T>(relativePath: string): Promise<T> {
  /** JSON 文件的 UTF-8 原文。 */
  const source = await fs.readFile(path.join(root, relativePath), 'utf8');
  return JSON.parse(source) as T;
}

describe('final workspace skeleton', () => {
  it('declares every official Platform as an independent public peer package', async () => {
    /** 六个 Platform 实际读取到的包清单。 */
    const manifests = await Promise.all(platformPackages.map(async ([directory]) => readJson<PackageManifest>(`packages/platforms/${directory}/package.json`)));

    expect(manifests.map(manifest => manifest.name)).toEqual(platformPackages.map(([, name]) => name));
    expect(manifests.every(manifest => manifest.private !== true)).toBe(true);
    expect(manifests.every(manifest => manifest.peerDependencies?.['@aaplugin/kit'] === 'workspace:^')).toBe(true);
    expect(manifests.every(manifest => manifest.dependencies?.['@aaplugin/core'] === undefined)).toBe(true);
  });

  it('keeps exactly nine public packages with no private runtime dependency', async () => {
    /** 主包、六个 Platform 和两个 Extension 的公开清单。 */
    const manifests = await Promise.all(publicPackageFiles.map(async file => readJson<PackageManifest>(file)));
    /** 九个公开包的预期正式名称。 */
    const expectedNames = [
      '@aaplugin/kit',
      ...platformPackages.map(([, name]) => name),
      '@aaplugin/extension-hooks',
      '@aaplugin/extension-mcp',
    ];

    expect(manifests.map(manifest => manifest.name)).toEqual(expectedNames);
    expect(manifests.every(manifest => manifest.private !== true)).toBe(true);
    for (const manifest of manifests) {
      /** 公开运行时依赖中可能泄漏的私有包名。 */
      const privateRuntimeDependencies = [
        ...Object.keys(manifest.dependencies ?? {}),
        ...Object.keys(manifest.optionalDependencies ?? {}),
      ].filter(name => name.startsWith('@aaplugin/'));
      expect(privateRuntimeDependencies).toEqual([]);
    }
    for (const manifest of manifests.slice(1))
      expect(manifest.peerDependencies?.['@aaplugin/kit']).toBe('workspace:^');
  });

  it('uses nested pnpm workspace patterns and TypeScript 6 for source packages', async () => {
    /** pnpm workspace 与 catalog 配置原文。 */
    const workspace = await fs.readFile(path.join(root, 'pnpm-workspace.yaml'), 'utf8');
    /** 所有生态源码包的 package.json 路径。 */
    const sourcePackageFiles = [
      ...platformPackages.map(([directory]) => `packages/platforms/${directory}/package.json`),
      'packages/extensions/hooks/package.json',
      'packages/extensions/mcp/package.json',
    ];
    /** 新源码包实际读取到的清单。 */
    const manifests = await Promise.all(sourcePackageFiles.map(async file => readJson<PackageManifest>(file)));

    expect(workspace).toContain('- packages/*');
    expect(workspace).toContain('- packages/platforms/*');
    expect(workspace).toContain('- packages/extensions/*');
    expect(workspace).toContain('typescript: ^6.0.3');
    expect(manifests.every(manifest => manifest.devDependencies?.typescript === 'catalog:')).toBe(true);
  });

  it('keeps bundling, alias, and guard configuration aligned with the declared main package name', async () => {
    /** 主包清单声明的正式包名，是下列所有配置的唯一事实源。 */
    const { name: mainPackageName } = await readJson<PackageManifest>('packages/aaplugin/package.json');
    /** 正则字面量中包名斜杠的转义形式。 */
    const escapedName = mainPackageName.replaceAll('/', '\\/');
    /** 六个 Platform 与两个 Extension 的源码包目录。 */
    const integrationDirectories = [
      ...platformPackages.map(([directory]) => `packages/platforms/${directory}`),
      'packages/extensions/hooks',
      'packages/extensions/mcp',
    ];
    /** 当前确实需要作者根入口 alias 的 Integration；Pi 仅消费 SDK。 */
    const rootAliasDirectories = new Set(integrationDirectories.filter(directory => directory !== 'packages/platforms/pi'));

    for (const directory of integrationDirectories) {
      /** tsdown external 配置：主包必须保持外部依赖，漏改只会让产物静默内联主包。 */
      const tsdown = await fs.readFile(path.join(root, directory, 'tsdown.config.ts'), 'utf8');
      /** vitest alias：单测必须把主包解析到源码，漏改会让主包与私有 Core 变成两份实例。 */
      const vitest = await fs.readFile(path.join(root, directory, 'vitest.config.ts'), 'utf8');

      expect(tsdown).toContain(`neverBundle: ['${mainPackageName}']`);
      expect(tsdown).not.toContain(`neverBundle: ['aaplugin']`);
      expect(vitest).toContain(`find: /^${escapedName}\\/sdk$/`);
      expect(vitest).not.toContain('find: /^aaplugin\\/sdk$/');
      expect(vitest).not.toContain('find: /^aaplugin$/');
      if (rootAliasDirectories.has(directory))
        expect(vitest).toContain(`find: /^${escapedName}$/`);
    }

    /** 集成测试包的 alias 使用字符串前缀而非正则字面量。 */
    const sharedVitest = await fs.readFile(path.join(root, 'packages/test/vitest.config.ts'), 'utf8');
    /** Integration 边界守卫的正则漏改会让越界导入静默通过而不是报错。 */
    const boundaryGuard = await fs.readFile(path.join(root, 'packages/test/test/architecture/integration-boundaries.test.ts'), 'utf8');

    expect(sharedVitest).toContain(`find: '${mainPackageName}/sdk'`);
    expect(sharedVitest).toContain(`find: '${mainPackageName}'`);
    expect(sharedVitest).not.toContain(`find: 'aaplugin/sdk'`);
    expect(sharedVitest).not.toContain(`find: 'aaplugin'`);
    expect(boundaryGuard).toContain(`['"]${escapedName}['"]`);
    expect(boundaryGuard).not.toContain(`['"]aaplugin['"]`);

    /** TypeScript 源码解析必须直接指向新包名，不能回退到可能过期的 dist 声明。 */
    const tsconfig = await fs.readFile(path.join(root, 'tsconfig.base.json'), 'utf8');
    expect(tsconfig).toContain(`"${mainPackageName}": ["./packages/aaplugin/src/index.ts"]`);
    expect(tsconfig).toContain(`"${mainPackageName}/sdk": ["./packages/aaplugin/src/sdk.ts"]`);
    expect(tsconfig).not.toContain(`"aaplugin":`);
    expect(tsconfig).not.toContain(`"aaplugin/sdk":`);

    /** 直接运行 Test/Hooks/MCP workspace 时也必须先构建新名称的主包。 */
    const pretestManifests = await Promise.all([
      'packages/test/package.json',
      'packages/extensions/hooks/package.json',
      'packages/extensions/mcp/package.json',
    ].map(async file => readJson<PackageManifest>(file)));
    for (const manifest of pretestManifests) {
      /** 每个 workspace 独立测试入口中的主包构建 filter。 */
      const pretest = manifest.scripts?.pretest ?? '';
      expect(pretest).toContain(`--filter ${mainPackageName} run build`);
      expect(pretest).not.toMatch(/--filter(?:=|\s+)(?:['"])?aaplugin(?:['"])?(?=\s|$)/u);
    }
  });
});
