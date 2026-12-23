import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import {
  formatBibEntry,
  parseBibTeXFile,
} from '../utils/bibtex-parser';
import type { Tool } from './types';
import { UserInputError, createAbortError } from '../utils/pdf-utils';

function isEscapedAt(input: string, index: number): boolean {
  let backslashes = 0;
  for (let p = index - 1; p >= 0 && input[p] === '\\'; p--) backslashes += 1;
  return backslashes % 2 === 1;
}

/**
 * Finds brace-protected segments, respecting escaped braces.
 * When protectBraces=false, returns empty array.
 */
function findBraceSegments(title: string, protectBraces: boolean): Array<{ start: number; end: number; text: string }> {
  if (!protectBraces) return [];
  
  const segments: Array<{ start: number; end: number; text: string }> = [];
  let depth = 0;
  let segmentStart = -1;

  for (let i = 0; i < title.length; i++) {
    const ch = title[i];
    const escaped = isEscapedAt(title, i);

    if (!escaped && ch === '{') {
      if (depth === 0) {
        segmentStart = i;
      }
      depth++;
    } else if (!escaped && ch === '}') {
      if (depth > 0) {
        depth--;
        if (depth === 0 && segmentStart >= 0) {
          segments.push({
            start: segmentStart,
            end: i + 1,
            text: title.slice(segmentStart, i + 1)
          });
          segmentStart = -1;
        }
      }
    }
  }
  return segments;
}

function findLatexCommandSegments(title: string): Array<{ start: number; end: number; text: string }> {
  const segments: Array<{ start: number; end: number; text: string }> = [];
  // Case-insensitive match for LaTeX commands
  const latexCommandRegex = /\\(?:emph|textbf|textit|textsc|textrm|texttt|textsf|url|href|doi|cite|ref|label|footnote|footnotemark|footnotetext|parencite|textcite|autocite|Cite|TextCite|EMPH|TEXTBF|TEXTIT|TEXTSC|TEXTRM|TEXTTT|TEXTSF|URL|HREF|DOI|CITE|REF|LABEL|FOOTNOTE|FOOTNOTEMARK|FOOTNOTETEXT|PARENCITE|TEXTCITE|AUTOCITE)\s*\{/gi;

  let match;
  while ((match = latexCommandRegex.exec(title)) !== null) {
    const start = match.index;
    let depth = 0;
    let end = -1;
    for (let i = match.index + match[0].length - 1; i < title.length; i++) {
      const ch = title[i];
      const escaped = isEscapedAt(title, i);
      if (!escaped) {
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
    }
    if (end > start) {
      segments.push({ start, end, text: title.slice(start, end) });
    }
  }
  return segments;
}

function mergeSegments(
  title: string,
  segments: Array<{ start: number; end: number; text: string }>
): Array<{ start: number; end: number; text: string }> {
  const sorted = [...segments].sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number; text: string }> = [];
  for (const seg of sorted) {
    if (merged.length === 0 || seg.start >= merged[merged.length - 1].end) {
      merged.push(seg);
    } else {
      const last = merged[merged.length - 1];
      last.end = Math.max(last.end, seg.end);
      last.text = title.slice(last.start, last.end);
    }
  }
  return merged;
}

/**
 * Applies sentence case to a title while respecting protection options.
 */
function applySentenceCaseWithOptions(
  title: string,
  protectBraces: boolean,
  protectLatexCommands: boolean
): string {
  const braceProtected = findBraceSegments(title, protectBraces);
  const latexProtected = protectLatexCommands ? findLatexCommandSegments(title) : [];
  const merged = mergeSegments(title, [...braceProtected, ...latexProtected]);

  if (merged.length === 0) {
    return title.charAt(0).toUpperCase() + title.slice(1).toLowerCase();
  }

  let result = '';
  let lastEnd = 0;

  for (const seg of merged) {
    const before = title.slice(lastEnd, seg.start);
    if (before) {
      if (lastEnd === 0) {
        result += before.charAt(0).toUpperCase() + before.slice(1).toLowerCase();
      } else {
        result += before.toLowerCase();
      }
    }
    result += seg.text;
    lastEnd = seg.end;
  }

  const after = title.slice(lastEnd);
  if (after) {
    result += after.toLowerCase();
  }

  return result;
}

/**
 * Applies title case to a title while respecting protection options.
 */
function applyTitleCaseWithOptions(
  title: string,
  protectBraces: boolean,
  protectLatexCommands: boolean
): string {
  const minorWords = new Set([
    'a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'yet', 'so',
    'in', 'on', 'at', 'to', 'by', 'of', 'up', 'as', 'via', 'per', 'with', 'from'
  ]);

  const braceProtected = findBraceSegments(title, protectBraces);
  const latexProtected = protectLatexCommands ? findLatexCommandSegments(title) : [];
  const merged = mergeSegments(title, [...braceProtected, ...latexProtected]);

  // Build segments array: protected and unprotected
  const segments: Array<{ text: string; protected: boolean }> = [];
  let lastEnd = 0;

  for (const seg of merged) {
    if (seg.start > lastEnd) {
      const before = title.slice(lastEnd, seg.start);
      // Split by whitespace but keep delimiters
      const parts = before.split(/(\s+)/);
      for (const part of parts) {
        if (part) segments.push({ text: part, protected: false });
      }
    }
    segments.push({ text: seg.text, protected: true });
    lastEnd = seg.end;
  }

  if (lastEnd < title.length) {
    const after = title.slice(lastEnd);
    const parts = after.split(/(\s+)/);
    for (const part of parts) {
      if (part) segments.push({ text: part, protected: false });
    }
  }

  let firstWord = true;
  const processed = segments.map(seg => {
    if (seg.protected) return seg.text;
    if (!/\p{L}/u.test(seg.text)) return seg.text;
    const lower = seg.text.toLocaleLowerCase();
    if (!firstWord && minorWords.has(lower)) return lower;
    firstWord = false;
    return seg.text.charAt(0).toLocaleUpperCase() + seg.text.slice(1).toLocaleLowerCase();
  }).join('');

  return processed;
}

/**
 * Applies lowercase/uppercase while respecting protection options.
 */
function applyCaseWithProtection(
  title: string,
  toUpper: boolean,
  protectBraces: boolean,
  protectLatexCommands: boolean
): string {
  const braceProtected = findBraceSegments(title, protectBraces);
  const latexProtected = protectLatexCommands ? findLatexCommandSegments(title) : [];
  const merged = mergeSegments(title, [...braceProtected, ...latexProtected]);

  let result = '';
  let lastEnd = 0;

  for (const seg of merged) {
    const before = title.slice(lastEnd, seg.start);
    if (before) {
      result += toUpper ? before.toLocaleUpperCase() : before.toLocaleLowerCase();
    }
    result += seg.text;
    lastEnd = seg.end;
  }

  const after = title.slice(lastEnd);
  if (after) {
    result += toUpper ? after.toLocaleUpperCase() : after.toLocaleLowerCase();
  }

  return result;
}

/**
 * Checks brace balance. If fix=true and unbalanced, returns fixed version.
 * Returns { hasUnbalanced: boolean; fixed?: string; braceDepth: number }.
 */
function checkAndFixBraces(
  value: string,
  fix: boolean
): { hasUnbalanced: boolean; fixed?: string; braceDepth: number } {
  let braceDepth = 0;
  let hasUnbalanced = false;

  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    const escaped = isEscapedAt(value, i);
    if (!escaped) {
      if (ch === '{') braceDepth++;
      else if (ch === '}') {
        braceDepth--;
        if (braceDepth < 0) hasUnbalanced = true;
      }
    }
  }
  if (braceDepth !== 0) hasUnbalanced = true;

  if (hasUnbalanced && fix) {
    let fixed = '';
    braceDepth = 0;
    for (let i = 0; i < value.length; i++) {
      const ch = value[i];
      const escaped = isEscapedAt(value, i);
      if (!escaped && ch === '}' && braceDepth === 0) {
        continue;
      }
      fixed += ch;
      if (!escaped) {
        if (ch === '{') braceDepth++;
        else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
      }
    }
    fixed += '}'.repeat(braceDepth);
    return { hasUnbalanced: true, fixed, braceDepth: 0 };
  }

  return { hasUnbalanced, braceDepth };
}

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
      type: 'checkbox',
      key: 'transformJournal',
      label: 'Also transform journal/booktitle fields (default: only title)',
      defaultValue: false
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
    if (options.signal?.aborted) {
      throw createAbortError();
    }

    const protectBraces = options.values.protectBraces !== false;
    const protectLatexCommands = options.values.protectLatexCommands !== false;
    const transformJournal = options.values.transformJournal === true;
    const caseMode = String(options.values.caseMode ?? 'sentence');
    const fixUnbalancedBraces = options.values.fixUnbalancedBraces === true;
    const reportChanges = options.values.reportChanges !== false;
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
    const entries = file.entries;
    if (entries.length === 0) {
      throw new UserInputError(t('err.noBibEntries'));
    }

    const changes: Array<{ key: string; field: string; original: string; fixed: string }> = [];
    const braceWarnings: string[] = [];
    let titlesProcessed = 0;
    let titlesChanged = 0;

    const modifiedEntries = entries.map(entry => {
      if (options.signal?.aborted) throw createAbortError();
      
      let modifiedEntry = entry;
      // Only transform title by default; journal/booktitle only if transformJournal is enabled
      const fieldsToCheck = ['title', ...(transformJournal ? ['booktitle', 'journal'] : [])];

      for (const fieldName of fieldsToCheck) {
        if (options.signal?.aborted) throw createAbortError();
        
        if (!modifiedEntry.fields.has(fieldName)) continue;

        const originalValue = modifiedEntry.fields.get(fieldName)!;
        let newValue = originalValue;

        // Check brace balance
        const { hasUnbalanced, fixed: braceFixed, braceDepth } = checkAndFixBraces(newValue, fixUnbalancedBraces);

        if (hasUnbalanced && fixUnbalancedBraces && braceFixed) {
          changes.push({ key: modifiedEntry.key, field: fieldName, original: originalValue, fixed: braceFixed });
          newValue = braceFixed;
        } else if (hasUnbalanced) {
          braceWarnings.push(`${modifiedEntry.key}.${fieldName}: Unbalanced braces (${braceDepth > 0 ? 'missing ' + braceDepth + ' closing' : 'extra closing'})`);
        }

        // Apply case conversion if not 'none'
        if (caseMode !== 'none') {
          titlesProcessed++;
          let processed = newValue;

          if (caseMode === 'sentence') {
            processed = applySentenceCaseWithOptions(newValue, protectBraces, protectLatexCommands);
          } else if (caseMode === 'title') {
            processed = applyTitleCaseWithOptions(newValue, protectBraces, protectLatexCommands);
          } else if (caseMode === 'lower') {
            processed = applyCaseWithProtection(newValue, false, protectBraces, protectLatexCommands);
          } else if (caseMode === 'upper') {
            processed = applyCaseWithProtection(newValue, true, protectBraces, protectLatexCommands);
          }

          if (processed !== newValue) {
            titlesChanged++;
            changes.push({ key: modifiedEntry.key, field: fieldName, original: newValue, fixed: processed });
            newValue = processed;
          }
        }

        if (newValue !== originalValue) {
          modifiedEntry = { 
            ...modifiedEntry, 
            fields: new Map(modifiedEntry.fields),
            expressions: modifiedEntry.expressions ? new Map(modifiedEntry.expressions) : undefined
          };
          modifiedEntry.fields.set(fieldName, newValue);
          if (modifiedEntry.expressions) {
            modifiedEntry.expressions.delete(fieldName);
          }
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