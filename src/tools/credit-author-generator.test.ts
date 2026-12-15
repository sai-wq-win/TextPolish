import { describe, it, expect } from 'vitest';
import { creditAuthorGeneratorTool } from './credit-author-generator';

describe('CRediT Author Contribution Generator', () => {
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
    return creditAuthorGeneratorTool.run(files, mockOptions);
  };

  describe('Basic generation', () => {
    it('generates statement format with default authors', async () => {
      const result = await runTool({ creditAuthorCount: '3', creditOutputFormat: 'statement' });
      expect(result.copyableItems![0]).toContain('CRediT Author Statement');
      expect(result.copyableItems![0]).toContain('Author 1:');
      expect(result.copyableItems![0]).toContain('Author 2:');
      expect(result.copyableItems![0]).toContain('Author 3:');
    });

    it('generates table format (TSV) without decorative header', async () => {
      const result = await runTool({ creditAuthorCount: '2', creditOutputFormat: 'table' });
      const output = result.copyableItems![0];
      // Should not have decorative header
      expect(output).not.toContain('CONTRIBUTION TABLE (TSV)');
      expect(output).not.toContain('=========================');
      // Should have valid TSV header
      expect(output).toContain('Author\tConceptualization\tMethodology');
    });

    it('generates JSON format without decorative header', async () => {
      const result = await runTool({ creditAuthorCount: '2', creditOutputFormat: 'json' });
      const output = result.copyableItems![0];
      // Should not have decorative header
      expect(output).not.toContain('STRUCTURED JSON');
      expect(output).not.toContain('===============');
      // Should be valid JSON
      const parsed = JSON.parse(output);
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed.length).toBe(2);
    });

    it('generates all formats', async () => {
      const result = await runTool({ creditAuthorCount: '2', creditOutputFormat: 'all' });
      // copyableItems should have 3 items: statement, table, json
      expect(result.copyableItems!.length).toBe(3);
      expect(result.copyableItems![0]).toContain('CRediT Author Statement');
      expect(result.copyableItems![1]).toContain('Author\t');
      const parsed = JSON.parse(result.copyableItems![2]);
      expect(Array.isArray(parsed)).toBe(true);
    });
  });

  describe('Custom author data from JSON input', () => {
    it('uses provided JSON author data', async () => {
      const authorsJson = JSON.stringify([
        { name: 'Jane Doe', roles: ['conceptualization', 'writing-original'] },
        { name: 'John Smith', roles: ['methodology', 'software'] }
      ]);
      const result = await runTool({ 
        creditAuthorCount: '2', 
        creditOutputFormat: 'statement',
        creditAuthorsJson: authorsJson
      });
      expect(result.copyableItems![0]).toContain('Jane Doe: Conceptualization, Writing – Original Draft');
      expect(result.copyableItems![0]).toContain('John Smith: Methodology, Software');
    });

    it('ignores invalid roles in JSON', async () => {
      const authorsJson = JSON.stringify([
        { name: 'Jane Doe', roles: ['conceptualization', 'invalid-role'] }
      ]);
      const result = await runTool({ 
        creditAuthorCount: '1', 
        creditOutputFormat: 'statement',
        creditAuthorsJson: authorsJson
      });
      expect(result.copyableItems![0]).toContain('Jane Doe: Conceptualization');
      expect(result.copyableItems![0]).not.toContain('invalid-role');
    });

    it('rejects missing author names in JSON', async () => {
      const authorsJson = JSON.stringify([
        { name: '', roles: ['conceptualization'] },
        { name: 'John Smith', roles: ['methodology'] }
      ]);
      await expect(runTool({ 
        creditAuthorCount: '2', 
        creditOutputFormat: 'statement',
        creditAuthorsJson: authorsJson
      })).rejects.toThrow('Author entry must have a non-empty name');
    });

    it('rejects invalid JSON in author data', async () => {
      await expect(runTool({ 
        creditAuthorCount: '2', 
        creditOutputFormat: 'statement',
        creditAuthorsJson: 'invalid json'
      })).rejects.toThrow('Invalid JSON in author data');
    });

    it('rejects non-array JSON', async () => {
      const authorsJson = JSON.stringify({ name: 'Jane Doe', roles: ['conceptualization'] });
      await expect(runTool({ 
        creditAuthorCount: '1', 
        creditOutputFormat: 'statement',
        creditAuthorsJson: authorsJson
      })).rejects.toThrow('Author data must be a JSON array');
    });

    it('preserves all supplied authors (does not truncate to authorCount)', async () => {
      const authorsJson = JSON.stringify([
        { name: 'Author 1', roles: ['conceptualization'] },
        { name: 'Author 2', roles: ['methodology'] },
        { name: 'Author 3', roles: ['software'] },
        { name: 'Author 4', roles: ['validation'] },
        { name: 'Author 5', roles: ['writing-original'] }
      ]);
      const result = await runTool({ 
        creditAuthorCount: '2', // Default is 2, but we provide 5 authors
        creditOutputFormat: 'statement',
        creditAuthorsJson: authorsJson
      });
      expect(result.copyableItems![0]).toContain('Author 1:');
      expect(result.copyableItems![0]).toContain('Author 2:');
      expect(result.copyableItems![0]).toContain('Author 3:');
      expect(result.copyableItems![0]).toContain('Author 4:');
      expect(result.copyableItems![0]).toContain('Author 5:');
      // Should have 5 authors, not truncated to 2
      const authorCount = (result.copyableItems![0].match(/Author \d+:/g) || []).length;
      expect(authorCount).toBe(5);
    });
  });

  describe('Author count validation', () => {
    it('rejects author count of 0', async () => {
      await expect(runTool({ creditAuthorCount: '0', creditOutputFormat: 'statement' })).rejects.toThrow('Author count must be between 1 and 20');
    });

    it('rejects author count > 20', async () => {
      await expect(runTool({ creditAuthorCount: '50', creditOutputFormat: 'statement' })).rejects.toThrow('Author count must be between 1 and 20');
    });

    it('rejects NaN author count', async () => {
      await expect(runTool({ creditAuthorCount: 'NaN', creditOutputFormat: 'statement' })).rejects.toThrow('Invalid author count: must be a finite number');
    });

    it('rejects negative author count', async () => {
      await expect(runTool({ creditAuthorCount: '-5', creditOutputFormat: 'statement' })).rejects.toThrow('Author count must be between 1 and 20');
    });

    it('handles missing author count (uses default)', async () => {
      const result = await runTool({ creditOutputFormat: 'statement' });
      expect(result.copyableItems![0]).toContain('Author 1:');
      expect(result.copyableItems![0]).toContain('Author 2:');
    });

    it('accepts valid author count at boundaries', async () => {
      const result1 = await runTool({ creditAuthorCount: '1', creditOutputFormat: 'statement' });
      expect(result1.copyableItems![0]).toContain('Author 1:');
      expect(result1.copyableItems![0]).not.toContain('Author 2:');

      const result20 = await runTool({ creditAuthorCount: '20', creditOutputFormat: 'statement' });
      const authorCount = (result20.copyableItems![0].match(/Author \d+:/g) || []).length;
      expect(authorCount).toBe(20);
    });
  });

  describe('TSV escaping', () => {
    it('escapes tabs in author names', async () => {
      const authorsJson = JSON.stringify([{ name: 'Jane\tDoe', roles: ['conceptualization'] }]);
      const result = await runTool({ 
        creditAuthorCount: '1', 
        creditOutputFormat: 'table',
        creditAuthorsJson: authorsJson
      });
      // Tab should be replaced with space
      expect(result.copyableItems![0]).toContain('Jane Doe');
    });

    it('escapes newlines in author names', async () => {
      const authorsJson = JSON.stringify([{ name: 'Jane\nDoe', roles: ['conceptualization'] }]);
      const result = await runTool({ 
        creditAuthorCount: '1', 
        creditOutputFormat: 'table',
        creditAuthorsJson: authorsJson
      });
      expect(result.copyableItems![0]).toContain('Jane Doe');
    });

    it('escapes carriage returns in author names', async () => {
      const authorsJson = JSON.stringify([{ name: 'Jane\rDoe', roles: ['conceptualization'] }]);
      const result = await runTool({ 
        creditAuthorCount: '1', 
        creditOutputFormat: 'table',
        creditAuthorsJson: authorsJson
      });
      expect(result.copyableItems![0]).toContain('Jane Doe');
    });

    it('escapes double quotes in author names', async () => {
      const authorsJson = JSON.stringify([{ name: 'Jane "J" Doe', roles: ['conceptualization'] }]);
      const result = await runTool({ 
        creditAuthorCount: '1', 
        creditOutputFormat: 'table',
        creditAuthorsJson: authorsJson
      });
      // Double quotes should be doubled
      expect(result.copyableItems![0]).toContain('Jane ""J"" Doe');
    });

    it('escapes leading formula characters', async () => {
      const authorsJson = JSON.stringify([{ name: '=SUM(A1)', roles: ['conceptualization'] }]);
      const result = await runTool({ 
        creditAuthorCount: '1', 
        creditOutputFormat: 'table',
        creditAuthorsJson: authorsJson
      });
      // Leading = should be prefixed with '
      expect(result.copyableItems![0]).toContain("'=SUM(A1)");
    });

    it('escapes leading + in author names', async () => {
      const authorsJson = JSON.stringify([{ name: '+123', roles: ['conceptualization'] }]);
      const result = await runTool({ 
        creditAuthorCount: '1', 
        creditOutputFormat: 'table',
        creditAuthorsJson: authorsJson
      });
      expect(result.copyableItems![0]).toContain("'+123");
    });

    it('escapes leading - in author names', async () => {
      const authorsJson = JSON.stringify([{ name: '-test', roles: ['conceptualization'] }]);
      const result = await runTool({ 
        creditAuthorCount: '1', 
        creditOutputFormat: 'table',
        creditAuthorsJson: authorsJson
      });
      expect(result.copyableItems![0]).toContain("'-test");
    });

    it('escapes leading @ in author names', async () => {
      const authorsJson = JSON.stringify([{ name: '@user', roles: ['conceptualization'] }]);
      const result = await runTool({ 
        creditAuthorCount: '1', 
        creditOutputFormat: 'table',
        creditAuthorsJson: authorsJson
      });
      expect(result.copyableItems![0]).toContain("'@user");
    });
  });

  describe('JSON output validation', () => {
    it('produces valid JSON that can be parsed', async () => {
      const authorsJson = JSON.stringify([
        { name: 'Jane Doe', roles: ['conceptualization', 'writing-original'] },
        { name: 'John Smith', roles: ['methodology', 'software'] }
      ]);
      const result = await runTool({ 
        creditAuthorCount: '2', 
        creditOutputFormat: 'json',
        creditAuthorsJson: authorsJson
      });
      const output = result.copyableItems![0];
      // Should be valid JSON
      const parsed = JSON.parse(output);
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed.length).toBe(2);
      expect(parsed[0].name).toBe('Jane Doe');
      expect(parsed[0].roles).toHaveLength(2);
      expect(parsed[0].roles[0].id).toBe('conceptualization');
      expect(parsed[0].roles[0].label).toBe('Conceptualization');
    });
  });

  describe('Outputs', () => {
    it('produces correct output files for statement format', async () => {
      const result = await runTool({ creditAuthorCount: '2', creditOutputFormat: 'statement' });
      expect(result.outputs.some(o => o.name === 'credit-statement.txt')).toBe(true);
    });

    it('produces correct output files for table format', async () => {
      const result = await runTool({ creditAuthorCount: '2', creditOutputFormat: 'table' });
      expect(result.outputs.some(o => o.name === 'credit-table.tsv')).toBe(true);
      // Verify the blob content is valid TSV
      const tableOutput = result.outputs.find(o => o.name === 'credit-table.tsv')!;
      const text = await tableOutput.blob.text();
      expect(text).toContain('Author\tConceptualization\tMethodology');
    });

    it('produces correct output files for json format', async () => {
      const result = await runTool({ creditAuthorCount: '2', creditOutputFormat: 'json' });
      expect(result.outputs.some(o => o.name === 'credit-contributions.json')).toBe(true);
      // Verify the blob content is valid JSON
      const jsonOutput = result.outputs.find(o => o.name === 'credit-contributions.json')!;
      const text = await jsonOutput.blob.text();
      const parsed = JSON.parse(text);
      expect(Array.isArray(parsed)).toBe(true);
    });

    it('produces all output files for all format', async () => {
      const result = await runTool({ creditAuthorCount: '2', creditOutputFormat: 'all' });
      expect(result.outputs.some(o => o.name === 'credit-statement.txt')).toBe(true);
      expect(result.outputs.some(o => o.name === 'credit-table.tsv')).toBe(true);
      expect(result.outputs.some(o => o.name === 'credit-contributions.json')).toBe(true);
    });
  });

  describe('Edge cases', () => {
    it('handles empty input (no JSON, uses defaults)', async () => {
      const result = await runTool({ creditAuthorCount: '2', creditOutputFormat: 'statement' });
      expect(result.copyableItems![0]).toBeDefined();
    });

    it('handles unicode author names', async () => {
      const authorsJson = JSON.stringify([{ name: '张三', roles: ['conceptualization'] }]);
      const result = await runTool({ 
        creditAuthorCount: '1', 
        creditOutputFormat: 'statement',
        creditAuthorsJson: authorsJson
      });
      expect(result.copyableItems![0]).toContain('张三');
    });

    it('handles RTL author names', async () => {
      const authorsJson = JSON.stringify([{ name: 'محمد علي', roles: ['conceptualization'] }]);
      const result = await runTool({ 
        creditAuthorCount: '1', 
        creditOutputFormat: 'statement',
        creditAuthorsJson: authorsJson
      });
      expect(result.copyableItems![0]).toContain('محمد علي');
    });
  });

  describe('Cancellation', () => {
    it('respects AbortSignal', async () => {
      const controller = new AbortController();
      controller.abort();
      const mockOptions = {
        values: { creditAuthorCount: '2', creditOutputFormat: 'statement' },
        onProgress: undefined,
        signal: controller.signal,
      };
      await expect(creditAuthorGeneratorTool.run([], mockOptions)).rejects.toThrow();
    });
  });
});