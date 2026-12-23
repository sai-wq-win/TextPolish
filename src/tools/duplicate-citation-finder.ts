import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import {
  detectKeyConflicts,
  normaliseBibTitle,
  parseBibTeXFile,
  type BibEntry
} from '../utils/bibtex-parser';
import { normalizeDoi } from '../utils/format';
import type { Tool } from './types';
import { UserInputError, createAbortError } from '../utils/pdf-utils';

function checkPageRangeWarnings(pages: string): string[] {
  const warnings: string[] = [];
  const parts = pages.split(',').map(p => p.trim());
  
  for (const part of parts) {
    if (!part) continue;
    
    // Check for article number / eLocator patterns
    const articleNumberMatch = part.match(/^(?:e|E|S|A|L)?\d{5,}$/);
    if (articleNumberMatch) continue;

    // Check for en-dash or hyphen as range separator
    const rangeMatch = part.match(/^(\d+)\s*[–-]\s*(\d+)$/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      const startStr = String(start);
      const endStr = String(end);
      const isShorthand = endStr.length < startStr.length;

      if (isShorthand) {
        const expandedEnd = parseInt(startStr.slice(0, startStr.length - endStr.length) + endStr, 10);
        const isValidExpansion = expandedEnd >= start && expandedEnd < start + Math.pow(10, endStr.length);
        const isAmbiguous = isValidExpansion && end < start && end >= 10;
        
        if (isAmbiguous) {
          warnings.push(`Ambiguous shorthand range: ${part}, expanded to ${expandedEnd}`);
        }
      } else if (start > end) {
        warnings.push(`Reversed page range: ${part} (start > end)`);
      }
    }
  }
  
  return warnings;
}

function firstAuthorSurname(raw: string | undefined): string {
  const first = (raw ?? '').split(/\s+and\s+/i)[0]?.trim() ?? '';
  if (!first) return '';
  const surname = first.includes(',') ? first.split(',')[0] : first.split(/\s+/).pop() ?? '';
  return normaliseBibTitle(surname);
}

export const duplicateCitationFinderTool: Tool = {
  id: 'duplicate-citation-finder',
  name: 'Duplicate Citation Finder',
  accepts: ['.bib'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Find duplicate citation entries and conflicting keys in BibTeX files',
  icon: '<path d="M18 12a6 6 0 0 1-6 6 6 6 0 0 1-6-6 6 6 0 0 1 6-6 6 6 0 0 1 6 6Z"/><path d="M12 6v6l4 2"/>',
  optionFields: [
    {
      type: 'checkbox',
      key: 'checkByDoi',
      label: 'Match by DOI (exact)',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'checkByTitleAuthorYear',
      label: 'Match by normalised title, first author, and year',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'checkKeyConflicts',
      label: 'Report case-insensitive and suspiciously similar citation keys',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'includePageRangeWarnings',
      label: 'Report reversed or ambiguous page ranges',
      defaultValue: true
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'Paste BibTeX (optional if file selected)',
      defaultValue: '',
      placeholder: '@article{key1, ...}\n@article{key2, ...}'
    }
  ],

  async run(files, options) {
    if (options.signal?.aborted) {
      throw createAbortError();
    }

    const checkByDoi = options.values.checkByDoi !== false;
    const checkByTitleAuthorYear = options.values.checkByTitleAuthorYear !== false;
    const checkKeyConflicts = options.values.checkKeyConflicts !== false;
    const includePageRangeWarnings = options.values.includePageRangeWarnings !== false;
    const textInput = String(options.values.textInput ?? '');

    const rawParts: string[] = [];
    for (const file of files) {
      if (options.signal?.aborted) throw createAbortError();
      rawParts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }
    if (files.length === 0 && textInput.trim().length > 0) {
      rawParts.push(textInput);
    }

    const combined = rawParts.join('\n\n');
    if (!combined.trim()) {
      throw new UserInputError(t('err.noBibEntries'));
    }

    const file = parseBibTeXFile(combined);
    const parsed = file.entries;
    if (parsed.length === 0) {
      throw new UserInputError(t('err.noBibEntries'));
    }

    const duplicateGroups: Array<{ primary: BibEntry; duplicates: Array<{ entry: BibEntry; reason: string }> }> = [];
    const uniqueEntries: BibEntry[] = [];

    for (const entry of parsed) {
      if (options.signal?.aborted) throw createAbortError();
      
      let matchedGroup: typeof duplicateGroups[0] | null = null;
      let matchReason: string | null = null;
      for (const group of duplicateGroups) {
        let reason: string | null = null;
        if (checkByDoi) {
          const doiA = normalizeDoi(group.primary.fields.get('doi')).toLowerCase();
          const doiB = normalizeDoi(entry.fields.get('doi')).toLowerCase();
          if (doiA && doiA === doiB) reason = 'same DOI';
        }
        if (!reason && checkByTitleAuthorYear) {
          const titleA = normaliseBibTitle(group.primary.fields.get('title') ?? '');
          const titleB = normaliseBibTitle(entry.fields.get('title') ?? '');
          if (titleA && titleA === titleB) {
            const yearA = group.primary.fields.get('year');
            const yearB = entry.fields.get('year');
            const authorA = firstAuthorSurname(group.primary.fields.get('author'));
            const authorB = firstAuthorSurname(entry.fields.get('author'));
            
            // Require at least year OR author to be present and matching
            // Missing values in BOTH entries cannot independently establish a duplicate
            const yearMatches = (!yearA && !yearB) ? false : (yearA && yearB && yearA === yearB);
            const authorMatches = (!authorA && !authorB) ? false : (authorA && authorB && authorA === authorB);
            
            // If both year and author are missing in both entries, don't match on title alone
            if ((yearA || yearB || authorA || authorB) && (yearMatches || authorMatches)) {
              // At least one of year or author is present and matches
              if ((!yearA || !yearB || yearMatches) && (!authorA || !authorB || authorMatches)) {
                reason = 'same title, first author and year';
              }
            }
          }
        }
        if (reason) {
          matchedGroup = group;
          matchReason = reason;
          break;
        }
      }

      if (matchedGroup && matchReason) {
        matchedGroup.duplicates.push({ entry, reason: matchReason });
      } else {
        duplicateGroups.push({ primary: entry, duplicates: [] });
        uniqueEntries.push(entry);
      }
    }

    let keyConflictWarnings: string[] = [];
    if (checkKeyConflicts) {
      keyConflictWarnings = detectKeyConflicts(parsed);
    }

    const pageRangeWarnings: string[] = [];
    if (includePageRangeWarnings) {
      for (const entry of parsed) {
        if (entry.fields.has('pages')) {
          const warnings = checkPageRangeWarnings(entry.fields.get('pages')!);
          for (const w of warnings) {
            pageRangeWarnings.push(`${entry.key}: ${w}`);
          }
        }
      }
    }

    const totalDuplicates = duplicateGroups.reduce((sum, g) => sum + g.duplicates.length, 0);
    const groupsWithDuplicates = duplicateGroups.filter(g => g.duplicates.length > 0);

    const previewLines: string[] = [
      t('prev.dupEntries', { count: parsed.length }),
      t('prev.dupUnique', { count: uniqueEntries.length }),
      t('prev.dupGroups', { count: groupsWithDuplicates.length }),
      t('prev.dupTotal', { count: totalDuplicates }),
      ''
    ];

    if (groupsWithDuplicates.length > 0) {
      previewLines.push(t('prev.dupHeader'));
      for (const group of groupsWithDuplicates.slice(0, 10)) {
        previewLines.push(`  ${group.primary.key} (${group.primary.fields.get('title')?.slice(0, 60) ?? 'untitled'})`);
        for (const dup of group.duplicates.slice(0, 3)) {
          previewLines.push(`    ↳ ${dup.entry.key} — ${dup.reason}`);
        }
        if (group.duplicates.length > 3) {
          previewLines.push(`    … and ${group.duplicates.length - 3} more`);
        }
      }
      if (groupsWithDuplicates.length > 10) {
        previewLines.push(`  … and ${groupsWithDuplicates.length - 10} more groups`);
      }
      previewLines.push('');
    }

    if (keyConflictWarnings.length > 0) {
      previewLines.push(t('prev.dupKeyConflicts'));
      for (const w of keyConflictWarnings.slice(0, 10)) {
        previewLines.push(`  • ${w}`);
      }
      if (keyConflictWarnings.length > 10) previewLines.push(`  … and ${keyConflictWarnings.length - 10} more`);
      previewLines.push('');
    }

    if (pageRangeWarnings.length > 0) {
      previewLines.push(t('prev.dupPageRanges'));
      for (const w of pageRangeWarnings.slice(0, 10)) {
        previewLines.push(`  • ${w}`);
      }
      if (pageRangeWarnings.length > 10) previewLines.push(`  … and ${pageRangeWarnings.length - 10} more`);
      previewLines.push('');
    }

    const preview = previewLines.join('\n');

    const reportLines = [
      'Duplicate Citation Finder Report',
      '================================',
      `Total entries parsed: ${parsed.length}`,
      `Unique entries: ${uniqueEntries.length}`,
      `Duplicate groups: ${groupsWithDuplicates.length}`,
      `Total duplicates found: ${totalDuplicates}`,
      `Key conflicts: ${keyConflictWarnings.length}`,
      `Page range warnings: ${pageRangeWarnings.length}`,
      ''
    ];

    if (groupsWithDuplicates.length > 0) {
      reportLines.push('DUPLICATE GROUPS');
      reportLines.push('----------------');
      for (const group of groupsWithDuplicates) {
        reportLines.push(`Primary: ${group.primary.key}`);
        reportLines.push(`  Title: ${group.primary.fields.get('title') ?? 'N/A'}`);
        reportLines.push(`  Year: ${group.primary.fields.get('year') ?? 'N/A'}`);
        reportLines.push(`  Author: ${group.primary.fields.get('author') ?? 'N/A'}`);
        for (const dup of group.duplicates) {
          reportLines.push(`  Duplicate: ${dup.entry.key} (${dup.reason})`);
        }
        reportLines.push('');
      }
    }

    if (keyConflictWarnings.length > 0) {
      reportLines.push('KEY CONFLICTS');
      reportLines.push('-------------');
      for (const w of keyConflictWarnings) {
        reportLines.push(`  • ${w}`);
      }
      reportLines.push('');
    }

    if (pageRangeWarnings.length > 0) {
      reportLines.push('PAGE RANGE WARNINGS');
      reportLines.push('-------------------');
      for (const w of pageRangeWarnings) {
        reportLines.push(`  • ${w}`);
      }
      reportLines.push('');
    }

    const report = reportLines.join('\n');

    return {
      summary: t('sum.dupFinder', { unique: uniqueEntries.length, duplicates: totalDuplicates, conflicts: keyConflictWarnings.length }),
      previewText: preview,
      copyableItems: [report],
      outputs: [
        {
          name: 'duplicate-citation-report.txt',
          blob: new Blob([report], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};