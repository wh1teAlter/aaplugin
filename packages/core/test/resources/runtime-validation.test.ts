import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { GeneratedAssetRef, DiagnosticInput } from '../../src/contracts/services.js';
import type { PackageCandidate } from '../../src/contracts/packages.js';
import type { PlatformIntegrationDescription } from '../../src/contracts/integrations.js';
import { validateNodeRuntimeCandidate } from '../../src/resources/runtime/validation.js';
import { validateNodeRuntimeSkillReferences } from '../../src/api/runtime-validation.js';

/** 此验证边界只比较上游已经签发的 ref identity，不负责再次签发 Asset。 */
const main = { kind: 'generated-asset', id: 'main' } as GeneratedAssetRef;
const license = { kind: 'generated-asset', id: 'license' } as GeneratedAssetRef;
const platform: PlatformIntegrationDescription = {
  kind: 'platform', id: 'custom-target', apiVersion: '1',
  capabilities: { nodeRuntime: { target: 'node20', format: 'esm', root: 'plugin', directory: 'tools/node' } },
};
const runtime = { entries: [{ id: 'cli', kind: 'executable' as const, main, licenses: license }] };
const roots: string[] = [];

/** 建立候选文件及其已经签发的元数据基准。 */
async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aaplugin-runtime-candidate-'));
  roots.push(root);
  await fs.mkdir(path.join(root, 'tools/node/cli'), { recursive: true });
  await fs.writeFile(path.join(root, 'tools/node/cli/main.mjs'), 'export {};\n');
  await fs.chmod(path.join(root, 'tools/node/cli/main.mjs'), 0o755);
  await fs.writeFile(path.join(root, 'tools/node/cli/THIRD_PARTY_LICENSES.txt'), 'MIT\n');
  await fs.chmod(path.join(root, 'tools/node/cli/THIRD_PARTY_LICENSES.txt'), 0o644);
  const candidate: PackageCandidate = {
    root,
    unit: {
      platform: platform.id, id: 'workspace', type: 'workspace', role: 'primary',
      assets: [
        { path: 'tools/node/cli/main.mjs', asset: main, owner: 'framework:node-runtime' },
        { path: 'tools/node/cli/THIRD_PARTY_LICENSES.txt', asset: license, owner: 'framework:node-runtime' },
      ],
      compatibility: [], metadata: [],
    },
  };
  const diagnostics: DiagnosticInput[] = [];
  return { root, candidate, diagnostics, report: (input: DiagnosticInput) => diagnostics.push(input) };
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })));
});

describe('Runtime candidate validation', () => {
  it('requires the original compiled references, owner and executable mode', async () => {
    const current = await fixture();
    await validateNodeRuntimeCandidate(current.candidate, platform, runtime, current);
    expect(current.diagnostics).toEqual([]);
    await fs.chmod(path.join(current.root, 'tools/node/cli/main.mjs'), 0o644);
    await validateNodeRuntimeCandidate(current.candidate, platform, runtime, current);
    expect(current.diagnostics.map(entry => entry.code)).toEqual(['RUNTIME_PACKAGE_ENTRY_INVALID']);
    expect(JSON.stringify(current.diagnostics)).not.toContain(current.root);
  });

  it('rejects missing licenses, altered ownership and lookalike references', async () => {
    const current = await fixture();
    const assets = current.candidate.unit.assets;
    for (const replacement of [
      assets.slice(0, 1),
      assets.map(asset => ({ ...asset, owner: 'platform:custom-target' })),
      assets.map(asset => ({ ...asset, asset: { ...asset.asset } })),
    ]) {
      current.diagnostics.length = 0;
      await validateNodeRuntimeCandidate({ ...current.candidate, unit: { ...current.candidate.unit, assets: replacement } }, platform, runtime, current);
      expect(current.diagnostics.length).toBeGreaterThan(0);
      expect(current.diagnostics.every(entry => entry.code === 'RUNTIME_PACKAGE_ENTRY_INVALID')).toBe(true);
    }
  });

  it('scopes nested Marketplace checks and respects Platform discovery recursion', async () => {
    const current = await fixture();
    const paths = ['plugins/one/skills/main/SKILL.md', 'plugins/one/skills/main/examples/hidden/SKILL.md', 'plugins/one/runtime/cli/main.mjs', 'plugins/two/runtime/other/main.mjs'];
    const candidate = {
      ...current.candidate,
      unit: { ...current.candidate.unit, assets: paths.map(file => ({ path: file, owner: file.endsWith('/main.mjs') ? 'framework:node-runtime' : 'platform:custom-target', asset: main })) },
    };
    const context = { candidate, command: 'validate' as const, mode: 'production' as const, diagnostics: current };
    validateNodeRuntimeSkillReferences(context, { packageRoot: 'plugins/one', skillsDirectory: 'skills' });
    expect(current.diagnostics).toEqual([]);
    validateNodeRuntimeSkillReferences(context, { packageRoot: 'plugins/one', skillsDirectory: 'skills', recursive: true });
    expect(current.diagnostics).toHaveLength(1);
    expect(current.diagnostics[0]).toMatchObject({ code: 'RUNTIME_SKILL_REFERENCE_INVALID', location: { path: paths[1] } });
  });
});
