import { describe, expect, it } from 'vitest';
import { latexTableGeneratorTool } from './latex-table-generator';

const runToolWithInput = async (input: string, options: Record<string, unknown> = {}) => {
  // Use .txt extension to avoid file type detection issues
  const mockFile = new File([input], 'test.txt', { type: 'text/plain' });
  const result = await latexTableGeneratorTool.run(
    [mockFile],
    {
      values: { inputFormat: 'auto', ...options },
      onProgress: undefined,
      signal: undefined
    }
  );
  return result;
};

describe('LaTeX Table Generator', () => {
  describe('CSV parsing', () => {
    it('parses basic CSV with headers', async () => {
      const csv = `Name,Age,City
John,30,New York
Jane,25,Los Angeles`;
      const result = await runToolWithInput(csv);
      expect(result.outputs[0].name).toBe('latex-table.tex');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('John');
      expect(content).toContain('Jane');
      expect(content).toContain('New York');
    });

    it('parses CSV with quoted fields containing commas', async () => {
      const csv = `Name,Description
"Smith, John","A person, with comma"
"Doe, Jane","Another, description"`;
      const result = await runToolWithInput(csv);
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('Smith, John');
      expect(content).toContain('A person, with comma');
    });

    it('parses CSV with escaped quotes', async () => {
      const csv = `Name,Quote
John,"He said \"Hello\""`;
      const result = await runToolWithInput(csv);
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('He said');
    });

    it('handles uneven row lengths', async () => {
      const csv = `A,B,C
1,2
3,4,5,6`;
      const result = await runToolWithInput(csv);
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('1');
      expect(content).toContain('3');
    });

    it('detects delimiter automatically', async () => {
      const tsv = `A\tB\tC
1\t2\t3`;
      const result = await runToolWithInput(tsv, { inputFormat: 'auto' });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('1');
      expect(content).toContain('2');
      expect(content).toContain('3');
    });

    it('handles semicolon delimiter', async () => {
      const csv = `A;B;C
1;2;3`;
      const result = await runToolWithInput(csv, { delimiter: ';' });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('1');
      expect(content).toContain('2');
      expect(content).toContain('3');
    });

    it('skips empty rows when enabled', async () => {
      const csv = `A,B
1,2

3,4`;
      const result = await runToolWithInput(csv, { skipEmptyRows: true });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      // Should have 2 data rows (1,2 and 3,4) + header
      expect(content.split('\\\\').length - 1).toBe(3); // header + 2 data rows
    });
  });

  describe('Markdown table parsing', () => {
    it('parses basic Markdown table', async () => {
      const md = `| Name | Age |
| ---- | --- |
| John | 30 |
| Jane | 25 |`;
      const result = await runToolWithInput(md, { inputFormat: 'markdown' });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('John');
      expect(content).toContain('Jane');
    });

    it('handles escaped pipes in cells', async () => {
      const md = `| Col1 | Col2 |
| ---- | ---- |
| A \\| B | C |
| D | E \\| F |`;
      const result = await runToolWithInput(md, { inputFormat: 'markdown' });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('A | B');
      expect(content).toContain('E | F');
    });

    it('handles tables without separator line', async () => {
      const md = `| A | B |
| 1 | 2 |
| 3 | 4 |`;
      const result = await runToolWithInput(md, { inputFormat: 'markdown' });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('1');
      expect(content).toContain('3');
    });
  });

  describe('Alignment handling', () => {
    it('uses default left alignment', async () => {
      const csv = `A,B
1,2`;
      const result = await runToolWithInput(csv, { alignment: 'left' });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('ll');
    });

    it('uses center alignment', async () => {
      const csv = `A,B
1,2`;
      const result = await runToolWithInput(csv, { alignment: 'center' });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('cc');
    });

    it('uses right alignment', async () => {
      const csv = `A,B
1,2`;
      const result = await runToolWithInput(csv, { alignment: 'right' });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('rr');
    });

    it('handles custom alignment lcr', async () => {
      const csv = `A,B,C
1,2,3`;
      const result = await runToolWithInput(csv, { alignment: 'mixed', customAlignment: 'lcr' });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('lcr');
    });

    it('handles custom alignment with vertical separators l|c|r', async () => {
      const csv = `A,B,C
1,2,3`;
      const result = await runToolWithInput(csv, { alignment: 'mixed', customAlignment: 'l|c|r' });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('l|c|r');
    });

    it('rejects invalid alignment characters', async () => {
      const csv = `A,B
1,2`;
      await expect(runToolWithInput(csv, { alignment: 'mixed', customAlignment: 'lcrx' })).rejects.toThrow('Invalid alignment');
    });

    it('rejects alignment with wrong column count', async () => {
      const csv = `A,B
1,2`;
      await expect(runToolWithInput(csv, { alignment: 'mixed', customAlignment: 'lcr' })).rejects.toThrow('Alignment specification has 3 columns but table has 2 columns');
    });

    it('preserves vertical separators in LaTeX output', async () => {
      const csv = `A,B,C
1,2,3`;
      const result = await runToolWithInput(csv, { alignment: 'mixed', customAlignment: 'l|c|r' });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      // Should have | in the column spec
      expect(content).toContain('l|c|r');
    });
  });

  describe('Caption and label', () => {
    it('includes caption in output', async () => {
      const csv = `A,B
1,2`;
      const result = await runToolWithInput(csv, { caption: 'Test Table', label: 'tab:test' });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('Test Table');
      expect(content).toContain('tab:test');
    });

    it('includes label without caption', async () => {
      const csv = `A,B
1,2`;
      const result = await runToolWithInput(csv, { label: 'tab:test' });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('tab:test');
    });
  });

  describe('Booktabs and table environment', () => {
    it('generates booktabs output when enabled', async () => {
      const csv = `A,B
1,2`;
      const result = await runToolWithInput(csv, { useBooktabs: true });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('\\toprule');
      expect(content).toContain('\\midrule');
      expect(content).toContain('\\bottomrule');
      expect(content).toContain('booktabs');
    });

    it('generates standard output without booktabs', async () => {
      const csv = `A,B
1,2`;
      const result = await runToolWithInput(csv, { useBooktabs: false });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('\\hline');
      expect(content).not.toContain('\\toprule');
    });

    it('wraps in table environment when enabled', async () => {
      const csv = `A,B
1,2`;
      const result = await runToolWithInput(csv, { tableEnvironment: true });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('\\begin{table}');
      expect(content).toContain('\\end{table}');
    });
  });

  describe('LaTeX escaping', () => {
    it('escapes special characters in cell content', async () => {
      const csv = `A,B
"Special & % $ # _ { } ~ ^ \\","Test"`;
      const result = await runToolWithInput(csv);
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('\\&');
      expect(content).toContain('\\%');
      expect(content).toContain('\\$');
    });
  });

  describe('Error handling', () => {
    it('throws on empty input', async () => {
      await expect(runToolWithInput('')).rejects.toThrow('No input data');
    });

    it('throws on empty table data', async () => {
      await expect(runToolWithInput('not a table')).rejects.toThrow('No table data found');
    });

    it('throws on invalid alignment', async () => {
      const csv = `A,B
1,2`;
      await expect(runToolWithInput(csv, { alignment: 'mixed', customAlignment: 'lcrx' })).rejects.toThrow('Invalid alignment');
    });

    it('throws on alignment column count mismatch', async () => {
      const csv = `A,B
1,2`;
      await expect(runToolWithInput(csv, { alignment: 'mixed', customAlignment: 'lcr' })).rejects.toThrow('Alignment specification has 3 columns but table has 2 columns');
    });
  });

  describe('Audit regression fixes', () => {
    it('preserves newlines inside quoted CSV fields without splitting into extra rows', async () => {
      const csv = 'Name,Notes\n"Alice","Line 1\nLine 2"\n"Bob","Single"';
      const result = await runToolWithInput(csv);
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content.split('\\\\').length - 1).toBe(3); // 1 header + 2 data rows
      expect(content).toContain('Line 1\nLine 2');
    });

    it('normalizes uppercase custom alignments like LCR and L|C|R consistently', async () => {
      const csv = 'A,B,C\n1,2,3';
      const r1 = await runToolWithInput(csv, { alignment: 'mixed', customAlignment: 'LCR' });
      const c1 = new TextDecoder().decode(await r1.outputs[0].blob.arrayBuffer());
      expect(c1).toContain('\\begin{tabular}{lcr}');

      const r2 = await runToolWithInput(csv, { alignment: 'mixed', customAlignment: 'L|C|R' });
      const c2 = new TextDecoder().decode(await r2.outputs[0].blob.arrayBuffer());
      expect(c2).toContain('\\begin{tabular}{l|c|r}');
    });

    it('escapes backslashes, tildes, and carets in cells without double-escaping braces', async () => {
      const csv = 'Symbol,Meaning\n\\,Backslash\n~,Tilde\n^,Caret';
      const result = await runToolWithInput(csv);
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toContain('\\textbackslash{}');
      expect(content).toContain('\\textasciitilde{}');
      expect(content).toContain('\\textasciicircum{}');
      expect(content).not.toContain('\\textbackslash\\{\\}');
    });
  });
});
