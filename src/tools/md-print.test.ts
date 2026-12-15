import { describe, expect, it } from 'vitest';
import { mdPrintTool } from './md-print';

const runOpts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('mdPrintTool', () => {
  it('generates self-contained print-ready HTML with @page and @media print CSS', async () => {
    const res = await mdPrintTool.run(
      [],
      runOpts({
        title: 'Annual Report <2026>',
        pageBreakHeadings: true,
        textInput: '# Chapter 1\n\nBody text with **emphasis**.\n\n| A | B |\n| --- | --- |\n| 1 | 2 |'
      })
    );

    expect(res.outputs).toHaveLength(1);
    expect(res.outputs[0].name).toBe('markdown-print.html');

    const html = await res.outputs[0].blob.text();
    expect(html).toContain('<title>Annual Report &lt;2026&gt;</title>');
    expect(html).toContain('@page');
    expect(html).toContain('@media print');
    expect(html).toContain('break-before: page');
    expect(html).toContain('<h1>Chapter 1</h1>');
    expect(html).toContain('<table>');
    expect(html).not.toContain('https://fonts.googleapis.com');
    expect(html).not.toContain('<script');
  });

  it('escapes hostile HTML and rejects empty input', async () => {
    await expect(mdPrintTool.run([], runOpts({ textInput: '' }))).rejects.toThrow();

    const res = await mdPrintTool.run(
      [],
      runOpts({
        title: 'Safe',
        pageBreakHeadings: false,
        textInput: '<script>alert(1)</script>\n\n[x](javascript:alert(1))'
      })
    );
    const html = await res.outputs[0].blob.text();
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

