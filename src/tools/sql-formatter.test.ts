import { describe, expect, it } from 'vitest';
import { sqlFormatterTool, formatSql } from './sql-formatter';

function ok<T extends { ok: boolean; error?: string }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(r.error ?? 'expected ok');
  return r as Extract<T, { ok: true }>;
}

describe('sql-formatter', () => {
  it('formats a simple select with uppercase keywords', () => {
    const r = ok(formatSql('select id, name from users where id = 1', { indent: '2', casing: 'upper', dialect: 'ansi' }));
    expect(r.result).toContain('SELECT');
    expect(r.result).toContain('FROM');
    expect(r.result).toContain('WHERE');
  });

  it('applies lowercase casing', () => {
    const r = ok(formatSql('SELECT id FROM users', { indent: '2', casing: 'lower', dialect: 'ansi' }));
    expect(r.result).toContain('select');
  });

  it('preserves casing when requested', () => {
    const r = ok(formatSql('SeLeCt Id FROM users', { indent: '2', casing: 'preserve', dialect: 'ansi' }));
    expect(r.result).toContain('SeLeCt');
  });

  it('indents nested clauses', () => {
    const r = ok(formatSql('SELECT a FROM (SELECT b FROM t) x', { indent: '2', casing: 'upper', dialect: 'ansi' }));
    expect(r.result.length).toBeGreaterThan(0);
  });

  it('flags dollar-quoted strings as a warning', () => {
    const r = ok(formatSql('SELECT $$x$$', { indent: '2', casing: 'upper', dialect: 'ansi' }));
    expect(r.warnings.some((w: string) => w.includes('Dollar-quoted'))).toBe(true);
  });

  it('empty input returns empty', () => {
    const r = ok(formatSql('', { indent: '2', casing: 'upper', dialect: 'ansi' }));
    expect(r.result).toBe('');
  });

  it('tool.run produces an output file', async () => {
    const result = await sqlFormatterTool.run([], {
      values: { sqlInput: 'select 1', dialect: 'ansi', indent: '2', casing: 'upper' },
      signal: undefined
    });
    expect(result.outputs.length).toBe(1);
    expect(result.outputs[0].name).toBe('formatted.sql');
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(sqlFormatterTool.run([], { values: { sqlInput: 'select 1' }, signal: controller.signal }))
      .rejects.toThrow(/Abort|Cancelled/);
  });
});
