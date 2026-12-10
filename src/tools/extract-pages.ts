import { t } from '../i18n';
import { uint8ToBlob } from '../utils/format';
import { copyPagesSafely, loadPdfLib, loadPdfSafely, parsePageRange, throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

export const extractPagesTool: Tool = {
  id: 'extract-pages',
  name: 'Extract pages',
  accepts: ['.pdf'],
  needs: 1,
  maxFiles: 1,
  desc: 'Pull out a page range like 1-3, 5',
  icon: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M12 11v6"/><path d="m9 14 3 3 3-3"/>',
  optionFields: [
    {
      type: 'text',
      key: 'pageRange',
      label: 'Page range (e.g. 1-3, 5, 8-10)',
      defaultValue: '1',
      placeholder: '1-3, 5'
    }
  ],

  async run(files, options) {
    const file = files[0];
    const src = await loadPdfSafely(file, options.onProgress, { signal: options.signal });
    const totalPages = src.getPageCount();
    if (totalPages === 0) {
      throw new Error(t('err.pdfZeroPages', { name: file.name }));
    }
    const rangeInput = String(options.values.pageRange ?? '');
    const indices = parsePageRange(rangeInput, totalPages, { fieldKey: 'pageRange' });

    throwIfAborted(options.signal);
    options.onProgress?.(t('prog.extracting', { count: indices.length }));
    const { PDFDocument } = await loadPdfLib(options.onProgress, options.signal);
    const out = await PDFDocument.create();
    const copied = await copyPagesSafely(out, src, indices, file.name, options.signal);
    copied.forEach(page => out.addPage(page));

    const outBytes = await out.save();
    throwIfAborted(options.signal);
    const baseName = file.name.replace(/\.pdf$/i, '') || 'document';

    return {
      summary: t('sum.extractPages', { count: indices.length, name: file.name, total: totalPages }),
      previewText: [
        t('prev.source', { name: file.name, total: totalPages }),
        t('prev.range', { range: rangeInput.trim() }),
        t('prev.pagesList', { pages: indices.map(i => i + 1).join(', ') }),
        t('prev.outputFile', { name: `${baseName}-extracted.pdf` })
      ].join('\n'),
      outputs: [
        {
          name: `${baseName}-extracted.pdf`,
          blob: uint8ToBlob(outBytes, 'application/pdf')
        }
      ]
    };
  }
};
