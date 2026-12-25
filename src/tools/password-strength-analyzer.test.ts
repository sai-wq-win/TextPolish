import { describe, expect, it } from 'vitest';
import { passwordStrengthAnalyzerTool, analyzePassword, type StrengthLabel } from './password-strength-analyzer';

const run = (password: string, overrides: Record<string, string | boolean> = {}) =>
  passwordStrengthAnalyzerTool.run([], {
    values: { password, ...overrides },
    signal: undefined
  });

describe('password-strength-analyzer (logic)', () => {
  it('empty password is weak with zero entropy', () => {
    const res = analyzePassword('', {});
    expect(res.score).toBe(0);
    expect(res.label).toBe('weak');
    expect(res.entropy).toBe(0);
    expect(res.length).toBe(0);
  });

  it('short lowercase-only password is weak', () => {
    const res = analyzePassword('abc', {});
    expect(res.score).toBeLessThan(40);
    expect(res.label).toBe('weak');
    expect(res.classes).toBe(1);
  });

  it('long mixed-class password is strong or very strong', () => {
    const res = analyzePassword('Tr0ub4dor&3', {});
    expect(res.score).toBeGreaterThanOrEqual(40);
    expect(['strong', 'very strong']).toContain(res.label as StrengthLabel);
    expect(res.classes).toBe(4);
  });

  it('detects common passwords', () => {
    const res = analyzePassword('password', { disallowCommon: 'true' });
    expect(res.issues.some(i => i.includes('common password lists'))).toBe(true);
  });

  it('detects sequences', () => {
    const res = analyzePassword('abc123XYZ', {});
    expect(res.issues.some(i => i.includes('sequence'))).toBe(true);
  });

  it('detects repeated characters', () => {
    const res = analyzePassword('aaabbb', {});
    expect(res.issues.some(i => i.includes('repeated'))).toBe(true);
  });

  it('reports unmet requirements as issues', () => {
    const res = analyzePassword('lowercase', {
      requireUpper: 'true',
      requireDigit: 'true',
      requireSymbol: 'true'
    });
    expect(res.issues.some(i => i.includes('uppercase'))).toBe(true);
    expect(res.issues.some(i => i.includes('digits'))).toBe(true);
    expect(res.issues.some(i => i.includes('symbols'))).toBe(true);
  });

  it('enforces minimum length', () => {
    const res = analyzePassword('short', { minLength: '20' });
    expect(res.issues.some(i => i.includes('minimum length'))).toBe(true);
  });

  it('computes higher entropy for more character classes', () => {
    const lowerOnly = analyzePassword('aaaa', {});
    const mixed = analyzePassword('Aa1!', {});
    expect(mixed.entropy).toBeGreaterThan(lowerOnly.entropy);
  });

  it('provides non-empty feedback for non-empty passwords', () => {
    const res = analyzePassword('Abc123!@#', {});
    expect(res.feedback.length).toBeGreaterThan(0);
  });
});

describe('password-strength-analyzer (tool contract)', () => {
  it('handles empty password via run()', async () => {
    const result = await run('');
    expect(result.summary).toBe('Password Strength Analyzer');
    expect(result.outputs.length).toBe(0);
  });

  it('masks the password in preview text', async () => {
    const result = await run('Secret123!');
    expect(result.previewText).not.toContain('Secret123!');
    expect(result.previewText).toContain('•');
  });

  it('never includes the raw password in copyable items or summary', async () => {
    const result = await run('Secret123!');
    for (const item of result.copyableItems ?? []) {
      expect(item).not.toContain('Secret123!');
    }
    expect(result.summary).not.toContain('Secret123!');
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      passwordStrengthAnalyzerTool.run([], { values: { password: 'x' }, signal: controller.signal })
    ).rejects.toThrow(/Abort|Cancelled/);
  });
});
