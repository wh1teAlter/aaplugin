import { DiagnosticRegistry } from '../../src/services/diagnostics.js';
import type { DiagnosticInput } from '../../src/contracts/services.js';
import { describe, expect, it } from 'vitest';
import { sanitizeStableText } from '../../src/security/report-safety.js';

describe('stable report text safety', () => {
  it('redacts AAPlugin managed temporary identities without reserving user names', () => {
    const work = sanitizeStableText('failed in .aaplugin-work-session');
    const stage = sanitizeStableText('failed in .dist.aaplugin-stage-session');

    expect(work).toBe('failed in <redacted-temp>');
    expect(stage).toContain('<redacted-temp>');
    expect(stage).not.toContain('session');
    expect(sanitizeStableText('keep .aaplugin-user-data')).toBe('keep .aaplugin-user-data');
  });

  it('keeps credential and absolute-path redaction behavior', () => {
    expect(sanitizeStableText('token=secret at /private/project/file.ts'))
      .toBe('<redacted-credential> at <path>');
  });
});

it('sanitizes field paths and gives identical diagnostic multisets identical bytes', () => {
  const inputs: DiagnosticInput[] = [
    { code: 'SAME', severity: 'warning', message: 'Same.', fieldPath: ['token=private', '/private/build'] },
    { code: 'SAME', severity: 'error', message: 'Same.', fieldPath: ['version'], hint: 'Hint.' },
    { code: 'SAME', severity: 'warning', message: 'Same.', fieldPath: ['name'] },
  ];
  const serializations = [inputs, [...inputs].reverse(), [inputs[1]!, inputs[0]!, inputs[2]!]].map((order) => {
    const diagnostics = new DiagnosticRegistry();
    for (const input of order) diagnostics.report('validate', input);
    return JSON.stringify(diagnostics.diagnostics);
  });
  expect(new Set(serializations).size).toBe(1);
  expect(serializations[0]).not.toContain('/private/build');
  expect(serializations[0]).not.toContain('token=private');
});

it('rejects diagnostic accessors without invoking them', () => {
  let calls = 0;
  const input = { code: 'HIDDEN', severity: 'error', get message() {
    calls += 1;
    return 'hidden';
  } };
  expect(() => new DiagnosticRegistry().report('validate', input as DiagnosticInput)).toThrow();
  expect(calls).toBe(0);
});

it('omits unsafe location identities and preserves safe related locations', () => {
  const diagnostics = new DiagnosticRegistry();
  diagnostics.report('validate', {
    code: 'PRIVATE_LOCATION', severity: 'error', message: 'Invalid resource.',
    location: { path: 'src/token=private-value.md', line: 2 },
  }, { related: [{ path: 'src/secret=private-value.md' }, { path: 'src/commands/probe.md', line: 3 }] });
  expect(diagnostics.diagnostics[0]).not.toHaveProperty('location');
  expect(diagnostics.diagnostics[0]?.related).toEqual([{ path: 'src/commands/probe.md', line: 3 }]);
  expect(JSON.stringify(diagnostics.diagnostics)).not.toContain('private-value');
});
