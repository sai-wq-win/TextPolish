import { t } from '../i18n';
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
          rows.push(`- ${file.name}: skipped (page limits apply to PDF files)`);
          continue;
        }
        const doc = await loadPdfSafely(file, options.onProgress);
        const pages = doc.getPageCount();
        totalMeasured += pages;
        matchedCount++;
        const diff = pages - limit;
        const status = diff > 0 ? `OVER by ${diff}` : diff < 0 ? `UNDER by ${Math.abs(diff)}` : 'EXACT';
        rows.push(`- ${file.name}: ${pages} page${pages === 1 ? '' : 's'} (${status})`);
      } else {
        if (ext === '.pdf') {
          rows.push(`- ${file.name}: skipped (switch to Page limit for PDFs, or run PDF to text first)`);
          continue;
        }
        const text = await readTextFromFile(file, options.onProgress);
        const words = countWordsInString(text);
        totalMeasured += words;
        matchedCount++;
        const diff = words - limit;
        const status =
          diff > 0
            ? `OVER by ${diff.toLocaleString()}`
            : diff < 0
              ? `UNDER by ${Math.abs(diff).toLocaleString()}`
              : 'EXACT';
        rows.push(`- ${file.name}: ${words.toLocaleString()} words (${status})`);
      }
    }

    const unit = limitType === 'pages' ? 'pages' : 'words';
    const totalDiff = totalMeasured - limit;
    const overall =
      matchedCount === 0
        ? `No selected files matched the ${limitType} limit type.`
        : totalDiff > 0
          ? `OVER limit by ${totalDiff.toLocaleString()} ${unit} (${totalMeasured.toLocaleString()} / ${limit.toLocaleString()}).`
          : totalDiff < 0
            ? `UNDER limit by ${Math.abs(totalDiff).toLocaleString()} ${unit} (${totalMeasured.toLocaleString()} / ${limit.toLocaleString()}).`
            : `EXACT match (${limit.toLocaleString()} ${unit}).`;

    const localizedSummary =
      matchedCount === 0
        ? t('sum.limitNone', { limitType: t(limitType === 'pages' ? 'filter.pdf' : 'filter.text') })
        : totalDiff > 0
          ? t('sum.limitOver', {
              diff: totalDiff.toLocaleString(),
              total: totalMeasured.toLocaleString(),
              limit: limit.toLocaleString()
            })
          : totalDiff < 0
            ? t('sum.limitUnder', {
                diff: Math.abs(totalDiff).toLocaleString(),
                total: totalMeasured.toLocaleString(),
                limit: limit.toLocaleString()
              })
            : t('sum.limitExact', { limit: limit.toLocaleString() });

    const report = [
      `TextPolish — Limit Check Report`,
      `Mode:  ${limitType === 'pages' ? 'Page limit' : 'Word limit'} (max ${limit.toLocaleString()})`,
      `Total: ${overall}`,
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
