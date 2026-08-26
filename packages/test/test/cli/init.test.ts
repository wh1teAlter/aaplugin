import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import * as aaplugin from '@aaplugin/kit';
import { initializeProject } from '@aaplugin/kit';

/** 当前测试创建并在 afterEach 中统一删除的临时目录。 */
const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })));
});

describe('init', () => {
  it('creates the minimal strict dual-Platform project without fake Extension source', async () => {
    /** 最小工程脚手架测试使用的父目录。 */
    const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'aaplugin-init-test-'));
    roots.push(cwd);
    /** 非交互初始化返回的脚手架摘要。 */
    const result = await initializeProject({ cwd, directory: 'demo-plugin', yes: true });
    /** 由公开 package manifests 生成、并由脚手架消费的当前生态版本快照。 */
    const versions = JSON.parse(await fs.readFile(
      new URL('../../../aaplugin/src/ecosystem/versions.json', import.meta.url),
      'utf8',
    )) as Record<string, string>;

    expect(result.directory).toBe('demo-plugin');
    expect(result.platforms).toEqual(['claude-code', 'codex']);
    expect(result.extensions).toEqual([]);
    /** 默认配置通过两个独立 Platform package 的显式默认导入构建。 */
    const config = await fs.readFile(path.join(cwd, 'demo-plugin/aaplugin.config.ts'), 'utf8');
    /** 默认工程清单必须精确安装当前公开主包与两个默认 Platform。 */
    const manifest = JSON.parse(await fs.readFile(path.join(cwd, 'demo-plugin/package.json'), 'utf8')) as {
      engines: { node: string };
      devDependencies: Record<string, string>;
    };
    expect(config).toContain(`import { defineConfig } from '@aaplugin/kit';`);
    expect(config).not.toMatch(/from\s+['"]aaplugin['"]/u);
    expect(config).toContain(`import claudeCode from '@aaplugin/platform-claude-code';`);
    expect(config).toContain(`import codex from '@aaplugin/platform-codex';`);
    expect(config).toContain('platforms: [claudeCode(), codex()]');
    expect(await fs.readFile(path.join(cwd, 'demo-plugin/src/skills/demo-plugin/SKILL.md'), 'utf8')).toContain('description:');
    expect(manifest).toMatchObject({
      engines: { node: '^20.19.0 || ^22.13.0 || >=23.5.0' },
      devDependencies: {
        '@aaplugin/kit': `^${versions['@aaplugin/kit']}`,
        '@aaplugin/platform-claude-code': `^${versions['@aaplugin/platform-claude-code']}`,
        '@aaplugin/platform-codex': `^${versions['@aaplugin/platform-codex']}`,
        'typescript': '^6.0.3',
      },
    });
    expect(manifest.devDependencies).not.toHaveProperty('aaplugin');
  });

  it('adds selected Extensions and a built-in Runtime entry without fake handlers or servers', async () => {
    /** 可选 Extension 脚手架测试使用的父目录。 */
    const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'aaplugin-init-test-'));
    roots.push(cwd);
    /** 同时启用两个官方 Extension 和 Core Runtime 模板的初始化结果。 */
    const result = await initializeProject({
      cwd,
      directory: 'extension-plugin',
      yes: true,
      hooks: true,
      mcp: true,
      nodeRuntime: true,
    });
    /** 已生成工程的绝对路径。 */
    const project = path.join(cwd, 'extension-plugin');

    expect(await fs.readFile(path.join(project, 'aaplugin.config.ts'), 'utf8')).toContain('extensions: [hooks(), mcp()]');
    expect(await fs.readdir(path.join(project, 'src/hooks'))).toEqual([]);
    expect(await fs.readdir(path.join(project, 'src/mcp'))).toEqual([]);
    await expect(fs.access(path.join(project, 'src/runtime/runtime.ts'))).rejects.toThrow();
    expect(await fs.readFile(path.join(project, 'src/runtime/main.ts'), 'utf8')).toContain('AAPlugin Node runtime is ready.');
    expect(result.extensions).toEqual([
      '@aaplugin/extension-hooks',
      '@aaplugin/extension-mcp',
    ]);
    expect(JSON.parse(await fs.readFile(path.join(project, 'package.json'), 'utf8')).devDependencies)
      .not.toHaveProperty('@aaplugin/extension-node-runtime');
  });

  it('writes any explicit subset of the six official Platform factories', async () => {
    /** 六 Platform 脚手架测试使用的父目录。 */
    const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'aaplugin-init-test-'));
    roots.push(cwd);
    /** 显式选择所有内置 Platform 的初始化结果。 */
    const result = await initializeProject({
      cwd,
      directory: 'all-platforms',
      yes: true,
      platforms: ['claude-code', 'codex', 'cursor', 'antigravity', 'opencode', 'pi'],
    });
    /** 需要能被 TypeScript 配置加载器执行的配置源码。 */
    const config = await fs.readFile(path.join(cwd, 'all-platforms/aaplugin.config.ts'), 'utf8');

    expect(result.platforms).toEqual(['claude-code', 'codex', 'cursor', 'antigravity', 'opencode', 'pi']);
    expect(config).toContain('claudeCode(), codex(), cursor(), antigravity(), openCode(), pi()');
    expect(config).toContain(`import pi from '@aaplugin/platform-pi';`);
  });

  it('refuses a non-empty destination', async () => {
    /** 非空目标拒绝测试使用的父目录。 */
    const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'aaplugin-init-test-'));
    roots.push(cwd);
    await fs.mkdir(path.join(cwd, 'existing'));
    await fs.writeFile(path.join(cwd, 'existing/user.txt'), 'keep');

    await expect(initializeProject({ cwd, directory: 'existing', yes: true })).rejects.toThrow('not empty');
    expect(await fs.readFile(path.join(cwd, 'existing/user.txt'), 'utf8')).toBe('keep');
  });

  it('keeps the specialized init error outside the public facade', () => {
    expect('InitError' in aaplugin).toBe(false);
  });
});
