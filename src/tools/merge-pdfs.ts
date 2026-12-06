import { t } from '../i18n';
import { copyPagesSafely, loadPdfLib, loadPdfSafely, yieldToUI } from '../utils/pdf-utils';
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
      const file = files[i];
      options.onProgress?.(`Merging file ${i + 1} of ${files.length}: ${file.name}…`);
      const src = await loadPdfSafely(file, options.onProgress);
      const indices = src.getPageIndices();
      const copied = await copyPagesSafely(merged, src, indices, file.name);
      copied.forEach(page => merged.addPage(page));
      totalPages += indices.length;
      lines.push(`- ${file.name} (${indices.length} page${indices.length === 1 ? '' : 's'})`);
      await yieldToUI();
    }

    options.onProgress?.('Saving merged PDF…');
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
          blob: new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' })
        }
      ]
    };
  }
};
