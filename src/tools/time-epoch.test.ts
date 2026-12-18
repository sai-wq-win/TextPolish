import { describe, expect, it } from 'vitest';
import { convertDateToEpoch, convertEpochToDate, timeEpochTool } from './time-epoch';

const runOpts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('timeEpochTool', () => {
  it('converts Unix seconds, milliseconds, zero, negative, pre-1970, and fractional seconds', () => {
    const zero = convertEpochToDate('0', 'seconds');
    expect(zero.iso).toBe('1970-01-01T00:00:00.000Z');
    expect(zero.ms).toBe(0);
    expect(zero.seconds).toBe(0);

    const pre1970 = convertEpochToDate('-86400', 'seconds');
    expect(pre1970.iso).toBe('1969-12-31T00:00:00.000Z');

    const ms = convertEpochToDate('1700000000123', 'milliseconds');
    expect(ms.iso).toBe('2023-11-14T22:13:20.123Z');
    expect(ms.seconds).toBe(1700000000);

    const frac = convertEpochToDate('1700000000.5', 'seconds');
    expect(frac.ms).toBe(1700000000500);
    expect(frac.iso).toBe('2023-11-14T22:13:20.500Z');
  });

  it('converts ISO 8601 and leap-day dates and rejects invalid or out-of-range inputs', () => {
    const leap = convertDateToEpoch('2024-02-29T12:00:00Z');
    expect(leap.iso).toBe('2024-02-29T12:00:00.000Z');
    expect(leap.seconds).toBe(1709208000);

    expect(() => convertDateToEpoch('2023-02-29T12:00:00Z')).toThrow();
    expect(() => convertDateToEpoch('not-a-date')).toThrow();
    expect(() => convertEpochToDate('abc', 'seconds')).toThrow();
    expect(() => convertEpochToDate('99999999999999999', 'milliseconds')).toThrow();
  });

  it('supports now mode and exports timestamp-conversion.txt with individual copyable items', async () => {
    const res = await timeEpochTool.run([], runOpts({ mode: 'now', unit: 'seconds', textInput: '' }));
    expect(res.copyableItems).toHaveLength(3);
    expect(res.outputs[0].name).toBe('timestamp-conversion.txt');
    expect(res.previewText).toContain('ISO 8601 (UTC):');
  });
});

