import { formatLocaleNumber, t } from '../i18n';
import { countSentencesInString, countWordsInString, extOf, readTextFromFile } from '../utils/format';
import { FieldValidationError } from '../utils/pdf-utils';
import { analyzeWordsEnhanced } from './count-words-analyzer';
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
    },
    {
      type: 'checkbox',
      key: 'includeParagraphs',
      label: 'Count paragraphs',
      defaultValue: false
    },
    {
      type: 'number',
      key: 'topWordsLimit',
      label: 'Top repeated words (max)',
      defaultValue: '',
      placeholder: 'e.g. 10',
      min: 1
    },
    {
      type: 'checkbox',
      key: 'useSegmenter',
      label: 'Use Intl.Segmenter (multilingual-aware)',
      defaultValue: false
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
    const combinedText: string[] = [];

    for (const file of files) {
      const text = await readTextFromFile(file, options.onProgress, options.signal);
      combinedText.push(text);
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
          words: formatLocaleNumber(words),
          chars: formatLocaleNumber(chars),
          sentences: formatLocaleNumber(sentences)
        })
      );

      if (extOf(file.name) === '.md') {
        const sections = markdownSections(text);
        if (sections.length > 0) {
          mdBreakdownLines.push(`\n${t('prev.wcMdSections', { name: file.name })}`);
          for (const sec of sections) {
            mdBreakdownLines.push(
              t('prev.wcMdSectionLine', { heading: sec.heading, words: formatLocaleNumber(sec.words) })
            );
          }
        }
      }
    }

    // Optional enhancement (non-breaking: off by default, preserves existing output).
    const readingMinutes = totalWords === 0 ? 0 : Math.max(1, Math.ceil(totalWords / 225));
    const includeParagraphs = options.values.includeParagraphs === true;
    const topWordsLimit = String(options.values.topWordsLimit ?? '').trim() ? Number(String(options.values.topWordsLimit)) : 0;
    const useSegmenter = options.values.useSegmenter === true;
    const enhanced = (includeParagraphs || topWordsLimit > 0 || useSegmenter)
      ? analyzeWordsEnhanced(combinedText.join('\n\n'), { useSegmenter, includeParagraphs, topWordsLimit: topWordsLimit > 0 ? topWordsLimit : 10 })
      : null;

    let limitLine = '';
    let summaryLimit = '';
    if (limitNum > 0 && Number.isFinite(limitNum)) {
      const diff = totalWords - limitNum;
      if (diff > 0) {
        limitLine = t('prev.wcLimit', {
          status: t('prev.overByWords', { diff: formatLocaleNumber(diff), limit: formatLocaleNumber(limitNum) })
        });
        summaryLimit = t('sum.countWordsOver', { diff: formatLocaleNumber(diff) });
      } else if (diff < 0) {
        limitLine = t('prev.wcLimit', {
          status: t('prev.underByWords', {
            diff: formatLocaleNumber(Math.abs(diff)),
            limit: formatLocaleNumber(limitNum)
          })
        });
        summaryLimit = t('sum.countWordsUnder', { diff: formatLocaleNumber(Math.abs(diff)) });
      } else {
        limitLine = t('prev.wcLimit', {
          status: t('prev.exactWords', { limit: formatLocaleNumber(limitNum) })
        });
        summaryLimit = t('sum.countWordsExact');
      }
    }

    const report = [
      t('prev.wcTitle'),
      t('prev.filesAnalysed', { value: files.length }),
      `----------------------------------------`,
      t('prev.wcWords', { count: formatLocaleNumber(totalWords) }),
      t('prev.wcChars', {
        total: formatLocaleNumber(totalChars),
        noSpaces: formatLocaleNumber(totalCharsNoSpaces)
      }),
      t('prev.wcSentences', { count: formatLocaleNumber(totalSentences) }),
      t('prev.wcReading', { minutes: readingMinutes }),
      ...(limitLine ? [limitLine] : []),
      ``,
      t('prev.wcBreakdown'),
      ...perFileLines,
      ...mdBreakdownLines,
      ...(enhanced?.paragraphs ? [t('prev.wcParagraphs', { count: formatLocaleNumber(enhanced.paragraphs) })] : []),
      ...(enhanced?.topWords.length
        ? [t('prev.wcTopWordsHeader'), ...enhanced.topWords.map(w => t('prev.wcTopWordLine', { word: w.word, count: formatLocaleNumber(w.count) }))]
        : [])
    ].join('\n');

    return {
      summary: t('sum.countWords', {
        words: formatLocaleNumber(totalWords),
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
