import { describe, expect, it } from 'vitest';
import { markdownLinkExtractorTool, extractMarkdownLinks } from './markdown-link-extractor';

function mdFile(content: string): File {
  return new File([content], 'doc.md', { type: 'text/markdown;charset=utf-8' });
}

describe('markdown-link-extractor (logic)', () => {
  it('extracts inline links', () => {
    const { links } = extractMarkdownLinks('See [Google](https://google.com) and [Example](https://example.org).', {});
    expect(links).toHaveLength(2);
    expect(links[0]).toMatchObject({ text: 'Google', url: 'https://google.com', type: 'external', source: 'inline' });
    expect(links[1]).toMatchObject({ text: 'Example', url: 'https://example.org', type: 'external', source: 'inline' });
  });

  it('extracts autolinks', () => {
    const { links } = extractMarkdownLinks('Contact <mailto:hello@example.org> or visit <https://site.com>.');
    expect(links).toHaveLength(2);
    expect(links[0]).toMatchObject({ text: 'mailto:hello@example.org', url: 'mailto:hello@example.org', type: 'mailto', source: 'autolink' });
    expect(links[1]).toMatchObject({ text: 'https://site.com', url: 'https://site.com', type: 'external', source: 'autolink' });
  });

  it('extracts reference-style links', () => {
    const md = '[GitHub][gh]\n\n[gh]: https://github.com';
    const { links } = extractMarkdownLinks(md);
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ text: 'GitHub', url: 'https://github.com', type: 'external', source: 'reference' });
  });

  it('extracts anchor links', () => {
    const { links } = extractMarkdownLinks('See [section](#section-1).');
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ text: 'section', url: '#section-1', type: 'anchor' });
  });

  it('ignores links inside inline code spans', () => {
    const { links } = extractMarkdownLinks('See `https://not-a-link.com` and [Google](https://google.com).');
    expect(links).toHaveLength(1);
    expect(links[0].url).toBe('https://google.com');
  });

  it('ignores links inside fenced code blocks', () => {
    const md = '```\n[not-a-link](https://ignored.com)\n```\n\n[Real](https://real.com)';
    const { links } = extractMarkdownLinks(md);
    expect(links).toHaveLength(1);
    expect(links[0].url).toBe('https://real.com');
  });

  it('includes image links when option enabled', () => {
    const { links } = extractMarkdownLinks('![Logo](https://logo.png) and [Text](https://text.com)', { includeImages: true });
    const images = links.filter(l => l.source === 'inline' && l.url.endsWith('.png'));
    expect(images).toHaveLength(1);
    expect(images[0].text).toBe('Logo');
  });

  it('excludes image links by default', () => {
    const { links } = extractMarkdownLinks('![Logo](https://logo.png) and [Text](https://text.com)', { includeImages: false });
    expect(links).toHaveLength(1);
    expect(links[0].url).toBe('https://text.com');
  });

  it('includes bare URLs when option enabled', () => {
    const { links } = extractMarkdownLinks('Visit https://example.org today.', { includeBareUrls: true });
    expect(links).toHaveLength(1);
    expect(links[0].url).toBe('https://example.org');
    expect(links[0].source).toBe('bare');
  });

  it('excludes bare URLs by default', () => {
    const { links } = extractMarkdownLinks('Visit https://example.org today.', { includeBareUrls: false });
    expect(links).toHaveLength(0);
  });

  it('deduplicates links', () => {
    const { links } = extractMarkdownLinks('[A](https://same.com) and [B](https://same.com)', { deduplicate: true });
    expect(links).toHaveLength(1);
  });

  it('does not deduplicate when disabled', () => {
    const { links } = extractMarkdownLinks('[A](https://same.com) and [B](https://same.com)', { deduplicate: false });
    expect(links).toHaveLength(2);
  });

  it('filters by external type', () => {
    const { links } = extractMarkdownLinks('[Ext](https://ext.com) and [Rel](/page) and [Anchor](#sec)', { filter: 'external' });
    expect(links).toHaveLength(1);
    expect(links[0].url).toBe('https://ext.com');
  });

  it('filters by relative type', () => {
    const { links } = extractMarkdownLinks('[Ext](https://ext.com) and [Rel](/page)', { filter: 'relative' });
    expect(links).toHaveLength(1);
    expect(links[0].url).toBe('/page');
  });

  it('filters by mailto type', () => {
    const { links } = extractMarkdownLinks('Mail <mailto:a@b.com> and [Web](https://w.com)', { filter: 'mailto' });
    expect(links).toHaveLength(1);
    expect(links[0].type).toBe('mailto');
  });

  it('flags suspicious javascript scheme safely', () => {
    const { links } = extractMarkdownLinks('[Click](javascript:alert(1))', { includeBareUrls: false });
    expect(links).toHaveLength(1);
    expect(links[0].suspicious).toBe(true);
    expect(links[0].url).toBe('javascript:alert(1)');
  });

  it('flags suspicious data scheme safely', () => {
    const { links } = extractMarkdownLinks('[Img](data:text/html,<script>)', { includeBareUrls: false });
    expect(links).toHaveLength(1);
    expect(links[0].suspicious).toBe(true);
  });

  it('handles empty input', () => {
    const { links } = extractMarkdownLinks('');
    expect(links).toHaveLength(0);
  });

  it('reports correct line numbers', () => {
    const md = 'line1\n[link](https://example.com)\nline3';
    const { links } = extractMarkdownLinks(md);
    expect(links[0].line).toBe(2);
  });
});

describe('markdown-link-extractor (tool contract)', () => {
  it('handles empty input gracefully', async () => {
    const result = await markdownLinkExtractorTool.run([mdFile('')], {
      values: {
        includeImages: 'false',
        includeBareUrls: 'false',
        deduplicate: 'true',
        filter: 'all',
        exportFormat: 'url-list'
      },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('No Markdown input provided');
  });

  it('extracts links from a markdown file', async () => {
    const result = await markdownLinkExtractorTool.run([mdFile('[Google](https://google.com)')], {
      values: {
        includeImages: 'false',
        includeBareUrls: 'false',
        deduplicate: 'true',
        filter: 'all',
        exportFormat: 'url-list'
      },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(1);
    const text = await result.outputs[0].blob.text();
    expect(text).toContain('https://google.com');
  });

  it('exports as CSV', async () => {
    const result = await markdownLinkExtractorTool.run([mdFile('[A](https://a.com)')], {
      values: {
        includeImages: 'false',
        includeBareUrls: 'false',
        deduplicate: 'true',
        filter: 'all',
        exportFormat: 'csv'
      },
      signal: undefined
    });
    const text = await result.outputs[0].blob.text();
    expect(text).toContain('https://a.com');
    expect(text).toContain('external');
  });

  it('exports as JSON', async () => {
    const result = await markdownLinkExtractorTool.run([mdFile('[A](https://a.com)')], {
      values: {
        includeImages: 'false',
        includeBareUrls: 'false',
        deduplicate: 'true',
        filter: 'all',
        exportFormat: 'json'
      },
      signal: undefined
    });
    const text = await result.outputs[0].blob.text();
    const parsed = JSON.parse(text);
    expect(parsed[0].url).toBe('https://a.com');
  });

  it('exports as Markdown list', async () => {
    const result = await markdownLinkExtractorTool.run([mdFile('[A](https://a.com)')], {
      values: {
        includeImages: 'false',
        includeBareUrls: 'false',
        deduplicate: 'true',
        filter: 'all',
        exportFormat: 'markdown-list'
      },
      signal: undefined
    });
    const text = await result.outputs[0].blob.text();
    expect(text).toContain('https://a.com');
  });

  it('flags suspicious links in preview', async () => {
    const result = await markdownLinkExtractorTool.run([mdFile('[x](javascript:alert(1))')], {
      values: {
        includeImages: 'false',
        includeBareUrls: 'false',
        deduplicate: 'true',
        filter: 'all',
        exportFormat: 'url-list'
      },
      signal: undefined
    });
    expect(result.previewText).toContain('suspicious');
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      markdownLinkExtractorTool.run([mdFile('[a](https://a.com)')], {
        values: {
          includeImages: 'false',
          includeBareUrls: 'false',
          deduplicate: 'true',
          filter: 'all',
          exportFormat: 'url-list'
        },
        signal: controller.signal
      })
    ).rejects.toThrow(/Abort|Cancelled/);
  });
});
