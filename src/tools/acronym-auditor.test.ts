import { describe, expect, it } from 'vitest';
import { acronymAuditorTool } from './acronym-auditor';

const runTool = async (input: string, options: Record<string, unknown> = {}) => {
  const mockFile = new File([input], 'test.txt', { type: 'text/plain' });
  const result = await acronymAuditorTool.run(
    [mockFile],
    {
      values: { ignoredAcronyms: '', checkPlurals: true, checkCaseConsistency: true, outputFormat: 'txt', ...options },
      onProgress: undefined,
      signal: undefined
    }
  );
  return result;
};

const runToolJson = async (input: string, options: Record<string, unknown> = {}) => {
  const mockFile = new File([input], 'test.txt', { type: 'text/plain' });
  const result = await acronymAuditorTool.run(
    [mockFile],
    {
      values: { ignoredAcronyms: '', checkPlurals: true, checkCaseConsistency: true, outputFormat: 'json', ...options },
      onProgress: undefined,
      signal: undefined
    }
  );
  const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
  return JSON.parse(content);
};

describe('Acronym Auditor', () => {
  describe('Undefined acronyms', () => {
    it('detects acronyms used without definition', async () => {
      const result = await runToolJson('The PWS system is efficient. PWS works well.');
      const errors = result.filter((f: any) => f.severity === 'error' && f.issueType === 'undefined');
      expect(errors.length).toBeGreaterThan(0);
      expect(errors.some((f: any) => f.acronym === 'PWS')).toBe(true);
    });

    it('does not flag acronyms that are defined', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is efficient. PWS works well.');
      const errors = result.filter((f: any) => f.severity === 'error' && f.issueType === 'undefined');
      expect(errors.some((f: any) => f.acronym === 'PWS')).toBe(false);
    });
  });

  describe('Unused definitions', () => {
    it('detects definitions that are never used', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is a process. The system works well.');
      const warnings = result.filter((f: any) => f.severity === 'warning' && f.issueType === 'unused');
      expect(warnings.some((f: any) => f.acronym === 'PWS')).toBe(true);
    });

    it('does not flag definitions that are used', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is efficient. PWS works well.');
      const warnings = result.filter((f: any) => f.severity === 'warning' && f.issueType === 'unused');
      expect(warnings.some((f: any) => f.acronym === 'PWS')).toBe(false);
    });
  });

  describe('First use before definition', () => {
    it('detects acronym used before definition', async () => {
      const result = await runToolJson('PWS is efficient. Photocatalytic water splitting (PWS) is a process.');
      const warnings = result.filter((f: any) => f.severity === 'warning' && f.issueType === 'defined-after-use');
      expect(warnings.some((f: any) => f.acronym === 'PWS')).toBe(true);
    });

    it('does not flag when definition comes first', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is a process. PWS is efficient.');
      const warnings = result.filter((f: any) => f.severity === 'warning' && f.issueType === 'defined-after-use');
      expect(warnings.some((f: any) => f.acronym === 'PWS')).toBe(false);
    });
  });

  describe('Repeated identical definitions', () => {
    it('does not flag identical repeated definitions as redefined', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is a process. PWS works well. Photocatalytic water splitting (PWS) is efficient.');
      const errors = result.filter((f: any) => f.severity === 'error' && f.issueType === 'redefined');
      expect(errors.some((f: any) => f.acronym === 'PWS')).toBe(false);
    });
  });

  describe('Conflicting definitions', () => {
    it('detects genuinely conflicting definitions', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is a process. PWS works well. Photoinduced water splitting (PWS) is another process.');
      const errors = result.filter((f: any) => f.severity === 'error' && f.issueType === 'redefined');
      expect(errors.some((f: any) => f.acronym === 'PWS')).toBe(true);
    });
  });

  describe('Capitalization inconsistencies', () => {
    it('flags capitalization-only differences once when option enabled', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is a process. PHOTOCATALYTIC WATER SPLITTING (PWS) works well.', { checkCaseConsistency: true });
      const infos = result.filter((f: any) => f.severity === 'info' && f.issueType === 'inconsistent-case');
      expect(infos).toHaveLength(1);
      expect(infos[0].acronym).toBe('PWS');
    });

    it('does not flag capitalization-only differences when option disabled', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is a process. PHOTOCATALYTIC WATER SPLITTING (PWS) works well.', { checkCaseConsistency: false });
      const infos = result.filter((f: any) => f.severity === 'info' && f.issueType === 'inconsistent-case');
      expect(infos.some((f: any) => f.acronym === 'PWS')).toBe(false);
    });

    it('does not emit both redefined and inconsistent-case for same acronym', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is a process. Photoinduced water splitting (PWS) is another process.', { checkCaseConsistency: true });
      const issues = result.filter((f: any) => f.acronym === 'PWS');
      // Should only have redefined, not both redefined and inconsistent-case
      const types = issues.map((f: any) => f.issueType);
      expect(types.filter((t: string) => t === 'redefined').length).toBe(1);
      expect(types.filter((t: string) => t === 'inconsistent-case').length).toBe(0);
    });
  });

  describe('Plural variants', () => {
    it('detects singular and plural usage', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is a process. PWS works well. The PWSs are efficient.');
      const infos = result.filter((f: any) => f.severity === 'info' && f.issueType === 'inconsistent-plural');
      expect(infos.some((f: any) => f.acronym === 'PWS')).toBe(true);
    });

    it('does not flag when only singular used', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is a process. PWS works well.');
      const infos = result.filter((f: any) => f.severity === 'info' && f.issueType === 'inconsistent-plural');
      expect(infos.some((f: any) => f.acronym === 'PWS')).toBe(false);
    });

    it('does not flag when only plural used', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is a process. The PWSs are efficient.');
      const infos = result.filter((f: any) => f.severity === 'info' && f.issueType === 'inconsistent-plural');
      expect(infos.some((f: any) => f.acronym === 'PWS')).toBe(false);
    });
  });

  describe('Acronym inside its own definition', () => {
    it('does not count acronym inside its own definition as independent use', async () => {
      // The acronym PWS appears inside its own definition - this should not count as a use
      await runToolJson('Photocatalytic water splitting (PWS) is a process. The PWS system works well.');
      // Should have one occurrence outside definition
      const result2 = await runToolJson('Photocatalytic water splitting (PWS) is a process.');
      const unusedWarnings = result2.filter((f: any) => f.severity === 'warning' && f.issueType === 'unused');
      // Definition without any external use should be flagged as unused
      expect(unusedWarnings.some((f: any) => f.acronym === 'PWS')).toBe(true);
    });
  });

  describe('Ignore list', () => {
    it('respects user-specified ignore list', async () => {
      const result = await runToolJson('PWS is a custom acronym. PWS works well.', { ignoredAcronyms: 'PWS' });
      const errors = result.filter((f: any) => f.severity === 'error' && f.issueType === 'undefined');
      expect(errors.some((f: any) => f.acronym === 'PWS')).toBe(false);
    });

    it('ignores common false positives', async () => {
      const result = await runToolJson('The DNA sequence was analyzed. DNA is important.');
      const errors = result.filter((f: any) => f.severity === 'error' && f.issueType === 'undefined');
      expect(errors.some((f: any) => f.acronym === 'DNA')).toBe(false);
    });

    it('ignores chemical symbols', async () => {
      const result = await runToolJson('The H and O atoms combine. H is hydrogen.');
      const errors = result.filter((f: any) => f.severity === 'error' && f.issueType === 'undefined');
      expect(errors.some((f: any) => f.acronym === 'H')).toBe(false);
      expect(errors.some((f: any) => f.acronym === 'O')).toBe(false);
    });

    it('ignores units', async () => {
      const result = await runToolJson('The temperature is 25 C. C is Celsius.');
      const errors = result.filter((f: any) => f.severity === 'error' && f.issueType === 'undefined');
      expect(errors.some((f: any) => f.acronym === 'C')).toBe(false);
    });

    it('ignores common abbreviations', async () => {
      const result = await runToolJson('The CPU is fast. CPU performance matters.');
      const errors = result.filter((f: any) => f.severity === 'error' && f.issueType === 'undefined');
      expect(errors.some((f: any) => f.acronym === 'CPU')).toBe(false);
    });
  });

  describe('Definition detection', () => {
    it('detects parenthetical definitions (Full Name (ACRONYM))', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is a process. PWS works well.');
      const errors = result.filter((f: any) => f.severity === 'error' && f.issueType === 'undefined');
      expect(errors.some((f: any) => f.acronym === 'PWS')).toBe(false);
    });

    it('detects reverse definitions (ACRONYM (Full Name))', async () => {
      const result = await runToolJson('PWS (Photocatalytic water splitting) is a process. PWS works well.');
      const errors = result.filter((f: any) => f.severity === 'error' && f.issueType === 'undefined');
      expect(errors.some((f: any) => f.acronym === 'PWS')).toBe(false);
    });

    it('detects multiple definitions', async () => {
      const result = await runToolJson('Photocatalytic water splitting (PWS) is a process. Photoinduced water splitting (PWS) is another process. PWS works well.');
      const errors = result.filter((f: any) => f.severity === 'error' && f.issueType === 'redefined');
      expect(errors.some((f: any) => f.acronym === 'PWS')).toBe(true);
    });
  });

  describe('Output formats', () => {
    it('outputs txt by default', async () => {
      const result = await runTool('PWS is undefined.');
      expect(result.outputs[0].name).toBe('acronym-audit-report.txt');
    });

    it('outputs markdown when requested', async () => {
      const result = await runTool('PWS is undefined.', { outputFormat: 'md' });
      expect(result.outputs[0].name).toBe('acronym-audit-report.md');
    });

    it('outputs JSON when requested', async () => {
      const result = await runTool('PWS is undefined.', { outputFormat: 'json' });
      expect(result.outputs[0].name).toBe('acronym-audit-report.json');
    });
  });

  describe('Error handling', () => {
    it('throws on empty input', async () => {
      await expect(runTool('')).rejects.toThrow('No input data');
    });
  });
});
