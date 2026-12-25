import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import { BundledCMapReaderFactory, loadPdfJs } from '../utils/pdfjs-loader';
import type { Tool } from './types';

type PageText = { page: number; text: string; chars: number };

async function extractTextPerPage(data: Uint8Array, signal?: AbortSignal): Promise<PageText[]> {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({
    data,
    CMapReaderFactory: BundledCMapReaderFactory,
    isEvalSupported: false
  });
  const doc = await loadingTask.promise;
  throwIfAborted(signal);
  const numPages = doc.numPages;
  const pages: PageText[] = [];
  for (let i = 1; i <= numPages; i++) {
    throwIfAborted(signal);
    const page = await doc.getPage(i);
    throwIfAborted(signal);
    const content = await page.getTextContent();
    const items = content.items as Array<{ str: string }>;
    const text = items.map(item => item.str).join('');
    pages.push({ page: i, text, chars: text.length });
  }
  doc.destroy();
  return pages;
}

function normalizeText(text: string): string {
  return text
    .replace(/\u0000/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function textSimilarity(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (na === nb) return 1;
  if (na.length === 0 || nb.length === 0) return 0;

  if (na.length <= 2000 && nb.length <= 2000) {
    const [s1, s2] = na.length <= nb.length ? [na, nb] : [nb, na];
    let prev = new Uint32Array(s1.length + 1);
    let curr = new Uint32Array(s1.length + 1);
    for (let j = 1; j <= s2.length; j++) {
      const ch = s2.charCodeAt(j - 1);
      for (let i = 1; i <= s1.length; i++) {
        if (s1.charCodeAt(i - 1) === ch) curr[i] = prev[i - 1] + 1;
        else curr[i] = prev[i] >= curr[i - 1] ? prev[i] : curr[i - 1];
      }
      const tmp = prev; prev = curr; curr = tmp;
      curr.fill(0);
    }
    return (2 * prev[s1.length]) / (na.length + nb.length);
  }

  const tokA = na.split(' ').slice(0, 1000);
  const tokB = nb.split(' ').slice(0, 1000);
  let prev = new Uint32Array(tokA.length + 1);
  let curr = new Uint32Array(tokA.length + 1);
  for (let j = 1; j <= tokB.length; j++) {
    const tok = tokB[j - 1];
    for (let i = 1; i <= tokA.length; i++) {
      if (tokA[i - 1] === tok) curr[i] = prev[i - 1] + 1;
      else curr[i] = prev[i] >= curr[i - 1] ? prev[i] : curr[i - 1];
    }
    const tmp = prev; prev = curr; curr = tmp;
    curr.fill(0);
  }
  return (2 * prev[tokA.length]) / (tokA.length + tokB.length);
}

interface PageChange {
  page: number;
  type: 'added' | 'removed' | 'modified' | 'unchanged';
  similarity?: number;
}

export function comparePages(aPages: PageText[], bPages: PageText[]): PageChange[] {
  const changes: PageChange[] = [];
  const maxPages = Math.max(aPages.length, bPages.length);
  for (let i = 0; i < maxPages; i++) {
    const a = aPages[i];
    const b = bPages[i];
    if (!a && b) {
      changes.push({ page: i + 1, type: 'added', similarity: 0 });
    } else if (a && !b) {
      changes.push({ page: i + 1, type: 'removed', similarity: 0 });
    } else if (a && b) {
      const sim = textSimilarity(a.text, b.text);
      const type = sim >= 0.98 ? 'unchanged' : 'modified';
      changes.push({ page: i + 1, type, similarity: sim });
    }
  }
  return changes;
}

export const pdfComparisonTool: Tool = {
  id: 'pdf-comparison',
  name: 'PDF Comparison',
  accepts: ['.pdf'],
  needs: 2,
  maxFiles: 2,
  desc: 'Compare two PDFs page by page and report added, removed, or modified pages.',
  icon: '<path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 16c0 1.1.89 1.99 1.99 2H18c1.1 0 1.99-.9 1.99-2V8c0-1.1-.89-2-1.99-2zM18 14H6v-2h12v2zm0-4H6V8h12v2zm0-4H6V4h12v4z"/>',

  async run(files, options) {
    throwIfAborted(options.signal);
    if (files.length < 2) {
      return {
        summary: t('tool.pdf-comparison.name'),
        previewText: t('empty.pdfComparison'),
        copyableItems: [],
        outputs: []
      };
    }

    const fileA = files[0];
    const fileB = files[1];
    const dataA = await fileA.arrayBuffer();
    throwIfAborted(options.signal);
    const dataB = await fileB.arrayBuffer();
    throwIfAborted(options.signal);

    let pagesA: PageText[];
    let pagesB: PageText[];
    try {
      pagesA = await extractTextPerPage(new Uint8Array(dataA), options.signal);
      throwIfAborted(options.signal);
      pagesB = await extractTextPerPage(new Uint8Array(dataB), options.signal);
      throwIfAborted(options.signal);
    } catch (err) {
      return {
        summary: 'PDF comparison failed',
        previewText: err instanceof Error ? err.message : String(err),
        copyableItems: [],
        outputs: []
      };
    }

    const changes = comparePages(pagesA, pagesB);
    const added = changes.filter(c => c.type === 'added').length;
    const removed = changes.filter(c => c.type === 'removed').length;
    const modified = changes.filter(c => c.type === 'modified').length;
    const unchanged = changes.filter(c => c.type === 'unchanged').length;

    const lines: string[] = [];
    lines.push(`PDF Comparison: "${fileA.name}" vs "${fileB.name}"`);
    lines.push(`Pages A: ${pagesA.length}, Pages B: ${pagesB.length}`);
    lines.push(`Unchanged: ${unchanged}, Modified: ${modified}, Added: ${added}, Removed: ${removed}`);
    lines.push('');
    lines.push('Page-by-page changes:');
    for (const change of changes) {
      if (change.type === 'unchanged') continue;
      const sim = change.similarity != null ? ` (${Math.round(change.similarity * 100)}% similar)` : '';
      lines.push(`Page ${change.page}: ${change.type}${sim}`);
    }

    const report = lines.join('\n');
    const preview = report.length > 4000 ? `${report.slice(0, 4000)}\n…` : report;

    return {
      summary: `${pagesA.length} vs ${pagesB.length} pages · ${modified} modified, ${added} added, ${removed} removed`,
      previewText: preview,
      copyableItems: [report],
      outputs: [
        {
          name: 'pdf-comparison.txt',
          blob: new Blob([report], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
