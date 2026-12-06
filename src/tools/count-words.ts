import { t } from '../i18n';
import { countSentencesInString, countWordsInString, extOf, readTextFromFile } from '../utils/format';
import { FieldValidationError } from '../utils/pdf-utils';
import type { Tool } from './types';

function markdownSections(text: string): Array<{ heading: string; words: number }> {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const sections: Array<{ heading: string; words: number }> = [];
  let currentHeading = '(Intro / before first heading)';
  let buffer: string[] = [];

  const flush = () => {
    const words = countWordsInString(buffer.join(' '));
    if (words > 0 || currentHeading !== '(Intro / before first heading)') {
      sections.push({ heading: currentHeading, words });
    }
    buffer = [];
  };

  for (const line of lines) {
    const match = line.match(/^(#{1,6})\s+(.+)$/);
    if (match) {
      flush();
      currentHeading = `${match[1]} ${match[2].trim()}`;
    } else {
      buffer.push(line);
    }
  }
  flush();
  return sections;
}

export const countWordsTool: Tool = {
  id: 'count-words',
  name: 'Count words',
  accepts: ['.txt', '.md', '.docx'],
  needs: 1,
  desc: 'Word stats, MD sections & limit check',
  icon: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/>',
  optionFields: [
    {
      type: 'number',
      key: 'wordLimit',
      label: 'Word limit check (optional)',
      defaultValue: '',
      placeholder: 'e.g. 1500',
      min: 1
    }
  ],

  async run(files, options) {
    const rawLimit = String(options.values.wordLimit ?? '').trim();
    const limitNum = rawLimit ? Number(rawLimit) : 0;
    if (rawLimit && (!Number.isFinite(limitNum) || limitNum <= 0 || !Number.isInteger(limitNum))) {
      throw new FieldValidationError('wordLimit', t('val.positiveInt'));
    }

    let totalWords = 0;
    let totalChars = 0;
    let totalCharsNoSpaces = 0;
    let totalSentences = 0;
    const perFileLines: string[] = [];
    const mdBreakdownLines: string[] = [];

    for (const file of files) {
      const text = await readTextFromFile(file, options.onProgress);
      const words = countWordsInString(text);
      const chars = text.length;
      const charsNoSpaces = text.replace(/\s/g, '').length;
      const sentences = countSentencesInString(text);

      totalWords += words;
      totalChars += chars;
      totalCharsNoSpaces += charsNoSpaces;
      totalSentences += sentences;

      perFileLines.push(
        `- ${file.name}: ${words.toLocaleString()} words, ${chars.toLocaleString()} chars, ${sentences.toLocaleString()} sentences`
      );

      if (extOf(file.name) === '.md') {
        const sections = markdownSections(text);
        if (sections.length > 0) {
          mdBreakdownLines.push(`\nMarkdown sections (${file.name}):`);
          for (const sec of sections) {
            mdBreakdownLines.push(`  • ${sec.heading}: ${sec.words.toLocaleString()} words`);
          }
        }
      }
    }

    const readingMinutes = totalWords === 0 ? 0 : Math.max(1, Math.ceil(totalWords / 225));

    let limitLine = '';
    let summaryLimit = '';
    if (limitNum > 0 && Number.isFinite(limitNum)) {
      const diff = totalWords - limitNum;
      if (diff > 0) {
        limitLine = `Limit check:       OVER by ${diff.toLocaleString()} words (limit: ${limitNum.toLocaleString()})`;
        summaryLimit = t('sum.countWordsOver', { diff: diff.toLocaleString() });
      } else if (diff < 0) {
        limitLine = `Limit check:       UNDER by ${Math.abs(diff).toLocaleString()} words (limit: ${limitNum.toLocaleString()})`;
        summaryLimit = t('sum.countWordsUnder', { diff: Math.abs(diff).toLocaleString() });
      } else {
        limitLine = `Limit check:       EXACT match (${limitNum.toLocaleString()} words)`;
        summaryLimit = t('sum.countWordsExact');
      }
    }

    const report = [
      `TextPolish — Word Count Report`,
      `Files analysed: ${files.length}`,
      `----------------------------------------`,
      `Words:             ${totalWords.toLocaleString()}`,
      `Characters:        ${totalChars.toLocaleString()} (${totalCharsNoSpaces.toLocaleString()} without spaces)`,
      `Sentences:         ${totalSentences.toLocaleString()}`,
      `Reading time:      ~${readingMinutes} min (at 225 wpm)`,
      ...(limitLine ? [limitLine] : []),
      ``,
      `Per-file breakdown:`,
      ...perFileLines,
      ...mdBreakdownLines
    ].join('\n');

    return {
      summary: t('sum.countWords', {
        words: totalWords.toLocaleString(),
        files: files.length,
        minutes: readingMinutes
      }) + (summaryLimit ? ` (${summaryLimit})` : ''),
      previewText: report,
      outputs: [
        {
          name: 'word-count-report.txt',
          blob: new Blob([report], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
