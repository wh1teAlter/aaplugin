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
