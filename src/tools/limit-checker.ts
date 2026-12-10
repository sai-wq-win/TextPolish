import { formatLocaleNumber, t } from '../i18n';
import { countWordsInString, extOf, readTextFromFile } from '../utils/format';
import { FieldValidationError, loadPdfSafely } from '../utils/pdf-utils';
import type { Tool } from './types';

export const limitCheckerTool: Tool = {
  id: 'limit-checker',
  name: 'Word & page limit checker',
  accepts: ['.txt', '.md', '.docx', '.pdf'],
  needs: 1,
  desc: 'Check over/under word or page limits',
  icon: '<path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z"/><path d="m9 12 2 2 4-4"/>',
  optionFields: [
    {
      type: 'select',
      key: 'limitType',
      label: 'Limit type',
      defaultValue: 'words',
      choices: [
        { value: 'words', label: 'Word limit (TXT, MD, DOCX)' },
        { value: 'pages', label: 'Page limit (PDF)' }
      ]
    },
    {
      type: 'number',
      key: 'limitValue',
      label: 'Maximum allowed',
      defaultValue: '1500',
      placeholder: 'e.g. 1500',
      min: 1
    }
  ],

  async run(files, options) {
    const limitType = options.values.limitType === 'pages' ? 'pages' : 'words';
    const rawLimit = String(options.values.limitValue ?? '').trim();
    const limit = Number(rawLimit);

    if (!rawLimit || !Number.isFinite(limit) || limit <= 0 || !Number.isInteger(limit)) {
      throw new FieldValidationError('limitValue', t('val.positiveInt'));
    }

    let totalMeasured = 0;
    let matchedCount = 0;
    const rows: string[] = [];

    for (const file of files) {
      const ext = extOf(file.name);
      if (limitType === 'pages') {
        if (ext !== '.pdf') {
          rows.push(t('prev.lcSkipNonPdf', { name: file.name }));
          continue;
        }
        const doc = await loadPdfSafely(file, options.onProgress, { signal: options.signal });
        const pages = doc.getPageCount();
        totalMeasured += pages;
        matchedCount++;
        const diff = pages - limit;
        const status =
          diff > 0
            ? t('prev.lcOverBy', { diff })
            : diff < 0
              ? t('prev.lcUnderBy', { diff: Math.abs(diff) })
              : t('prev.lcExact');
        rows.push(t('prev.lcPageRow', { name: file.name, pages, status }));
      } else {
        if (ext === '.pdf') {
          rows.push(t('prev.lcSkipPdf', { name: file.name }));
          continue;
        }
        const text = await readTextFromFile(file, options.onProgress, options.signal);
        const words = countWordsInString(text);
        totalMeasured += words;
        matchedCount++;
        const diff = words - limit;
        const status =
          diff > 0
            ? t('prev.lcOverBy', { diff: formatLocaleNumber(diff) })
            : diff < 0
              ? t('prev.lcUnderBy', { diff: formatLocaleNumber(Math.abs(diff)) })
              : t('prev.lcExact');
        rows.push(t('prev.lcWordRow', { name: file.name, words: formatLocaleNumber(words), status }));
      }
    }

    const modeLabel = t(limitType === 'pages' ? 'prev.lcModePages' : 'prev.lcModeWords');
    const totalDiff = totalMeasured - limit;
    const overall =
      matchedCount === 0
        ? t('prev.lcOverallNone', { mode: modeLabel })
        : totalDiff > 0
          ? t('prev.lcOverallOver', {
              diff: formatLocaleNumber(totalDiff),
              total: formatLocaleNumber(totalMeasured),
              limit: formatLocaleNumber(limit)
            })
          : totalDiff < 0
            ? t('prev.lcOverallUnder', {
                diff: formatLocaleNumber(Math.abs(totalDiff)),
                total: formatLocaleNumber(totalMeasured),
                limit: formatLocaleNumber(limit)
              })
            : t('prev.lcOverallExact', { limit: formatLocaleNumber(limit) });

    const localizedSummary =
      matchedCount === 0
        ? t('sum.limitNone', { limitType: t(limitType === 'pages' ? 'filter.pdf' : 'filter.text') })
        : totalDiff > 0
          ? t('sum.limitOver', {
              diff: formatLocaleNumber(totalDiff),
              total: formatLocaleNumber(totalMeasured),
              limit: formatLocaleNumber(limit)
            })
          : totalDiff < 0
            ? t('sum.limitUnder', {
                diff: formatLocaleNumber(Math.abs(totalDiff)),
                total: formatLocaleNumber(totalMeasured),
                limit: formatLocaleNumber(limit)
              })
            : t('sum.limitExact', { limit: formatLocaleNumber(limit) });

    const report = [
      t('prev.lcTitle'),
      t('prev.lcModeLine', { mode: modeLabel, limit: formatLocaleNumber(limit) }),
      t('prev.lcTotalLine', { overall }),
      `----------------------------------------`,
      ...rows
    ].join('\n');

    return {
      summary: localizedSummary,
      previewText: report,
      outputs: [
        {
          name: 'limit-check-report.txt',
          blob: new Blob([report], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
