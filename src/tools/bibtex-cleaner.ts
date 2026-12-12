import { t } from '../i18n';
import {
  applySentenceCaseWithProtection,
  detectKeyConflicts,
  findProtectedSegments,
  formatBibEntry,
  normaliseBibTitle,
  normalizePageRange,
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
  optionFields: [
    {
      type: 'checkbox',
      key: 'protectTitleCase',
      label: 'Protect brace-wrapped terms in titles (e.g., {NASA}, {XPS})',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'normalizePageRanges',
      label: 'Normalize page ranges (hyphens to --, expand shorthand)',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'applySentenceCase',
      label: 'Apply sentence case to unprotected title text',
      defaultValue: false
    },
    {
      type: 'checkbox',
      key: 'reportKeyConflicts',
      label: 'Report conflicting or suspicious citation keys',
      defaultValue: true
    }
  ],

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

    const protectTitleCase = Boolean(options.values.protectTitleCase);
    const normalizePageRangesOpt = Boolean(options.values.normalizePageRanges);
    const applySentenceCase = Boolean(options.values.applySentenceCase);
    const reportKeyConflicts = Boolean(options.values.reportKeyConflicts);

    // Detect key conflicts on ORIGINAL parsed entries BEFORE any renaming masks them
    const keyConflictWarnings = reportKeyConflicts ? detectKeyConflicts(parsed) : [];

    const seenKeys = new Set<string>();
    const unique: BibEntry[] = [];
    const removedLog: string[] = [];
    const renamedLog: string[] = [];
    const pageRangeWarnings: string[] = [];
    const titleCaseChanges: string[] = [];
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

      // Create a copy of the entry for potential modifications
      let modifiedEntry = uniqueKey === entry.key ? entry : { ...entry, key: uniqueKey };

      // Apply title case protection and sentence case if enabled
      if ((protectTitleCase || applySentenceCase) && modifiedEntry.fields.has('title')) {
        const originalTitle = modifiedEntry.fields.get('title')!;
        const protectedSegments = findProtectedSegments(originalTitle);
        let newTitle = originalTitle;

        if (applySentenceCase) {
          newTitle = applySentenceCaseWithProtection(originalTitle);
        }

        // If we have protected segments and we're not applying sentence case, still preserve them
        // by ensuring the title keeps its original casing for protected parts
        if (protectTitleCase && protectedSegments.length > 0 && !applySentenceCase) {
          // Title is kept as-is, but we note that protection is active
        }

        if (newTitle !== originalTitle) {
          titleCaseChanges.push(`${modifiedEntry.key}: "${originalTitle}" → "${newTitle}"`);
          modifiedEntry = { ...modifiedEntry, fields: new Map(modifiedEntry.fields) };
          modifiedEntry.fields.set('title', newTitle);
        }
      }

      // Normalize page ranges if enabled
      if (normalizePageRangesOpt && modifiedEntry.fields.has('pages')) {
        const originalPages = modifiedEntry.fields.get('pages')!;
        const { normalized, warnings } = normalizePageRange(originalPages);
        if (normalized !== originalPages) {
          modifiedEntry = { ...modifiedEntry, fields: new Map(modifiedEntry.fields) };
          modifiedEntry.fields.set('pages', normalized);
        }
        for (const w of warnings) {
          pageRangeWarnings.push(`${modifiedEntry.key}: ${w}`);
        }
      }

      unique.push(modifiedEntry);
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

    const previewLines: string[] = [
      t('prev.bibEntries', { count: parsed.length }),
      t('prev.bibDups', { count: duplicatesRemoved }),
      t('prev.bibRenamed', { count: renamedKeys }),
      t('prev.bibUnique', { count: unique.length }),
      t('prev.bibMissing', { count: missingKeyFields.length }),
    ];

    if (removedLog.length > 0) {
      previewLines.push(
        t('prev.bibRemovedList', {
          list: `${removedLog.slice(0, 8).join('; ')}${removedLog.length > 8 ? '…' : ''}`
        })
      );
    }
    if (renamedLog.length > 0) {
      previewLines.push(
        t('prev.bibRenamedList', {
          list: `${renamedLog.slice(0, 8).join('; ')}${renamedLog.length > 8 ? '…' : ''}`
        })
      );
    }
    if (file.strings.length + file.verbatim.length > 0) {
      previewLines.push(t('prev.bibBlocks', { count: file.strings.length + file.verbatim.length }));
    }
    if (missingKeyFields.length > 0) {
      previewLines.push(
        t('prev.bibKeys', {
          list: `${missingKeyFields.slice(0, 8).map(e => e.key).join(', ')}${missingKeyFields.length > 8 ? '…' : ''}`
        })
      );
    }
    if (pageRangeWarnings.length > 0) {
      previewLines.push(
        t('prev.bibPageRangeWarnings', {
          list: `${pageRangeWarnings.slice(0, 8).join('; ')}${pageRangeWarnings.length > 8 ? '…' : ''}`
        })
      );
    }
    if (titleCaseChanges.length > 0) {
      previewLines.push(
        t('prev.bibTitleCaseChanges', {
          list: `${titleCaseChanges.slice(0, 8).join('; ')}${titleCaseChanges.length > 8 ? '…' : ''}`
        })
      );
    }
    if (keyConflictWarnings.length > 0) {
      previewLines.push(
        t('prev.bibKeyConflicts', {
          list: `${keyConflictWarnings.slice(0, 8).join('; ')}${keyConflictWarnings.length > 8 ? '…' : ''}`
        })
      );
    }

    previewLines.push('', t('prev.bibPreviewHeader'));
    previewLines.push(cleanedBib.length > 1400 ? `${cleanedBib.slice(0, 1400)}\n…` : cleanedBib);

    const preview = previewLines.join('\n');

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
