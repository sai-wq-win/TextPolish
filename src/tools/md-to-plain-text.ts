import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

/**
 * Strip Markdown formatting to plain text.
 * Handles: headers, bold, italic, code spans/blocks, links, images,
 * blockquotes, lists, horizontal rules, tables, and thematic breaks.
 */
export function markdownToPlainText(md: string): string {
  throwIfAborted(undefined);
  let text = md;

  // Fenced code blocks ```...``` (remove content and surrounding blank line)
  text = text.replace(/\n```[\s\S]*?```\n/g, '\n');
  text = text.replace(/^```[\s\S]*?```\n/g, '');
  text = text.replace(/\n```[\s\S]*?```$/g, '');
  // Indented code blocks (4+ spaces) — keep content, strip leading indent
  text = text.replace(/^[ \t]{4,}.+/gm, m => m.slice(4));

  // HTML tags
  text = text.replace(/<[^>]*>/g, '');

  // Images: ![alt](url) -> alt ; ![alt][] -> alt  (must run before links regex)
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  text = text.replace(/!\[([^\]]*)\]\[[^\]]*\]/g, '$1');
  // Links: [text](url) -> text ; [text](url "title") -> text
  text = text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  // Reference links: [text][ref] -> text
  text = text.replace(/\[([^\]]*)\]\[[^\]]*\]/g, '$1');
  // Reference link definitions: [ref]: url
  text = text.replace(/^\[[^\]]+\]:.*$/gm, '');

  // Horizontal rules: ---, ***, ___ (consume the line including surrounding newlines)
  text = text.replace(/\n[-*_]{3,}\s*\n/g, '\n');
  text = text.replace(/^[-*_]{3,}\s*\n/g, '');
  text = text.replace(/\n[-*_]{3,}\s*$/g, '');

  // Headers: #, ##, etc. at line start
  text = text.replace(/^#{1,6}\s+/gm, '');
  // Setext headers: === or --- on their own line (only when preceded by content)
  text = text.replace(/^(=+|-+)\s*$/gm, '');

  // Bold: **text** or __text__
  text = text.replace(/\*\*([^*]*)\*\*/g, '$1');
  text = text.replace(/__([^_]*)__/g, '$1');
  // Italic: *text* or _text_ (but not already-handled bold)
  text = text.replace(/\*([^*]*)\*/g, '$1');
  text = text.replace(/_([^_]*)_/g, '$1');
  // Inline code: `code`
  text = text.replace(/`([^`]*)`/g, '$1');

  // Blockquotes: > text (handle nested >>, >>> by matching one or more prefixes)
  text = text.replace(/^(>\s*)+/gm, '');
  // Horizontal rules: ---, ***, ___ (consume the line including surrounding newlines)
  text = text.replace(/\n[-*_]{3,}\s*\n/g, '\n');
  text = text.replace(/^[-*_]{3,}\s*\n/g, '');
  text = text.replace(/\n[-*_]{3,}\s*$/g, '');
  // Unordered lists: -, *, + at line start
  text = text.replace(/^[\s]*[-*+]\s+/gm, '');
  // Ordered lists: 1. 2. etc. at line start
  text = text.replace(/^[\s]*\d+\.\s+/gm, '');

  // Table pipes
  text = text.replace(/\|/g, ' ');
  // Table separator rows
  text = text.replace(/^[:-\s|:]+$/gm, '');

  // Collapse multiple blank lines into one
  text = text.replace(/\n{3,}/g, '\n\n');
  // Trim trailing whitespace on each line
  text = text.replace(/[ \t]+$/gm, '');
  // Trim overall
  text = text.trim();

  return text;
}

export const mdToPlainTextTool: Tool = {
  id: 'md-to-plain-text',
  name: 'Markdown to Plain Text',
  accepts: ['.md', '.markdown', '.txt'],
  needs: 0,
  maxFiles: 1,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Strip Markdown formatting (headers, bold, lists, links, code, tables) to plain text; export as TXT.',
  icon: '<path d="M4 4h16v2H4zM4 8h16v2H4zM4 12h16v2H4z"/><path d="M8 16h8v2H8z"/>',

  optionFields: [
    {
      type: 'textarea',
      key: 'markdown',
      label: 'Markdown input (optional if a file is selected)',
      defaultValue: '',
      placeholder: '# Heading\n\n**Bold** and *italic* text with [a link](https://example.org).\n\n- Item one\n- Item two'
    },
    {
      type: 'checkbox',
      key: 'preserveLineBreaks',
      label: 'Preserve paragraph line breaks',
      defaultValue: true
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    let source: string;
    if (files.length > 0) {
      const file = files[0];
      const buffer = await file.arrayBuffer();
      throwIfAborted(options.signal);
      source = new TextDecoder().decode(buffer);
    } else {
      source = String(options.values.markdown ?? '');
    }
    throwIfAborted(options.signal);

    if (!source.trim()) {
      return {
        summary: t('tool.md-to-plain-text.name'),
        previewText: t('empty.noMarkdown'),
        copyableItems: [],
        outputs: []
      };
    }

    const plain = markdownToPlainText(source);
    throwIfAborted(options.signal);

    const preserveBreaks = String(options.values.preserveLineBreaks ?? 'true') !== 'false';
    const output = preserveBreaks ? plain : plain.replace(/\n+/g, ' ').trim();

    const preview = output.length > 4000 ? `${output.slice(0, 4000)}\n…` : output;

    return {
      summary: `Converted ${source.length} char(s) of Markdown to plain text`,
      previewText: preview,
      copyableItems: [output],
      outputs: [
        {
          name: 'markdown-plain.txt',
          blob: new Blob([output], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
