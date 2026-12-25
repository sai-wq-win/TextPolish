import { describe, expect, it } from 'vitest';
import { mdToPlainTextTool, markdownToPlainText } from './md-to-plain-text';

function mdFile(content: string): File {
  return new File([content], 'doc.md', { type: 'text/markdown;charset=utf-8' });
}

describe('md-to-plain-text (logic)', () => {
  it('strips headers', () => {
    expect(markdownToPlainText('# Heading 1')).toBe('Heading 1');
    expect(markdownToPlainText('## Heading 2')).toBe('Heading 2');
    expect(markdownToPlainText('###### Heading 6')).toBe('Heading 6');
  });

  it('strips setext headers', () => {
    expect(markdownToPlainText('Title\n===')).toBe('Title');
    expect(markdownToPlainText('Subtitle\n---')).toBe('Subtitle');
  });

  it('strips bold and italic', () => {
    expect(markdownToPlainText('**bold**')).toBe('bold');
    expect(markdownToPlainText('__bold__')).toBe('bold');
    expect(markdownToPlainText('*italic*')).toBe('italic');
    expect(markdownToPlainText('_italic_')).toBe('italic');
  });

  it('strips inline code', () => {
    expect(markdownToPlainText('`code`')).toBe('code');
  });

  it('strips links and images', () => {
    expect(markdownToPlainText('[click here](https://example.org)')).toBe('click here');
    expect(markdownToPlainText('[ref][ref1]\n\n[ref1]: https://example.org')).toBe('ref');
    expect(markdownToPlainText('![alt text](image.png)')).toBe('alt text');
  });

  it('strips fenced code blocks', () => {
    const md = 'intro\n```js\nconst x = 1;\n```\noutro';
    expect(markdownToPlainText(md)).toBe('intro\noutro');
  });

  it('strips blockquotes', () => {
    expect(markdownToPlainText('> quoted text')).toBe('quoted text');
    expect(markdownToPlainText('> > nested')).toBe('nested');
  });

  it('strips lists', () => {
    expect(markdownToPlainText('- item one\n- item two')).toBe('item one\nitem two');
    expect(markdownToPlainText('1. first\n2. second')).toBe('first\nsecond');
    expect(markdownToPlainText('* bullet')).toBe('bullet');
    expect(markdownToPlainText('+ plus')).toBe('plus');
  });

  it('strips horizontal rules', () => {
    expect(markdownToPlainText('text\n---\nmore')).toBe('text\nmore');
    expect(markdownToPlainText('text\n***\nmore')).toBe('text\nmore');
  });

  it('strips tables', () => {
    const md = '| Col1 | Col2 |\n|------|------|\n| A | B |\n| C | D |';
    expect(markdownToPlainText(md)).toContain('Col1');
    expect(markdownToPlainText(md)).toContain('Col2');
    expect(markdownToPlainText(md)).toContain('A');
    expect(markdownToPlainText(md)).toContain('B');
  });

  it('strips HTML tags', () => {
    expect(markdownToPlainText('<b>bold</b> and <i>italic</i>')).toBe('bold and italic');
  });

  it('handles empty input', () => {
    expect(markdownToPlainText('')).toBe('');
    expect(markdownToPlainText('   ')).toBe('');
  });

  it('collapses multiple blank lines', () => {
    expect(markdownToPlainText('a\n\n\n\nb')).toBe('a\n\nb');
  });

  it('round-trips complex markdown', () => {
    const md = '# Title\n\nSome **bold** and *italic* text.\n\n- Item 1\n- Item 2\n\n[Link](https://example.org)\n\n```\ncode block\n```\n\n> A quote\n';
    const result = markdownToPlainText(md);
    expect(result).toContain('Title');
    expect(result).toContain('bold');
    expect(result).toContain('italic');
    expect(result).toContain('Item 1');
    expect(result).toContain('Link');
    expect(result).toContain('A quote');
    expect(result).not.toContain('**');
    expect(result).not.toContain('```');
    expect(result).not.toContain('> ');
  });
});

describe('md-to-plain-text (tool contract)', () => {
  it('handles empty input gracefully', async () => {
    const result = await mdToPlainTextTool.run([mdFile('')], {
      values: { markdown: '', preserveLineBreaks: 'true' },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('No Markdown input provided');
  });

  it('converts markdown file to plain text', async () => {
    const result = await mdToPlainTextTool.run([mdFile('# Hello\n\n**World**')], {
      values: { markdown: '', preserveLineBreaks: 'true' },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(1);
    expect(result.previewText).toContain('Hello');
    expect(result.previewText).toContain('World');
    expect(result.previewText).not.toContain('#');
    expect(result.previewText).not.toContain('**');
  });

  it('uses textarea input when no file selected', async () => {
    const result = await mdToPlainTextTool.run([], {
      values: { markdown: '# Test\n\ncontent', preserveLineBreaks: 'true' },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(1);
    expect(result.previewText).toContain('Test');
    expect(result.previewText).toContain('content');
  });

  it('preserves line breaks when option enabled', async () => {
    const result = await mdToPlainTextTool.run([mdFile('line1\n\nline2')], {
      values: { markdown: '', preserveLineBreaks: 'true' },
      signal: undefined
    });
    const text = await result.outputs[0].blob.text();
    expect(text).toContain('line1');
    expect(text).toContain('line2');
  });

  it('collapses line breaks when option disabled', async () => {
    const result = await mdToPlainTextTool.run([mdFile('line1\nline2')], {
      values: { markdown: '', preserveLineBreaks: 'false' },
      signal: undefined
    });
    const text = await result.outputs[0].blob.text();
    expect(text).toContain('line1');
    expect(text).toContain('line2');
    // Should not contain a newline between them
    const lines = text.split('\n');
    expect(lines.length).toBe(1);
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      mdToPlainTextTool.run([mdFile('# test')], {
        values: { markdown: '', preserveLineBreaks: 'true' },
        signal: controller.signal
      })
    ).rejects.toThrow(/Abort|Cancelled/);
  });
});
