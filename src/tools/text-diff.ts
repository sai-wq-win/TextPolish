import { t } from '../i18n';
import { escapeHtml, readTextFromFile } from '../utils/format';
import type { Tool } from './types';

interface DiffLine {
  kind: 'same' | 'add' | 'del';
  text: string;
}

function computeLineDiff(aLines: string[], bLines: string[]): DiffLine[] {
  let prefix = 0;
  const minLen = Math.min(aLines.length, bLines.length);
  while (prefix < minLen && aLines[prefix] === bLines[prefix]) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    aLines[aLines.length - 1 - suffix] === bLines[bLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  const aMid = aLines.slice(prefix, aLines.length - suffix);
  const bMid = bLines.slice(prefix, bLines.length - suffix);
  const m = aMid.length;
  const n = bMid.length;

  const midResult: DiffLine[] = [];

  // Guard memory/time if the differing middle section alone is very large
  if (m * n > 2_000_000) {
    const bSet = new Set(bMid);
    const aSet = new Set(aMid);
    for (const line of aMid) {
      midResult.push({ kind: bSet.has(line) ? 'same' : 'del', text: line });
    }
    for (const line of bMid) {
      if (!aSet.has(line)) midResult.push({ kind: 'add', text: line });
    }
  } else if (m > 0 || n > 0) {
    const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (aMid[i] === bMid[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (aMid[i] === bMid[j]) {
        midResult.push({ kind: 'same', text: aMid[i] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        midResult.push({ kind: 'del', text: aMid[i] });
        i++;
      } else {
        midResult.push({ kind: 'add', text: bMid[j] });
        j++;
      }
    }
    while (i < m) midResult.push({ kind: 'del', text: aMid[i++] });
    while (j < n) midResult.push({ kind: 'add', text: bMid[j++] });
  }

  return [
    ...aLines.slice(0, prefix).map(text => ({ kind: 'same' as const, text })),
    ...midResult,
    ...aLines.slice(aLines.length - suffix).map(text => ({ kind: 'same' as const, text }))
  ];
}

function renderWordDiff(before: string, after: string): string {
  const tokenize = (value: string) => value.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? [];
  const a = tokenize(before);
  const b = tokenize(after);

  // Avoid a quadratic allocation for unusually long single lines.
  if (a.length * b.length > 150_000) {
    return `<del>${escapeHtml(before)}</del> <ins>${escapeHtml(after)}</ins>`;
  }

  const dp: Uint32Array[] = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j]
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const segments: Array<{ kind: 'same' | 'add' | 'del'; text: string }> = [];
  const append = (kind: 'same' | 'add' | 'del', text: string) => {
    const previous = segments[segments.length - 1];
    if (previous?.kind === kind) previous.text += text;
    else segments.push({ kind, text });
  };

  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      append('same', a[i]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      append('del', a[i++]);
    } else {
      append('add', b[j++]);
    }
  }
  while (i < a.length) append('del', a[i++]);
  while (j < b.length) append('add', b[j++]);

  return segments.map(segment => {
    const escaped = escapeHtml(segment.text);
    if (segment.kind === 'del') return `<del>${escaped}</del>`;
    if (segment.kind === 'add') return `<ins>${escaped}</ins>`;
    return escaped;
  }).join('');
}

function renderDiffPreview(lines: DiffLine[]): string {
  const MAX_PREVIEW_LINES = 400;
  const html: string[] = [];
  let index = 0;

  while (index < lines.length && html.length < MAX_PREVIEW_LINES) {
    const line = lines[index];
    if (line.kind === 'same') {
      html.push(`<div>${escapeHtml(line.text) || '&nbsp;'}</div>`);
      index++;
      continue;
    }

    const removed: string[] = [];
    const added: string[] = [];
    while (index < lines.length && lines[index].kind !== 'same') {
      const changed = lines[index++];
      if (changed.kind === 'del') removed.push(changed.text);
      else added.push(changed.text);
    }

    const paired = Math.min(removed.length, added.length);
    for (let pair = 0; pair < paired && html.length < MAX_PREVIEW_LINES; pair++) {
      html.push(`<div>${renderWordDiff(removed[pair], added[pair])}</div>`);
    }
    for (let extra = paired; extra < removed.length && html.length < MAX_PREVIEW_LINES; extra++) {
      html.push(`<div><del>${escapeHtml(removed[extra])}</del></div>`);
    }
    for (let extra = paired; extra < added.length && html.length < MAX_PREVIEW_LINES; extra++) {
      html.push(`<div><ins>${escapeHtml(added[extra])}</ins></div>`);
    }
  }

  if (index < lines.length) {
    html.push(`<div class="diff-truncated">… (${lines.length - index} more lines in exported report)</div>`);
  }

  return html.join('');
}

function getSafeFence(content: string): string {
  const runs = content.match(/`{3,}/g);
  const maxRun = runs ? Math.max(...runs.map(r => r.length)) : 2;
  return '`'.repeat(Math.max(3, maxRun + 1));
}

export const textDiffTool: Tool = {
  id: 'text-diff',
  name: 'Text diff',
  accepts: ['.txt', '.md', '.docx'],
  needs: 2,
  maxFiles: 2,
  desc: 'Compare 2 drafts & export a Markdown diff',
  icon: '<path d="M12 3v18"/><path d="M5 8h4"/><path d="M15 8h4"/><path d="M17 6v4"/><path d="M5 16h4"/>',

  async run(files, options) {
    const [fileA, fileB] = files;
    const textA = (await readTextFromFile(fileA, options.onProgress)).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const textB = (await readTextFromFile(fileB, options.onProgress)).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

    const diff = computeLineDiff(textA.split('\n'), textB.split('\n'));
    const added = diff.filter(d => d.kind === 'add').length;
    const removed = diff.filter(d => d.kind === 'del').length;

    const diffBody = diff
      .map(line => {
        const prefix = line.kind === 'add' ? '+ ' : line.kind === 'del' ? '- ' : '  ';
        return `${prefix}${line.text}`;
      })
      .join('\n');

    const fence = getSafeFence(diffBody);
    const mdReport = [
      `# Text Diff Report`,
      ``,
      `- **Original:** ${fileA.name}`,
      `- **Revised:** ${fileB.name}`,
      `- **Changes:** +${added} added, -${removed} removed`,
      ``,
      `${fence}diff`,
      diffBody,
      fence,
      ''
    ].join('\n');

    const preview = diffBody.length > 2000 ? `${diffBody.slice(0, 2000)}\n\n… (truncated in preview)` : diffBody;

    return {
      summary: t('sum.textDiff', { a: fileA.name, b: fileB.name, added, removed }),
      previewText: preview || '(Files are identical.)',
      previewHtml: renderDiffPreview(diff),
      outputs: [
        {
          name: 'text-diff-report.md',
          blob: new Blob([mdReport], { type: 'text/markdown;charset=utf-8' })
        }
      ]
    };
  }
};
