import { describe, expect, it } from 'vitest';
import {
  nodeRuntimeArtifactPath,
  nodeRuntimeLicensesArtifactPath,
} from '../../src/resources/runtime/paths.js';

describe('Node Runtime paths', () => {
  it('returns fixed predictable Package paths for valid entry IDs', () => {
    expect(nodeRuntimeArtifactPath('llmdoc')).toBe('runtime/llmdoc/main.mjs');
    expect(nodeRuntimeLicensesArtifactPath('local-tools')).toBe('runtime/local-tools/THIRD_PARTY_LICENSES.txt');
  });

  it('rejects values that are not canonical Runtime entry IDs', () => {
    for (const id of ['', 'Invalid', '../escape', 'nested/entry', 'cafe\u0301']) {
      expect(() => nodeRuntimeArtifactPath(id)).toThrow('lowercase kebab-case');
      expect(() => nodeRuntimeLicensesArtifactPath(id)).toThrow('lowercase kebab-case');
    }
  });

  it('resolves entries and their licenses in a declared delivery directory', () => {
    expect(nodeRuntimeArtifactPath('cli', '.opencode/runtime')).toBe('.opencode/runtime/cli/main.mjs');
    expect(nodeRuntimeLicensesArtifactPath('cli', '.opencode/runtime')).toBe('.opencode/runtime/cli/THIRD_PARTY_LICENSES.txt');
    expect(nodeRuntimeArtifactPath('cli', 'tools/node')).toBe('tools/node/cli/main.mjs');
  });

  it('rejects ambiguous or escaped delivery directories', () => {
    for (const directory of ['', '.', '..', '../runtime', 'runtime/../other', '/runtime', 'C:/runtime', 'runtime\\entry', 'runtime//entry', 'runtime/', 'runtime/./entry', 'runtime\0entry']) {
      expect(() => nodeRuntimeArtifactPath('cli', directory)).toThrow();
      expect(() => nodeRuntimeLicensesArtifactPath('cli', directory)).toThrow();
    }
  });
});
