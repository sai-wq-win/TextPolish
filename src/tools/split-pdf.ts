import { t } from '../i18n';
import { uint8ToBlob, uniqueZipName } from '../utils/format';
import { copyPagesSafely, loadPdfLib, loadPdfSafely, throwIfAborted, yieldToUI } from '../utils/pdf-utils';
import { zipEntriesOffThread } from '../workers/worker-client';
import type { Tool } from './types';

/**
 * Every single-page PDF repeats the fonts/images it uses (measured: a 205 KB, 200-page PDF became a
 * 4.4 MB ZIP). The ZIP is built in memory and then copied into a Blob, so peak memory is roughly
 * three times the output. 300 MB keeps that under ~1 GB, which tabs on desktop survive.
 */
export const MAX_SPLIT_OUTPUT_BYTES = 300 * 1024 * 1024;

export const MAX_SPLIT_PAGES = 500;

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
    const src = await loadPdfSafely(file, options.onProgress, { signal: options.signal });
    const { PDFDocument } = await loadPdfLib(options.onProgress, options.signal);

    const totalPages = src.getPageCount();
    if (totalPages === 0) {
      throw new Error(t('err.pdfZeroPages', { name: file.name }));
    }
    if (totalPages > MAX_SPLIT_PAGES) {
      throw new Error(t('err.pdfSplitLimit', { max: MAX_SPLIT_PAGES, total: totalPages }));
    }

    const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
    const zipEntries: Record<string, Uint8Array> = {};
    const entryNames: string[] = [];
    const padWidth = String(totalPages).length;

    let outputBytes = 0;
    for (let i = 0; i < totalPages; i++) {
      throwIfAborted(options.signal);
      options.onProgress?.(t('prog.splitting', { current: i + 1, total: totalPages }));
      const single = await PDFDocument.create();
      const [copied] = await copyPagesSafely(single, src, [i], file.name, options.signal);
      single.addPage(copied);
      const pageBytes = await single.save();
      throwIfAborted(options.signal);
      outputBytes += pageBytes.byteLength;
      if (outputBytes > MAX_SPLIT_OUTPUT_BYTES) {
        throw new Error(t('err.splitTooLarge', { name: file.name, limit: MAX_SPLIT_OUTPUT_BYTES / 1024 / 1024 }));
      }
      const pageNum = String(i + 1).padStart(padWidth, '0');
      const entryName = uniqueZipName(zipEntries, `${baseName}-page-${pageNum}.pdf`);
      zipEntries[entryName] = pageBytes;
      entryNames.push(`- ${entryName}`);
      if ((i + 1) % 2 === 0) {
        await yieldToUI();
      }
    }

    throwIfAborted(options.signal);
    options.onProgress?.(t('engine.zip'));
    const zipped = await zipEntriesOffThread(zipEntries, { level: 6, signal: options.signal });

    return {
      summary: t('sum.splitPdf', { name: file.name, total: totalPages }),
      previewText: [
        t('prev.archive', { name: `${baseName}-pages.zip` }),
        t('prev.archiveContains', { count: totalPages }),
        ...entryNames.slice(0, 20),
        ...(entryNames.length > 20 ? [t('prev.andMore', { count: entryNames.length - 20 })] : [])
      ].join('\n'),
      outputs: [
        {
          name: `${baseName}-pages.zip`,
          blob: uint8ToBlob(zipped, 'application/zip')
        }
      ]
    };
  }
};
