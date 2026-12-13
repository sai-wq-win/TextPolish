import { escapeHtml } from './format';

/**
 * Validate a link URL so only safe http(s), mailto, hash, or relative paths are allowed.
 * Strips control characters/whitespace before scheme inspection to block obfuscated javascript:/data: URLs.
 */
export function sanitizeMarkdownHref(rawHref: string): string | null {
  const cleaned = rawHref.replace(/[\u0000-\u0020\u007f]+/g, '').trim();
  if (!cleaned) return null;
  if (cleaned.startsWith('#') || cleaned.startsWith('/') || cleaned.startsWith('./') || cleaned.startsWith('../')) {
    return cleaned;
  }
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(cleaned);
  if (!schemeMatch) {
    // Relative path without leading slash (e.g., "docs/guide.md")
    return cleaned;
  }
  const scheme = schemeMatch[1].toLowerCase();
  if (scheme === 'http' || scheme === 'https' || scheme === 'mailto') {
    return cleaned;
  }
  return null;
}

function formatInlinePlain(raw: string): string {
  let text = escapeHtml(raw);
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  text = text.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  text = text.replace(/(^|\W)_([^_]+)_(?=\W|$)/g, '$1<em>$2</em>');
  return text;
}

function renderInline(raw: string, allowLinks: boolean): string {
  const codeSpans: string[] = [];
  const linkTokens: string[] = [];

  // 1. Protect inline code spans from raw input (escape code content once)
  let text = raw.replace(/`([^`]+)`/g, (_m, code: string) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // 2. Parse Markdown links [label](url) or [label](url "title") / [label](url 'title')
  //    on raw text so URLs with '&' or quotes are validated unescaped and escaped once.
  text = text.replace(
    /\[([^\]]+)\]\(((?:[^()\s]+|\([^()\s]*\))+)(?:\s+(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'))?\s*\)/g,
    (_m, label: string, rawHref: string, dqTitle?: string, sqTitle?: string) => {
      const safeHref = sanitizeMarkdownHref(rawHref);
      const renderedLabel = formatInlinePlain(label);
      const idx = linkTokens.length;
      if (!safeHref) {
        linkTokens.push(`[${renderedLabel}]`);
      } else if (!allowLinks) {
        linkTokens.push(`${renderedLabel} (${escapeHtml(safeHref)})`);
      } else {
        const rawTitle = dqTitle ?? sqTitle;
        const cleanTitle = rawTitle ? rawTitle.replace(/\\(["'\\])/g, '$1') : '';
        const titleAttr = cleanTitle ? ` title="${escapeHtml(cleanTitle)}"` : '';
        linkTokens.push(
          `<a href="${escapeHtml(safeHref)}"${titleAttr} target="_blank" rel="noopener noreferrer">${renderedLabel}</a>`
        );
      }
      return `\u0000LINK${idx}\u0000`;
    }
  );

  // 3. Escape remaining raw HTML and apply bold/italic formatting
  text = formatInlinePlain(text);

  // 4. Restore links and inline code spans
  text = text.replace(/\u0000LINK(\d+)\u0000/g, (_m, idx: string) => linkTokens[Number(idx)] ?? '');
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx: string) => codeSpans[Number(idx)] ?? '');
  return text;
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (trimmed[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += trimmed[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(trimmed);
}

/**
 * Render untrusted Markdown to safe HTML for self-contained HTML/print documents.
 */
export function renderMarkdownToHtml(markdown: string, opts: { allowLinks?: boolean } = {}): string {
  const allowLinks = opts.allowLinks !== false;
  const lines = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const out: string[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    const fenceMatch = /^```([A-Za-z0-9_-]*)\s*$/.exec(line.trim());
    if (fenceMatch) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      out.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(?:---+|___+|\*\*\*+)\s*$/.test(line.trim())) {
      out.push('<hr />');
      i++;
      continue;
    }

    // Heading (# to ######) — only strip closing hashes preceded by whitespace
    const headingMatch = /^(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      out.push(`<h${level}>${renderInline(headingMatch[2], allowLinks)}</h${level}>`);
      i++;
      continue;
    }

    // GFM Table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        bodyRows.push(splitTableRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map(h => `<th>${renderInline(h, allowLinks)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${bodyRows
        .map(row => `<tr>${headers.map((_, idx) => `<td>${renderInline(row[idx] ?? '', allowLinks)}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      out.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      out.push(`<blockquote><p>${quoteLines.map(l => renderInline(l, allowLinks)).join('<br />')}</p></blockquote>`);
      continue;
    }

    // Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*+]\s+/, ''), allowLinks)}</li>`);
        i++;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ''), allowLinks)}</li>`);
        i++;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Paragraph (supports hard line breaks via trailing two spaces or backslash)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^```/.test(lines[i].trim()) &&
      !/^(#{1,6})\s+/.test(lines[i]) &&
      !/^(?:---+|___+|\*\*\*+)\s*$/.test(lines[i].trim()) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    const joined = paraLines
      .map((pl, idx) => {
        const hardBreak = /  $/.test(pl) || /\\$/.test(pl);
        const cleanLine = pl.replace(/  $|\\$/, '');
        const rendered = renderInline(cleanLine, allowLinks);
        if (idx < paraLines.length - 1) {
          return hardBreak ? `${rendered}<br />` : `${rendered} `;
        }
        return rendered;
      })
      .join('');
    out.push(`<p>${joined}</p>`);
  }

  return out.join('\n');
}

/**
 * Map rendered Markdown HTML into the strict subset of tags/classes accepted by `sanitizePreviewHtml`
 * for inline workspace preview rendering.
 */
export function renderMarkdownToPreviewHtml(markdown: string): string {
  const fullHtml = renderMarkdownToHtml(markdown, { allowLinks: false });
  const mapped = fullHtml
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g, '<h3>$1</h3>')
    .replace(/<h[2-6]\b[^>]*>([\s\S]*?)<\/h[2-6]>/g, '<h4>$1</h4>')
    .replace(/<blockquote>([\s\S]*?)<\/blockquote>/g, '<div class="studio-block">$1</div>')
    .replace(/<pre><code>([\s\S]*?)<\/code><\/pre>/g, '<div class="studio-block"><span>$1</span></div>')
    .replace(/<code>([\s\S]*?)<\/code>/g, '<strong>$1</strong>')
    .replace(/<hr\s*\/>/g, '<p>──────────</p>')
    .replace(/<table>([\s\S]*?)<\/table>/g, '<div class="studio-table-wrap"><table class="studio-table">$1</table></div>');
  return `<div class="studio-preview"><div class="studio-sheet">${mapped}</div></div>`;
}

/**
 * Build a self-contained, offline HTML document (with optional print stylesheet).
 */
export function buildSelfContainedMarkdownHtml(
  markdown: string,
  opts: { title: string; printFriendly: boolean; pageBreakHeadings?: boolean }
): string {
  const bodyHtml = renderMarkdownToHtml(markdown, { allowLinks: true });
  const safeTitle = escapeHtml(opts.title || 'Markdown Document');
  const printCss = opts.printFriendly
    ? `
    @page { size: auto; margin: 20mm; }
    @media print {
      body { max-width: none; margin: 0; padding: 0; color: #000; background: #fff; }
      h1, h2, h3, h4 { break-after: avoid; page-break-after: avoid; }
      pre, blockquote, table, tr { break-inside: avoid; page-break-inside: avoid; }
      ${opts.pageBreakHeadings ? 'h1:not(:first-of-type) { break-before: page; page-break-before: always; }' : ''}
    }`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    body {
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      line-height: 1.65;
      color: #1a1d2b;
      background: #ffffff;
      max-width: 740px;
      margin: 40px auto;
      padding: 0 24px;
    }
    h1, h2, h3, h4, h5, h6 { font-family: Georgia, "Times New Roman", serif; line-height: 1.25; margin: 1.4em 0 0.5em; }
    h1 { font-size: 2rem; border-bottom: 1px solid #d3d2ca; padding-bottom: 0.25em; }
    h2 { font-size: 1.5rem; }
    h3 { font-size: 1.2rem; }
    p { margin: 0 0 1em; }
    blockquote { margin: 1em 0; padding: 0.5em 1em; border-left: 3px solid #2344cc; background: #f8f7f3; color: #3d4254; }
    pre { background: #f4f3ee; border: 1px solid #d3d2ca; border-radius: 6px; padding: 12px 14px; overflow-x: auto; font-family: ui-monospace, Menlo, monospace; font-size: 0.9em; }
    code { font-family: ui-monospace, Menlo, monospace; font-size: 0.9em; background: #f4f3ee; padding: 0.1em 0.35em; border-radius: 3px; }
    pre code { background: none; padding: 0; }
    table { border-collapse: collapse; width: 100%; margin: 1em 0; }
    th, td { border: 1px solid #d3d2ca; padding: 8px 10px; text-align: left; }
    th { background: #f4f3ee; font-weight: 600; }
    hr { border: 0; border-top: 1px solid #d3d2ca; margin: 1.5em 0; }
    a { color: #2344cc; }${printCss}
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>
`;
}
