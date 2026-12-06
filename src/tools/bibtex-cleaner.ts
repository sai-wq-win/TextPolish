import {
  formatBibEntry,
  normaliseBibTitle,
  parseBibTeX,
  type BibEntry
} from '../utils/bibtex-parser';
import type { Tool } from './types';

export const bibtexCleanerTool: Tool = {
  id: 'bibtex-cleaner',
  name: 'BibTeX cleaner',
  accepts: ['.bib'],
  needs: 1,
  desc: 'Sort, deduplicate & tidy .bib references',
  icon: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',

  async run(files) {
    const rawParts: string[] = [];
    for (const file of files) {
      rawParts.push(await file.text());
    }

    const parsed = parseBibTeX(rawParts.join('\n\n'));
    if (parsed.length === 0) {
      throw new Error(
        'No valid BibTeX entries were found. Make sure the file contains entries like @article{key, ...}.'
      );
    }

    const seenDois = new Set<string>();
    const seenTitles = new Set<string>();
    const unique: BibEntry[] = [];
    let duplicatesRemoved = 0;

    for (const entry of parsed) {
      const doi = entry.fields.get('doi')?.toLowerCase().trim() ?? '';
      const titleNorm = normaliseBibTitle(entry.fields.get('title') ?? '');

      if ((doi && seenDois.has(doi)) || (titleNorm && seenTitles.has(titleNorm))) {
        duplicatesRemoved += 1;
        continue;
      }

      if (doi) seenDois.add(doi);
      if (titleNorm) seenTitles.add(titleNorm);
      unique.push(entry);
    }

    unique.sort((a, b) => a.key.localeCompare(b.key, undefined, { sensitivity: 'base' }));

    const missingKeyFields = unique.filter(
      e => !e.fields.has('author') || !e.fields.has('title') || !e.fields.has('year')
    );

    const cleanedBib = unique.map(formatBibEntry).join('\n\n') + '\n';
    const baseName = files.length === 1 ? files[0].name.replace(/\.bib$/i, '') : 'references';

    const preview = [
      `Entries found:              ${parsed.length}`,
      `Duplicates removed:         ${duplicatesRemoved}`,
      `Unique entries kept:        ${unique.length}`,
      `Missing author/title/year:  ${missingKeyFields.length}`,
      ...(missingKeyFields.length > 0
        ? [`  Keys: ${missingKeyFields.slice(0, 8).map(e => e.key).join(', ')}${missingKeyFields.length > 8 ? '…' : ''}`]
        : []),
      '',
      '=== CLEANED PREVIEW ===',
      cleanedBib.length > 1400 ? `${cleanedBib.slice(0, 1400)}\n…` : cleanedBib
    ].join('\n');

    return {
      summary: `Cleaned ${unique.length} BibTeX entr${unique.length === 1 ? 'y' : 'ies'} (${duplicatesRemoved} duplicate${duplicatesRemoved === 1 ? '' : 's'} removed).`,
      previewText: preview,
      outputs: [
        {
          name: `${baseName}-cleaned.bib`,
          blob: new Blob([cleanedBib], { type: 'application/x-bibtex;charset=utf-8' })
        }
      ]
    };
  }
};
