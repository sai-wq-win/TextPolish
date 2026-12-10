import { strToU8 } from 'fflate';
import { t } from '../i18n';
import { cleanPlainText, extOf, readTextFromFile, uint8ToBlob, uniqueZipName } from '../utils/format';
import { copyPagesSafely, loadPdfLib, loadPdfSafely, stripPdfMetadata, throwIfAborted, yieldToUI } from '../utils/pdf-utils';
import { zipEntriesOffThread } from '../workers/worker-client';
import type { Tool } from './types';

export const submissionPackTool: Tool = {
  id: 'submission-pack',
  name: 'Submission pack',
  accepts: ['.pdf', '.txt', '.md', '.docx'],
  needs: 1,
  allowReorder: true,
  desc: 'Clean text, merge PDFs & strip metadata into 1 ZIP',
  icon: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  optionFields: [
    { type: 'checkbox', key: 'cleanText', label: 'Clean selected TXT / MD / DOCX files', defaultValue: true },
    { type: 'checkbox', key: 'mergePdfs', label: 'Merge selected PDFs into one file', defaultValue: true },
    { type: 'checkbox', key: 'stripMetadata', label: 'Remove identifying metadata from PDFs', defaultValue: true }
  ],

  async run(files, options) {
    const doClean = Boolean(options.values.cleanText);
    const doMerge = Boolean(options.values.mergePdfs);
    const doStrip = Boolean(options.values.stripMetadata);

    if (!doClean && !doMerge && !doStrip) {
      throw new Error(t('err.noSubmissionSteps'));
    }

    const textFiles = files.filter(f => ['.txt', '.md', '.docx'].includes(extOf(f.name)));
    const pdfFiles = files.filter(f => extOf(f.name) === '.pdf');

    const zipEntries: Record<string, Uint8Array> = {};
    const log: string[] = [];

    if (doClean && textFiles.length > 0) {
      for (const file of textFiles) {
        throwIfAborted(options.signal);
        options.onProgress?.(t('prog.cleaningFile', { name: file.name }));
        const raw = await readTextFromFile(file, options.onProgress, options.signal);
        const cleaned = cleanPlainText(raw);
        const base = file.name.replace(/\.[^.]+$/, '') || 'document';
        const outName = uniqueZipName(zipEntries, `${base}-cleaned.txt`);
        zipEntries[outName] = strToU8(cleaned + '\n');
        log.push(t('prev.packCleanedText', { name: outName }));
      }
    }

    if (pdfFiles.length > 0 && (doMerge || doStrip)) {
      const { PDFDocument } = await loadPdfLib(options.onProgress, options.signal);

      if (doMerge && pdfFiles.length >= 2) {
        const merged = await PDFDocument.create();
        for (let i = 0; i < pdfFiles.length; i++) {
          throwIfAborted(options.signal);
          options.onProgress?.(
            t('prog.merging', { current: i + 1, total: pdfFiles.length, name: pdfFiles[i].name })
          );
          const src = await loadPdfSafely(pdfFiles[i], options.onProgress, { signal: options.signal });
          const copied = await copyPagesSafely(merged, src, src.getPageIndices(), pdfFiles[i].name, options.signal);
          copied.forEach(p => merged.addPage(p));
          await yieldToUI();
        }
        if (merged.getPageCount() === 0) {
          throw new Error(t('err.pdfZeroPages', { name: pdfFiles.map(f => f.name).join(', ') }));
        }
        if (doStrip) {
          await stripPdfMetadata(merged);
        }
        const bytes = await merged.save();
        throwIfAborted(options.signal);
        const outName = uniqueZipName(
          zipEntries,
          doStrip ? 'submission-merged-clean.pdf' : 'submission-merged.pdf'
        );
        zipEntries[outName] = bytes;
        log.push(
          t(doStrip ? 'prev.packMergedStripped' : 'prev.packMerged', {
            name: outName,
            pages: merged.getPageCount()
          })
        );
      } else {
        for (const file of pdfFiles) {
          throwIfAborted(options.signal);
          options.onProgress?.(t('prog.processingFile', { name: file.name }));
          const doc = await loadPdfSafely(file, options.onProgress, { signal: options.signal });
          if (doStrip) {
            await stripPdfMetadata(doc);
          }
          const bytes = await doc.save();
          throwIfAborted(options.signal);
          const base = file.name.replace(/\.pdf$/i, '') || 'document';
          const outName = uniqueZipName(zipEntries, doStrip ? `${base}-clean.pdf` : file.name);
          zipEntries[outName] = bytes;
          log.push(t(doStrip ? 'prev.packStrippedPdf' : 'prev.packIncludedPdf', { name: outName }));
          await yieldToUI();
        }
      }
    }

    if (log.length === 0) {
      throw new Error(t('err.noSubmissionMatch'));
    }

    const manifest = [
      t('prev.packManifestTitle'),
      t('prev.packLocal'),
      '',
      t('prev.packIncluded'),
      ...log
    ].join('\n');

    zipEntries['manifest.txt'] = strToU8(manifest + '\n');
    options.onProgress?.(t('engine.zip'));
    const zipped = await zipEntriesOffThread(zipEntries, { level: 6, signal: options.signal });

    return {
      summary: t('sum.submissionPack', { count: log.length }),
      previewText: manifest,
      outputs: [
        {
          name: 'submission-pack.zip',
          blob: uint8ToBlob(zipped, 'application/zip')
        }
      ]
    };
  }
};
