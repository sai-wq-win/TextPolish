import { describe, expect, it } from 'vitest';
import { hasBacktrackingRisk, MAX_REGEX_INPUT_CHARS, regexLabTool, runRegexTest } from './regex-lab';

const runOpts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('regexLabTool', () => {
  it('finds multiple matches, indices, capture groups, and named capture groups', () => {
    const res = runRegexTest('(?<word>[A-Za-z]+)-(\\d+)', 'g', 'item-42 and box-99');
    expect(res.matches).toHaveLength(2);
    expect(res.matches[0]).toEqual({
      index: 0,
      end: 7,
      text: 'item-42',
      groups: ['item', '42'],
      namedGroups: { word: 'item' }
    });
    expect(res.matches[1].index).toBe(12);
  });

  it('handles flags (i, m, s, u), Unicode, and zero-length matches safely without infinite loops', () => {
    const zeroLen = runRegexTest('a*', 'g', 'aba');
    expect(zeroLen.matches.length).toBeGreaterThan(0);

    const unicodeRes = runRegexTest('\\p{Emoji_Presentation}', 'gu', 'Hi 🌍 and 🚀');
    expect(unicodeRes.matches.map(m => m.text)).toEqual(['🌍', '🚀']);

    const emptyInput = runRegexTest('a*', 'g', '');
    expect(emptyInput.matches).toHaveLength(1);
    expect(emptyInput.matches[0].text).toBe('');
  });

  it('reports compile errors, enforces max input length, and warns on backtracking risk', () => {
    expect(() => runRegexTest('[unclosed', 'g', 'abc')).toThrow(/Invalid regular expression/i);
    expect(() => runRegexTest('', 'g', 'abc')).toThrow();
    expect(() => runRegexTest('a', 'g', 'x'.repeat(MAX_REGEX_INPUT_CHARS + 1))).toThrow();

    expect(hasBacktrackingRisk('(a+)+$')).toBe(true);
    const warnRes = runRegexTest('(a+)+$', '', 'aaaa');
    expect(warnRes.backtrackingWarning).toBe(true);
  });

  it('produces accessible previewText, previewHtml, and regex-matches.json via run()', async () => {
    const res = await regexLabTool.run([], runOpts({ pattern: '(a+)+', flags: 'g', textInput: 'aa' }));
    expect(res.previewText).toContain('cannot be stopped by a timeout');
    expect(res.previewHtml).toContain('[#1: aa]');
    expect(res.outputs[0].name).toBe('regex-matches.json');
  });
});
