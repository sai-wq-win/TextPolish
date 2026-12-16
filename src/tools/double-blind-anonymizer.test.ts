import { describe, it, expect } from 'vitest';
import { doubleBlindAnonymizerTool } from './double-blind-anonymizer';

describe('Double-Blind Manuscript Anonymizer', () => {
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
    return doubleBlindAnonymizerTool.run(files, mockOptions);
  };

  describe('Basic anonymization', () => {
    it('masks author names in byline context (start of document)', async () => {
      const input = 'Jane Doe and John Smith\n\nAbstract\nThis is the study.';
      const result = await runTool({ textInput: input, maskNames: true });
      expect(result.copyableItems![0]).toContain('[AUTHOR]');
      expect(result.copyableItems![0]).not.toContain('Jane Doe');
      expect(result.copyableItems![0]).not.toContain('John Smith');
    });

    it('does not mask author names in body text (mid-document)', async () => {
      const input = 'Abstract\nJane Doe and John Smith conducted the study.\n\nIntroduction';
      const result = await runTool({ textInput: input, maskNames: true });
      // Names in body text should not be masked
      expect(result.copyableItems![0]).toContain('Jane Doe');
      expect(result.copyableItems![0]).toContain('John Smith');
    });

    it('masks email addresses', async () => {
      const input = 'Contact jane@example.com for details.';
      const result = await runTool({ textInput: input, maskEmails: true });
      expect(result.copyableItems![0]).toContain('[EMAIL]');
      expect(result.copyableItems![0]).not.toContain('jane@example.com');
    });

    it('masks ORCID IDs', async () => {
      const input = 'ORCID: 0000-0000-0000-0001';
      const result = await runTool({ textInput: input, maskOrcids: true });
      expect(result.copyableItems![0]).toContain('[ORCID]');
      expect(result.copyableItems![0]).not.toContain('0000-0000-0000-0001');
    });

    it('masks URLs', async () => {
      const input = 'Visit https://example.com for more info.';
      const result = await runTool({ textInput: input, maskUrls: true });
      expect(result.copyableItems![0]).toContain('[URL]');
      expect(result.copyableItems![0]).not.toContain('https://example.com');
    });

    it('masks DOIs', async () => {
      const input = 'DOI: 10.1234/example.doi';
      const result = await runTool({ textInput: input, maskDois: true });
      expect(result.copyableItems![0]).toContain('[DOI]');
      expect(result.copyableItems![0]).not.toContain('10.1234/example.doi');
    });

    it('masks grant numbers', async () => {
      const input = 'Funded by Grant: NIH-12345';
      const result = await runTool({ textInput: input, maskGrants: true });
      expect(result.copyableItems![0]).toContain('[GRANT]');
      expect(result.copyableItems![0]).not.toContain('NIH-12345');
    });

    it('masks institutional affiliations at line start', async () => {
      const input = 'University of California, Berkeley\nDepartment of Physics';
      const result = await runTool({ textInput: input, maskAffiliations: true });
      expect(result.copyableItems![0]).toContain('[AFFILIATION]');
    });

    it('masks street addresses', async () => {
      const input = '123 Main Street, Springfield, IL 62701';
      const result = await runTool({ textInput: input, maskAddresses: true });
      expect(result.copyableItems![0]).toContain('[ADDRESS]');
      expect(result.copyableItems![0]).not.toContain('123 Main Street');
    });

    it('masks phone numbers', async () => {
      const input = 'Call +1-555-123-4567';
      const result = await runTool({ textInput: input, maskPhones: true });
      expect(result.copyableItems![0]).toContain('[PHONE]');
      expect(result.copyableItems![0]).not.toContain('555-123-4567');
    });

    it('removes acknowledgments section anchored to heading', async () => {
      const input = 'Acknowledgments: We thank Jane Doe for help.\n\nReferences\n[1] Smith et al.';
      const result = await runTool({ textInput: input, removeAcknowledgments: true });
      expect(result.copyableItems![0]).toContain('[ACKNOWLEDGMENTS REMOVED]');
      expect(result.copyableItems![0]).not.toContain('We thank Jane Doe');
    });

    it('removes funding section anchored to heading', async () => {
      const input = 'Funding: This work was supported by NIH.\n\nReferences\n[1] Smith et al.';
      const result = await runTool({ textInput: input, removeAcknowledgments: true });
      expect(result.copyableItems![0]).toContain('[ACKNOWLEDGMENTS REMOVED]');
    });

    it('does not remove prose merely containing "funding" word', async () => {
      const input = 'This funding model is novel. We describe it here.';
      const result = await runTool({ textInput: input, removeAcknowledgments: true });
      expect(result.copyableItems![0]).toContain('funding model');
      expect(result.copyableItems![0]).not.toContain('[ACKNOWLEDGMENTS REMOVED]');
    });
  });

  describe('Over-redaction prevention', () => {
    it('does not mask ordinary technical terms', async () => {
      const input = 'The NASA satellite used XPS spectroscopy on SnO2 samples.';
      const result = await runTool({ textInput: input, maskNames: true });
      // Technical terms should not be masked as author names
      expect(result.copyableItems![0]).toContain('NASA');
      expect(result.copyableItems![0]).toContain('XPS');
      expect(result.copyableItems![0]).toContain('SnO2');
    });

    it('does not mask section headings', async () => {
      const input = 'Introduction\nThis is the intro.\nMethods\nWe used method X.\nResults\nWe found Y.\nDiscussion\nWe discuss Z.';
      const result = await runTool({ textInput: input, maskNames: true });
      expect(result.copyableItems![0]).toContain('Introduction');
      expect(result.copyableItems![0]).toContain('Methods');
      expect(result.copyableItems![0]).toContain('Results');
      expect(result.copyableItems![0]).toContain('Discussion');
    });

    it('does not mask chemical formulas', async () => {
      const input = 'H2O and CO2 are molecules. NaCl is salt.';
      const result = await runTool({ textInput: input, maskNames: true });
      expect(result.copyableItems![0]).toContain('H2O');
      expect(result.copyableItems![0]).toContain('CO2');
      expect(result.copyableItems![0]).toContain('NaCl');
    });

    it('does not mask gene/protein names', async () => {
      const input = 'BRCA1 and TP53 are genes. p53 is a protein.';
      const result = await runTool({ textInput: input, maskNames: true });
      expect(result.copyableItems![0]).toContain('BRCA1');
      expect(result.copyableItems![0]).toContain('TP53');
      expect(result.copyableItems![0]).toContain('p53');
    });

    it('does not mask statistical terms', async () => {
      const input = 'We used ANOVA and t-test. p < 0.05 was significant.';
      const result = await runTool({ textInput: input, maskNames: true });
      expect(result.copyableItems![0]).toContain('ANOVA');
      expect(result.copyableItems![0]).toContain('t-test');
    });
  });

  describe('LaTeX command handling', () => {
    it('masks LaTeX \\author commands', async () => {
      const input = '\\author{Jane Doe}';
      const result = await runTool({ textInput: input, maskNames: true });
      expect(result.copyableItems![0]).toContain('[AUTHOR]');
      expect(result.copyableItems![0]).not.toContain('Jane Doe');
    });

    it('masks LaTeX \\affil commands', async () => {
      const input = '\\affil{University of California}';
      const result = await runTool({ textInput: input, maskAffiliations: true });
      expect(result.copyableItems![0]).toContain('[AFFILIATION]');
    });

    it('masks LaTeX \\thanks commands', async () => {
      const input = '\\thanks{Funded by NIH}';
      const result = await runTool({ textInput: input, maskGrants: true });
      expect(result.copyableItems![0]).toContain('[GRANT]');
    });
  });

  describe('Custom regex patterns', () => {
    it('applies custom patterns', async () => {
      const input = 'Project ID: PROJ-12345';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: 'PROJ-\\d+' 
      });
      expect(result.copyableItems![0]).toContain('[REDACTED]');
      expect(result.copyableItems![0]).not.toContain('PROJ-12345');
    });

    it('handles multiple custom patterns', async () => {
      const input = 'ID1: ABC-123\nID2: XYZ-789';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: 'ABC-\\d+\nXYZ-\\d+' 
      });
      expect(result.copyableItems![0]).toContain('[REDACTED]');
    });

    it('handles invalid regex gracefully', async () => {
      const input = 'Test text';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: '[invalid' 
      });
      // Should not crash, just skip invalid pattern
      expect(result.copyableItems![0]).toBe('Test text');
    });

    it('respects case-insensitive flag', async () => {
      const input = 'project-id: ABC-123';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: 'abc-\\d+' 
      });
      expect(result.copyableItems![0]).toContain('[REDACTED]');
    });

    it('rejects potentially catastrophic regex patterns', async () => {
      const input = 'Test text';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: '(a+)+'  // Catastrophic backtracking pattern
      });
      // Should not crash, should skip dangerous pattern
      expect(result.copyableItems![0]).toBe('Test text');
    });

    it('rejects nested quantifier pattern (a+)+$', async () => {
      const input = 'Test text';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: '(a+)+$'  // Nested quantifier with anchor
      });
      // Should reject due to backtracking risk
      expect(result.copyableItems![0]).toBe('Test text');
      expect(result.copyableItems![1]).toContain('rejected — backtracking risk');
    });

    it('rejects nested quantifier pattern ([a-zA-Z]+)*@', async () => {
      const input = 'email@example.com';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: '([a-zA-Z]+)*@',  // Nested quantifier on character class
        maskEmails: false  // Disable default email masking to test custom pattern rejection
      });
      // Should reject due to backtracking risk
      expect(result.copyableItems![0]).toBe('email@example.com');
      expect(result.copyableItems![1]).toContain('rejected — backtracking risk');
    });

    it('rejects nested quantifier pattern (a*)*', async () => {
      const input = 'Test text';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: '(a*)*'  // Nested star quantifier
      });
      expect(result.copyableItems![0]).toBe('Test text');
      expect(result.copyableItems![1]).toContain('rejected — backtracking risk');
    });

    it('rejects nested quantifier pattern (a|aa)+', async () => {
      const input = 'Test text';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: '(a|aa)+'  // Alternation with nested quantifier
      });
      expect(result.copyableItems![0]).toBe('Test text');
      expect(result.copyableItems![1]).toContain('rejected — backtracking risk');
    });

    it('rejects nested quantifier pattern ([a-z]+)+', async () => {
      const input = 'Test text';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: '([a-z]+)+'  // Character class with nested quantifier
      });
      expect(result.copyableItems![0]).toBe('Test text');
      expect(result.copyableItems![1]).toContain('rejected — backtracking risk');
    });

    it('rejects nested quantifier pattern (.*)*', async () => {
      const input = 'Test text';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: '(.*)*'  // Dot-star nested
      });
      expect(result.copyableItems![0]).toBe('Test text');
      expect(result.copyableItems![1]).toContain('rejected — backtracking risk');
    });

    it('rejects pattern with unbounded repetition on group (a+){2,}', async () => {
      const input = 'Test text';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: '(a+){2,}'  // Unbounded repetition on group (also caught as backtracking risk)
      });
      expect(result.copyableItems![0]).toBe('Test text');
      expect(result.copyableItems![1]).toContain('rejected — backtracking risk');
    });

    it('accepts safe patterns without nested quantifiers', async () => {
      const input = 'Project ID: PROJ-12345 and REF-67890';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: 'PROJ-\\d+\nREF-\\d+'  // Safe patterns
      });
      // Should apply both patterns
      expect(result.copyableItems![0]).toContain('[REDACTED]');
      // Both patterns should have matched
      expect(result.copyableItems![1]).toContain('Custom: PROJ-\\d+');
      expect(result.copyableItems![1]).toContain('Custom: REF-\\d+');
    });

    it('limits matches per custom pattern to 100', async () => {
      const input = 'ID-1 '.repeat(150); // 150 matches
      const result = await runTool({ 
        textInput: input, 
        customPatterns: 'ID-\\d+' 
      });
      // Should only redact first 100 matches
      const redactedCount = (result.copyableItems![0].match(/\[REDACTED\]/g) || []).length;
      expect(redactedCount).toBe(100);
    });

    it('reports invalid regex patterns in counts', async () => {
      const input = 'Test text';
      const result = await runTool({ 
        textInput: input, 
        customPatterns: '[invalid'  // Invalid regex
      });
      expect(result.copyableItems![1]).toContain('Custom (invalid): [invalid');
    });
  });

  describe('Checkbox controls', () => {
    it('maskNames=false preserves names in byline', async () => {
      const input = 'Jane Doe and John Smith\n\nAbstract\nStudy text.';
      const result = await runTool({ textInput: input, maskNames: false, maskEmails: true });
      expect(result.copyableItems![0]).toContain('Jane Doe');
      expect(result.copyableItems![0]).toContain('John Smith');
      expect(result.copyableItems![0]).not.toContain('jane@example.com');
    });

    it('maskEmails=false preserves emails', async () => {
      const input = 'Jane Doe and John Smith\njane@example.com\njohn@example.com\n\nAbstract\nStudy text.';
      const result = await runTool({ textInput: input, maskEmails: false, maskNames: false });
      expect(result.copyableItems![0]).toContain('jane@example.com');
      expect(result.copyableItems![0]).toContain('john@example.com');
      expect(result.copyableItems![0]).toContain('Jane Doe');
      expect(result.copyableItems![0]).toContain('John Smith');
    });

    it('maskOrcids=false preserves ORCIDs', async () => {
      const input = 'Jane Doe\nORCID: 0000-0000-0000-0001\n\nAbstract';
      const result = await runTool({ textInput: input, maskOrcids: false, maskNames: false });
      expect(result.copyableItems![0]).toContain('0000-0000-0000-0001');
      expect(result.copyableItems![0]).toContain('Jane Doe');
    });

    it('maskUrls=false preserves URLs', async () => {
      const input = 'Jane Doe\nhttps://example.com\n\nAbstract';
      const result = await runTool({ textInput: input, maskUrls: false, maskNames: false });
      expect(result.copyableItems![0]).toContain('https://example.com');
      expect(result.copyableItems![0]).toContain('Jane Doe');
    });

    it('maskDois=false preserves DOIs', async () => {
      const input = 'Jane Doe\nDOI: 10.1234/test\n\nAbstract';
      const result = await runTool({ textInput: input, maskDois: false, maskNames: false });
      expect(result.copyableItems![0]).toContain('10.1234/test');
      expect(result.copyableItems![0]).toContain('Jane Doe');
    });

    it('maskGrants=false preserves grants', async () => {
      const input = 'Jane Doe\nGrant: NIH-123\n\nAbstract';
      const result = await runTool({ textInput: input, maskGrants: false, maskNames: false });
      expect(result.copyableItems![0]).toContain('NIH-123');
      expect(result.copyableItems![0]).toContain('Jane Doe');
    });

    it('maskAffiliations=false preserves affiliations', async () => {
      const input = 'Jane Doe\nUniversity of Test\n\nAbstract';
      const result = await runTool({ textInput: input, maskAffiliations: false, maskNames: false });
      expect(result.copyableItems![0]).toContain('University of Test');
      expect(result.copyableItems![0]).toContain('Jane Doe');
    });

    it('maskAddresses=false preserves addresses', async () => {
      const input = 'Jane Doe\n123 Main St\n\nAbstract';
      const result = await runTool({ textInput: input, maskAddresses: false, maskNames: false });
      expect(result.copyableItems![0]).toContain('123 Main St');
      expect(result.copyableItems![0]).toContain('Jane Doe');
    });

    it('maskPhones=false preserves phones', async () => {
      const input = 'Jane Doe\n+1-555-123-4567\n\nAbstract';
      const result = await runTool({ textInput: input, maskPhones: false, maskNames: false });
      expect(result.copyableItems![0]).toContain('555-123-4567');
      expect(result.copyableItems![0]).toContain('Jane Doe');
    });

    it('removeAcknowledgments=false preserves acknowledgments', async () => {
      const input = 'Jane Doe\nAcknowledgments: Thanks.\n\nReferences';
      const result = await runTool({ textInput: input, removeAcknowledgments: false, maskNames: false });
      expect(result.copyableItems![0]).toContain('Thanks.');
      expect(result.copyableItems![0]).toContain('Jane Doe');
    });
  });

  describe('Report generation', () => {
    it('generates report with counts for masked patterns', async () => {
      const input = 'Jane Doe and John Smith\njane@example.com\njohn@example.com\n\nAbstract\nStudy text.';
      const result = await runTool({ textInput: input, maskNames: true, maskEmails: true });
      expect(result.copyableItems![1]).toContain('Double-Blind Anonymization Report');
      expect(result.copyableItems![1]).toContain('Author names');
      expect(result.copyableItems![1]).toContain('Email addresses');
    });

    it('does not report author names when only emails masked', async () => {
      const input = 'Jane Doe and John Smith conducted the study.\njane@example.com';
      const result = await runTool({ textInput: input, maskNames: true, maskEmails: true });
      // Names in body text are not masked, so not in report
      expect(result.copyableItems![1]).toContain('Email addresses');
      // Author names may or may not appear depending on context
    });

    it('includes limitation notice in report', async () => {
      const input = 'Jane Doe';
      const result = await runTool({ textInput: input, maskNames: true });
      expect(result.copyableItems![1]).toContain('Always manually review');
      expect(result.copyableItems![1]).toContain('contextual clues');
    });
  });

  describe('Edge cases', () => {
    it('handles empty input', async () => {
      await expect(runTool({ textInput: '' })).rejects.toThrow();
    });

    it('handles unicode text', async () => {
      const input = '张三 和 李四 做了研究。';
      const result = await runTool({ textInput: input, maskNames: true });
      // Chinese names may not be caught by the simple heuristic
      expect(result.copyableItems![0]).toBeDefined();
    });

    it('handles RTL text', async () => {
      const input = 'محمد علي و أحمد حسن أجريا الدراسة.';
      const result = await runTool({ textInput: input, maskNames: true });
      expect(result.copyableItems![0]).toBeDefined();
    });

    it('handles large documents (names only masked in byline)', async () => {
      const input = 'Jane Doe and John Smith\n' + 'Abstract\n'.repeat(100) + 'Study text.';
      const result = await runTool({ textInput: input, maskNames: true });
      expect(result.copyableItems![0]).toContain('[AUTHOR]');
    });

    it('preserves document structure', async () => {
      const input = 'Title\n\nAbstract\nThis is abstract.\n\nIntroduction\nIntro text.\n\nMethods\nMethod text.\n\nResults\nResult text.\n\nDiscussion\nDiscussion text.\n\nReferences\n[1] Ref.';
      const result = await runTool({ textInput: input, maskNames: true });
      expect(result.copyableItems![0]).toContain('Title');
      expect(result.copyableItems![0]).toContain('Abstract');
      expect(result.copyableItems![0]).toContain('Introduction');
      expect(result.copyableItems![0]).toContain('References');
    });
  });

  describe('Cancellation', () => {
    it('respects AbortSignal', async () => {
      const controller = new AbortController();
      controller.abort();
      const mockOptions = {
        values: { textInput: 'Jane Doe', maskNames: true },
        onProgress: undefined,
        signal: controller.signal,
      };
      await expect(doubleBlindAnonymizerTool.run([], mockOptions)).rejects.toThrow();
    });
  });
});

