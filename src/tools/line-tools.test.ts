import { describe, expect, it } from 'vitest';
import { lineToolsTool, transformLines } from './line-tools';

const baseOpts = {
  trimLines: false,
  removeBlankLines: false,
  deduplicate: 'none' as const,
  sortOrder: 'none' as const,
  reverseLines: false,
  lineNumbers: false,
  filterTerm: '',
  prefix: '',
  suffix: ''
};

const runOpts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('lineToolsTool', () => {
  it('normalizes CRLF/LF and preserves blank lines unless removeBlankLines is true', () => {
    const resKeep = transformLines('a\r\n\r\nb', baseOpts);
    expect(resKeep.output).toBe('a\n\nb');
    expect(resKeep.inputCount).toBe(3);
    expect(resKeep.outputCount).toBe(3);

    const resDrop = transformLines('a\r\n\r\nb', { ...baseOpts, removeBlankLines: true });
    expect(resDrop.output).toBe('a\nb');
    expect(resDrop.outputCount).toBe(2);
  });

  it('supports trim, exact vs case-insensitive deduplication, sort, reverse, numbering, filter, and prefix/suffix', () => {
    const input = '  Apple  \nbanana\napple\nCherry\n';
    const dedupExact = transformLines(input, {
      ...baseOpts,
      trimLines: true,
      removeBlankLines: true,
      deduplicate: 'exact'
    });
    expect(dedupExact.output).toBe('Apple\nbanana\napple\nCherry');

    const dedupInsensitive = transformLines(input, {
      ...baseOpts,
      trimLines: true,
      removeBlankLines: true,
      deduplicate: 'insensitive',
      sortOrder: 'asc'
    });
    expect(dedupInsensitive.output).toBe('Apple\nbanana\nCherry');

    const numbered = transformLines('one\ntwo', {
      ...baseOpts,
      reverseLines: true,
      lineNumbers: true,
      prefix: '[',
      suffix: ']'
    });
    expect(numbered.output).toBe('[1. two]\n[2. one]');

    const filtered = transformLines('alpha\nbeta\nalpine', {
      ...baseOpts,
      filterTerm: 'alp'
    });
    expect(filtered.output).toBe('alpha\nalpine');
  });

  it('rejects empty input and outputs lines-processed.txt on run()', async () => {
    await expect(lineToolsTool.run([], runOpts({ textInput: '' }))).rejects.toThrow();

    const res = await lineToolsTool.run(
      [],
      runOpts({
        trimLines: true,
        removeBlankLines: true,
        deduplicate: 'exact',
        sortOrder: 'desc',
        textInput: 'alpha\nbeta\nalpha'
      })
    );
    expect(res.outputs[0].name).toBe('processed-lines.txt');
    expect(await res.outputs[0].blob.text()).toBe('beta\nalpha');
  });
});

