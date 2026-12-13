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

// Supported already-escaped sequences to preserve
const ESCAPED_PATTERNS = [
  { pattern: /\\textbackslash\{\}/g, original: '\\textbackslash{}', char: '\\' },
  { pattern: /\\textasciitilde\{\}/g, original: '\\textasciitilde{}', char: '~' },
  { pattern: /\\textasciicircum\{\}/g, original: '\\textasciicircum{}', char: '^' },
  { pattern: /\\_/g, original: '\\_', char: '_' },
  { pattern: /\\&/g, original: '\\&', char: '&' },
  { pattern: /\\%/g, original: '\\%', char: '%' },
  { pattern: /\\\$/g, original: '\\$', char: '$' },
  { pattern: /\\#/g, original: '\\#', char: '#' },
  { pattern: /\\{/g, original: '\\{', char: '{' },
  { pattern: /\\}/g, original: '\\}', char: '}' },
  { pattern: /''/g, original: "''", char: '"' }
] as const;

function escapeLatex(text: string, options: {
  preserveExisting: boolean;
  escapeUnicode: boolean;
}): string {
  let result = text;

  if (options.preserveExisting) {
    // Step 1: Find and mark all already-escaped sequences with unique placeholders
    const preserved: Array<{ placeholder: string; original: string }> = [];
    
    for (let i = 0; i < ESCAPED_PATTERNS.length; i++) {
      const { pattern, original } = ESCAPED_PATTERNS[i];
      // Use a unique placeholder that won't appear in normal text
      const placeholder = `\u0000ESCAPED_${i}_${Date.now()}_${Math.random().toString(36).slice(2)}\u0000`;
      
      result = result.replace(pattern, () => {
        preserved.push({ placeholder, original });
        return placeholder;
      });
    }

    // Step 2: Escape all remaining unescaped reserved characters
    for (const { char, replacement } of LATEX_RESERVED) {
      // We need to be careful: some characters like backslash are regex special
      const escapedChar = char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // Only replace characters that are NOT part of an already-escaped sequence
      // Since we've already replaced all escaped sequences with placeholders,
      // we can safely do a global replace
      result = result.replace(new RegExp(escapedChar, 'g'), replacement);
    }

    // Step 3: Restore preserved sequences
    for (const { placeholder, original } of preserved) {
      // The placeholder contains special regex chars, escape them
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
  const reverseMap: Array<[RegExp, string | ((match: string, hex: string) => string)]> = [
    [/\\textbackslash\{\}/g, '\\'],
    [/\\textasciitilde\{\}/g, '~'],
    [/\\textasciicircum\{\}/g, '^'],
    [/\\_/g, '_'],
    [/\\&/g, '&'],
    [/\\%/g, '%'],
    [/\\\$/g, '$'],
    [/\\#/g, '#'],
    [/\\{/g, '{'],
    [/\\}/g, '}'],
    [/''/g, '"'],
    [/\\char"([0-9A-F]+)/gi, (_match: string, hex: string) => {
      const code = parseInt(hex, 16);
      if (code >= 0 && code <= 0x10FFFF) {
        return String.fromCodePoint(code);
      }
      return _match; // Return original if invalid
    }]
  ];

  for (const [regex, replacement] of reverseMap) {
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