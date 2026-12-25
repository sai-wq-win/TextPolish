import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

type LinkType = 'all' | 'external' | 'relative' | 'anchor' | 'mailto' | 'image';
type ExportFormat = 'url-list' | 'markdown-list' | 'csv' | 'json';

const SUSPICIOUS_SCHEMES = new Set(['javascript:', 'data:', 'vbscript:']);

/** Result of extracting links from markdown. */
interface ExtractedLink {
  line: number;        // 1-based line number
  col: number;         // 1-based column on that line
  text: string;        // link text / alt text
  url: string;         // resolved URL
  type: LinkType;      // classified type
  suspicious: boolean; // true if scheme is javascript:/data:/vbscript:
  source: 'inline' | 'reference' | 'autolink' | 'bare';
}

/**
 * Classify a link URL into a type.
 */
function classifyUrl(url: string): LinkType {
  const lower = url.toLowerCase();
  if (lower.startsWith('mailto:')) return 'mailto';
  if (url.startsWith('#')) return 'anchor';
  if (lower.startsWith('http://') || lower.startsWith('https://')) return 'external';
  return 'relative';
}

/**
 * Check if a URL uses a suspicious scheme.
 */
function isSuspicious(url: string): boolean {
  const lower = url.toLowerCase();
  for (const scheme of SUSPICIOUS_SCHEMES) {
    if (lower.startsWith(scheme)) return true;
  }
  return false;
}

/**
 * Extract all links from markdown text.
 * - Ignores fenced code blocks (``` / ~~~) and inline code spans (`...`)
 * - Honours AbortSignal every 500 lines
 */
export function extractMarkdownLinks(
  md: string,
  opts: {
    includeImages?: boolean;
    includeBareUrls?: boolean;
    deduplicate?: boolean;
    filter?: LinkType;
  } = {}
): { links: ExtractedLink[]; totalLines: number } {
  const includeImages = opts.includeImages ?? false;
  const includeBareUrls = opts.includeBareUrls ?? false;
  const deduplicate = opts.deduplicate ?? false;
  const filter = opts.filter ?? 'all';

  const lines = md.split(/\r?\n/);
  const links: ExtractedLink[] = [];
  const seen = new Set<string>();

  // Track whether we're inside a fenced code block.
  let inFence = false;

  for (let li = 0; li < lines.length; li++) {
    if (li % 500 === 0) throwIfAborted(undefined);
    const line = lines[li];
    const lineNum = li + 1;

    // Detect fenced code block delimiters.
    const fenceMatch = line.match(/^(\s*)(```|~~~)/);
    if (fenceMatch) {
      if (!inFence) {
        inFence = true;
        continue;
      } else {
        inFence = false;
        continue;
      }
    }
    if (inFence) continue;

    // Remove inline code spans before scanning so links inside them are ignored.
    let cleanLine = line.replace(/`[^`]*`/g, '');

    // 1. Autolinks: <https://example.org> or <mailto:foo@bar.com>
    const autolinkRe = /<((?:https?|mailto|ftp):[^>\s]+|[^>\s]+@[^>\s]+\.[^>\s]+)>/g;
    for (const m of cleanLine.matchAll(autolinkRe)) {
      const fullUrl = m[1];
      const type = classifyUrl(fullUrl);
      if (filter !== 'all' && type !== filter) continue;
      const suspicious = isSuspicious(fullUrl);
      const key = `${lineNum}:${fullUrl}`;
      if (deduplicate && seen.has(key)) continue;
      seen.add(key);
      links.push({
        line: lineNum,
        col: m.index + 1,
        text: fullUrl,
        url: fullUrl,
        type,
        suspicious,
        source: 'autolink'
      });
    }

    // 2. Image links: ![alt](url "title") — only if includeImages
    if (includeImages) {
      const imageRe = /!\[([^\]]*)\]\s*\(([^)]+?)(?:\s+"[^"]*")?\s*\)/g;
      for (const m of cleanLine.matchAll(imageRe)) {
        const alt = m[1] ?? '';
        const urlPart = m[2].trim();
        const url = urlPart.replace(/^["']|["']$/g, '');
        const type = classifyUrl(url);
        if (filter !== 'all' && type !== filter && type !== 'image') continue;
        const suspicious = isSuspicious(url);
        const key = `${lineNum}:img:${url}`;
        if (deduplicate && seen.has(key)) continue;
        seen.add(key);
        links.push({
          line: lineNum,
          col: m.index + 1,
          text: alt,
          url,
          type: type === 'relative' ? 'image' : type,
          suspicious,
          source: 'inline'
        });
      }
    }

    // 3. Inline links: [text](url "title")
    const inlineRe = /(?<!!)\[([^\]]*)\]\s*\(([^)\s(]*(?:\([^)]*\))?[^)\s]*)(?:\s+"[^"]*")?\s*\)/g;
    for (const m of cleanLine.matchAll(inlineRe)) {
      const text = m[1] ?? '';
      const urlPart = m[2].trim();
      const url = urlPart.replace(/^["']|["']$/g, '');
      const type = classifyUrl(url);
      if (filter !== 'all' && type !== filter) continue;
      const suspicious = isSuspicious(url);
      const key = `${lineNum}:${url}`;
      if (deduplicate && seen.has(key)) continue;
      seen.add(key);
      links.push({
        line: lineNum,
        col: m.index + 1,
        text,
        url,
        type,
        suspicious,
        source: 'inline'
      });
    }

    // 4. Reference-style links: [text][id]
    const refRe = /(?<!!)\[([^\]]*)\]\[([^\]]+)\]/g;
    for (const m of cleanLine.matchAll(refRe)) {
      const text = m[1] ?? '';
      const refId = m[2] ?? '';
      // Look up the reference definition elsewhere in the document.
      const defRe = new RegExp(
        `^\\[${refId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]:\\s*<?([^>\\s]+)>?`,
        'm'
      );
      const defMatch = md.match(defRe);
      const url = defMatch ? defMatch[1] : '';
      const type = classifyUrl(url);
      if (filter !== 'all' && type !== filter) continue;
      const suspicious = isSuspicious(url);
      const key = `${lineNum}:${url}`;
      if (deduplicate && seen.has(key)) continue;
      seen.add(key);
      links.push({
        line: lineNum,
        col: m.index + 1,
        text,
        url,
        type,
        suspicious,
        source: 'reference'
      });
    }

    // 5. Bare URLs (optional): http://... or https://... not already captured
    if (includeBareUrls) {
      const bareRe = /(?:^|\s)(https?:\/\/[^\s<>"'()]+)/g;
      for (const m of cleanLine.matchAll(bareRe)) {
        const url = m[1];
        // Skip if this URL was already captured as an autolink or inline link at this position
        const alreadyCaptured = links.some(
          l => l.line === lineNum && l.col >= m.index && l.col <= m.index + url.length
        );
        if (alreadyCaptured) continue;
        const type = classifyUrl(url);
        if (filter !== 'all' && type !== filter) continue;
        const suspicious = isSuspicious(url);
        const key = `${lineNum}:bare:${url}`;
        if (deduplicate && seen.has(key)) continue;
        seen.add(key);
        links.push({
          line: lineNum,
          col: m.index + 1,
          text: url,
          url,
          type,
          suspicious,
          source: 'bare'
        });
      }
    }
  }

  return { links, totalLines: lines.length };
}

/** Format extracted links as plain URL list (one per line). */
function formatUrlList(links: ExtractedLink[]): string {
  return links.map(l => l.url).join('\n');
}

/** Format extracted links as Markdown list. */
function formatMarkdownList(links: ExtractedLink[]): string {
  return links
    .map(l => {
      const suspiciousTag = l.suspicious ? ' ⚠️' : '';
      return `- [${l.text}](${l.url})${suspiciousTag} (line ${l.line})`;
    })
    .join('\n');
}

/** Format extracted links as CSV. */
function formatCsv(links: ExtractedLink[]): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = [
    'line,col,text,url,type,suspicious,source',
    ...links.map(
      l =>
        `${l.line},${l.col},${esc(l.text)},${esc(l.url)},${l.type},${
          l.suspicious ? 'true' : 'false'
        },${l.source}`
    )
  ];
  return rows.join('\n');
}

/** Format extracted links as JSON. */
function formatJson(links: ExtractedLink[]): string {
  return JSON.stringify(
    links.map(l => ({ line: l.line, col: l.col, text: l.text, url: l.url, type: l.type, suspicious: l.suspicious, source: l.source })),
    null,
    2
  );
}

export const markdownLinkExtractorTool: Tool = {
  id: 'markdown-link-extractor',
  name: 'Markdown Link Extractor',
  accepts: ['.md', '.markdown', '.txt'],
  needs: 0,
  maxFiles: 1,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Extract inline, reference, and autolinks from Markdown; filter by type, flag suspicious schemes, export as URL list, Markdown, CSV, or JSON.',
  icon: '<path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M12 7v10M7 12l5-3 5 3"/>',

  optionFields: [
    {
      type: 'checkbox',
      key: 'includeImages',
      label: 'Include image links',
      defaultValue: false
    },
    {
      type: 'checkbox',
      key: 'includeBareUrls',
      label: 'Include bare URLs',
      defaultValue: false
    },
    {
      type: 'checkbox',
      key: 'deduplicate',
      label: 'Deduplicate links',
      defaultValue: true
    },
    {
      type: 'select',
      key: 'filter',
      label: 'Filter by link type',
      defaultValue: 'all',
      choices: [
        { value: 'all', label: 'All links' },
        { value: 'external', label: 'External (http/https)' },
        { value: 'relative', label: 'Relative' },
        { value: 'anchor', label: 'Anchor (#)' },
        { value: 'mailto', label: 'Email (mailto:)' },
        { value: 'image', label: 'Images' }
      ]
    },
    {
      type: 'select',
      key: 'exportFormat',
      label: 'Export format',
      defaultValue: 'url-list',
      choices: [
        { value: 'url-list', label: 'Plain URL list' },
        { value: 'markdown-list', label: 'Markdown list' },
        { value: 'csv', label: 'CSV' },
        { value: 'json', label: 'JSON' }
      ]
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
      source = String(options.values.textInput ?? '');
    }
    throwIfAborted(options.signal);

    if (!source.trim()) {
      return {
        summary: t('tool.markdown-link-extractor.name'),
        previewText: t('empty.noMarkdown'),
        copyableItems: [],
        outputs: []
      };
    }

    const includeImages = options.values.includeImages === true;
    const includeBareUrls = options.values.includeBareUrls === true;
    const deduplicate = options.values.deduplicate !== false;
    const filter = (String(options.values.filter ?? 'all') as LinkType) || 'all';
    const exportFormat = (String(options.values.exportFormat ?? 'url-list') as ExportFormat) || 'url-list';

    const { links, totalLines } = extractMarkdownLinks(source, {
      includeImages,
      includeBareUrls,
      deduplicate,
      filter
    });
    throwIfAborted(options.signal);

    let output: string;
    switch (exportFormat) {
      case 'markdown-list':
        output = formatMarkdownList(links);
        break;
      case 'csv':
        output = formatCsv(links);
        break;
      case 'json':
        output = formatJson(links);
        break;
      default:
        output = formatUrlList(links);
    }
    throwIfAborted(options.signal);

    const suspiciousCount = links.filter(l => l.suspicious).length;
    const suspiciousNote =
      suspiciousCount > 0
        ? `\n⚠️ ${suspiciousCount} suspicious scheme(s) detected (javascript:/data:/vbscript:).`
        : '';
    const preview =
      output.length > 4000 ? `${output.slice(0, 4000)}\n…` : output;

    return {
      summary: `Extracted ${links.length} link(s) from ${totalLines} line(s)`,
      previewText: preview + suspiciousNote,
      copyableItems: [output],
      outputs: [
        {
          name: `markdown-links.${exportFormat === 'csv' ? 'csv' : exportFormat === 'json' ? 'json' : exportFormat === 'markdown-list' ? 'md' : 'txt'}`,
          blob: new Blob([output], { type: exportFormat === 'json' ? 'application/json;charset=utf-8' : exportFormat === 'csv' ? 'text/csv;charset=utf-8' : exportFormat === 'markdown-list' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
