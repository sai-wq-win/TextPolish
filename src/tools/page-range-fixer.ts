import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import {
  formatBibEntry,
  parseBibTeXFile,
} from '../utils/bibtex-parser';
import type { Tool } from './types';

const PAGE_RANGE_FIELDS = ['pages', 'page', 'pagerange'];
const EXCLUDED_FIELDS = ['year', 'issn', 'volume', 'issue', 'doi', 'isbn'];

function isExcludedField(fieldName: string): boolean {
  return EXCLUDED_FIELDS.includes(fieldName.toLowerCase());
}

/**
 * Normalizes a single page range string with options.
 * Returns { normalized: string; warnings: string[]; changed: boolean }.
 */
function normalizePageRangeWithOptions(
  pages: string,
  options: {
    hyphenToEndash: boolean;
    expandShorthand: boolean;
    fixReversed: boolean;
    handleMultiRanges: boolean;
    preserveArticleNumbers: boolean;
  }
): { normalized: string; warnings: string[]; changed: boolean } {
  const warnings: string[] = [];
  let normalized = pages.trim();
  let changed = false;

  if (!normalized) return { normalized, warnings, changed };

  // Handle multiple page ranges separated by commas
  if (options.handleMultiRanges) {
    const parts = normalized.split(',').map(p => p.trim());
    const processedParts: string[] = [];

    for (const part of parts) {
      if (!part) continue;

      const { normalized: processed, warnings: partWarnings, changed: partChanged } = 
        processSingleRange(part, options);
      
      processedParts.push(processed);
      warnings.push(...partWarnings);
      if (partChanged) changed = true;
    }

    normalized = processedParts.join(', ');
  } else {
    const { normalized: processed, warnings: partWarnings, changed: partChanged } = 
      processSingleRange(normalized, options);
    normalized = processed;
    warnings.push(...partWarnings);
    if (partChanged) changed = true;
  }

  return { normalized, warnings, changed };
}

function getSeparator(hyphenToEndash: boolean): string {
  if (hyphenToEndash) return '–'; // actual en-dash
  return '-';
}

/**
 * Processes a single page range part (no commas).
 */
function processSingleRange(
  part: string,
  options: {
    hyphenToEndash: boolean;
    expandShorthand: boolean;
    fixReversed: boolean;
    handleMultiRanges: boolean;
    preserveArticleNumbers: boolean;
  }
): { normalized: string; warnings: string[]; changed: boolean } {
  const warnings: string[] = [];
  let normalized = part.trim();
  let changed = false;

  if (!normalized) return { normalized, warnings, changed };

  const separator = getSeparator(options.hyphenToEndash);

  // Check for article number / eLocator patterns (e.g., "12345", "e12345", "S123", "A123")
  // These are typically longer numbers or alphanumeric identifiers, not page ranges
  const articleNumberMatch = normalized.match(/^(?:e|E|S|A|L)?\d{5,}$/);
  if (articleNumberMatch && options.preserveArticleNumbers) {
    return { normalized, warnings, changed: false };
  }

  // Check for en-dash or hyphen as range separator
  const rangeMatch = normalized.match(/^(\d+)\s*[–-]\s*(\d+)$/);
  if (rangeMatch) {
    const start = parseInt(rangeMatch[1], 10);
    const end = parseInt(rangeMatch[2], 10);
    const startStr = String(start);
    const endStr = String(end);
    const isShorthand = endStr.length < startStr.length;

    if (isShorthand && options.expandShorthand) {
      // Likely shorthand like 112-8 (meaning 112-118) or 112-18 (meaning 112-118)
      const expandedEnd = parseInt(startStr.slice(0, startStr.length - endStr.length) + endStr, 10);
      
      // Valid expansion: expandedEnd >= start and within reasonable range
      const isValidExpansion = expandedEnd >= start && expandedEnd < start + Math.pow(10, endStr.length);
      // Ambiguous if end number could be a full page number (e.g., 112-99 where 99 is a valid page)
      const isAmbiguous = isValidExpansion && end < start && end >= 10;
      
      if (isValidExpansion) {
        const newEnd = isAmbiguous ? expandedEnd : expandedEnd;
        normalized = `${start}–${newEnd}`;
        changed = true;
        if (end < start && end >= 10) {
          warnings.push(`Ambiguous shorthand range: ${normalized}, expanded to ${expandedEnd}`);
        }
      } else {
        // Invalid expansion - keep original with normalized separator
        normalized = `${start}–${end}`;
        if (separator !== '-') changed = true;
      }
    } else if (start > end) {
      if (options.fixReversed) {
        warnings.push(`Reversed page range: ${start}–${end} (start > end)`);
      }
      // Keep original order but use en-dash
      normalized = `${start}–${end}`;
      changed = true;
    } else {
      // Normal range - just ensure en-dash
      normalized = `${start}–${end}`;
      if (separator !== '-') changed = true;
    }
  } else if (options.hyphenToEndash && /-/.test(normalized)) {
    // Has hyphens but not a simple range - convert hyphens to en-dashes
    normalized = normalized.replace(/-/g, '–');
    changed = true;
  }

  return { normalized, warnings, changed };
}

export const pageRangeFixerTool: Tool = {
  id: 'page-range-fixer',
  name: 'Page Range & En-Dash Fixer',
  accepts: ['.bib', '.txt', '.md'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Normalize page ranges, convert hyphens to en-dashes, expand shorthand, and fix reversed ranges',
  icon: '<path d="M5 12h14"/><path d="M12 5v14"/><path d="M5 5l14 14"/><path d="M19 5l-14 14"/>',
  optionFields: [
    {
      type: 'checkbox',
      key: 'hyphenToEndash',
      label: 'Convert hyphens to en-dashes (–)',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'expandShorthand',
      label: 'Expand shorthand ranges (e.g., 112-8 → 112–118)',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'fixReversed',
      label: 'Warn on reversed ranges (start > end) but keep original order',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'handleMultiRanges',
      label: 'Process multiple ranges separated by commas',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'preserveArticleNumbers',
      label: 'Preserve article numbers / eLocators (e.g., e12345, 12345)',
      defaultValue: true
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'Paste BibTeX or page ranges (optional if file selected)',
      defaultValue: '',
      placeholder: 'pages = {112-118}\npages = {1-5, 8, 10-12}'
    }
  ],

  async run(files, options) {
    if (options.signal?.aborted) {
      throw new Error('Operation cancelled');
    }

    const hyphenToEndash = Boolean(options.values.hyphenToEndash);
    const expandShorthand = Boolean(options.values.expandShorthand);
    const fixReversed = Boolean(options.values.fixReversed);
    const handleMultiRanges = Boolean(options.values.handleMultiRanges);
    const preserveArticleNumbers = Boolean(options.values.preserveArticleNumbers);
    const textInput = String(options.values.textInput ?? '');

    const rawParts: string[] = [];
    for (const file of files) {
      if (options.signal?.aborted) throw new Error('Operation cancelled');
      rawParts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }
    if (files.length === 0 && textInput.trim().length > 0) {
      rawParts.push(textInput);
    }

    const combined = rawParts.join('\n\n');
    if (!combined.trim()) {
      throw new Error(t('err.noBibEntries'));
    }

    const file = parseBibTeXFile(combined);
    const entries = file.entries;
    if (entries.length === 0) {
      throw new Error(t('err.noBibEntries'));
    }

    const changes: Array<{ key: string; original: string; fixed: string; warnings: string[] }> = [];
    const warnings: string[] = [];
    let entriesWithPages = 0;
    let rangesFixed = 0;

    const normalizerOptions = {
      hyphenToEndash,
      expandShorthand,
      fixReversed,
      handleMultiRanges,
      preserveArticleNumbers,
    };

    const modifiedEntries = entries.map(entry => {
      if (options.signal?.aborted) throw new Error('Operation cancelled');
      
      let modifiedEntry = entry;
      const entryChanges: Array<{ field: string; original: string; fixed: string; warnings: string[] }> = [];

      // Process page-range fields
      for (const fieldName of PAGE_RANGE_FIELDS) {
        if (options.signal?.aborted) throw new Error('Operation cancelled');
        if (!modifiedEntry.fields.has(fieldName)) continue;

        entriesWithPages++;
        const originalValue = modifiedEntry.fields.get(fieldName)!;
        const { normalized, warnings: fieldWarnings, changed } = 
          normalizePageRangeWithOptions(originalValue, normalizerOptions);

        if (changed) {
          rangesFixed++;
          entryChanges.push({ field: fieldName, original: originalValue, fixed: normalized, warnings: fieldWarnings });
          modifiedEntry = { ...modifiedEntry, fields: new Map(modifiedEntry.fields) };
          modifiedEntry.fields.set(fieldName, normalized);
        }
        warnings.push(...fieldWarnings.map(w => `${entry.key}.${fieldName}: ${w}`));
      }

      // Only process explicit page-range fields (pages, page, pagerange).
      // Do NOT process other fields that happen to contain range-like patterns,
      // as they may be ISSNs, years, or other numeric identifiers.

      // Record changes for this entry
      for (const ec of entryChanges) {
        changes.push({
          key: entry.key,
          original: ec.original,
          fixed: ec.fixed,
          warnings: ec.warnings
        });
      }

      return modifiedEntry;
    });

    // Reconstruct the BibTeX output
    const header = [
      ...file.strings.map(def => `@string{${def.name} = ${def.expression}}`),
      ...file.verbatim
    ];
    const outputBib = [...header, ...modifiedEntries.map(formatBibEntry)].join('\n\n') + '\n';

    const previewLines: string[] = [
      t('prev.prfHeader'),
      t('prev.prfEntries', { count: entries.length }),
      t('prev.prfWithPages', { count: entriesWithPages }),
      t('prev.prfFixed', { count: rangesFixed }),
      t('prev.prfWarnings', { count: warnings.length }),
      ''
    ];

    if (changes.length > 0) {
      previewLines.push(t('prev.prfChangesHeader'));
      for (const c of changes.slice(0, 15)) {
        previewLines.push(`  ${c.key}:`);
        previewLines.push(`    Before: ${c.original}`);
        previewLines.push(`    After:  ${c.fixed}`);
      }
      if (changes.length > 15) previewLines.push(`  … and ${changes.length - 15} more changes`);
      previewLines.push('');
    }

    if (warnings.length > 0) {
      previewLines.push(t('prev.prfWarningsList'));
      for (const w of warnings.slice(0, 15)) {
        previewLines.push(`  • ${w}`);
      }
      if (warnings.length > 15) previewLines.push(`  … and ${warnings.length - 15} more`);
      previewLines.push('');
    }

    previewLines.push(t('prev.prfPreviewHeader'));
    previewLines.push(outputBib.length > 2000 ? `${outputBib.slice(0, 2000)}\n…` : outputBib);

    const preview = previewLines.join('\n');

    const reportLines = [
      'Page Range & En-Dash Fixer Report',
      '==================================',
      `Total entries: ${entries.length}`,
      `Entries with page fields: ${entriesWithPages}`,
      `Ranges fixed: ${rangesFixed}`,
      `Warnings: ${warnings.length}`,
      ''
    ];

    if (changes.length > 0) {
      reportLines.push('CHANGES');
      reportLines.push('-------');
      for (const c of changes) {
        reportLines.push(`${c.key}:`);
        reportLines.push(`  Before: ${c.original}`);
        reportLines.push(`  After:  ${c.fixed}`);
        if (c.warnings.length > 0) {
          for (const w of c.warnings) {
            reportLines.push(`  Warning: ${w}`);
          }
        }
        reportLines.push('');
      }
    }

    if (warnings.length > 0) {
      reportLines.push('ALL WARNINGS');
      reportLines.push('------------');
      for (const w of warnings) {
        reportLines.push(`  • ${w}`);
      }
      reportLines.push('');
    }

    const report = reportLines.join('\n');

    return {
      summary: t('sum.prfFixed', { entries: entries.length, fixed: rangesFixed, warnings: warnings.length }),
      previewText: preview,
      copyableItems: [report, outputBib],
      outputs: [
        {
          name: 'page-ranges-fixed.bib',
          blob: new Blob([outputBib], { type: 'application/x-bibtex;charset=utf-8' })
        },
        {
          name: 'page-range-report.txt',
          blob: new Blob([report], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};