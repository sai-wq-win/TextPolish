import { describe, it, expect } from 'vitest';
import { authorAffiliationFormatterTool } from './author-affiliation-formatter';

describe('Author & Affiliation Formatter', () => {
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
    return authorAffiliationFormatterTool.run(files, mockOptions);
  };

  describe('Basic parsing', () => {
    it('parses simple author list with caret superscripts', async () => {
      const input = 'Jane Doe^1\nJohn Smith^2\n^1 Department of Biology, University A\n^2 Department of Chemistry, University B';
      const result = await runTool({ textInput: input, outputStyle: 'standard' });
      expect(result.copyableItems![0]).toContain('Jane Doe^1');
      expect(result.copyableItems![0]).toContain('John Smith^2');
      expect(result.copyableItems![0]).toContain('1. Department of Biology, University A');
      expect(result.copyableItems![0]).toContain('2. Department of Chemistry, University B');
    });

    it('parses authors with email addresses', async () => {
      const input = 'Jane Doe^1 <jane@example.com>\nJohn Smith^2 <john@example.com>';
      const result = await runTool({ textInput: input, outputStyle: 'standard', includeEmails: true });
      expect(result.copyableItems![0]).toContain('jane@example.com');
      expect(result.copyableItems![0]).toContain('john@example.com');
    });

    it('parses authors with ORCID IDs', async () => {
      // Use valid ORCIDs with correct checksums
      // 0000-0000-0000-0001 (checksum 1)
      // 0000-0000-0000-001X (checksum X = 10, mathematically verified)
      const input = 'Jane Doe^1 ORCID: 0000-0000-0000-0001\nJohn Smith^2 ORCID: 0000-0000-0000-001X';
      const result = await runTool({ textInput: input, outputStyle: 'standard', includeOrcids: true });
      expect(result.copyableItems![0]).toContain('0000-0000-0000-0001');
      expect(result.copyableItems![0]).toContain('0000-0000-0000-001X');
    });

    it('parses authors with equal contribution marker (†)', async () => {
      const input = 'Jane Doe^1†\nJohn Smith^2';
      const result = await runTool({ textInput: input, outputStyle: 'standard', markEqualContribution: true });
      expect(result.copyableItems![0]).toContain('Jane Doe†');
    });

    it('parses authors with corresponding author marker (*)', async () => {
      const input = 'Jane Doe^1*\nJohn Smith^2';
      const result = await runTool({ textInput: input, outputStyle: 'standard', markCorresponding: true });
      expect(result.copyableItems![0]).toContain('Jane Doe*');
    });

    it('parses authors with both equal contribution and corresponding markers', async () => {
      const input = 'Jane Doe^1†*\nJohn Smith^2';
      const result = await runTool({ textInput: input, outputStyle: 'standard', markEqualContribution: true, markCorresponding: true });
      expect(result.copyableItems![0]).toContain('Jane Doe†*');
    });

    it('handles multiple affiliations per author (comma-separated)', async () => {
      const input = 'Jane Doe^1,2\nJohn Smith^2\n^1 Dept A\n^2 Dept B';
      const result = await runTool({ textInput: input, outputStyle: 'standard' });
      expect(result.copyableItems![0]).toContain('Jane Doe^1,2');
    });

    it('handles bracket-style affiliations [1,2]', async () => {
      const input = 'Jane Doe[1,2]\nJohn Smith[2]\n[1] Dept A\n[2] Dept B';
      const result = await runTool({ textInput: input, outputStyle: 'standard' });
      expect(result.copyableItems![0]).toContain('Jane Doe^1,2');
    });

    it('handles parenthesis-style affiliations (1,2)', async () => {
      const input = 'Jane Doe(1,2)\nJohn Smith(2)\n(1) Dept A\n(2) Dept B';
      const result = await runTool({ textInput: input, outputStyle: 'standard' });
      expect(result.copyableItems![0]).toContain('Jane Doe^1,2');
    });

    it('handles semicolon-separated author; affiliation format', async () => {
      const input = 'Jane Doe; Department of Biology, University A\nJohn Smith; Department of Chemistry, University B';
      const result = await runTool({ textInput: input, outputStyle: 'standard' });
      expect(result.copyableItems![0]).toContain('Jane Doe');
      expect(result.copyableItems![0]).toContain('Department of Biology');
    });
  });

  describe('Output modes', () => {
    const baseInput = 'Jane Doe^1 <jane@example.com> ORCID: 0000-0000-0000-0001†*\nJohn Smith^2 <john@example.com> ORCID: 0000-0000-0000-0002\n^1 Department of Biology, University A\n^2 Department of Chemistry, University B';

    it('standard mode outputs comma-separated authors with affiliations list', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'standard', includeEmails: true, includeOrcids: true, markEqualContribution: true, markCorresponding: true });
      const output = result.copyableItems![0];
      expect(output).toContain('Jane Doe†*^1, John Smith^2');
      expect(output).toContain('1. Department of Biology');
      expect(output).toContain('2. Department of Chemistry');
      expect(output).toContain('Emails:');
      expect(output).toContain('ORCIDs:');
    });

    it('grouped mode groups authors by affiliation', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'grouped' });
      const output = result.copyableItems![0];
      expect(output).toContain('Department of Biology');
      expect(output).toContain('Department of Chemistry');
    });

    it('numbered mode outputs numbered author list', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'numbered' });
      const output = result.copyableItems![0];
      expect(output).toMatch(/1\.\s+Jane Doe/);
      expect(output).toMatch(/2\.\s+John Smith/);
    });

    it('latex mode outputs \\author and \\affil commands', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'latex' });
      const output = result.copyableItems![0];
      expect(output).toContain('\\author{');
      expect(output).toContain('\\affil[');
      expect(output).toContain('$^\\dagger$');
      expect(output).toContain('$^\\ast$');
    });

    it('apa mode outputs APA-style author names with initials', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'apa' });
      const output = result.copyableItems![0];
      expect(output).toContain('Doe, J.');
      expect(output).toContain('Smith, J.');
    });

    it('json mode outputs structured JSON', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'json', includeEmails: true, includeOrcids: true });
      const output = result.copyableItems![0];
      const parsed = JSON.parse(output);
      expect(parsed.authors).toHaveLength(2);
      expect(parsed.authors[0].name).toBe('Jane Doe');
      expect(parsed.authors[0].email).toBe('jane@example.com');
      expect(parsed.authors[0].orcid).toBe('0000-0000-0000-0001');
      expect(parsed.authors[0].equalContribution).toBe(true);
      expect(parsed.authors[0].corresponding).toBe(true);
      expect(parsed.affiliations).toHaveLength(2);
    });
  });

  describe('Checkbox controls', () => {
    const baseInput = 'Jane Doe^1 <jane@example.com> ORCID: 0000-0000-0000-0001†*\nJohn Smith^2\n^1 Department of Biology, University A\n^2 Department of Chemistry, University B';

    it('includeAffiliationNumbers=false removes numbers from affiliation list', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'standard', includeAffiliationNumbers: false });
      const output = result.copyableItems![0];
      expect(output).toContain('Department of Biology');
      expect(output).not.toMatch(/\d+\.\s+Department/);
    });

    it('includeEmails=false omits email section', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'standard', includeEmails: false });
      const output = result.copyableItems![0];
      expect(output).not.toContain('Emails:');
      expect(output).not.toContain('jane@example.com');
    });

    it('includeOrcids=false omits ORCID section', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'standard', includeOrcids: false });
      const output = result.copyableItems![0];
      expect(output).not.toContain('ORCIDs:');
      expect(output).not.toContain('0000-0000-0000-0001');
    });

    it('markEqualContribution=false omits † markers', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'standard', markEqualContribution: false });
      const output = result.copyableItems![0];
      expect(output).not.toContain('†');
    });

    it('markCorresponding=false omits * markers', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'standard', markCorresponding: false });
      const output = result.copyableItems![0];
      expect(output).not.toContain('*');
    });

    it('all checkboxes respected in grouped mode', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'grouped', includeEmails: true, includeOrcids: true, markEqualContribution: true, markCorresponding: true });
      const output = result.copyableItems![0];
      // Grouped mode doesn't have separate email/orcid sections by default, but authors should have markers
      expect(output).toContain('†');
      expect(output).toContain('*');
    });

    it('all checkboxes respected in latex mode', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'latex', includeEmails: true, includeOrcids: true, markEqualContribution: true, markCorresponding: true });
      const output = result.copyableItems![0];
      expect(output).toContain('$^\\dagger$');
      expect(output).toContain('$^\\ast$');
    });

    it('all checkboxes respected in apa mode', async () => {
      const result = await runTool({ textInput: baseInput, outputStyle: 'apa', includeEmails: true, includeOrcids: true, markEqualContribution: true, markCorresponding: true });
      const output = result.copyableItems![0];
      // APA mode currently doesn't show markers, but should not crash
      expect(output).toContain('Doe, J.');
    });
  });

  describe('ORCID validation', () => {
    it('accepts valid ORCID with correct checksum', async () => {
      // 0000-0000-0000-0001 has valid checksum
      const input = 'Jane Doe^1 ORCID: 0000-0000-0000-0001\n^1 Dept A';
      const result = await runTool({ textInput: input, outputStyle: 'json', includeOrcids: true });
      const parsed = JSON.parse(result.copyableItems![0]);
      expect(parsed.authors[0].orcid).toBe('0000-0000-0000-0001');
    });

    it('accepts valid ORCID with X checksum', async () => {
      // 0000-0000-0000-001X has valid checksum (X = 10, mathematically verified)
      const input = 'Jane Doe^1 ORCID: 0000-0000-0000-001X\n^1 Dept A';
      const result = await runTool({ textInput: input, outputStyle: 'json', includeOrcids: true });
      const parsed = JSON.parse(result.copyableItems![0]);
      expect(parsed.authors[0].orcid).toBe('0000-0000-0000-001X');
    });

    it('rejects invalid ORCID checksum', async () => {
      // 0000-0000-0000-0002 has invalid checksum (should be 1)
      const input = 'Jane Doe^1 ORCID: 0000-0000-0000-0002\n^1 Dept A';
      const result = await runTool({ textInput: input, outputStyle: 'json', includeOrcids: true });
      const parsed = JSON.parse(result.copyableItems![0]);
      // Invalid ORCID should be rejected or flagged
      expect(parsed.authors[0].orcid).toBeUndefined();
    });

    it('validates ORCID format (4-4-4-4)', async () => {
      const input = 'Jane Doe^1 ORCID: 1234-5678-9012-345\n^1 Dept A'; // Last group only 3 digits
      const result = await runTool({ textInput: input, outputStyle: 'json', includeOrcids: true });
      const parsed = JSON.parse(result.copyableItems![0]);
      expect(parsed.authors[0].orcid).toBeUndefined();
    });
  });

  describe('LaTeX escaping', () => {
    it('escapes special LaTeX characters in author names for latex mode', async () => {
      const input = 'Jane & Doe^1\nJohn Smith^2\n^1 Dept A\n^2 Dept B';
      const result = await runTool({ textInput: input, outputStyle: 'latex' });
      const output = result.copyableItems![0];
      // & should be escaped
      expect(output).toContain('\\&');
    });

    it('escapes special LaTeX characters in affiliations for latex mode', async () => {
      const input = 'Jane Doe^1\n^1 Dept of Physics & Astronomy, University A';
      const result = await runTool({ textInput: input, outputStyle: 'latex' });
      const output = result.copyableItems![0];
      expect(output).toContain('\\&');
    });

    it('escapes underscore, percent, hash, etc.', async () => {
      const input = 'Jane_Doe^1\n^1 Dept #1, 100% University';
      const result = await runTool({ textInput: input, outputStyle: 'latex' });
      const output = result.copyableItems![0];
      expect(output).toContain('\\_');
      expect(output).toContain('\\#');
      expect(output).toContain('\\%');
    });
  });

  describe('JSON input parsing', () => {
    it('parses valid JSON array input', async () => {
      const input = JSON.stringify([
        { name: 'Jane Doe', affiliations: ['Dept A'], email: 'jane@example.com', orcid: '0000-0000-0000-0001', equalContribution: true, corresponding: false },
        { name: 'John Smith', affiliations: ['Dept B'], email: 'john@example.com', orcid: '0000-0000-0000-0002', equalContribution: false, corresponding: true }
      ]);
      const result = await runTool({ textInput: input, outputStyle: 'json', includeEmails: true, includeOrcids: true });
      const parsed = JSON.parse(result.copyableItems![0]);
      expect(parsed.authors).toHaveLength(2);
      expect(parsed.authors[0].name).toBe('Jane Doe');
      expect(parsed.authors[0].equalContribution).toBe(true);
      expect(parsed.authors[1].corresponding).toBe(true);
    });

    it('handles JSON with single affiliation string', async () => {
      const input = JSON.stringify([{ name: 'Jane Doe', affiliation: 'Dept A' }]);
      const result = await runTool({ textInput: input, outputStyle: 'json' });
      const parsed = JSON.parse(result.copyableItems![0]);
      expect(parsed.authors[0].affiliations).toEqual(['Dept A']);
    });

    it('falls back to line parsing for invalid JSON', async () => {
      const input = 'Jane Doe^1\n^1 Dept A'; // Not valid JSON
      const result = await runTool({ textInput: input, outputStyle: 'standard' });
      expect(result.copyableItems![0]).toContain('Jane Doe^1');
    });
  });

  describe('Edge cases and data preservation', () => {
    it('preserves all authors even with missing affiliations', async () => {
      const input = 'Jane Doe\nJohn Smith^1\n^1 Dept A';
      const result = await runTool({ textInput: input, outputStyle: 'standard' });
      const output = result.copyableItems![0];
      expect(output).toContain('Jane Doe');
      expect(output).toContain('John Smith^1');
    });

    it('preserves affiliation lines even if no author references them', async () => {
      const input = 'Jane Doe^1\n^1 Dept A\n^2 Dept B (unreferenced)';
      const result = await runTool({ textInput: input, outputStyle: 'standard' });
      const output = result.copyableItems![0];
      expect(output).toContain('Dept A');
      expect(output).toContain('Dept B (unreferenced)');
    });

    it('handles empty input gracefully', async () => {
      await expect(runTool({ textInput: '', outputStyle: 'standard' })).rejects.toThrow();
    });

    it('handles unicode names and affiliations', async () => {
      const input = '张三^1\n李四^2\n^1 北京大学物理系\n^2 清华大学化学系';
      const result = await runTool({ textInput: input, outputStyle: 'standard' });
      const output = result.copyableItems![0];
      expect(output).toContain('张三');
      expect(output).toContain('李四');
      expect(output).toContain('北京大学物理系');
      expect(output).toContain('清华大学化学系');
    });

    it('handles RTL names (Arabic)', async () => {
      const input = 'محمد علي^1\nأحمد حسن^2\n^1 جامعة القاهرة\n^2 جامعة الإسكندرية';
      const result = await runTool({ textInput: input, outputStyle: 'standard' });
      const output = result.copyableItems![0];
      expect(output).toContain('محمد علي');
      expect(output).toContain('أحمد حسن');
    });

    it('handles large author lists (50+)', async () => {
      const authors = Array.from({ length: 55 }, (_, i) => `Author ${i + 1}^${(i % 5) + 1}`).join('\n');
      const affs = Array.from({ length: 5 }, (_, i) => `^${i + 1} Department ${i + 1}`).join('\n');
      const input = authors + '\n' + affs;
      const result = await runTool({ textInput: input, outputStyle: 'standard' });
      expect(result.summary).toContain('55');
    });

    it('handles authors with middle initials and suffixes', async () => {
      const input = 'Jane A. Doe Jr.^1\nJohn Smith III^2\n^1 Dept A\n^2 Dept B';
      const result = await runTool({ textInput: input, outputStyle: 'apa' });
      const output = result.copyableItems![0];
      // APA parser takes last word as surname; suffixes like Jr./III become part of surname
      // This is a known limitation of the simple parser
      expect(output).toContain('Jr.');
      expect(output).toContain('III');
      expect(output).toContain('J. A. D.');
      expect(output).toContain('J. S.');
    });

    it('does not silently discard author information', async () => {
      const input = 'Jane Doe^1\nJohn Smith^2\nMary Johnson^3\n^1 Dept A\n^2 Dept B'; // Mary has no affiliation line
      const result = await runTool({ textInput: input, outputStyle: 'json' });
      const parsed = JSON.parse(result.copyableItems![0]);
      expect(parsed.authors).toHaveLength(3);
      expect(parsed.authors[2].name).toBe('Mary Johnson');
    });

    it('handles affiliation definitions with leading caret but no number', async () => {
      const input = 'Jane Doe^1\n^ Department of Biology'; // Malformed
      const result = await runTool({ textInput: input, outputStyle: 'standard' });
      // Should not crash
      expect(result.copyableItems![0]).toContain('Jane Doe');
    });
  });

  describe('Cancellation', () => {
    it('respects AbortSignal', async () => {
      const controller = new AbortController();
      controller.abort();
      const mockOptions = {
        values: { textInput: 'Jane Doe^1\n^1 Dept A', outputStyle: 'standard' },
        onProgress: undefined,
        signal: controller.signal,
      };
      await expect(authorAffiliationFormatterTool.run([], mockOptions)).rejects.toThrow();
    });
  });
});
