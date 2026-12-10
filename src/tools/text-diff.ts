import { t } from '../i18n';
import { escapeHtml, readTextFromFile } from '../utils/format';
import { type DiffLine } from '../utils/line-diff';
import { computeLineDiffOffThread } from '../workers/worker-client';
import type { Tool } from './types';

function renderWordDiff(before: string, after: string, budget: { remainingCells: number }): string {
  const tokenize = (value: string) => value.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? [];
  const aAll = tokenize(before);
  const bAll = tokenize(after);

  // Trim matching leading/trailing tokens first so multi-thousand-word paragraphs with a few
  // edits still get exact inline word diffing without allocating large DP matrices.
  let prefix = 0;
  const minLen = Math.min(aAll.length, bAll.length);
  while (prefix < minLen && aAll[prefix] === bAll[prefix]) prefix++;
  let suffix = 0;
  while (suffix < minLen - prefix && aAll[aAll.length - 1 - suffix] === bAll[bAll.length - 1 - suffix]) {
    suffix++;
  }

  const a = aAll.slice(prefix, aAll.length - suffix);
  const b = bAll.slice(prefix, bAll.length - suffix);
  const prefixHtml = prefix > 0 ? escapeHtml(aAll.slice(0, prefix).join('')) : '';
  const suffixHtml = suffix > 0 ? escapeHtml(aAll.slice(aAll.length - suffix).join('')) : '';

  const cells = a.length * b.length;
  if (cells > 40_000 || cells > budget.remainingCells) {
    const delHtml = a.length > 0 ? `<del>${escapeHtml(a.join(''))}</del>` : '';
    const insHtml = b.length > 0 ? `<ins>${escapeHtml(b.join(''))}</ins>` : '';
    return `${prefixHtml}${delHtml}${insHtml}${suffixHtml}`;
  }
  budget.remainingCells -= cells;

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

  const midHtml = segments
    .map(segment => {
      const escaped = escapeHtml(segment.text);
      if (segment.kind === 'del') return `<del>${escaped}</del>`;
      if (segment.kind === 'add') return `<ins>${escaped}</ins>`;
      return escaped;
    })
    .join('');
  return `${prefixHtml}${midHtml}${suffixHtml}`;
}

function renderDiffPreview(lines: DiffLine[]): string {
  const MAX_PREVIEW_LINES = 400;
  const budget = { remainingCells: 250_000 };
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
      html.push(`<div>${renderWordDiff(removed[pair], added[pair], budget)}</div>`);
    }
    for (let extra = paired; extra < removed.length && html.length < MAX_PREVIEW_LINES; extra++) {
      html.push(`<div><del>${escapeHtml(removed[extra])}</del></div>`);
    }
    for (let extra = paired; extra < added.length && html.length < MAX_PREVIEW_LINES; extra++) {
      html.push(`<div><ins>${escapeHtml(added[extra])}</ins></div>`);
    }
  }

  if (index < lines.length) {
    html.push(`<div class="diff-truncated">${escapeHtml(t('prev.moreDiffLines', { count: lines.length - index }))}</div>`);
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
    const textA = (await readTextFromFile(fileA, options.onProgress, options.signal)).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const textB = (await readTextFromFile(fileB, options.onProgress, options.signal)).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

    const diff = await computeLineDiffOffThread(textA.split('\n'), textB.split('\n'), options.signal);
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

    const preview = diffBody.length > 2000 ? `${diffBody.slice(0, 2000)}\n\n${t('prev.truncated')}` : diffBody;

    return {
      summary: t('sum.textDiff', { a: fileA.name, b: fileB.name, added, removed }),
      previewText: preview || t('prev.identical'),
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
