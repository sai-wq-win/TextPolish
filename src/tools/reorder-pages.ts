import { t } from '../i18n';
import { uint8ToBlob } from '../utils/format';
import { copyPagesSafely, FieldValidationError, loadPdfLib, loadPdfSafely, parsePageRange, throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

export const reorderPagesTool: Tool = {
  id: 'reorder-pages',
  name: 'Reorder pages',
  accepts: ['.pdf'],
  needs: 1,
  maxFiles: 1,
  desc: 'Rearrange pages using a list like 3,1,2,4-6',
  icon: '<path d="m3 16 4 4 4-4"/><path d="M7 20V4"/><path d="m21 8-4-4-4 4"/><path d="M17 4v16"/>',
  optionFields: [
    {
      type: 'text',
      key: 'orderRange',
      label: 'New page order (e.g. 3, 1, 2, 4-6)',
      defaultValue: '1',
      placeholder: '3, 1, 2, 4-6'
    },
    {
      type: 'checkbox',
      key: 'allowSubset',
      label: 'Keep only listed pages (allow omitting pages)',
      defaultValue: false
    }
  ],

  async run(files, options) {
    const file = files[0];
    const src = await loadPdfSafely(file, options.onProgress, { signal: options.signal });
    const totalPages = src.getPageCount();
    if (totalPages === 0) {
      throw new Error(t('err.pdfZeroPages', { name: file.name }));
    }

    const orderInput = String(options.values.orderRange ?? '');
    const allowSubset = Boolean(options.values.allowSubset);
    const indices = parsePageRange(orderInput, totalPages, { fieldKey: 'orderRange' });

    if (!allowSubset) {
      const seen = new Set<number>();
      const duplicates = new Set<number>();
      for (const idx of indices) {
        if (seen.has(idx)) duplicates.add(idx + 1);
        seen.add(idx);
      }

      if (duplicates.size > 0) {
        throw new FieldValidationError(
          'orderRange',
          t('val.duplicatePages', { pages: Array.from(duplicates).join(', ') })
        );
      }

      const missing: number[] = [];
      for (let i = 0; i < totalPages; i++) {
        if (!seen.has(i)) missing.push(i + 1);
      }

      if (missing.length > 0) {
        const sample = missing.slice(0, 6).join(', ') + (missing.length > 6 ? '…' : '');
        throw new FieldValidationError(
          'orderRange',
          t('val.missingPages', { pages: sample, totalPages })
        );
      }
    }

    throwIfAborted(options.signal);
    options.onProgress?.(t('prog.reordering', { count: indices.length }));
    const { PDFDocument } = await loadPdfLib(options.onProgress, options.signal);
    const out = await PDFDocument.create();
    const copied = await copyPagesSafely(out, src, indices, file.name, options.signal);
    copied.forEach(page => out.addPage(page));

    const outBytes = await out.save();
    throwIfAborted(options.signal);
    const baseName = file.name.replace(/\.pdf$/i, '') || 'document';

    return {
      summary: t('sum.reorder', { name: file.name, count: indices.length }),
      previewText: [
        t('prev.source', { name: file.name, total: totalPages }),
        t('prev.newOrder', { pages: indices.map(i => i + 1).join(', ') }),
        t('prev.outputFile', { name: `${baseName}-reordered.pdf` })
      ].join('\n'),
      outputs: [
        {
          name: `${baseName}-reordered.pdf`,
          blob: uint8ToBlob(outBytes, 'application/pdf')
        }
      ]
    };
  }
};
