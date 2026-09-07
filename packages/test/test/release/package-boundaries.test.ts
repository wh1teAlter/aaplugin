import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

/** 包边界测试读取构建产物和清单时使用的仓库根目录。 */
const root = fileURLToPath(new URL('../../../..', import.meta.url));

/** 六个独立 Platform package 目录及其公开工厂名。 */
const platformEntries = [
  ['claude-code', 'claudeCode'],
  ['codex', 'codex'],
  ['cursor', 'cursor'],
  ['antigravity', 'antigravity'],
  ['opencode', 'openCode'],
  ['pi', 'pi'],
] as const;

/** 九个正式公开包的清单路径。 */
const publicManifests = [
  'packages/aaplugin/package.json',
  ...platformEntries.map(([id]) => `packages/platforms/${id}/package.json`),
  'packages/extensions/hooks/package.json',
  'packages/extensions/mcp/package.json',
] as const;

/** 递归检查时不属于源码或 Workspace 拓扑的依赖与可重建输出目录。 */
const ignoredGeneratedDirectories = new Set(['.vitepress', 'api', 'dist', 'node_modules']);

/**
 * 递归读取目录中满足后缀要求的全部文件。
 *
 * @param directory 待遍历目录。
 * @param suffixes 需要保留的文件后缀。
 * @returns 按路径排序的绝对文件列表。
 */
async function filesWithSuffixes(directory: string, suffixes: readonly string[]): Promise<string[]> {
  /** 当前层按文件名排序后的目录项。 */
  const entries = await fs.readdir(directory, { withFileTypes: true });
  /** 当前目录和所有子目录累计的匹配文件。 */
  const files: string[] = [];
  /** entry 表示当前排序后的目录项，用于递归收集目标后缀。 */
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name, 'en'))) {
    if (entry.isDirectory() && ignoredGeneratedDirectories.has(entry.name))
      continue;
    /** 当前目录项的绝对路径。 */
    const candidate = path.join(directory, entry.name);
    if (entry.isDirectory())
      files.push(...await filesWithSuffixes(candidate, suffixes));
    else if (suffixes.some(suffix => entry.name.endsWith(suffix)))
      files.push(candidate);
  }
  return files;
}

/**
 * 读取并拼接一组文本构建产物，便于执行跨 Chunk 边界扫描。
 *
 * @param files 需要读取的绝对文件路径。
 * @returns 包含相对路径标记的完整文本。
 */
async function joinedSources(files: readonly string[]): Promise<string> {
  /** 各文件路径和源码组成的确定性片段。 */
  const sources = await Promise.all(files.map(async (file) => {
    /** 当前产物的 UTF-8 源码。 */
    const source = await fs.readFile(file, 'utf8');
    return `\n${path.relative(root, file)}\n${source}`;
  }));
  return sources.join('');
}

describe('published package boundaries', () => {
  it('bundles every private workspace runtime out of the main package', async () => {
    /** 主包所有 ESM 和声明构建产物。 */
    const files = await filesWithSuffixes(path.join(root, 'packages/aaplugin/dist'), ['.mjs', '.d.mts']);
    /** 用于检测私有工作区引用泄漏的完整产物文本。 */
    const source = await joinedSources(files);
    /** 仅运行时产物用于检查 Rolldown 是否被静态链接；声明文件可以合法导入其公开类型。 */
    const runtimeFiles = await filesWithSuffixes(path.join(root, 'packages/aaplugin/dist'), ['.mjs']);
    /** 主包所有 ESM 运行时产物。 */
    const runtimeSource = await joinedSources(runtimeFiles);

    expect(source).not.toMatch(/from\s+["']@aaplugin\/core(?:\/[^"']+)?["']/);
    expect(source).not.toMatch(/import\s*\(\s*["']@aaplugin\/core(?:\/[^"']+)?["']/);
    expect(source).not.toMatch(/^\s*(?:import|export)\s.*from\s+["']@aaplugin\/(?:platform-(?:claude-code|codex|cursor|antigravity|opencode|pi)|extension-(?:hooks|mcp|node-runtime))["']/m);
    expect(source).not.toMatch(/^\s*import\s*\(\s*["']@aaplugin\/(?:platform-(?:claude-code|codex|cursor|antigravity|opencode|pi)|extension-(?:hooks|mcp|node-runtime))["']/m);
    expect(source).not.toMatch(/type\s+(?:TargetContribution|TargetId)\b/);
    expect(source).not.toMatch(/type\s+Module(?:Build|Discover|Generate|Validate)Context\b/);
    expect(runtimeSource).not.toMatch(/^\s*import\s.*from\s+["'](?:rolldown|rolldown\/parseAst)["']/m);
    expect(runtimeSource).toContain('import("rolldown")');
  });

  it('keeps the published MCP entry declarative with no compiler or execution dependency', async () => {
    /** HTTP-only 入口不能重新引入 MCP 编译或运行服务。 */
    const index = await fs.readFile(path.join(root, 'packages/extensions/mcp/dist/index.mjs'), 'utf8');
    expect(index).not.toContain('context.compiler.compile');
    expect(index).not.toContain('runNode');
    expect(index).not.toMatch(/^\s*import\s.*from\s+["'](?:rolldown|@rolldown\/)/m);
    await expect(fs.access(path.join(root, 'packages/extensions/mcp/dist/bundler.mjs'))).rejects.toThrow();
  });

  it('keeps the AAPlugin executable identity in packed public artifacts', async () => {
    /** 主包打包清单必须只暴露新的 CLI binary。 */
    const manifest = JSON.parse(await fs.readFile(path.join(root, 'packages/aaplugin/package.json'), 'utf8')) as {
      bin: Record<string, string>;
    };
    expect(manifest.bin).toEqual({ aaplugin: './dist/cli.mjs' });
    /** 主包运行时 bundle 是默认配置和 BuildReport 的实际消费边界。 */
    const mainRuntime = await joinedSources(await filesWithSuffixes(path.join(root, 'packages/aaplugin/dist'), ['.mjs']));
    expect(mainRuntime).toContain('aaplugin.config.ts');
    expect(mainRuntime).toMatch(/schemaVersion:\s*1/u);
    expect(mainRuntime).toMatch(/name:\s*["']aaplugin["']/u);
    /** Hooks tarball 只能包含新的虚拟模块和 runtime basename。 */
    const hooksRuntime = await joinedSources(await filesWithSuffixes(path.join(root, 'packages/extensions/hooks/dist'), ['.mjs']));
    expect(hooksRuntime).toContain('aaplugin:hook-wire');
    expect(hooksRuntime).toContain('aaplugin-hooks');
  });

  it('keeps each independent Platform package limited to its public factory contract', async () => {
    /** id 与 factory 表示当前检查的 Platform package 及其具名工厂导出。 */
    for (const [id, factory] of platformEntries) {
      /** 从独立 package 真实构建文件加载的运行时命名空间。 */
      const module = await import(pathToFileURL(path.join(root, `packages/platforms/${id}/dist/index.mjs`)).href);
      expect(Object.keys(module).sort()).toEqual(['PLATFORM_API_VERSION', 'PLATFORM_ID', 'default', factory].sort());
      expect(module.default).toBe(module[factory]);
      /** 当前独立 package 生成的声明入口。 */
      const declaration = await fs.readFile(path.join(root, `packages/platforms/${id}/dist/index.d.mts`), 'utf8');
      expect(declaration).toContain('from "@aaplugin/kit/sdk"');
      expect(declaration).not.toContain('@aaplugin/core');
      expect(declaration).not.toMatch(/\b(?:Compiler|Serializer|Validator|Registry|executeLifecycle|buildProject)\b/);
    }
  });

  it('externalizes the public main package from all Platform and Extension packages', async () => {
    /** integration 表示当前检查的正式生态包目录。 */
    const integrations = [
      ...platformEntries.map(([id]) => `platforms/${id}`),
      'extensions/hooks',
      'extensions/mcp',
    ];
    for (const integration of integrations) {
      /** 当前生态包的 ESM 与声明入口源码。 */
      const files = [
        path.join(root, `packages/${integration}/dist/index.mjs`),
        path.join(root, `packages/${integration}/dist/index.d.mts`),
      ];
      /** 两个入口共同构成的包边界文本。 */
      const source = await joinedSources(files);
      expect(source).toContain('from "@aaplugin/kit/sdk"');
      expect(source).not.toContain('@aaplugin/core');
    }
  });

  it('publishes only the nine independent packages and a Node 20 ESM CLI', async () => {
    /** Workspace 中所有 package.json 路径。 */
    const manifests = await filesWithSuffixes(path.join(root, 'packages'), ['package.json']);
    /** 未声明 private 的实际公开包名称。 */
    const publicNames: string[] = [];
    /** manifestPath 表示当前解析公开性字段的 Workspace 清单。 */
    for (const manifestPath of manifests) {
      /** 当前 Workspace 包清单。 */
      const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8')) as { name: string; private?: boolean };
      if (manifest.private !== true)
        publicNames.push(manifest.name);
    }
    expect(publicNames.sort()).toEqual([
      '@aaplugin/kit',
      ...platformEntries.map(([id]) => `@aaplugin/platform-${id}`),
      '@aaplugin/extension-hooks',
      '@aaplugin/extension-mcp',
    ].sort());
    expect(publicManifests).toHaveLength(9);

    /** 主包不得再声明或生成官方 Platform subpath。 */
    const mainManifest = JSON.parse(await fs.readFile(path.join(root, 'packages/aaplugin/package.json'), 'utf8')) as {
      bin: Record<string, string>;
      exports: Record<string, unknown>;
    };
    expect(mainManifest.bin).toEqual({ aaplugin: './dist/cli.mjs' });
    expect(Object.keys(mainManifest.exports)).toEqual(['.', './sdk']);
    await expect(fs.access(path.join(root, 'packages/aaplugin/dist/platforms'))).rejects.toThrow();

    /** 主包生成并由 package.json bin 指向的 CLI 文件。 */
    const cliPath = path.join(root, 'packages/aaplugin/dist/cli.mjs');
    /** CLI shebang 与 ESM 源码。 */
    const cli = await fs.readFile(cliPath, 'utf8');
    /** CLI 文件系统权限。 */
    const stat = await fs.stat(cliPath);
    expect(cli.startsWith('#!/usr/bin/env node\n')).toBe(true);
    expect(stat.mode & 0o111).not.toBe(0);
    expect(cli).not.toMatch(/\brequire\s*\(/);
  });
});
