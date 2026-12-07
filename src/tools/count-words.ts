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
        t('prev.wcFileLine', {
          name: file.name,
          words: words.toLocaleString(),
          chars: chars.toLocaleString(),
          sentences: sentences.toLocaleString()
        })
      );

      if (extOf(file.name) === '.md') {
        const sections = markdownSections(text);
        if (sections.length > 0) {
          mdBreakdownLines.push(`\n${t('prev.wcMdSections', { name: file.name })}`);
          for (const sec of sections) {
            mdBreakdownLines.push(
              t('prev.wcMdSectionLine', { heading: sec.heading, words: sec.words.toLocaleString() })
            );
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
        limitLine = t('prev.wcLimit', {
          status: t('prev.overByWords', { diff: diff.toLocaleString(), limit: limitNum.toLocaleString() })
        });
        summaryLimit = t('sum.countWordsOver', { diff: diff.toLocaleString() });
      } else if (diff < 0) {
        limitLine = t('prev.wcLimit', {
          status: t('prev.underByWords', {
            diff: Math.abs(diff).toLocaleString(),
            limit: limitNum.toLocaleString()
          })
        });
        summaryLimit = t('sum.countWordsUnder', { diff: Math.abs(diff).toLocaleString() });
      } else {
        limitLine = t('prev.wcLimit', {
          status: t('prev.exactWords', { limit: limitNum.toLocaleString() })
        });
        summaryLimit = t('sum.countWordsExact');
      }
    }

    const report = [
      t('prev.wcTitle'),
      t('prev.filesAnalysed', { value: files.length }),
      `----------------------------------------`,
      t('prev.wcWords', { count: totalWords.toLocaleString() }),
      t('prev.wcChars', {
        total: totalChars.toLocaleString(),
        noSpaces: totalCharsNoSpaces.toLocaleString()
      }),
      t('prev.wcSentences', { count: totalSentences.toLocaleString() }),
      t('prev.wcReading', { minutes: readingMinutes }),
      ...(limitLine ? [limitLine] : []),
      ``,
      t('prev.wcBreakdown'),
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
