import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineExtension, definePlatform } from '../../src/api/definitions.js';
import type { ContributionContext, Extension, IntegrationCloseContext } from '../../src/contracts/index.js';
import { runKernelProject } from '../../src/project/project.js';
import { invokeIntegration } from '../../src/services/managed-work.js';

const roots: string[] = [];

/** 公开 Project API 通过真实配置模块读取同进程品牌化集成。 */
async function fixture(extensions: readonly Extension[] = [], close?: (context: IntegrationCloseContext) => Promise<void>): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aaplugin-regression-'));
  roots.push(root);
  const platform = definePlatform({
    id: 'target', apiVersion: '1', deliveryType: 'plugin',
    createSession: () => ({
      async createPackage({ assets }) {
        const asset = await assets.fromBytes({ bytes: 'new', origin: { operation: 'fixture' } });
        return { documents: [], assets: [{ path: 'version.txt', asset }], compatibility: [], metadata: ['name', 'version', 'description'].map(field => ({
          field, disposition: 'emitted' as const, output: 'fixture', reason: 'Fixture metadata.',
        })) };
      },
      finalizePackage: () => ({ id: 'plugin', type: 'plugin' as const }),
      validatePackage: () => undefined,
      ...(close === undefined ? {} : { close }),
    }),
  });
  Reflect.set(globalThis, Symbol.for(root), { platform, extensions });
  await fs.writeFile(path.join(root, 'aaplugin.config.ts'), [
    'const { platform, extensions } = globalThis[Symbol.for(' + JSON.stringify(root) + ')];',
    'export default { name: "regression", version: "1.0.0", description: "Regression.", platforms: [platform], extensions, public: false };',
  ].join(String.fromCharCode(10)));
  await fs.mkdir(path.join(root, 'dist/target/plugin'), { recursive: true });
  await fs.writeFile(path.join(root, 'dist/target/plugin/version.txt'), 'old');
  return root;
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) {
    Reflect.deleteProperty(globalThis, Symbol.for(root));
    await fs.rm(root, { recursive: true, force: true });
  }
});

describe('architecture regressions through Project API', () => {
  it.each([
    { body: 'sk-review-private-example: true', code: 'FRONTMATTER_FIELD_UNKNOWN', fieldPath: [] },
    { body: 'requires: { sk-review-private-example: [] }', code: 'COMPONENT_REQUIRES_KIND', fieldPath: ['requires'] },
    { body: 'platforms: { sk-review-private-example: {} }', code: 'COMPONENT_PLATFORM_NOT_CONFIGURED', fieldPath: ['platforms'] },
    { body: 'platforms: { target: { sk-review-private-example: .inf } }', code: 'COMPONENT_PLATFORM_JSON_INVALID', fieldPath: ['platforms', 'target'] },
  ])('does not serialize unknown author keys for $code', async ({ body, code, fieldPath }) => {
    const root = await fixture();
    await fs.mkdir(path.join(root, 'src/commands'), { recursive: true });
    await fs.writeFile(path.join(root, 'src/commands/probe.md'), [
      '---', 'description: Probe.', body, '---', 'Probe.',
    ].join(String.fromCharCode(10)));
    const report = await runKernelProject({ cwd: root }, 'test');
    expect(report.success).toBe(false);
    expect(report.diagnostics).toContainEqual(expect.objectContaining({ code, fieldPath }));
    expect(JSON.stringify(report)).not.toContain('sk-review-private-example');
  });

  it('keeps the new publication when committed-marker draft cleanup fails', async () => {
    const root = await fixture();
    const remove = fs.rm.bind(fs);
    vi.spyOn(fs, 'rm').mockImplementation(async (file, options) => {
      if (String(file).endsWith('-committed.json.writing')
        && await fs.access(String(file).slice(0, -'.writing'.length)).then(() => true, () => false)) {
        throw new Error('draft cleanup fault');
      }
      return remove(file, options);
    });
    const report = await runKernelProject({ cwd: root }, 'test');
    vi.restoreAllMocks();
    expect(report).toMatchObject({ success: true, publication: 'published' });
    expect(report.diagnostics).toContainEqual(expect.objectContaining({ code: 'OUTPUT_CLEANUP_FAILED', severity: 'warning' }));
    expect(await fs.readFile(path.join(root, 'dist/target/plugin/version.txt'), 'utf8')).toBe('new');
    expect((await runKernelProject({ cwd: root }, 'test')).publication).toBe('published');
    expect((await fs.readdir(root)).some(file => file.endsWith('.writing'))).toBe(false);
  });

  it('projects unsafe diagnostic field keys to their safe parent in the full report', async () => {
    const extension = defineExtension({
      id: 'diagnostic-fixture', apiVersion: '1', resourceRoots: [],
      createSession: () => ({
        discover(context) {
          context.diagnostics.report({
            code: 'UNKNOWN_FIELD', severity: 'error', message: 'Unsupported field.',
            fieldPath: ['options', 'token=private-secret', '/private/build'],
          });
          return {};
        },
        validate: (_context, state) => ({ state, subjects: [] }),
        build: (_context, state) => ({ state }),
        contributors: [],
      }),
    });
    const root = await fixture([extension]);
    const report = await runKernelProject({ cwd: root }, 'test');
    expect(report.success).toBe(false);
    expect(report.diagnostics).toContainEqual(expect.objectContaining({ code: 'UNKNOWN_FIELD', fieldPath: ['options'] }));
    expect(JSON.stringify(report)).not.toContain('private-secret');
    expect(JSON.stringify(report)).not.toContain('/private/build');
  });

  it('joins a failed Contributor with its blocked sibling before reverse close and report', async () => {
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const events: string[] = [];
    let leaked: ContributionContext | undefined;
    const extension = (id: string) => defineExtension({
      id, apiVersion: '1', resourceRoots: [],
      createSession: () => ({
        discover: () => ({}),
        validate: (_context, state) => ({ state, subjects: [{ subject: 'fixture:' + id, capabilities: ['delivery'] }] }),
        build: (context, state) => {
          expect(context).not.toHaveProperty('execution');
          return { state };
        },
        contributors: [{
          platform: 'target', platformApiVersion: '1',
          async contribute(context) {
            if (id === 'fast') throw new Error('private failure');
            leaked = context;
            entered();
            await gate;
            await context.assets.fromBytes({ bytes: 'sibling', origin: { operation: 'sibling' } });
            events.push('sibling-finished');
            return { compatibility: [] };
          },
        }],
        close: () => { events.push('close:' + id); },
      }),
    });
    const root = await fixture([extension('fast'), extension('slow')]);
    let finished = false;
    const running = runKernelProject({ cwd: root }, 'test').then((report) => {
      finished = true;
      return report;
    });
    await started;
    await new Promise(resolve => setImmediate(resolve));
    try {
      expect(finished).toBe(false);
      expect(events).toEqual([]);
    } finally {
      release();
    }
    const report = await running;
    expect(report).toMatchObject({ success: false, publication: 'not-published' });
    expect(events).toEqual(['sibling-finished', 'close:slow', 'close:fast']);
    expect(await fs.readFile(path.join(root, 'dist/target/plugin/version.txt'), 'utf8')).toBe('old');
    await expect(leaked!.assets.fromBytes({ bytes: 'late', origin: { operation: 'late' } })).rejects.toThrow('no longer active');
    expect(() => leaked!.diagnostics.report({ code: 'LATE', severity: 'error', message: 'Late.' })).toThrow('no longer active');
  });

  it('completes close against the old output before publication', async () => {
    const contexts: IntegrationCloseContext[] = [];
    const root = await fixture([], async (context) => {
      contexts.push(context);
      expect(await fs.readFile(path.join(root, 'dist/target/plugin/version.txt'), 'utf8')).toBe('old');
    });
    const report = await runKernelProject({ cwd: root }, 'test');
    expect(report).toMatchObject({ success: true, publication: 'published', schemaVersion: 1 });
    expect(contexts).toEqual([{ reason: 'completed' }]);
    expect(Object.isFrozen(contexts[0])).toBe(true);
    expect(await fs.readFile(path.join(root, 'dist/target/plugin/version.txt'), 'utf8')).toBe('new');
  });

  it('preserves publication when work directory housekeeping fails', async () => {
    const root = await fixture();
    const remove = fs.rm.bind(fs);
    const failedRoots: string[] = [];
    vi.spyOn(fs, 'rm').mockImplementation(async (file, options) => {
      if (path.basename(String(file)).startsWith('.aaplugin-work-')) {
        failedRoots.push(String(file));
        throw new Error('EACCES /private/build token=secret');
      }
      return remove(file, options);
    });
    try {
      const report = await runKernelProject({ cwd: root }, 'test');
      expect(report).toMatchObject({ success: true, publication: 'published' });
      expect(report.diagnostics).toContainEqual(expect.objectContaining({ code: 'WORK_CLEANUP_FAILED', severity: 'warning' }));
      expect(JSON.stringify(report)).not.toContain('EACCES');
      expect(JSON.stringify(report)).not.toContain('/private/build');
      expect(await fs.readFile(path.join(root, 'dist/target/plugin/version.txt'), 'utf8')).toBe('new');
    } finally {
      vi.restoreAllMocks();
      for (const file of failedRoots) await remove(file, { recursive: true, force: true });
    }
  });

  it('reports rollback failure as recovery-required and recovers on the next run', async () => {
    const root = await fixture();
    const rename = fs.rename.bind(fs);
    const link = fs.link.bind(fs);
    vi.spyOn(fs, 'link').mockImplementation(async (from, to) => {
      if (String(to).endsWith('.aaplugin-committed.json')) throw new Error('marker fault');
      return link(from, to);
    });
    vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
      if (String(from).endsWith('.aaplugin-backup')) throw new Error('rollback fault');
      return rename(from, to);
    });
    const report = await runKernelProject({ cwd: root }, 'test');
    vi.restoreAllMocks();
    expect(report).toMatchObject({ success: false, publication: 'recovery-required' });
    expect((await runKernelProject({ cwd: root }, 'test')).publication).toBe('published');
    expect(await fs.readFile(path.join(root, 'dist/target/plugin/version.txt'), 'utf8')).toBe('new');
  });
});

it('drains SDK operations started without awaiting and rejects expired services', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let completed = false;
  let leaked!: { assets: { write(): Promise<void> } };
  const operation = invokeIntegration({ assets: { write: () => gate } }, (context) => {
    leaked = context;
    void context.assets.write();
  }).then(() => { completed = true; });
  await new Promise(resolve => setImmediate(resolve));
  expect(completed).toBe(false);
  await expect(leaked.assets.write()).rejects.toThrow('no longer active');
  release();
  await operation;
  expect(completed).toBe(true);
});

it('revokes synchronous callback authorization before its queued microtasks run', async () => {
  const report = vi.fn();
  const write = vi.fn(async () => undefined);
  let checked!: Promise<void>;
  await invokeIntegration({ diagnostics: { report }, assets: { write } }, (context) => {
    checked = Promise.resolve().then(async () => {
      expect(() => context.diagnostics.report()).toThrow('no longer active');
      await expect(context.assets.write()).rejects.toThrow('no longer active');
    });
  });
  await checked;
  expect(report).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});
