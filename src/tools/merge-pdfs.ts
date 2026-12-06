import { t } from '../i18n';
import { uint8ToBlob } from '../utils/format';
import { copyPagesSafely, loadPdfLib, loadPdfSafely, throwIfAborted, yieldToUI } from '../utils/pdf-utils';
import type { Tool } from './types';

export const mergePdfsTool: Tool = {
  id: 'merge-pdfs',
  name: 'Merge PDFs',
  accepts: ['.pdf'],
  needs: 2,
  allowReorder: true,
  desc: 'Combine 2+ PDFs in selected order',
  icon: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M11 7h6a2 2 0 0 1 2 2v4"/><path d="M13 17H7a2 2 0 0 1-2-2v-4"/>',

  async run(files, options) {
    const { PDFDocument } = await loadPdfLib(options.onProgress);
    const merged = await PDFDocument.create();
    const lines: string[] = [];
    let totalPages = 0;

    for (let i = 0; i < files.length; i++) {
      throwIfAborted(options.signal);
      const file = files[i];
      options.onProgress?.(
        t('prog.merging', { current: i + 1, total: files.length, name: file.name })
      );
      const src = await loadPdfSafely(file, options.onProgress);
      const indices = src.getPageIndices();
      const copied = await copyPagesSafely(merged, src, indices, file.name);
      copied.forEach(page => merged.addPage(page));
      totalPages += indices.length;
      lines.push(`- ${file.name} (${indices.length} page${indices.length === 1 ? '' : 's'})`);
      await yieldToUI();
    }

    if (totalPages === 0) {
      throw new Error(t('err.pdfZeroPages', { name: files.map(f => f.name).join(', ') }));
    }

    throwIfAborted(options.signal);
    options.onProgress?.(t('prog.savingPdf'));
    const pdfBytes = await merged.save();

    return {
      summary: t('sum.mergePdfs', { files: files.length, pages: totalPages }),
      previewText: [
        `Merged PDF ready (${totalPages} total pages)`,
        `Order:`,
        ...lines
      ].join('\n'),
      outputs: [
        {
          name: 'merged.pdf',
          blob: uint8ToBlob(pdfBytes, 'application/pdf')
        }
      ]
    };
  }
};
