import { describe, expect, it } from 'vitest';
import { sanitizeMarkdownHref, renderMarkdownToHtml } from '../utils/markdown';
import { mdPreviewTool } from './md-preview';

const runOpts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('mdPreviewTool & markdown renderer', () => {
  it('renders headings, formatting, lists, blockquotes, code, hr, links, and tables', () => {
    const md = [
      '# Main Title',
      '',
      'Paragraph with **bold**, *italic*, and `inline()` plus [Safe](https://example.com).',
      '',
      '> Quoted text',
      '',
      '- Item A',
      '- Item B',
      '',
      '1. First',
      '2. Second',
      '',
      '---',
      '',
      '```ts',
      'const x = 1 < 2;',
      '```',
      '',
      '| Col A | Col B |',
      '| --- | --- |',
      '| 1 | 2 |'
    ].join('\n');

    const html = renderMarkdownToHtml(md);
    expect(html).toContain('<h1>Main Title</h1>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<em>italic</em>');
    expect(html).toContain('<code>inline()</code>');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('<blockquote>');
    expect(html).toContain('<ul>');
    expect(html).toContain('<ol>');
    expect(html).toContain('<hr />');
    expect(html).toContain('<pre><code>const x = 1 &lt; 2;</code></pre>');
    expect(html).toContain('<table>');
  });

  it('escapes raw HTML, blocks javascript:/data: URLs, and never loads remote images', () => {
    expect(sanitizeMarkdownHref('javascript:alert(1)')).toBeNull();
    expect(sanitizeMarkdownHref('JAVASCRIPT:alert(1)')).toBeNull();
    expect(sanitizeMarkdownHref('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeMarkdownHref('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(sanitizeMarkdownHref('#section-1')).toBe('#section-1');

    const hostile = [
      '<script>alert(1)</script>',
      '<img src="https://evil.test/x.png" onerror="alert(1)">',
      '[click](javascript:alert(2))',
      '![remote](https://evil.test/pixel.png)'
    ].join('\n\n');

    const html = renderMarkdownToHtml(hostile);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=&quot;https://evil.test/x.png&quot; onerror=&quot;alert(1)&quot;&gt;');
  });

  it('produces sanitized previewHtml and standalone markdown-preview.html artifact', async () => {
    await expect(mdPreviewTool.run([], runOpts({ textInput: '   ' }))).rejects.toThrow();

    const res = await mdPreviewTool.run(
      [],
      runOpts({ textInput: '# Hello\n\n<script>alert(1)</script>\n\n[Bad](javascript:alert(1))' })
    );
    expect(res.previewHtml).toBeDefined();
    expect(res.previewHtml).not.toContain('<script>');
    expect(res.previewHtml).not.toContain('javascript:');
    expect(res.outputs[0].name).toBe('markdown-preview.html');
    const artifact = await res.outputs[0].blob.text();
    expect(artifact).toContain('<meta charset="UTF-8" />');
    expect(artifact).not.toContain('<script');
  });

  it('escapes link URLs once, supports titles, mailto, fragments, and blocks unsafe schemes', () => {
    const md = [
      '[Search](https://example.com/?a=1&b=2&c=3)',
      '[Quoted](https://example.com/?q="x"&tag=<y> "Title & Notes")',
      '[Mail](mailto:user@example.com?subject=Hi&body=Test)',
      '[Jump](#section-2)',
      '[BadJS](javascript:alert(1))',
      '[BadData](data:text/html,<script>alert(1)</script>)'
    ].join('\n\n');

    const html = renderMarkdownToHtml(md);
    expect(html).toContain('href="https://example.com/?a=1&amp;b=2&amp;c=3"');
    expect(html).not.toContain('&amp;amp;');
    expect(html).toContain('href="https://example.com/?q=&quot;x&quot;&amp;tag=&lt;y&gt;" title="Title &amp; Notes"');
    expect(html).toContain('href="mailto:user@example.com?subject=Hi&amp;body=Test"');
    expect(html).toContain('href="#section-2"');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('data:text/html');
    expect(html).toContain('<p>[BadJS]</p>');
    expect(html).toContain('<p>[BadData]</p>');
  });

  it('preserves trailing # in headings unless separated by whitespace', () => {
    const md = [
      '# C#',
      '# Heading ###',
      '## C++',
      '### Heading with trailing text'
    ].join('\n');

    const html = renderMarkdownToHtml(md);
    expect(html).toContain('<h1>C#</h1>');
    expect(html).toContain('<h1>Heading</h1>');
    expect(html).toContain('<h2>C++</h2>');
    expect(html).toContain('<h3>Heading with trailing text</h3>');
  });
});

