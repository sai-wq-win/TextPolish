import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

interface DiffLine {
  kind: 'same' | 'add' | 'del';
  text: string;
}

function computeLineDiff(aLines: string[], bLines: string[]): DiffLine[] {
  const m = aLines.length;
  const n = bLines.length;

  // Guard memory/time for very large files
  if (m * n > 2_000_000) {
    const bSet = new Set(bLines);
    const aSet = new Set(aLines);
    const out: DiffLine[] = [];
    for (const line of aLines) {
      out.push({ kind: bSet.has(line) ? 'same' : 'del', text: line });
    }
    for (const line of bLines) {
      if (!aSet.has(line)) out.push({ kind: 'add', text: line });
    }
    return out;
  }

  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (aLines[i] === bLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (aLines[i] === bLines[j]) {
      result.push({ kind: 'same', text: aLines[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ kind: 'del', text: aLines[i] });
      i++;
    } else {
      result.push({ kind: 'add', text: bLines[j] });
      j++;
    }
  }
  while (i < m) result.push({ kind: 'del', text: aLines[i++] });
  while (j < n) result.push({ kind: 'add', text: bLines[j++] });

  return result;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => {
    switch (char) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return char;
    }
  });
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
  const html: string[] = [];
  let index = 0;

  while (index < lines.length) {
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
    for (let pair = 0; pair < paired; pair++) {
      html.push(`<div>${renderWordDiff(removed[pair], added[pair])}</div>`);
    }
    for (let extra = paired; extra < removed.length; extra++) {
      html.push(`<div><del>${escapeHtml(removed[extra])}</del></div>`);
    }
    for (let extra = paired; extra < added.length; extra++) {
      html.push(`<div><ins>${escapeHtml(added[extra])}</ins></div>`);
    }
  }

  return html.join('');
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
    const textA = (await readTextFromFile(fileA, options.onProgress)).replace(/\r\n?/g, '\n');
    const textB = (await readTextFromFile(fileB, options.onProgress)).replace(/\r\n?/g, '\n');

    const diff = computeLineDiff(textA.split('\n'), textB.split('\n'));
    const added = diff.filter(d => d.kind === 'add').length;
    const removed = diff.filter(d => d.kind === 'del').length;

    const diffBody = diff
      .map(line => {
        const prefix = line.kind === 'add' ? '+ ' : line.kind === 'del' ? '- ' : '  ';
        return `${prefix}${line.text}`;
      })
      .join('\n');

    const mdReport = [
      `# Text Diff Report`,
      ``,
      `- **Original:** ${fileA.name}`,
      `- **Revised:** ${fileB.name}`,
      `- **Changes:** +${added} added, -${removed} removed`,
      ``,
      '```diff',
      diffBody,
      '```',
      ''
    ].join('\n');

    const preview = diffBody.length > 2000 ? `${diffBody.slice(0, 2000)}\n\n… (truncated in preview)` : diffBody;

    return {
      summary: `Compared "${fileA.name}" and "${fileB.name}": +${added} added, -${removed} removed.`,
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
