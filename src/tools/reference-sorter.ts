import { t } from '../i18n';
import { parseBibTeX } from '../utils/bibtex-parser';
import { extOf, normalizeDoi, readTextFromFile } from '../utils/format';
import { throwIfAborted, yieldToUI } from '../utils/pdf-utils';
import type { Tool } from './types';

function normaliseTokens(line: string): Set<string> {
  const normalized = line
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ');
  const tokens = new Set<string>();

  for (const word of normalized.split(/\s+/)) {
    if (!word) continue;
    // Generate character bigrams for CJK runs without spaces so near-duplicate detection works.
    if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word)) {
      if (word.length === 1) {
        tokens.add(word);
      } else {
        for (let i = 0; i < word.length - 1; i++) {
          tokens.add(word.slice(i, i + 2));
        }
      }
    } else if (word.length > 2 || (word.length >= 2 && /[\p{Script=Hangul}]/u.test(word))) {
      tokens.add(word);
    }
  }

  return tokens;
}

function formatBibEntryAsReferenceLine(entry: ReturnType<typeof parseBibTeX>[number]): string {
  const author = entry.fields.get('author')?.replace(/[{}]/g, '').trim();
  const year = entry.fields.get('year')?.replace(/[{}]/g, '').trim();
  const title = entry.fields.get('title')?.replace(/[{}]/g, '').trim();
  const container =
    entry.fields.get('journal')?.replace(/[{}]/g, '').trim() ??
    entry.fields.get('booktitle')?.replace(/[{}]/g, '').trim() ??
    entry.fields.get('publisher')?.replace(/[{}]/g, '').trim();
  const doi = normalizeDoi(entry.fields.get('doi'));

  const parts = [
    author,
    year ? `(${year})` : undefined,
    title,
    container,
    doi ? `https://doi.org/${doi}` : undefined
  ].filter(Boolean);

  return parts.length > 0 ? parts.join('. ') + '.' : `@${entry.type}{${entry.key}}`;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export const referenceSorterTool: Tool = {
  id: 'reference-sorter',
  name: 'Reference list sorter',
  accepts: ['.txt', '.md', '.docx', '.bib'],
  needs: 1,
  desc: 'Sort alphabetically & flag near-duplicates',
  icon: '<path d="m3 16 4 4 4-4"/><path d="M7 20V4"/><path d="M11 4h10"/><path d="M11 8h7"/><path d="M11 12h4"/>',
  optionFields: [
    {
      type: 'checkbox',
      key: 'removeExactDuplicates',
      label: 'Automatically remove exact duplicates',
      defaultValue: true
    },
    {
      type: 'select',
      key: 'format',
      label: 'Output format',
      defaultValue: 'txt',
      choices: [
        { value: 'txt', label: 'Plain text (.txt)' },
        { value: 'md', label: 'Markdown (.md)' }
      ]
    }
  ],

  async run(files, options) {
    const rawEntries: string[] = [];
    for (const file of files) {
      const text = await readTextFromFile(file, options.onProgress, options.signal);
      if (extOf(file.name) === '.bib') {
        const bibEntries = parseBibTeX(text);
        rawEntries.push(...bibEntries.map(formatBibEntryAsReferenceLine));
      } else {
        const lines = text
          .replace(/\r\n?/g, '\n')
          .split('\n')
          .map(l => l.trim())
          .filter(Boolean);
        rawEntries.push(...lines);
      }
    }

    if (rawEntries.length === 0) {
      throw new Error(t('err.noRefLines'));
    }

    const removeExact = Boolean(options.values.removeExactDuplicates);
    const format = options.values.format === 'md' ? 'md' : 'txt';

    const seenExact = new Set<string>();
    const kept: string[] = [];
    let exactRemoved = 0;

    for (const entry of rawEntries) {
      const norm = entry.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
      if (seenExact.has(norm)) {
        if (removeExact) {
          exactRemoved++;
          continue;
        }
      }
      seenExact.add(norm);
      kept.push(entry);
    }

    kept.sort((a, b) =>
      a.normalize('NFKC').localeCompare(b.normalize('NFKC'), undefined, { sensitivity: 'base' })
    );

    const tokenSets = kept.map(normaliseTokens);
    const nearDuplicates: string[] = [];
    const scanLimit = Math.min(kept.length, 1500);
    for (let i = 0; i < scanLimit; i++) {
      throwIfAborted(options.signal);
      for (let j = i + 1; j < scanLimit; j++) {
        const minLen = Math.min(tokenSets[i].size, tokenSets[j].size);
        const maxLen = Math.max(tokenSets[i].size, tokenSets[j].size);
        if (maxLen === 0 || minLen / maxLen < 0.72) continue;
        const sim = jaccardSimilarity(tokenSets[i], tokenSets[j]);
        if (sim >= 0.72) {
          nearDuplicates.push(
            `${t('prev.refSimilar', { pct: Math.round(sim * 100) })}\n    A: ${kept[i]}\n    B: ${kept[j]}`
          );
        }
      }
      if ((i + 1) % 100 === 0) {
        await yieldToUI();
      }
    }

    const outputText =
      format === 'md'
        ? kept.map(line => `- ${line}`).join('\n') + '\n'
        : kept.join('\n') + '\n';

    const previewText = [
      t('prev.refTotal', { count: rawEntries.length }),
      t('prev.refExact', { count: exactRemoved }),
      t('prev.refNear', { count: nearDuplicates.length }),
      ...(kept.length > scanLimit ? [t('prev.refScanCap', { limit: scanLimit })] : []),
      ...(nearDuplicates.length > 0 ? ['', t('prev.refNearHeader'), ...nearDuplicates.slice(0, 10)] : []),
      '',
      t('prev.refSortedHeader'),
      outputText.length > 1200 ? `${outputText.slice(0, 1200)}\n…` : outputText
    ].join('\n');

    return {
      summary: t('sum.referenceSorter', { kept: kept.length, near: nearDuplicates.length }),
      previewText,
      outputs: [
        {
          name: `sorted-references.${format}`,
          blob: new Blob([outputText], {
            type: format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8'
          })
        }
      ]
    };
  }
};
