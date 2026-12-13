import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

// LaTeX reserved characters that need escaping
const LATEX_RESERVED = [
  { char: '\\', replacement: '\\textbackslash{}', name: 'Backslash' },
  { char: '~', replacement: '\\textasciitilde{}', name: 'Tilde' },
  { char: '^', replacement: '\\textasciicircum{}', name: 'Caret' },
  { char: '_', replacement: '\\_', name: 'Underscore' },
  { char: '&', replacement: '\\&', name: 'Ampersand' },
  { char: '%', replacement: '\\%', name: 'Percent' },
  { char: '$', replacement: '\\$', name: 'Dollar' },
  { char: '#', replacement: '\\#', name: 'Hash' },
  { char: '{', replacement: '\\{', name: 'Open brace' },
  { char: '}', replacement: '\\}', name: 'Close brace' },
  { char: '"', replacement: "''", name: 'Double quote' }
] as const;

// Supported already-escaped sequences to preserve (longer patterns first)
const ESCAPED_SEQUENCES = [
  { pattern: '\\textbackslash{}', original: '\\' },
  { pattern: '\\textasciitilde{}', original: '~' },
  { pattern: '\\textasciicircum{}', original: '^' },
  { pattern: '\\_', original: '_' },
  { pattern: '\\&', original: '&' },
  { pattern: '\\%', original: '%' },
  { pattern: '\\$', original: '$' },
  { pattern: '\\#', original: '#' },
  { pattern: '\\{', original: '{' },
  { pattern: '\\}', original: '}' },
  { pattern: "''", original: '"' }
] as const;

function escapeLatex(text: string, options: {
  preserveExisting: boolean;
  escapeUnicode: boolean;
}): string {
  let result = text;

  if (options.preserveExisting) {
    // Step 1: Find and mark all already-escaped sequences with unique placeholders
    const preserved: Array<{ placeholder: string; original: string }> = [];
    let placeholderCounter = 0;
    
    // Sort by pattern length descending to match longer patterns first
    const sortedSequences: Array<{ pattern: string; original: string }> = [...ESCAPED_SEQUENCES].sort((a, b) => b.pattern.length - a.pattern.length);
    
    for (const seq of sortedSequences) {
      const { pattern, original } = seq;
      const placeholder = `\u0001PRESERVED_${placeholderCounter++}\u0001`;
      const escapedPattern = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escapedPattern, 'g');
      
      result = result.replace(regex, () => {
        preserved.push({ placeholder, original });
        return placeholder;
      });
    }

    // Step 2: Escape all remaining unescaped reserved characters
    for (const { char, replacement } of LATEX_RESERVED) {
      const escapedChar = char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      result = result.replace(new RegExp(escapedChar, 'g'), replacement);
    }

    // Step 3: Restore preserved sequences
    for (const { placeholder, original } of preserved) {
      const escapedPlaceholder = placeholder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      result = result.replace(new RegExp(escapedPlaceholder, 'g'), original);
    }
  } else {
    // Simple escape all reserved characters
    for (const { char, replacement } of LATEX_RESERVED) {
      const escapedChar = char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      result = result.replace(new RegExp(escapedChar, 'g'), replacement);
    }
  }

  // Handle Unicode characters if requested
  if (options.escapeUnicode) {
    result = result.replace(/[^\x00-\x7F]/g, char => {
      const code = char.codePointAt(0);
      if (code !== undefined && code > 127 && code <= 0x10FFFF) {
        return `\\char"${code.toString(16).toUpperCase()}`;
      }
      return char;
    });
  }

  return result;
}

function unescapeLatex(text: string): string {
  let result = text;

  // Handle common LaTeX escape sequences that can be safely reversed
  // Order matters: longer patterns first
  const reverseMap: Array<{ pattern: string; replacement: string | ((match: string, hex: string) => string) }> = [
    { pattern: '\\textbackslash{}', replacement: '\\' },
    { pattern: '\\textasciitilde{}', replacement: '~' },
    { pattern: '\\textasciicircum{}', replacement: '^' },
    { pattern: '\\_', replacement: '_' },
    { pattern: '\\&', replacement: '&' },
    { pattern: '\\%', replacement: '%' },
    { pattern: '\\$', replacement: '$' },
    { pattern: '\\#', replacement: '#' },
    { pattern: '\\{', replacement: '{' },
    { pattern: '\\}', replacement: '}' },
    { pattern: "''", replacement: '"' },
    { pattern: '\\char"', replacement: (_match: string, hex: string) => {
      const code = parseInt(hex, 16);
      if (code >= 0 && code <= 0x10FFFF) {
        return String.fromCodePoint(code);
      }
      return _match; // Return original if invalid
    } }
  ];

  // Sort by pattern length descending to match longer patterns first
  const sortedReverseMap = [...reverseMap].sort((a, b) => b.pattern.length - a.pattern.length);

  for (const { pattern, replacement } of sortedReverseMap) {
    const escapedPattern = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escapedPattern, 'g');
    
    if (typeof replacement === 'function') {
      result = result.replace(regex, replacement as (substring: string, ...args: string[]) => string);
    } else {
      result = result.replace(regex, replacement);
    }
  }

  return result;
}

export const latexEscaperTool: Tool = {
  id: 'latex-escaper',
  name: 'LaTeX Escaper',
  accepts: ['.txt', '.md', '.tex'],
  needs: 0,
  allowEmptyFiles: true,
  desc: 'Escape or unescape text for LaTeX',
  icon: '<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M8 12h8"/><path d="M8 8h8"/><path d="M12 4v16"/>',
  optionFields: [
    {
      type: 'select',
      key: 'mode',
      label: 'Mode',
      defaultValue: 'escape',
      choices: [
        { value: 'escape', label: 'Escape (plain text → LaTeX-safe)' },
        { value: 'unescape', label: 'Unescape (LaTeX-safe → plain text, where safe)' }
      ]
    },
    {
      type: 'checkbox',
      key: 'preserveExisting',
      label: 'Preserve already-escaped sequences (avoid double-escaping)',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'escapeUnicode',
      label: 'Escape non-ASCII Unicode (\\char"XXXX)',
      defaultValue: false
    },
    {
      type: 'select',
      key: 'outputFormat',
      label: 'Output format',
      defaultValue: 'txt',
      choices: [
        { value: 'txt', label: 'Plain text (.txt)' },
        { value: 'tex', label: 'LaTeX source (.tex)' }
      ]
    }
  ],

  async run(files, options) {
    const mode = String(options.values.mode ?? 'escape');
    const preserveExisting = Boolean(options.values.preserveExisting);
    const escapeUnicode = Boolean(options.values.escapeUnicode);
    const outputFormat = String(options.values.outputFormat ?? 'txt');

    const inputParts: string[] = [];
    for (const file of files) {
      inputParts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }

    let combinedInput = inputParts.join('\n\n').trim();

    if (!combinedInput) {
      throw new Error(t('err.latexEscaperNoInput'));
    }

    let output: string;

    if (mode === 'escape') {
      output = escapeLatex(combinedInput, { preserveExisting, escapeUnicode });
    } else {
      output = unescapeLatex(combinedInput);
    }

    const previewLines = [
      t('prev.latexEscaperHeader'),
      t('prev.latexEscaperMode', { mode: mode === 'escape' ? t('opt.mode.escape') : t('opt.mode.unescape') }),
      t('prev.latexEscaperChars', { count: combinedInput.length }),
      '',
      output.length > 1000 ? output.slice(0, 1000) + '…' : output
    ];

    const mime = outputFormat === 'tex' ? 'application/x-tex;charset=utf-8' : 'text/plain;charset=utf-8';
    const ext = outputFormat === 'tex' ? 'tex' : 'txt';

    const summary = mode === 'escape'
      ? t('sum.latexEscaped', { chars: output.length })
      : t('sum.latexUnescaped', { chars: output.length });

    return {
      summary,
      previewText: previewLines.join('\n'),
      outputs: [
        {
          name: `latex-${mode === 'escape' ? 'escaped' : 'unescaped'}.${ext}`,
          blob: new Blob([output], { type: mime })
        }
      ]
    };
  }
};