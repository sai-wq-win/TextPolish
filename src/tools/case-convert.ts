import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

export type CaseMode =
  | 'upper'
  | 'lower'
  | 'title'
  | 'sentence'
  | 'camel'
  | 'pascal'
  | 'snake'
  | 'kebab'
  | 'constant';

const MINOR_TITLE_WORDS = new Set([
  'a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'yet', 'so',
  'in', 'on', 'at', 'to', 'by', 'of', 'up', 'as', 'via', 'per'
]);

function isAllCapsAcronym(word: string): boolean {
  const letters = word.replace(/[^\p{L}]/gu, '');
  return letters.length >= 2 && letters === letters.toLocaleUpperCase() && letters !== letters.toLocaleLowerCase();
}

function capitalizeWord(word: string): string {
  const chars = Array.from(word);
  for (let i = 0; i < chars.length; i++) {
    if (/\p{L}/u.test(chars[i])) {
      chars[i] = chars[i].toLocaleUpperCase();
      return chars[0] + chars.slice(1).join('').toLocaleLowerCase();
    }
  }
  return word;
}

function toTitleCaseLine(line: string): string {
  const tokens = line.split(/(\s+)/);
  const wordIndices = tokens
    .map((tok, i) => (/\p{L}/u.test(tok) ? i : -1))
    .filter(i => i >= 0);
  const firstIdx = wordIndices[0] ?? -1;
  const lastIdx = wordIndices[wordIndices.length - 1] ?? -1;

  return tokens
    .map((tok, idx) => {
      if (!/\p{L}/u.test(tok)) return tok;
      if (isAllCapsAcronym(tok)) return tok;
      const lower = tok.toLocaleLowerCase();
      if (idx !== firstIdx && idx !== lastIdx && MINOR_TITLE_WORDS.has(lower)) {
        return lower;
      }
      return capitalizeWord(tok);
    })
    .join('');
}

function toSentenceCaseText(text: string): string {
  let atSentenceStart = true;
  return text.replace(/(\S+|\s+)/g, token => {
    if (/^\s+$/.test(token)) {
      if (token.includes('\n')) atSentenceStart = true;
      return token;
    }
    const result = isAllCapsAcronym(token)
      ? token
      : atSentenceStart
        ? capitalizeWord(token)
        : token.toLocaleLowerCase();
    atSentenceStart = /[.!?]["'”’)\]]*$/.test(token);
    return result;
  });
}

function splitIdentifierWords(line: string): string[] {
  const normalized = line
    .normalize('NFC')
    .replace(/([\p{Ll}\p{N}\p{M}])([\p{Lu}])/gu, '$1 $2')
    .replace(/([\p{Lu}\p{M}]+)([\p{Lu}][\p{M}]*[\p{Ll}])/gu, '$1 $2')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();
  return normalized ? normalized.split(/\s+/) : [];
}

export function convertTextCase(text: string, mode: CaseMode): string {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  switch (mode) {
    case 'upper':
      return normalized.toLocaleUpperCase();
    case 'lower':
      return normalized.toLocaleLowerCase();
    case 'title':
      return normalized.split('\n').map(toTitleCaseLine).join('\n');
    case 'sentence':
      return toSentenceCaseText(normalized);
    case 'camel':
      return normalized
        .split('\n')
        .map(line => {
          const words = splitIdentifierWords(line);
          return words
            .map((w, i) => (i === 0 ? w.toLocaleLowerCase() : capitalizeWord(w)))
            .join('');
        })
        .join('\n');
    case 'pascal':
      return normalized
        .split('\n')
        .map(line => splitIdentifierWords(line).map(capitalizeWord).join(''))
        .join('\n');
    case 'snake':
      return normalized
        .split('\n')
        .map(line => splitIdentifierWords(line).map(w => w.toLocaleLowerCase()).join('_'))
        .join('\n');
    case 'kebab':
      return normalized
        .split('\n')
        .map(line => splitIdentifierWords(line).map(w => w.toLocaleLowerCase()).join('-'))
        .join('\n');
    case 'constant':
      return normalized
        .split('\n')
        .map(line => splitIdentifierWords(line).map(w => w.toLocaleUpperCase()).join('_'))
        .join('\n');
  }
}

export const caseConvertTool: Tool = {
  id: 'case-convert',
  name: 'Change Case',
  accepts: ['.txt', '.md', '.docx'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Convert text between Title, Sentence, UPPER, lower, camel, Pascal, snake, and kebab case',
  icon: '<path d="M4 18L9 6l5 12M6 14h6M16 12h4M18 10v8"/>',
  optionFields: [
    {
      type: 'select',
      key: 'mode',
      label: 'Case style',
      defaultValue: 'title',
      choices: [
        { value: 'upper', label: 'UPPERCASE' },
        { value: 'lower', label: 'lowercase' },
        { value: 'title', label: 'Title Case' },
        { value: 'sentence', label: 'Sentence case' },
        { value: 'camel', label: 'camelCase' },
        { value: 'pascal', label: 'PascalCase' },
        { value: 'snake', label: 'snake_case' },
        { value: 'kebab', label: 'kebab-case' },
        { value: 'constant', label: 'CONSTANT_CASE' }
      ]
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'Text to convert (optional if a file is selected)',
      defaultValue: '',
      placeholder: 'Paste text here to convert casing locally...'
    }
  ],

  async run(files, options) {
    const rawMode = String(options.values.mode ?? 'title') as CaseMode;
    const textInput = String(options.values.textInput ?? '');
    const parts: string[] = [];

    for (const file of files) {
      parts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }
    if (files.length === 0 && textInput.trim().length > 0) {
      parts.push(textInput);
    }

    const input = parts.join('\n\n');
    if (!input.trim()) {
      throw new Error(t('err.caseConvertNoInput'));
    }

    const output = convertTextCase(input, rawMode);
    const previewLines = [
      t('prev.caseConvertHeader'),
      t('prev.caseConvertNote'),
      '',
      output.length > 2000 ? `${output.slice(0, 2000)}…` : output
    ];

    return {
      summary: t('sum.caseConverted', { mode: rawMode }),
      previewText: previewLines.join('\n'),
      copyableItems: [output],
      outputs: [
        {
          name: `case-${rawMode}.txt`,
          blob: new Blob([output], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
