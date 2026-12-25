import { describe, expect, it } from 'vitest';
import { csvProfilerTool, profileCsv } from './csv-profiler';

describe('csv-profiler', () => {
  it('profiles a simple CSV with header', () => {
    const r = profileCsv('name,age,city\nAda,36,London\nBob,42,Paris', { delimiter: ',', hasHeader: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows).toBe(2);
    expect(r.columns).toBe(3);
    expect(r.stats[0].name).toBe('name');
    expect(r.stats[0].type).toBe('string');
    expect(r.stats[1].type).toBe('integer');
    expect(r.missingCells).toBe(0);
    expect(r.duplicateRows).toBe(0);
  });

  it('detects missing cells', () => {
    const r = profileCsv('name,age\nAda,\n,42', { delimiter: ',', hasHeader: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.missingCells).toBe(2);
  });

  it('detects duplicate rows', () => {
    const r = profileCsv('a,b\n1,2\n1,2\n3,4', { delimiter: ',', hasHeader: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.duplicateRows).toBe(1);
  });

  it('infers number column type', () => {
    const r = profileCsv('x,y\n1.5,2\n3.0,4', { delimiter: ',', hasHeader: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.stats[0].type).toBe('number');
    expect(r.stats[0].min).toBe('1.5');
    expect(r.stats[0].max).toBe('3.0');
  });

  it('treats first row as data when no header', () => {
    const r = profileCsv('Ada,36\nBob,42', { delimiter: ',', hasHeader: false });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows).toBe(2);
    expect(r.columns).toBe(2);
    expect(r.stats[0].name).toBe('');
  });

  it('empty input returns empty', () => {
    const r = profileCsv('', { delimiter: ',', hasHeader: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows).toBe(0);
    expect(r.columns).toBe(0);
  });

  it('tool.run produces an output file', async () => {
    const result = await csvProfilerTool.run([], {
      values: { csvInput: 'a,b\n1,2', delimiter: ',', hasHeader: 'true' },
      signal: undefined
    });
    expect(result.outputs.length).toBe(1);
    expect(result.outputs[0].name).toBe('csv-profile.txt');
    expect(result.previewText).toContain('Rows: 1');
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(csvProfilerTool.run([], { values: { csvInput: 'a,b' }, signal: controller.signal }))
      .rejects.toThrow(/Abort|Cancelled/);
  });
});
