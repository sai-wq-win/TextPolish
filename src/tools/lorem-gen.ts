import { t } from '../i18n';
import { FieldValidationError } from '../utils/pdf-utils';
import { randomCryptoInt } from './pass-forge';
import type { Tool } from './types';

export type LoremUnit = 'paragraphs' | 'sentences' | 'words';

export const LOREM_LIMITS: Record<LoremUnit, { min: number; max: number }> = {
  paragraphs: { min: 1, max: 50 },
  sentences: { min: 1, max: 200 },
  words: { min: 1, max: 2000 }
};

const CLASSIC_START = [
  'lorem', 'ipsum', 'dolor', 'sit', 'amet', 'consectetur', 'adipiscing', 'elit'
];

const WORD_BANK = [
  'lorem', 'ipsum', 'dolor', 'sit', 'amet', 'consectetur', 'adipiscing', 'elit',
  'sed', 'do', 'eiusmod', 'tempor', 'incididunt', 'ut', 'labore', 'et', 'dolore',
  'magna', 'aliqua', 'enim', 'ad', 'minim', 'veniam', 'quis', 'nostrud',
  'exercitation', 'ullamco', 'laboris', 'nisi', 'aliquip', 'ex', 'ea', 'commodo',
  'consequat', 'duis', 'aute', 'irure', 'in', 'reprehenderit', 'voluptate',
  'velit', 'esse', 'cillum', 'fugiat', 'nulla', 'pariatur', 'excepteur', 'sint',
  'occaecat', 'cupidatat', 'non', 'proident', 'sunt', 'culpa', 'qui', 'officia',
  'deserunt', 'mollit', 'anim', 'id', 'est', 'laborum', 'integer', 'nec', 'odio',
  'praesent', 'libero', 'cursus', 'ante', 'dapibus', 'diam', 'nisi', 'nulla',
  'quis', 'sem', 'nibh', 'elementum', 'imperdiet', 'duis', 'sagittis', 'mauris'
];

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function buildSentence(wordCount: number, prefixWords?: string[]): string {
  const words: string[] = [];
  if (prefixWords) {
    for (let i = 0; i < prefixWords.length && words.length < wordCount; i++) {
      words.push(prefixWords[i]);
    }
  }
  while (words.length < wordCount) {
    words.push(WORD_BANK[randomCryptoInt(WORD_BANK.length)]);
  }
  words[0] = capitalize(words[0]);
  return `${words.join(' ')}.`;
}

export function generateLoremText(opts: {
  unit: LoremUnit;
  count: number;
  startWithClassic: boolean;
}): string {
  const bounds = LOREM_LIMITS[opts.unit];
  if (!bounds) {
    throw new Error(t('err.loremInvalidUnit'));
  }
  if (!Number.isInteger(opts.count) || opts.count < bounds.min || opts.count > bounds.max) {
    throw new FieldValidationError(
      'count',
      t('err.loremCountRange', { min: bounds.min, max: bounds.max })
    );
  }

  if (opts.unit === 'words') {
    const words: string[] = [];
    if (opts.startWithClassic) {
      for (let i = 0; i < CLASSIC_START.length && words.length < opts.count; i++) {
        words.push(CLASSIC_START[i]);
      }
    }
    while (words.length < opts.count) {
      words.push(WORD_BANK[randomCryptoInt(WORD_BANK.length)]);
    }
    words[0] = capitalize(words[0]);
    return `${words.join(' ')}.`;
  }

  if (opts.unit === 'sentences') {
    const sentences: string[] = [];
    for (let i = 0; i < opts.count; i++) {
      const len = 8 + randomCryptoInt(9); // 8–16 words
      const prefix = i === 0 && opts.startWithClassic ? CLASSIC_START : undefined;
      sentences.push(buildSentence(len, prefix));
    }
    return sentences.join(' ');
  }

  // paragraphs
  const paragraphs: string[] = [];
  for (let p = 0; p < opts.count; p++) {
    const sentenceCount = 3 + randomCryptoInt(3); // 3–5 sentences per paragraph
    const sentences: string[] = [];
    for (let s = 0; s < sentenceCount; s++) {
      const len = 8 + randomCryptoInt(9);
      const prefix = p === 0 && s === 0 && opts.startWithClassic ? CLASSIC_START : undefined;
      sentences.push(buildSentence(len, prefix));
    }
    paragraphs.push(sentences.join(' '));
  }
  return paragraphs.join('\n\n');
}

export const loremGenTool: Tool = {
  id: 'lorem-gen',
  name: 'Placeholder Text',
  accepts: [],
  needs: 0,
  allowEmptyFiles: true,
  allowRegenerate: true,
  allowClear: true,
  desc: 'Generate placeholder paragraphs, sentences, or words offline',
  icon: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  optionFields: [
    {
      type: 'select',
      key: 'unit',
      label: 'Unit',
      defaultValue: 'paragraphs',
      choices: [
        { value: 'paragraphs', label: 'Paragraphs (1–50)' },
        { value: 'sentences', label: 'Sentences (1–200)' },
        { value: 'words', label: 'Words (1–2000)' }
      ]
    },
    {
      type: 'number',
      key: 'count',
      label: 'Quantity',
      defaultValue: '3',
      min: 1
    },
    {
      type: 'checkbox',
      key: 'startWithClassic',
      label: 'Start with classic "Lorem ipsum..." phrase',
      defaultValue: true
    }
  ],

  async run(_files, options) {
    const rawUnit = String(options.values.unit ?? 'paragraphs');
    const unit = (rawUnit in LOREM_LIMITS ? rawUnit : 'paragraphs') as LoremUnit;
    const count = Number(String(options.values.count ?? '3').trim());
    const startWithClassic = Boolean(options.values.startWithClassic);

    const text = generateLoremText({ unit, count, startWithClassic });

    return {
      summary: t('sum.loremGenerated', { count, unit }),
      previewText: text,
      copyableItems: [text],
      outputs: [
        {
          name: 'lorem-ipsum.txt',
          blob: new Blob([text], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
