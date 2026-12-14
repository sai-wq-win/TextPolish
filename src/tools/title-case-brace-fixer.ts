import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import {
  applySentenceCaseWithProtection,
  findProtectedSegments,
  formatBibEntry,
  parseBibTeXFile,
} from '../utils/bibtex-parser';
import type { Tool } from './types';

export const titleCaseBraceFixerTool: Tool = {
  id: 'title-case-brace-fixer',
  name: 'Title Case & Brace Fixer',
  accepts: ['.bib', '.txt', '.md'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Fix title casing and protect brace-wrapped terms in BibTeX titles',
  icon: '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/><path d="M8 10h8"/><path d="M8 14h8"/>',
  optionFields: [
    {
      type: 'checkbox',
      key: 'protectBraces',
      label: 'Preserve brace-wrapped terms (e.g., {NASA}, {XPS}, {SnO2})',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'protectLatexCommands',
      label: 'Preserve LaTeX commands (\\emph{}, \\textbf{}, \\url{}, etc.)',
      defaultValue: true
    },
    {
      type: 'select',
      key: 'caseMode',
      label: 'Title case mode',
      defaultValue: 'sentence',
      choices: [
        { value: 'sentence', label: 'Sentence case (first word capitalised, rest lower)' },
        { value: 'title', label: 'Title Case (major words capitalised)' },
        { value: 'lower', label: 'lowercase (all lower, protected terms preserved)' },
        { value: 'upper', label: 'UPPERCASE (all upper, protected terms preserved)' },
        { value: 'none', label: 'No case change (only validate brace balance)' }
      ]
    },
    {
      type: 'checkbox',
      key: 'fixUnbalancedBraces',
      label: 'Attempt to fix unbalanced braces in titles',
      defaultValue: false
    },
    {
      type: 'checkbox',
      key: 'reportChanges',
      label: 'Report all title case changes in detail',
      defaultValue: true
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'Paste BibTeX or titles (optional if file selected)',
      defaultValue: '',
      placeholder: 'title = {A Study of {NASA} Data}\ntitle = {Another Title}'
    }
  ],

  async run(files, options) {
    const protectBraces = Boolean(options.values.protectBraces);
    const protectLatexCommands = Boolean(options.values.protectLatexCommands);
    const caseMode = String(options.values.caseMode ?? 'sentence');
    const fixUnbalancedBraces = Boolean(options.values.fixUnbalancedBraces);
    const reportChanges = Boolean(options.values.reportChanges);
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

    const changes: Array<{ key: string; field: string; original: string; fixed: string }> = [];
    const braceWarnings: string[] = [];
    let titlesProcessed = 0;
    let titlesChanged = 0;

    const modifiedEntries = entries.map(entry => {
      let modifiedEntry = entry;
      const fieldsToCheck = ['title', 'booktitle', 'journal'];

      for (const fieldName of fieldsToCheck) {
        if (!modifiedEntry.fields.has(fieldName)) continue;

        const originalValue = modifiedEntry.fields.get(fieldName)!;
        let newValue = originalValue;

        // Check brace balance
        let braceDepth = 0;
        let hasUnbalanced = false;
        for (let i = 0; i < newValue.length; i++) {
          const ch = newValue[i];
          const escaped = i > 0 && newValue[i - 1] === '\\';
          if (!escaped) {
            if (ch === '{') braceDepth++;
            else if (ch === '}') {
              braceDepth--;
              if (braceDepth < 0) hasUnbalanced = true;
            }
          }
        }
        if (braceDepth !== 0) hasUnbalanced = true;

        if (hasUnbalanced && fixUnbalancedBraces) {
          // Simple fix: remove unmatched closing braces, add missing closing braces
          let fixed = '';
          braceDepth = 0;
          for (let i = 0; i < newValue.length; i++) {
            const ch = newValue[i];
            const escaped = i > 0 && newValue[i - 1] === '\\';
            if (!escaped && ch === '}' && braceDepth === 0) {
              // Skip unmatched closing brace
              continue;
            }
            fixed += ch;
            if (!escaped) {
              if (ch === '{') braceDepth++;
              else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
            }
          }
          fixed += '}'.repeat(braceDepth);
          if (fixed !== originalValue) {
            changes.push({ key: modifiedEntry.key, field: fieldName, original: originalValue, fixed });
            newValue = fixed;
          }
        } else if (hasUnbalanced) {
          braceWarnings.push(`${modifiedEntry.key}.${fieldName}: Unbalanced braces (${braceDepth > 0 ? 'missing ' + braceDepth + ' closing' : 'extra closing'})`);
        }

        // Apply case conversion if not 'none'
        if (caseMode !== 'none') {
          titlesProcessed++;
          let processed = newValue;

          if (caseMode === 'sentence') {
            processed = applySentenceCaseWithProtection(newValue);
          } else if (caseMode === 'title') {
            // Simple Title Case implementation
            const words = processed.split(/(\s+)/);
            const minorWords = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'yet', 'so', 'in', 'on', 'at', 'to', 'by', 'of', 'up', 'as', 'via', 'per', 'with', 'from']);
            let firstWord = true;
            processed = words.map((tok, idx) => {
              if (!/\p{L}/u.test(tok)) return tok;
              // Check if it's a protected segment
              if (protectBraces && tok.startsWith('{') && tok.endsWith('}')) return tok;
              if (protectLatexCommands && tok.startsWith('\\')) return tok;
              const lower = tok.toLocaleLowerCase();
              if (!firstWord && idx > 0 && minorWords.has(lower)) return lower;
              firstWord = false;
              return tok.charAt(0).toLocaleUpperCase() + tok.slice(1).toLocaleLowerCase();
            }).join('');
          } else if (caseMode === 'lower') {
            // Lowercase but preserve protected segments
            const segments = protectBraces ? findProtectedSegments(newValue) : [];
            const latexSegments = protectLatexCommands ? findLatexCommandSegments(newValue) : [];
            const allProtected = [...segments, ...latexSegments].sort((a, b) => a.start - b.start);
            const merged: typeof allProtected = [];
            for (const seg of allProtected) {
              if (merged.length === 0 || seg.start >= merged[merged.length - 1].end) {
                merged.push(seg);
              } else {
                merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, seg.end);
              }
            }

            let result = '';
            let lastEnd = 0;
            for (const seg of merged) {
              const before = newValue.slice(lastEnd, seg.start);
              result += before.toLocaleLowerCase();
              result += seg.text;
              lastEnd = seg.end;
            }
            result += newValue.slice(lastEnd).toLocaleLowerCase();
            processed = result;
          } else if (caseMode === 'upper') {
            const segments = protectBraces ? findProtectedSegments(newValue) : [];
            const latexSegments = protectLatexCommands ? findLatexCommandSegments(newValue) : [];
            const allProtected = [...segments, ...latexSegments].sort((a, b) => a.start - b.start);
            const merged: typeof allProtected = [];
            for (const seg of allProtected) {
              if (merged.length === 0 || seg.start >= merged[merged.length - 1].end) {
                merged.push(seg);
              } else {
                merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, seg.end);
              }
            }

            let result = '';
            let lastEnd = 0;
            for (const seg of merged) {
              const before = newValue.slice(lastEnd, seg.start);
              result += before.toLocaleUpperCase();
              result += seg.text;
              lastEnd = seg.end;
            }
            result += newValue.slice(lastEnd).toLocaleUpperCase();
            processed = result;
          }

          if (processed !== newValue) {
            titlesChanged++;
            changes.push({ key: modifiedEntry.key, field: fieldName, original: newValue, fixed: processed });
            newValue = processed;
          }
        }

        if (newValue !== originalValue) {
          modifiedEntry = { ...modifiedEntry, fields: new Map(modifiedEntry.fields) };
          modifiedEntry.fields.set(fieldName, newValue);
        }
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
      t('prev.tcbHeader'),
      t('prev.tcbProcessed', { count: titlesProcessed }),
      t('prev.tcbChanged', { count: titlesChanged }),
      t('prev.tcbWarnings', { count: braceWarnings.length }),
      ''
    ];

    if (reportChanges && changes.length > 0) {
      previewLines.push(t('prev.tcbChangesHeader'));
      for (const c of changes.slice(0, 15)) {
        previewLines.push(`  ${c.key}.${c.field}:`);
        previewLines.push(`    Before: ${c.original.slice(0, 80)}${c.original.length > 80 ? '…' : ''}`);
        previewLines.push(`    After:  ${c.fixed.slice(0, 80)}${c.fixed.length > 80 ? '…' : ''}`);
      }
      if (changes.length > 15) previewLines.push(`  … and ${changes.length - 15} more changes`);
      previewLines.push('');
    }

    if (braceWarnings.length > 0) {
      previewLines.push(t('prev.tcbBraceWarnings'));
      for (const w of braceWarnings.slice(0, 10)) {
        previewLines.push(`  • ${w}`);
      }
      if (braceWarnings.length > 10) previewLines.push(`  … and ${braceWarnings.length - 10} more`);
      previewLines.push('');
    }

    previewLines.push(t('prev.tcbPreviewHeader'));
    previewLines.push(outputBib.length > 2000 ? `${outputBib.slice(0, 2000)}\n…` : outputBib);

    const preview = previewLines.join('\n');

    const reportLines = [
      'Title Case & Brace Fixer Report',
      '================================',
      `Entries processed: ${entries.length}`,
      `Titles processed: ${titlesProcessed}`,
      `Titles changed: ${titlesChanged}`,
      `Brace warnings: ${braceWarnings.length}`,
      `Total changes: ${changes.length}`,
      ''
    ];

    if (changes.length > 0) {
      reportLines.push('CHANGES');
      reportLines.push('-------');
      for (const c of changes) {
        reportLines.push(`${c.key}.${c.field}:`);
        reportLines.push(`  Before: ${c.original}`);
        reportLines.push(`  After:  ${c.fixed}`);
        reportLines.push('');
      }
    }

    if (braceWarnings.length > 0) {
      reportLines.push('BRACE WARNINGS');
      reportLines.push('--------------');
      for (const w of braceWarnings) {
        reportLines.push(`  • ${w}`);
      }
      reportLines.push('');
    }

    const report = reportLines.join('\n');

    return {
      summary: t('sum.tcbFixed', { processed: titlesProcessed, changed: titlesChanged, warnings: braceWarnings.length }),
      previewText: preview,
      copyableItems: [report, outputBib],
      outputs: [
        {
          name: 'title-case-fixed.bib',
          blob: new Blob([outputBib], { type: 'application/x-bibtex;charset=utf-8' })
        },
        {
          name: 'title-case-report.txt',
          blob: new Blob([report], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};

function findLatexCommandSegments(title: string): Array<{ start: number; end: number; text: string }> {
  const segments: Array<{ start: number; end: number; text: string }> = [];
  const latexCommandRegex = /\\(?:emph|textbf|textit|textsc|textrm|texttt|textsf|url|href|doi|cite|ref|label|footnote|footnotemark|footnotetext|parencite|textcite|autocite|Cite|TextCite)\s*\{/g;

  let match;
  while ((match = latexCommandRegex.exec(title)) !== null) {
    const start = match.index;
    let depth = 0;
    let end = -1;
    for (let i = match.index + match[0].length - 1; i < title.length; i++) {
      const ch = title[i];
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }
    if (end > start) {
      segments.push({ start, end, text: title.slice(start, end) });
    }
  }
  return segments;
}