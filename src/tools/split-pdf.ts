import { copyPagesSafely, loadPdfLib, loadPdfSafely, yieldToUI } from '../utils/pdf-utils';
import type { Tool } from './types';

export const splitPdfTool: Tool = {
  id: 'split-pdf',
  name: 'Split PDF',
  accepts: ['.pdf'],
  needs: 1,
  maxFiles: 1,
  desc: 'Split every page into a ZIP of PDFs',
  icon: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" x2="8.12" y1="4" y2="15.88"/><line x1="14.47" x2="20" y1="14.48" y2="20"/><line x1="8.12" x2="12" y1="15.88" y2="12"/>',

  async run(files, options) {
    const file = files[0];
    const src = await loadPdfSafely(file, options.onProgress);
    const { PDFDocument } = await loadPdfLib(options.onProgress);

    const totalPages = src.getPageCount();
    if (totalPages === 0) {
      throw new Error(`"${file.name}" contains 0 pages.`);
    }
    const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
    const zipEntries: Record<string, Uint8Array> = {};
    const entryNames: string[] = [];
    const padWidth = String(totalPages).length;

    for (let i = 0; i < totalPages; i++) {
      options.onProgress?.(`Splitting page ${i + 1} of ${totalPages}…`);
      const single = await PDFDocument.create();
      const [copied] = await copyPagesSafely(single, src, [i], file.name);
      single.addPage(copied);
      const pageBytes = await single.save();
      const pageNum = String(i + 1).padStart(padWidth, '0');
      const entryName = `${baseName}-page-${pageNum}.pdf`;
      zipEntries[entryName] = pageBytes;
      entryNames.push(`- ${entryName}`);
      if ((i + 1) % 5 === 0) {
        await yieldToUI();
      }
    }

    options.onProgress?.('Loading ZIP engine…');
    const { zipSync } = await import('fflate');
    const zipped = zipSync(zipEntries, { level: 6 });

    return {
      summary: `Split "${file.name}" into ${totalPages} PDF file${totalPages === 1 ? '' : 's'} inside one ZIP archive.`,
      previewText: [
        `Archive: ${baseName}-pages.zip`,
        `Contains ${totalPages} file${totalPages === 1 ? '' : 's'}:`,
        ...entryNames.slice(0, 20),
        ...(entryNames.length > 20 ? [`… and ${entryNames.length - 20} more`] : [])
      ].join('\n'),
      outputs: [
        {
          name: `${baseName}-pages.zip`,
          blob: new Blob([zipped.slice().buffer], { type: 'application/zip' })
        }
      ]
    };
  }
};
