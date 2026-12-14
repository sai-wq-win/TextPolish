import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import {
  formatBibEntry,
  normalizePageRange,
  parseBibTeXFile,
} from '../utils/bibtex-parser';
import type { Tool } from './types';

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
      label: 'Convert hyphens to en-dashes (--)',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'expandShorthand',
      label: 'Expand shorthand ranges (e.g., 112-8 → 112--118)',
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
    const hyphenToEndash = Boolean(options.values.hyphenToEndash);
    const expandShorthand = Boolean(options.values.expandShorthand);
    const handleMultiRanges = Boolean(options.values.handleMultiRanges);
    const preserveArticleNumbers = Boolean(options.values.preserveArticleNumbers);
    const textInput = String(options.values.textInput ?? '');

    const rawParts: string[] = [];
    for (const file of files) {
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

    const modifiedEntries = entries.map(entry => {
      let modifiedEntry = entry;

      if (!modifiedEntry.fields.has('pages')) return modifiedEntry;

      entriesWithPages++;
      const originalPages = modifiedEntry.fields.get('pages')!;
      let workingPages = originalPages;

      if (hyphenToEndash || expandShorthand || handleMultiRanges || preserveArticleNumbers) {
        const { normalized, warnings: pageWarnings } = normalizePageRange(originalPages);
        workingPages = normalized;
        for (const w of pageWarnings) {
          warnings.push(`${modifiedEntry.key}: ${w}`);
        }
      }

      if (workingPages !== originalPages) {
        rangesFixed++;
        changes.push({
          key: modifiedEntry.key,
          original: originalPages,
          fixed: workingPages,
          warnings: []
        });
        modifiedEntry = { ...modifiedEntry, fields: new Map(modifiedEntry.fields) };
        modifiedEntry.fields.set('pages', workingPages);
      }

      return modifiedEntry;
    });

    // Also check for page ranges in other fields (e.g., 'page' singular, 'pagerange')
    for (const entry of modifiedEntries) {
      for (const [fieldName, value] of entry.fields) {
        if (fieldName === 'pages') continue; // already processed
        if (/\d+\s*[–-]\s*\d+/.test(value)) {
          const { normalized, warnings: pageWarnings } = normalizePageRange(value);
          if (normalized !== value) {
            rangesFixed++;
            changes.push({
              key: entry.key,
              original: value,
              fixed: normalized,
              warnings: pageWarnings
            });
            entry.fields.set(fieldName, normalized);
            for (const w of pageWarnings) {
              warnings.push(`${entry.key}.${fieldName}: ${w}`);
            }
          }
        }
      }
    }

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