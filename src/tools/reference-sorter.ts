import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

function normaliseTokens(line: string): Set<string> {
  return new Set(
    line
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2)
  );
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
      const text = await readTextFromFile(file, options.onProgress);
      const lines = text
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean);
      rawEntries.push(...lines);
    }

    if (rawEntries.length === 0) {
      throw new Error('No reference lines were found in the selected file(s).');
    }

    const removeExact = Boolean(options.values.removeExactDuplicates);
    const format = options.values.format === 'md' ? 'md' : 'txt';

    const seenExact = new Set<string>();
    const kept: string[] = [];
    let exactRemoved = 0;

    for (const entry of rawEntries) {
      const norm = entry.toLowerCase().replace(/\s+/g, ' ').trim();
      if (seenExact.has(norm)) {
        if (removeExact) {
          exactRemoved++;
          continue;
        }
      }
      seenExact.add(norm);
      kept.push(entry);
    }

    kept.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

    const tokenSets = kept.map(normaliseTokens);
    const nearDuplicates: string[] = [];
    for (let i = 0; i < kept.length; i++) {
      for (let j = i + 1; j < kept.length; j++) {
        const sim = jaccardSimilarity(tokenSets[i], tokenSets[j]);
        if (sim >= 0.72) {
          nearDuplicates.push(
            `- [${Math.round(sim * 100)}% similar]\n    A: ${kept[i]}\n    B: ${kept[j]}`
          );
        }
      }
    }

    const outputText =
      format === 'md'
        ? kept.map(line => `- ${line}`).join('\n') + '\n'
        : kept.join('\n') + '\n';

    const previewText = [
      `Total references:         ${rawEntries.length}`,
      `Exact duplicates removed: ${exactRemoved}`,
      `Near-duplicates flagged:  ${nearDuplicates.length}`,
      ...(nearDuplicates.length > 0 ? ['', '=== NEAR-DUPLICATES TO REVIEW ===', ...nearDuplicates.slice(0, 10)] : []),
      '',
      '=== SORTED LIST (preview) ===',
      outputText.length > 1200 ? `${outputText.slice(0, 1200)}\n…` : outputText
    ].join('\n');

    return {
      summary: `Sorted ${kept.length} reference${kept.length === 1 ? '' : 's'} (${nearDuplicates.length} near-duplicate pair${nearDuplicates.length === 1 ? '' : 's'} flagged).`,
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
