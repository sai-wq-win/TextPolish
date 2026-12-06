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

export function analyzeReadability(text: string): ReadabilityStats {
  const wordMatches = text.match(/[A-Za-z]+(?:['\u2019][A-Za-z]+)?/g) ?? [];
  const words = wordMatches.length;

  const sentenceChunks = text
    .trim()
    .split(/[.!?]+/)
    .map(s => s.trim())
    .filter(s => /[A-Za-z0-9]/.test(s));
  const sentences = words === 0 ? 0 : Math.max(1, sentenceChunks.length);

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
      texts.push(await readTextFromFile(file, options.onProgress));
    }

    const combined = texts.join('\n\n');
    const stats = analyzeReadability(combined);
    if (stats.words === 0) {
      throw new Error('No English words were found in the selected file(s).');
    }

    const report = [
      `TextPolish — Readability Report (English only)`,
      `Files analysed: ${files.map(f => f.name).join(', ')}`,
      `----------------------------------------`,
      `Flesch Reading Ease:    ${stats.fleschReadingEase} (higher = easier to read)`,
      `Flesch-Kincaid Grade:   ${stats.fleschKincaidGrade}`,
      `Average sentence len:   ${stats.avgSentenceLength} words`,
      `Passive-voice matches:  ${stats.passiveVoiceCount}`,
      `Total words:            ${stats.words.toLocaleString()}`,
      `Total sentences:        ${stats.sentences.toLocaleString()}`,
      ``,
      `Note: Designed for English text only. Passive-voice detection is an estimate.`
    ].join('\n');

    return {
      summary: `English only · Grade ${stats.fleschKincaidGrade} · Flesch Ease ${stats.fleschReadingEase} · ${stats.passiveVoiceCount} passive match${stats.passiveVoiceCount === 1 ? '' : 'es'}.`,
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
