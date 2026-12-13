import { formatLocaleNumber, t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

export interface ReadabilityStats {
  words: number;
  sentences: number;
  syllables: number;
  avgSentenceLength: number;
  fleschReadingEase: number;
  fleschKincaidGrade: number;
  passiveVoiceCount: number;
}

export function countSyllablesEnglish(word: string): number {
  const cleaned = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!cleaned) return 0;
  if (cleaned.length <= 3) return 1;

  const trimmed = cleaned.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const groups = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

const PASSIVE_REGEX =
  /\b(?:am|is|are|was|were|be|been|being)\s+(?:[a-z]+ly\s+)?(?:[a-z]+ed|built|chosen|done|drawn|driven|eaten|found|given|known|made|paid|put|read|run|said|seen|sent|set|shown|spoken|taken|taught|told|written)\b/gi;

const NON_TERMINAL_ABBREVS =
  /\b(?:Dr|Mr|Mrs|Ms|Mx|Prof|Sr|Jr|Rev|Hon|Pres|Gov|Gen|Col|Lt|Capt|Sgt|St|Fig|Eq|Sec|Vol|No|Ch|App|Art|Ref|vs|ca|approx|et al|e\.g|i\.e|p|pp|ed|eds|Jan|Feb|Mar|Apr|Aug|Sep|Sept|Oct|Nov|Dec)\.(?=\s+[A-Za-z0-9(\["'“‘])/gi;

const CLAUSE_ABBREVS =
  /\b(?:etc|U\.S|U\.K|U\.S\.A|Ph\.D|M\.D|B\.A|M\.A|B\.S|M\.S|a\.m|p\.m)\.(?=\s+[a-z0-9,;:)\]"'”’])/g;

export function countEnglishSentences(text: string): number {
  // Mask non-boundary abbreviation dots first, then internal dots (decimals like 3.14, domains, filenames)
  const masked = text
    .trim()
    .replace(NON_TERMINAL_ABBREVS, m => m.slice(0, -1) + '\u0000')
    .replace(CLAUSE_ABBREVS, m => m.slice(0, -1) + '\u0000')
    .replace(/([A-Za-z0-9])\.(?=[A-Za-z0-9])/g, '$1\u0000')
    .replace(/\.\.\.(?=\s+[a-z])/g, '\u0000');

  const sentenceChunks = masked
    .split(/[.!?]+/)
    .map(s => s.trim())
    .filter(s => /[A-Za-z0-9]/.test(s));

  return sentenceChunks.length;
}

export function analyzeReadability(text: string): ReadabilityStats {
  const wordMatches = text.match(/[A-Za-z]+(?:['\u2019][A-Za-z]+)?/g) ?? [];
  const words = wordMatches.length;

  const sentences = words === 0 ? 0 : Math.max(1, countEnglishSentences(text));

  let syllables = 0;
  for (const w of wordMatches) {
    syllables += countSyllablesEnglish(w);
  }

  const avgSentenceLength = sentences > 0 ? words / sentences : 0;
  const syllablesPerWord = words > 0 ? syllables / words : 0;

  const fleschReadingEase =
    words > 0 ? 206.835 - 1.015 * avgSentenceLength - 84.6 * syllablesPerWord : 0;
  const fleschKincaidGrade =
    words > 0 ? 0.39 * avgSentenceLength + 11.8 * syllablesPerWord - 15.59 : 0;

  const passiveMatches = text.match(PASSIVE_REGEX) ?? [];

  return {
    words,
    sentences,
    syllables,
    avgSentenceLength: Number(avgSentenceLength.toFixed(1)),
    fleschReadingEase: Number(fleschReadingEase.toFixed(1)),
    fleschKincaidGrade: Number(Math.max(0, fleschKincaidGrade).toFixed(1)),
    passiveVoiceCount: passiveMatches.length
  };
}

export const readabilityTool: Tool = {
  id: 'readability',
  name: 'Readability (English)',
  accepts: ['.txt', '.md', '.docx'],
  needs: 1,
  desc: 'Flesch ease, grade level & passive voice',
  icon: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',

  async run(files, options) {
    const texts: string[] = [];
    for (const file of files) {
      texts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }

    const combined = texts.join('\n\n');
    const stats = analyzeReadability(combined);
    if (stats.words === 0) {
      throw new Error(t('err.noEnglishWords'));
    }

    const report = [
      t('prev.rbTitle'),
      t('prev.filesAnalysed', { value: files.map(f => f.name).join(', ') }),
      `----------------------------------------`,
      t('prev.rbEase', { score: stats.fleschReadingEase }),
      t('prev.rbGrade', { grade: stats.fleschKincaidGrade }),
      t('prev.rbAvgSentence', { avg: stats.avgSentenceLength }),
      t('prev.rbPassive', { count: stats.passiveVoiceCount }),
      t('prev.rbTotalWords', { count: formatLocaleNumber(stats.words) }),
      t('prev.rbTotalSentences', { count: formatLocaleNumber(stats.sentences) }),
      ``,
      t('prev.rbNote')
    ].join('\n');

    return {
      summary: t('sum.readability', {
        grade: stats.fleschKincaidGrade,
        ease: stats.fleschReadingEase,
        passive: stats.passiveVoiceCount
      }),
      previewText: report,
      outputs: [
        {
          name: 'readability-report.txt',
          blob: new Blob([report], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
