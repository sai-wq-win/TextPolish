import { describe, it, expect } from 'vitest';
import { pageRangeFixerTool } from './page-range-fixer';

describe('Page Range & En-Dash Fixer', () => {
  const runTool = async (options: Record<string, any>, files: File[] = []) => {
    const mockOptions = {
      values: options,
      onProgress: undefined,
      signal: { 
        aborted: false, 
        addEventListener: () => {}, 
        removeEventListener: () => {},
        onabort: null,
        reason: undefined,
        throwIfAborted: () => {},
        dispatchEvent: () => true
      } as AbortSignal,
    };
    return pageRangeFixerTool.run(files, mockOptions);
  };

  const makeEntry = (fields: string) => `@article{testkey, ${fields}}`;

  // Helper: en-dash character
  const EN_DASH = '–';

  describe('Basic page range normalization', () => {
    it('converts hyphen to en-dash', async () => {
      const input = makeEntry('pages = {112-118}');
      const result = await runTool({ textInput: input, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain(`112${EN_DASH}118`);
    });

    it('does not convert when hyphenToEndash=false', async () => {
      const input = makeEntry('pages = {112-118}');
      const result = await runTool({ textInput: input, hyphenToEndash: false });
      expect(result.copyableItems![1]).toContain('112-118');
    });

    it('expands shorthand ranges (112-8 -> 112–118) with hyphenToEndash=true', async () => {
      const input = makeEntry('pages = {112-8}');
      const result = await runTool({ textInput: input, expandShorthand: true });
      expect(result.copyableItems![1]).toContain(`112${EN_DASH}118`);
    });

    it('expands shorthand ranges (112-8 -> 112-118) with hyphenToEndash=false', async () => {
      const input = makeEntry('pages = {112-8}');
      const result = await runTool({ textInput: input, expandShorthand: true, hyphenToEndash: false });
      expect(result.copyableItems![1]).toContain('112-118');
    });

    it('expands shorthand ranges (112-18 -> 112–118)', async () => {
      const input = makeEntry('pages = {112-18}');
      const result = await runTool({ textInput: input, expandShorthand: true });
      expect(result.copyableItems![1]).toContain(`112${EN_DASH}118`);
    });

    it('does not expand when expandShorthand=false', async () => {
      const input = makeEntry('pages = {112-8}');
      const result = await runTool({ textInput: input, expandShorthand: false, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain(`112${EN_DASH}8`);
    });

    it('warns on reversed ranges but keeps order', async () => {
      const input = makeEntry('pages = {118-112}');
      const result = await runTool({ textInput: input, fixReversed: true, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain(`118${EN_DASH}112`);
      expect(result.copyableItems![0]).toContain('Reversed page range');
    });

    it('does not warn when fixReversed=false', async () => {
      const input = makeEntry('pages = {118-112}');
      const result = await runTool({ textInput: input, fixReversed: false, hyphenToEndash: true });
      expect(result.copyableItems![0]).not.toContain('Reversed page range');
    });

    it('handles multiple ranges separated by commas', async () => {
      const input = makeEntry('pages = {1-5, 8, 10-12}');
      const result = await runTool({ textInput: input, handleMultiRanges: true, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain(`1${EN_DASH}5, 8, 10${EN_DASH}12`);
    });

    it('does not process multi-ranges when handleMultiRanges=false', async () => {
      const input = makeEntry('pages = {1-5, 8, 10-12}');
      const result = await runTool({ textInput: input, handleMultiRanges: false, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain(`1${EN_DASH}5, 8, 10${EN_DASH}12`); // Still converts hyphens
    });

    it('preserves article numbers (e.g., e12345)', async () => {
      const input = makeEntry('pages = {e12345}');
      const result = await runTool({ textInput: input, preserveArticleNumbers: true });
      expect(result.copyableItems![1]).toContain('e12345');
    });

    it('preserves article numbers with S prefix', async () => {
      const input = makeEntry('pages = {S12345}');
      const result = await runTool({ textInput: input, preserveArticleNumbers: true });
      expect(result.copyableItems![1]).toContain('S12345');
    });

    it('preserves article numbers with A prefix', async () => {
      const input = makeEntry('pages = {A12345}');
      const result = await runTool({ textInput: input, preserveArticleNumbers: true });
      expect(result.copyableItems![1]).toContain('A12345');
    });

    it('handles existing en-dashes correctly', async () => {
      const input = makeEntry('pages = {112–118}'); // en-dash
      const result = await runTool({ textInput: input, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain('112–118');
    });

    it('handles mixed hyphens and en-dashes', async () => {
      const input = makeEntry('pages = {112-118, 200–205}');
      const result = await runTool({ textInput: input, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain(`112${EN_DASH}118, 200–205`);
    });
  });

  describe('hyphenToEndash: false with shorthand expansion', () => {
    it('expands shorthand but preserves hyphens when hyphenToEndash=false', async () => {
      const input = makeEntry('pages = {112-8}');
      const result = await runTool({ textInput: input, expandShorthand: true, hyphenToEndash: false });
      expect(result.copyableItems![1]).toContain('112-118');
      expect(result.copyableItems![1]).not.toContain(EN_DASH);
    });

    it('expands shorthand (112-18) but preserves hyphens when hyphenToEndash=false', async () => {
      const input = makeEntry('pages = {112-18}');
      const result = await runTool({ textInput: input, expandShorthand: true, hyphenToEndash: false });
      expect(result.copyableItems![1]).toContain('112-118');
      expect(result.copyableItems![1]).not.toContain(EN_DASH);
    });

    it('handles reversed ranges with hyphenToEndash=false', async () => {
      const input = makeEntry('pages = {118-112}');
      const result = await runTool({ textInput: input, fixReversed: true, hyphenToEndash: false });
      expect(result.copyableItems![1]).toContain('118-112');
      expect(result.copyableItems![1]).not.toContain(EN_DASH);
      expect(result.copyableItems![0]).toContain('Reversed page range');
    });

    it('handles multiple ranges with hyphenToEndash=false', async () => {
      const input = makeEntry('pages = {1-5, 8, 10-12}');
      const result = await runTool({ textInput: input, handleMultiRanges: true, hyphenToEndash: false });
      expect(result.copyableItems![1]).toContain('1-5, 8, 10-12');
      expect(result.copyableItems![1]).not.toContain(EN_DASH);
    });

    it('preserves article numbers with hyphenToEndash=false', async () => {
      const input = makeEntry('pages = {e12345}');
      const result = await runTool({ textInput: input, preserveArticleNumbers: true, hyphenToEndash: false });
      expect(result.copyableItems![1]).toContain('e12345');
    });
  });

  describe('Field targeting', () => {
    it('only processes pages field by default', async () => {
      const input = makeEntry('pages = {112-118}\nyear = {2023-2024}');
      const result = await runTool({ textInput: input, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain(`pages = {112${EN_DASH}118}`);
      expect(result.copyableItems![1]).toContain('year = {2023-2024}'); // unchanged
    });

    it('processes page field (singular)', async () => {
      const input = '@article{testkey, page = {112-118}}';
      const result = await runTool({ textInput: input, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain(`page = {112${EN_DASH}118}`);
    });

    it('processes pagerange field', async () => {
      const input = '@article{testkey, pagerange = {112-118}}';
      const result = await runTool({ textInput: input, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain(`pagerange = {112${EN_DASH}118}`);
    });

    it('does not modify ISSN', async () => {
      const input = makeEntry('issn = {1234-5678}');
      const result = await runTool({ textInput: input, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain('issn = {1234-5678}');
    });

    it('does not modify volume', async () => {
      const input = makeEntry('volume = {12-3}');
      const result = await runTool({ textInput: input, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain('volume = {12-3}');
    });

    it('does not modify issue', async () => {
      const input = makeEntry('issue = {1-2}');
      const result = await runTool({ textInput: input, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain('issue = {1-2}');
    });
  });

  describe('Edge cases', () => {
    it('handles empty input', async () => {
      await expect(runTool({ textInput: '' })).rejects.toThrow();
    });

    it('handles single page numbers', async () => {
      const input = makeEntry('pages = {112}');
      const result = await runTool({ textInput: input, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain('112');
    });

    it('handles ambiguous shorthand conservatively', async () => {
      const input = makeEntry('pages = {112-99}'); // ambiguous: 112-99 or 112-199?
      const result = await runTool({ textInput: input, expandShorthand: true, hyphenToEndash: true });
      // Should flag as ambiguous and keep as-is or expand conservatively
      expect(result.copyableItems![0]).toContain('Ambiguous');
    });

    it('handles large BibTeX files', async () => {
      const entries = Array.from({ length: 100 }, (_, i) => `@article{key${i}, pages = {${i}-${i+5}}}`).join('\n');
      const result = await runTool({ textInput: entries, hyphenToEndash: true });
      expect(result.summary).toContain('100');
    });

    it('handles unicode text', async () => {
      const input = makeEntry('pages = {112-118}\ntitle = {Étude}');
      const result = await runTool({ textInput: input, hyphenToEndash: true });
      expect(result.copyableItems![1]).toContain(`112${EN_DASH}118`);
    });
  });

  describe('Report generation', () => {
    it('generates report with changes', async () => {
      const input = makeEntry('pages = {112-118}');
      const result = await runTool({ textInput: input, hyphenToEndash: true });
      expect(result.copyableItems![0]).toContain('CHANGES');
      expect(result.copyableItems![0]).toContain('Before:');
      expect(result.copyableItems![0]).toContain('After:');
    });

    it('includes warnings in report', async () => {
      const input = makeEntry('pages = {118-112}');
      const result = await runTool({ textInput: input, fixReversed: true, hyphenToEndash: true });
      expect(result.copyableItems![0]).toContain('Reversed page range');
    });
  });

  describe('Cancellation', () => {
    it('respects AbortSignal', async () => {
      const controller = new AbortController();
      controller.abort();
      const mockOptions = {
        values: { textInput: makeEntry('pages = {112-118}'), hyphenToEndash: true },
        onProgress: undefined,
        signal: controller.signal,
      };
      await expect(pageRangeFixerTool.run([], mockOptions)).rejects.toThrow();
    });
  });
});