import { describe, expect, it } from 'vitest';
import { latexEscaperTool } from './latex-escaper';

const runTool = async (input: string, options: Record<string, unknown> = {}) => {
  const mockFile = new File([input], 'test.txt', { type: 'text/plain' });
  const result = await latexEscaperTool.run(
    [mockFile],
    {
      values: { mode: 'escape', preserveExisting: true, escapeUnicode: false, outputFormat: 'txt', ...options },
      onProgress: undefined,
      signal: undefined
    }
  );
  return result;
};

const runUnescapeTool = async (input: string, options: Record<string, unknown> = {}) => {
  const mockFile = new File([input], 'test.txt', { type: 'text/plain' });
  const result = await latexEscaperTool.run(
    [mockFile],
    {
      values: { mode: 'unescape', ...options },
      onProgress: undefined,
      signal: undefined
    }
  );
  return result;
};

describe('LaTeX Escaper', () => {
  describe('Escape mode', () => {
    it('escapes backslash to \\textbackslash{} without double-escaping braces', async () => {
      const result = await runTool('\\');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\textbackslash{}');
    });

    it('escapes tilde to \\textasciitilde{} without double-escaping braces', async () => {
      const result = await runTool('~');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\textasciitilde{}');
    });

    it('escapes caret to \\textasciicircum{} without double-escaping braces', async () => {
      const result = await runTool('^');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\textasciicircum{}');
    });

    it('escapes underscore', async () => {
      const result = await runTool('_');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\_');
    });

    it('escapes ampersand', async () => {
      const result = await runTool('&');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\&');
    });

    it('escapes percent', async () => {
      const result = await runTool('%');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\%');
    });

    it('escapes dollar', async () => {
      const result = await runTool('$');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\$');
    });

    it('escapes hash', async () => {
      const result = await runTool('#');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\#');
    });

    it('escapes open brace', async () => {
      const result = await runTool('{');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\{');
    });

    it('escapes close brace', async () => {
      const result = await runTool('}');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\}');
    });

    it('escapes double quote to two single quotes', async () => {
      const result = await runTool('"');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe("''");
    });

    it('escapes multiple special characters in a single pass', async () => {
      const result = await runTool('_&%$#{}~\\^"');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe("\\_\\&\\%\\$\\#\\{\\}\\textasciitilde{}\\textbackslash{}\\textasciicircum{}''");
    });
  });

  describe('Preserve existing sequences', () => {
    it('preserves already-escaped sequences verbatim', async () => {
      const result = await runTool('\\_ \\textbackslash{} \\textasciitilde{} \\{ \\}');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\_ \\textbackslash{} \\textasciitilde{} \\{ \\}');
    });

    it('handles mixed escaped and unescaped characters accurately', async () => {
      const result = await runTool('_ \\_ & \\& ~ \\textasciitilde{}');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\_ \\_ \\& \\& \\textasciitilde{} \\textasciitilde{}');
    });

    it('is idempotent on repeated escape runs when preserveExisting is enabled', async () => {
      const first = await runTool('A_1 & 100% \\ ~ ^');
      const firstOut = new TextDecoder().decode(await first.outputs[0].blob.arrayBuffer());
      const second = await runTool(firstOut);
      const secondOut = new TextDecoder().decode(await second.outputs[0].blob.arrayBuffer());
      expect(secondOut).toBe(firstOut);
    });
  });

  describe('Unicode escaping and unescaping', () => {
    it('escapes non-ASCII Unicode when enabled', async () => {
      const result = await runTool('αβγ', { escapeUnicode: true });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\char"03B1\\char"03B2\\char"03B3');
    });

    it('unescapes valid Unicode \\char"XXXX sequences and leaves invalid/surrogate ones intact', async () => {
      const result = await runUnescapeTool('A=\\char"0041, e=\\char"00E9, zh=\\char"4E2D, adj=\\char"0041\\char"00E9, bad=\\char"D800 \\char"110000 \\char"ZZZZ');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('A=A, e=é, zh=中, adj=Aé, bad=\\char"D800 \\char"110000 \\char"ZZZZ');
    });

    it('does not escape ASCII when Unicode escaping enabled', async () => {
      const result = await runTool('Hello', { escapeUnicode: true });
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('Hello');
    });
  });

  describe('Unescape mode', () => {
    it('unescapes backslash', async () => {
      const result = await runUnescapeTool('\\textbackslash{}');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('\\');
    });

    it('unescapes tilde', async () => {
      const result = await runUnescapeTool('\\textasciitilde{}');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('~');
    });

    it('unescapes caret', async () => {
      const result = await runUnescapeTool('\\textasciicircum{}');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('^');
    });

    it('unescapes underscore', async () => {
      const result = await runUnescapeTool('\\_');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('_');
    });

    it('unescapes ampersand', async () => {
      const result = await runUnescapeTool('\\&');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('&');
    });

    it('unescapes percent', async () => {
      const result = await runUnescapeTool('\\%');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('%');
    });

    it('unescapes dollar', async () => {
      const result = await runUnescapeTool('\\$');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('$');
    });

    it('unescapes hash', async () => {
      const result = await runUnescapeTool('\\#');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('#');
    });

    it('unescapes braces', async () => {
      const result = await runUnescapeTool('\\{\\}');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('{}');
    });

    it('unescapes double quotes', async () => {
      const result = await runUnescapeTool("''");
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('"');
    });
  });

  describe('Quote conversion', () => {
    it('converts double quotes to two single quotes', async () => {
      const result = await runTool('"Hello"');
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe("''Hello''");
    });

    it('unescapes two single quotes back to double quote', async () => {
      const result = await runUnescapeTool("''Hello''");
      const content = new TextDecoder().decode(await result.outputs[0].blob.arrayBuffer());
      expect(content).toBe('"Hello"');
    });
  });

  describe('Output format', () => {
    it('outputs .tex when format is tex', async () => {
      const result = await runTool('test', { outputFormat: 'tex' });
      expect(result.outputs[0].name).toBe('latex-escaped.tex');
    });

    it('outputs .txt when format is txt', async () => {
      const result = await runTool('test', { outputFormat: 'txt' });
      expect(result.outputs[0].name).toBe('latex-escaped.txt');
    });
  });

  describe('Error handling', () => {
    it('throws on empty input', async () => {
      await expect(runTool('')).rejects.toThrow('No input data');
    });
  });
});
