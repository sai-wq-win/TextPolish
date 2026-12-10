import { t } from '../i18n';
import {
  formatBibEntry,
  normaliseBibTitle,
  parseBibTeXFile,
  type BibEntry
} from '../utils/bibtex-parser';
import { normalizeDoi, readTextFromFile } from '../utils/format';
import type { Tool } from './types';

function firstAuthorSurname(raw: string | undefined): string {
  const first = (raw ?? '').split(/\s+and\s+/i)[0]?.trim() ?? '';
  if (!first) return '';
  const surname = first.includes(',') ? first.split(',')[0] : first.split(/\s+/).pop() ?? '';
  return normaliseBibTitle(surname);
}

/**
 * Two entries are duplicates when they share a DOI, or share a normalised title AND do not
 * contradict each other on first-author surname and year. Title alone is not enough: "Editorial",
 * "Introduction" or an erratum notice legitimately appears many times with different authors.
 */
export function isDuplicateEntry(a: BibEntry, b: BibEntry): string | null {
  const doiA = normalizeDoi(a.fields.get('doi')).toLowerCase();
  const doiB = normalizeDoi(b.fields.get('doi')).toLowerCase();
  if (doiA && doiA === doiB) return 'same DOI';
  const titleA = normaliseBibTitle(a.fields.get('title') ?? '');
  const titleB = normaliseBibTitle(b.fields.get('title') ?? '');
  if (!titleA || titleA !== titleB) return null;
  const yearA = a.fields.get('year');
  const yearB = b.fields.get('year');
  if (yearA && yearB && yearA !== yearB) return null;
  const authorA = firstAuthorSurname(a.fields.get('author'));
  const authorB = firstAuthorSurname(b.fields.get('author'));
  if (authorA && authorB && authorA !== authorB) return null;
  return 'same title, first author and year';
}

export const bibtexCleanerTool: Tool = {
  id: 'bibtex-cleaner',
  name: 'BibTeX cleaner',
  accepts: ['.bib'],
  needs: 1,
  desc: 'Sort, deduplicate & tidy .bib references',
  icon: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',

  async run(files, options) {
    const rawParts: string[] = [];
    for (const file of files) {
      rawParts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }

    const file = parseBibTeXFile(rawParts.join('\n\n'));
    const parsed = file.entries;
    if (parsed.length === 0) {
      throw new Error(t('err.noBibEntries'));
    }

    const seenKeys = new Set<string>();
    const unique: BibEntry[] = [];
    const removedLog: string[] = [];
    const renamedLog: string[] = [];
    let duplicatesRemoved = 0;
    let renamedKeys = 0;

    for (const entry of parsed) {
      let reason: string | null = null;
      let twin: BibEntry | undefined;
      for (const kept of unique) {
        reason = isDuplicateEntry(kept, entry);
        if (reason) { twin = kept; break; }
      }
      if (reason && twin) {
        duplicatesRemoved += 1;
        removedLog.push(`${entry.key} (${reason} as ${twin.key})`);
        continue;
      }

      let uniqueKey = entry.key;
      if (seenKeys.has(uniqueKey.toLowerCase())) {
        let suffix = 2;
        while (seenKeys.has(`${entry.key}-${suffix}`.toLowerCase())) {
          suffix += 1;
        }
        uniqueKey = `${entry.key}-${suffix}`;
        renamedKeys += 1;
        renamedLog.push(`${entry.key} → ${uniqueKey}`);
      }
      seenKeys.add(uniqueKey.toLowerCase());
      unique.push(uniqueKey === entry.key ? entry : { ...entry, key: uniqueKey });
    }

    unique.sort((a, b) => a.key.localeCompare(b.key, undefined, { sensitivity: 'base' }));

    const missingKeyFields = unique.filter(
      e => !e.fields.has('author') || !e.fields.has('title') || !e.fields.has('year')
    );

    const header = [
      ...file.strings.map(def => `@string{${def.name} = ${def.expression}}`),
      ...file.verbatim
    ];
    const cleanedBib = [...header, ...unique.map(formatBibEntry)].join('\n\n') + '\n';
    const baseName = files.length === 1 ? files[0].name.replace(/\.bib$/i, '') : 'references';

    const preview = [
      t('prev.bibEntries', { count: parsed.length }),
      t('prev.bibDups', { count: duplicatesRemoved }),
      t('prev.bibRenamed', { count: renamedKeys }),
      t('prev.bibUnique', { count: unique.length }),
      t('prev.bibMissing', { count: missingKeyFields.length }),
      ...(removedLog.length > 0
        ? [
            t('prev.bibRemovedList', {
              list: `${removedLog.slice(0, 8).join('; ')}${removedLog.length > 8 ? '…' : ''}`
            })
          ]
        : []),
      ...(renamedLog.length > 0
        ? [
            t('prev.bibRenamedList', {
              list: `${renamedLog.slice(0, 8).join('; ')}${renamedLog.length > 8 ? '…' : ''}`
            })
          ]
        : []),
      ...(file.strings.length + file.verbatim.length > 0
        ? [t('prev.bibBlocks', { count: file.strings.length + file.verbatim.length })]
        : []),
      ...(missingKeyFields.length > 0
        ? [
            t('prev.bibKeys', {
              list: `${missingKeyFields.slice(0, 8).map(e => e.key).join(', ')}${missingKeyFields.length > 8 ? '…' : ''}`
            })
          ]
        : []),
      '',
      t('prev.bibPreviewHeader'),
      cleanedBib.length > 1400 ? `${cleanedBib.slice(0, 1400)}\n…` : cleanedBib
    ].join('\n');

    return {
      summary: t('sum.bibtexCleaner', { kept: unique.length, removed: duplicatesRemoved }),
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
