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

  if (m > 0 || n > 0) {
    // Myers O((m + n) * d) diff gives exact LCS diffs for realistic documents in linear space
    // while capping edit depth D so completely unrelated multi-thousand-line files fail fast.
    const MAX_MYERS_D = 800;
    const maxD = Math.min(m + n, MAX_MYERS_D);
    const offset = maxD + 1;
    const v = new Int32Array(2 * offset + 1);
    const trace: Int32Array[] = [];
    let solvedD = -1;

    for (let d = 0; d <= maxD; d++) {
      for (let k = -d; k <= d; k += 2) {
        let x: number;
        if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) {
          x = v[offset + k + 1];
        } else {
          x = v[offset + k - 1] + 1;
        }
        let y = x - k;
        while (x < m && y < n && aMid[x] === bMid[y]) {
          x++;
          y++;
        }
        v[offset + k] = x;
        if (x >= m && y >= n) {
          solvedD = d;
          break;
        }
      }
      trace.push(v.slice(offset - d, offset + d + 1));
      if (solvedD !== -1) break;
    }

    if (solvedD !== -1) {
      const reversed: DiffLine[] = [];
      let x = m;
      let y = n;
      for (let d = solvedD; d >= 0; d--) {
        const k = x - y;
        if (d === 0) {
          while (x > 0 && y > 0) {
            reversed.push({ kind: 'same', text: aMid[--x] });
            --y;
          }
          break;
        }
        const prev = trace[d - 1];
        const prevOffset = d - 1;
        const prevK =
          k === -d || (k !== d && prev[prevOffset + k - 1] < prev[prevOffset + k + 1])
            ? k + 1
            : k - 1;
        const prevX = prev[prevOffset + prevK];
        const prevY = prevX - prevK;
        while (x > prevX && y > prevY) {
          reversed.push({ kind: 'same', text: aMid[--x] });
          --y;
        }
        if (x > prevX) {
          reversed.push({ kind: 'del', text: aMid[--x] });
        } else if (y > prevY) {
          reversed.push({ kind: 'add', text: bMid[--y] });
        }
      }
      for (let i = reversed.length - 1; i >= 0; i--) {
        midResult.push(reversed[i]);
      }
    } else {
      const bSet = new Set(bMid);
      const aSet = new Set(aMid);
      for (const line of aMid) {
        midResult.push({ kind: bSet.has(line) ? 'same' : 'del', text: line });
      }
      for (const line of bMid) {
        if (!aSet.has(line)) midResult.push({ kind: 'add', text: line });
      }
    }
  }

  return [
    ...aLines.slice(0, prefix).map(text => ({ kind: 'same' as const, text })),
    ...midResult,
    ...aLines.slice(aLines.length - suffix).map(text => ({ kind: 'same' as const, text }))
  ];
}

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
