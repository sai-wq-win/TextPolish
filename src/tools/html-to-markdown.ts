import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

const EVENT_HANDLER_ATTRS = new Set([
  'onclick', 'ondblclick', 'onmousedown', 'onmouseup', 'onmouseover', 'onmouseout', 'onmousemove',
  'onkeydown', 'onkeyup', 'onkeypress', 'onload', 'onunload', 'onabort', 'onerror', 'onsubmit',
  'onreset', 'onselect', 'onchange', 'onfocus', 'onblur'
]);

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

function isScriptableUrl(value: string): boolean {
  // Strip ASCII control characters (including tabs/newlines) and whitespace to block obfuscated schemes like java\tscript:
  const normalized = value.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  return (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('data:text/html')
  );
}

function sanitizeElement(el: Element): void {
  // Remove script and style elements entirely (no execution, no leaked styles).
  if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') {
    el.remove();
    return;
  }
  // Strip event-handler attributes and scriptable URLs.
  const attrs = Array.from(el.attributes);
  for (const attr of attrs) {
    if (EVENT_HANDLER_ATTRS.has(attr.name.toLowerCase())) {
      el.removeAttribute(attr.name);
    }
    if ((attr.name === 'href' || attr.name === 'src') && isScriptableUrl(attr.value)) {
      el.removeAttribute(attr.name);
    }
  }
}

function inlineText(node: Node): string {
  if (node.nodeType === TEXT_NODE) return node.textContent ?? '';
  if (node.nodeType !== ELEMENT_NODE) return '';
  const el = node as Element;
  sanitizeElement(el);
  let out = '';
  for (const child of Array.from(el.childNodes)) out += inlineText(child);
  return out;
}

function nodeToMarkdown(node: Node, depth = 0): string {
  if (node.nodeType === TEXT_NODE) return node.textContent ?? '';
  if (node.nodeType !== ELEMENT_NODE) return '';
  const el = node as Element;
  const tag = el.tagName;

  // XSS-safe: never render script or style content.
  if (tag === 'SCRIPT' || tag === 'STYLE') return '';

  sanitizeElement(el);

  // Headings
  const hMatch = tag.match(/^H([1-6])$/);
  if (hMatch) {
    const level = Number(hMatch[1]);
    const content = inlineText(el).trim();
    return `${'#'.repeat(level)} ${content}\n\n`;
  }

  // Paragraph / div / section / etc.
  if (tag === 'P' || tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE' ||
      tag === 'HEADER' || tag === 'FOOTER' || tag === 'MAIN' || tag === 'NAV' ||
      tag === 'ASIDE') {
    const content = inlineText(el).trim();
    return content ? `${content}\n\n` : '';
  }

  // Line break
  if (tag === 'BR') return '\n';

  // Horizontal rule
  if (tag === 'HR') return '---\n\n';

  // Blockquote
  if (tag === 'BLOCKQUOTE') {
    const inner = Array.from(el.childNodes).map(n => nodeToMarkdown(n, depth + 1)).join('').trim();
    return inner ? `> ${inner.replace(/\n/g, '\n> ')}\n\n` : '';
  }

  // Links
  if (tag === 'A') {
    const href = el.getAttribute('href') || '';
    const text = inlineText(el).trim();
    return text ? `[${text}](${href})` : href;
  }

  // Images
  if (tag === 'IMG') {
    const src = el.getAttribute('src') || '';
    const alt = el.getAttribute('alt') || '';
    return `![${alt}](${src})`;
  }

  // Bold / emphasis
  if (tag === 'STRONG' || tag === 'B') return `**${inlineText(el).trim()}**`;
  if (tag === 'EM' || tag === 'I') return `*${inlineText(el).trim()}*`;
  if (tag === 'CODE') return `\`${inlineText(el)}\``;

  // List items
  if (tag === 'LI') {
    const parent = el.parentElement;
    const ordered = parent?.tagName === 'OL';
    const index = ordered ? Array.from(parent.children).indexOf(el) + 1 : 0;
    const marker = ordered ? `${index}.` : '-';
    const content = inlineText(el).trim();
    return `${'  '.repeat(depth)}${marker} ${content}\n`;
  }

  // Unordered / ordered list containers
  if (tag === 'UL' || tag === 'OL') {
    const inner = Array.from(el.childNodes).map(n => nodeToMarkdown(n, depth + 1)).join('');
    return inner ? `${inner}\n` : '';
  }

  // Preformatted / code block
  if (tag === 'PRE') {
    const codeEl = Array.from(el.childNodes).find(
      (n): n is Element => n.nodeType === ELEMENT_NODE && (n as Element).tagName === 'CODE'
    );
    const codeText = codeEl ? inlineText(codeEl) : inlineText(el);
    const lang = codeEl ? (codeEl.getAttribute('class') ?? '').replace(/language-/, '') : '';
    return `\`\`\`${lang}\n${codeText}\n\`\`\`\n\n`;
  }

  // Table
  if (tag === 'TABLE') {
    const rows: string[] = [];
    const trs = Array.from(el.childNodes).filter(
      (n): n is Element => n.nodeType === ELEMENT_NODE && (n as Element).tagName === 'TR'
    );
    for (const row of trs) {
      const cells = Array.from(row.childNodes).filter(
        (n): n is Element => n.nodeType === ELEMENT_NODE && ((n as Element).tagName === 'TH' || (n as Element).tagName === 'TD')
      ).map(c => inlineText(c).trim().replace(/\|/g, '\\|'));
      const line = `| ${cells.join(' | ')} |`;
      const hasHeader = cells.length > 0 && Array.from(row.childNodes).some(
        (n): n is Element => n.nodeType === ELEMENT_NODE && (n as Element).tagName === 'TH'
      );
      if (hasHeader) {
        rows.push(line);
        rows.push(`| ${cells.map(() => '---').join(' | ')} |`);
      } else {
        rows.push(line);
      }
    }
    return rows.length ? `${rows.join('\n')}\n\n` : '';
  }

  // Table cell (handled inside table; fallback to inline)
  if (tag === 'TH' || tag === 'TD') return inlineText(el).trim();

  // Default: recurse into children, join inline
  return Array.from(el.childNodes).map(n => nodeToMarkdown(n, depth)).join('');
}

export function htmlToMarkdown(html: string, domParser?: DOMParser): string {
  if (!html || !html.trim()) return '';
  const parser = domParser ?? new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const body = doc.body ?? doc.documentElement;
  return nodeToMarkdown(body).trimEnd();
}

export const htmlToMarkdownTool: Tool = {
  id: 'html-to-markdown',
  name: 'HTML to Markdown Converter',
  accepts: ['.html', '.htm', '.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Convert HTML to clean Markdown using safe DOM parsing with no script execution.',
  icon: '<path d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"/><path d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"/>',

  optionFields: [
    {
      type: 'textarea',
      key: 'htmlInput',
      label: 'HTML to convert',
      defaultValue: '',
      placeholder: 'Paste HTML here to convert to Markdown locally…'
    },
    {
      type: 'checkbox',
      key: 'preserveCode',
      label: 'Preserve code blocks',
      defaultValue: true
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    let html = '';
    if (files.length > 0) {
      html = await (await import('../utils/format')).readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      html = String(options.values.htmlInput ?? '');
    }
    throwIfAborted(options.signal);

    const markdown = htmlToMarkdown(html);
    throwIfAborted(options.signal);

    const preview = markdown.length > 4000 ? `${markdown.slice(0, 4000)}\n…` : markdown;
    const summary = markdown ? `Converted ${html.length} bytes of HTML to ${markdown.length} bytes of Markdown.` : 'No convertible content.';

    return {
      summary,
      previewText: preview || 'No convertible content.',
      copyableItems: [markdown],
      outputs: [
        {
          name: 'converted.md',
          blob: new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
        }
      ]
    };
  }
};
