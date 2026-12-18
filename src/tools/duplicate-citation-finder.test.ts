import { describe, it, expect } from 'vitest';
import { duplicateCitationFinderTool } from './duplicate-citation-finder';

describe('Duplicate Citation Finder', () => {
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
    return duplicateCitationFinderTool.run(files, mockOptions);
  };

  const makeEntry = (fields: string) => `@article{testkey, ${fields}}`;

  describe('DOI-based duplicate detection', () => {
    it('finds duplicates by exact DOI match', async () => {
      const input = makeEntry('doi = {10.1234/test}, title = {Paper A}') + '\n' +
        makeEntry('doi = {10.1234/test}, title = {Paper B}');
      const result = await runTool({ textInput: input, checkByDoi: true });
      expect(result.copyableItems![0]).toContain('same DOI');
    });

    it('normalizes DOIs before comparison', async () => {
      const input = makeEntry('doi = {10.1234/TEST}, title = {Paper A}') + '\n' +
        makeEntry('doi = {10.1234/test}, title = {Paper B}');
      const result = await runTool({ textInput: input, checkByDoi: true });
      expect(result.copyableItems![0]).toContain('same DOI');
    });

    it('does not match when DOI missing in one entry', async () => {
      const input = makeEntry('doi = {10.1234/test}, title = {Paper A}') + '\n' +
        makeEntry('title = {Paper B}');
      const result = await runTool({ textInput: input, checkByDoi: true });
      expect(result.copyableItems![0]).not.toContain('same DOI');
    });
  });

  describe('Title/Author/Year-based duplicate detection', () => {
    it('finds duplicates by normalized title, first author, and year', async () => {
      const input = makeEntry('title = {A Study of Machine Learning}, author = {John Doe}, year = {2023}') + '\n' +
        makeEntry('title = {A Study of Machine Learning}, author = {John Doe}, year = {2023}');
      const result = await runTool({ textInput: input, checkByTitleAuthorYear: true });
      expect(result.copyableItems![0]).toContain('same title, first author and year');
    });

    it('normalizes titles before comparison', async () => {
      const input = makeEntry('title = {A Study of {Machine Learning}}, author = {John Doe}, year = {2023}') + '\n' +
        makeEntry('title = {A Study of Machine Learning}, author = {John Doe}, year = {2023}');
      const result = await runTool({ textInput: input, checkByTitleAuthorYear: true });
      expect(result.copyableItems![0]).toContain('same title, first author and year');
    });

    it('matches when year missing in both entries but author present', async () => {
      const input = makeEntry('title = {Same Title}, author = {Jane Smith}') + '\n' +
        makeEntry('title = {Same Title}, author = {Jane Smith}');
      const result = await runTool({ textInput: input, checkByTitleAuthorYear: true });
      expect(result.copyableItems![0]).toContain('same title, first author and year');
    });

    it('does not match when both year and author missing in both entries (title alone insufficient)', async () => {
      const input = makeEntry('title = {Same Title}') + '\n' +
        makeEntry('title = {Same Title}');
      const result = await runTool({ textInput: input, checkByTitleAuthorYear: true });
      expect(result.copyableItems![0]).not.toContain('same title, first author and year');
    });

    it('matches when author missing in both entries but year present', async () => {
      const input = makeEntry('title = {Same Title}, year = {2023}') + '\n' +
        makeEntry('title = {Same Title}, year = {2023}');
      const result = await runTool({ textInput: input, checkByTitleAuthorYear: true });
      expect(result.copyableItems![0]).toContain('same title, first author and year');
    });

    it('does not match when year differs', async () => {
      const input = makeEntry('title = {Same Title}, author = {Jane Smith}, year = {2023}') + '\n' +
        makeEntry('title = {Same Title}, author = {Jane Smith}, year = {2024}');
      const result = await runTool({ textInput: input, checkByTitleAuthorYear: true });
      expect(result.copyableItems![0]).not.toContain('same title, first author and year');
    });

    it('does not match when first author differs', async () => {
      const input = makeEntry('title = {Same Title}, author = {John Doe}, year = {2023}') + '\n' +
        makeEntry('title = {Same Title}, author = {Jane Smith}, year = {2023}');
      const result = await runTool({ textInput: input, checkByTitleAuthorYear: true });
      expect(result.copyableItems![0]).not.toContain('same title, first author and year');
    });

    it('extracts first author correctly from "Last, First" format', async () => {
      const input = makeEntry('title = {Title}, author = {Doe, John}, year = {2023}') + '\n' +
        makeEntry('title = {Title}, author = {Doe, John}, year = {2023}');
      const result = await runTool({ textInput: input, checkByTitleAuthorYear: true });
      expect(result.copyableItems![0]).toContain('same title, first author and year');
    });

    it('extracts first author correctly from "First Last" format', async () => {
      const input = makeEntry('title = {Title}, author = {John Doe}, year = {2023}') + '\n' +
        makeEntry('title = {Title}, author = {John Doe}, year = {2023}');
      const result = await runTool({ textInput: input, checkByTitleAuthorYear: true });
      expect(result.copyableItems![0]).toContain('same title, first author and year');
    });
  });

  describe('Key conflict detection', () => {
    it('detects case-insensitive key conflicts', async () => {
      const input = '@article{Key2023, title = {Paper A}}\n@article{key2023, title = {Paper B}}';
      const result = await runTool({ textInput: input, checkKeyConflicts: true });
      expect(result.copyableItems![0]).toContain('Case-insensitive key conflict');
    });

    it('detects suspiciously similar keys', async () => {
      const input = '@article{smith2023, title = {Paper A}}\n@article{smith2023a, title = {Paper B}}';
      const result = await runTool({ textInput: input, checkKeyConflicts: true });
      expect(result.copyableItems![0]).toContain('Potentially related keys');
    });
  });

  describe('Page range warnings', () => {
    it('warns on reversed page ranges', async () => {
      const input = makeEntry('pages = {118-112}');
      const result = await runTool({ textInput: input, includePageRangeWarnings: true });
      expect(result.copyableItems![0]).toContain('Reversed page range');
    });

    it('warns on ambiguous shorthand', async () => {
      const input = makeEntry('pages = {112-99}');
      const result = await runTool({ textInput: input, includePageRangeWarnings: true });
      expect(result.copyableItems![0]).toContain('Ambiguous');
    });
  });

  describe('Checkbox controls', () => {
    const fullInput = makeEntry('doi = {10.1234/test}, title = {Paper A}') + '\n' +
      makeEntry('doi = {10.1234/test}, title = {Paper B}');

    it('checkByDoi=false disables DOI matching', async () => {
      const result = await runTool({ textInput: fullInput, checkByDoi: false, checkByTitleAuthorYear: true });
      expect(result.copyableItems![0]).not.toContain('same DOI');
    });

    it('checkByTitleAuthorYear=false disables title/author/year matching', async () => {
      const input = makeEntry('title = {Same}, author = {John Doe}, year = {2023}') + '\n' +
        makeEntry('title = {Same}, author = {John Doe}, year = {2023}');
      const result = await runTool({ textInput: input, checkByDoi: true, checkByTitleAuthorYear: false });
      expect(result.copyableItems![0]).not.toContain('same title, first author and year');
    });

    it('checkKeyConflicts=false disables key conflict detection', async () => {
      const input = '@article{Key2023, title = {A}}\n@article{key2023, title = {B}}';
      const result = await runTool({ textInput: input, checkKeyConflicts: false });
      expect(result.copyableItems![0]).not.toContain('Case-insensitive key conflict');
    });

    it('includePageRangeWarnings=false disables page range warnings', async () => {
      const input = makeEntry('pages = {118-112}');
      const result = await runTool({ textInput: input, includePageRangeWarnings: false });
      expect(result.copyableItems![0]).not.toContain('Reversed page range');
    });
  });

  describe('Report generation', () => {
    it('includes duplicate groups with reasons', async () => {
      const input = makeEntry('doi = {10.1234/test}, title = {Paper A}') + '\n' +
        makeEntry('doi = {10.1234/test}, title = {Paper B}');
      const result = await runTool({ textInput: input, checkByDoi: true });
      expect(result.copyableItems![0]).toContain('DUPLICATE GROUPS');
      expect(result.copyableItems![0]).toContain('same DOI');
    });

    it('includes key conflicts in report', async () => {
      const input = '@article{Key2023, title = {A}}\n@article{key2023, title = {B}}';
      const result = await runTool({ textInput: input, checkKeyConflicts: true });
      expect(result.copyableItems![0]).toContain('KEY CONFLICTS');
    });

    it('includes page range warnings in report', async () => {
      const input = makeEntry('pages = {118-112}');
      const result = await runTool({ textInput: input, includePageRangeWarnings: true });
      expect(result.copyableItems![0]).toContain('PAGE RANGE WARNINGS');
    });
  });

  describe('Format support', () => {
    it('parses BibTeX format', async () => {
      const input = '@article{key1, doi = {10.1234/test}}';
      const result = await runTool({ textInput: input, checkByDoi: true });
      expect(result.copyableItems![0]).toBeDefined();
    });

    it('handles multiple entries', async () => {
      const entries = Array.from({ length: 50 }, (_, i) => 
        `@article{key${i}, doi = {10.1234/test${i}}}`
      ).join('\n');
      const result = await runTool({ textInput: entries, checkByDoi: true });
      expect(result.summary).toContain('50');
    });
  });

  describe('Edge cases', () => {
    it('handles empty input', async () => {
      await expect(runTool({ textInput: '' })).rejects.toThrow();
    });

    it('handles entries with missing fields gracefully', async () => {
      const input = '@article{key1, title = {Paper}}\n@article{key2}';
      const result = await runTool({ textInput: input, checkByTitleAuthorYear: true });
      expect(result.copyableItems![0]).toBeDefined();
    });

    it('handles unicode text', async () => {
      const input = makeEntry('title = {Étude}, author = {Jean Dupont}, year = {2023}') + '\n' +
        makeEntry('title = {Étude}, author = {Jean Dupont}, year = {2023}');
      const result = await runTool({ textInput: input, checkByTitleAuthorYear: true });
      expect(result.copyableItems![0]).toContain('same title, first author and year');
    });
  });

  describe('Cancellation', () => {
    it('respects AbortSignal', async () => {
      const controller = new AbortController();
      controller.abort();
      const mockOptions = {
        values: { textInput: makeEntry('doi = {10.1234/test}'), checkByDoi: true },
        onProgress: undefined,
        signal: controller.signal,
      };
      await expect(duplicateCitationFinderTool.run([], mockOptions)).rejects.toThrow();
    });
  });
});
