import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

// Single-pass reserved character escape map
const LATEX_CHAR_MAP: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
  '_': '\\_',
  '&': '\\&',
  '%': '\\%',
  '$': '\\$',
  '#': '\\#',
  '{': '\\{',
  '}': '\\}',
  '"': "''"
};

// Known already-escaped sequences (longest first for single-pass matching)
const PRESERVED_SEQUENCES = [
  '\\textbackslash{}',
  '\\textasciitilde{}',
  '\\textasciicircum{}',
  '\\_',
  '\\&',
  '\\%',
  '\\$',
  '\\#',
  '\\{',
  '\\}',
  "''"
] as const;

const UNESCAPE_MAP: Record<string, string> = {
  '\\textbackslash{}': '\\',
  '\\textasciitilde{}': '~',
  '\\textasciicircum{}': '^',
  '\\_': '_',
  '\\&': '&',
  '\\%': '%',
  '\\$': '$',
  '\\#': '#',
  '\\{': '{',
  '\\}': '}',
  "''": '"'
};

function escapeLatex(text: string, options: {
  preserveExisting: boolean;
  escapeUnicode: boolean;
}): string {
  let out = '';
  let i = 0;

  while (i < text.length) {
    if (options.preserveExisting) {
      let matchedSeq: string | null = null;
      for (const seq of PRESERVED_SEQUENCES) {
        if (text.startsWith(seq, i)) {
          matchedSeq = seq;
          break;
        }
      }
      if (!matchedSeq && text.startsWith('\\char"', i)) {
        const charMatch = /^\\char"([0-9A-Fa-f]{1,6})/.exec(text.slice(i));
        if (charMatch) {
          matchedSeq = charMatch[0];
        }
      }
      if (matchedSeq) {
        out += matchedSeq;
        i += matchedSeq.length;
        continue;
      }
    }

    const code = text.codePointAt(i);
    if (code === undefined) break;
    const step = code > 0xffff ? 2 : 1;
    const ch = text.slice(i, i + step);

    if (ch in LATEX_CHAR_MAP) {
      out += LATEX_CHAR_MAP[ch];
    } else if (options.escapeUnicode && code > 127 && code <= 0x10ffff) {
      out += `\\char"${code.toString(16).toUpperCase().padStart(4, '0')}`;
    } else {
      out += ch;
    }
    i += step;
  }

  return out;
}

function unescapeLatex(text: string): string {
  // Single-pass token replacement avoids re-unescaping emitted characters
  const pattern = /\\textbackslash\{\}|\\textasciitilde\{\}|\\textasciicircum\{\}|\\_|\\&|\\%|\\\$|\\#|\\\{|\\\}|''|\\char"([0-9A-Fa-f]{1,6})/g;
  return text.replace(pattern, (match, hex?: string) => {
    if (hex !== undefined) {
      const code = parseInt(hex, 16);
      if (Number.isFinite(code) && code >= 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)) {
        return String.fromCodePoint(code);
      }
      return match;
    }
    return UNESCAPE_MAP[match] ?? match;
  });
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