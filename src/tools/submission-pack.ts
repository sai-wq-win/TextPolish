import { extOf, readTextFromFile } from '../utils/format';
import { loadPdfLib, loadPdfSafely, yieldToUI } from '../utils/pdf-utils';
import type { Tool } from './types';

function cleanPlainText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\u00A0/g, ' ')
    .split('\n')
    .map(l => l.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const submissionPackTool: Tool = {
  id: 'submission-pack',
  name: 'Submission pack',
  accepts: ['.pdf', '.txt', '.md', '.docx'],
  needs: 1,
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
      throw new Error('Select at least one step to include in the submission pack.');
    }

    const textFiles = files.filter(f => ['.txt', '.md', '.docx'].includes(extOf(f.name)));
    const pdfFiles = files.filter(f => extOf(f.name) === '.pdf');

    const { zipSync, strToU8 } = await import('fflate');
    const zipEntries: Record<string, Uint8Array> = {};
    const log: string[] = [];

    if (doClean && textFiles.length > 0) {
      for (const file of textFiles) {
        options.onProgress?.(`Cleaning ${file.name}…`);
        const raw = await readTextFromFile(file, options.onProgress);
        const cleaned = cleanPlainText(raw);
        const base = file.name.replace(/\.[^.]+$/, '');
        const outName = `${base}-cleaned.txt`;
        zipEntries[outName] = strToU8(cleaned + '\n');
        log.push(`- Cleaned text: ${outName}`);
      }
    }

    if (pdfFiles.length > 0 && (doMerge || doStrip)) {
      const { PDFDocument } = await loadPdfLib(options.onProgress);

      if (doMerge && pdfFiles.length >= 2) {
        const merged = await PDFDocument.create();
        for (let i = 0; i < pdfFiles.length; i++) {
          options.onProgress?.(`Merging PDF ${i + 1} of ${pdfFiles.length}…`);
          const src = await loadPdfSafely(pdfFiles[i], options.onProgress);
          const copied = await merged.copyPages(src, src.getPageIndices());
          copied.forEach(p => merged.addPage(p));
          await yieldToUI();
        }
        if (doStrip) {
          merged.setTitle('');
          merged.setAuthor('');
          merged.setSubject('');
          merged.setKeywords([]);
          merged.setCreator('');
          merged.setProducer('');
          merged.setCreationDate(new Date(0));
          merged.setModificationDate(new Date(0));
        }
        const bytes = await merged.save();
        const outName = doStrip ? 'submission-merged-clean.pdf' : 'submission-merged.pdf';
        zipEntries[outName] = bytes;
        log.push(`- ${doStrip ? 'Merged & stripped metadata' : 'Merged PDFs'}: ${outName} (${merged.getPageCount()} pages)`);
      } else {
        for (const file of pdfFiles) {
          options.onProgress?.(`Processing ${file.name}…`);
          const doc = await loadPdfSafely(file, options.onProgress);
          if (doStrip) {
            doc.setTitle('');
            doc.setAuthor('');
            doc.setSubject('');
            doc.setKeywords([]);
            doc.setCreator('');
            doc.setProducer('');
            doc.setCreationDate(new Date(0));
            doc.setModificationDate(new Date(0));
          }
          const bytes = await doc.save();
          const base = file.name.replace(/\.pdf$/i, '');
          const outName = doStrip ? `${base}-clean.pdf` : file.name;
          zipEntries[outName] = bytes;
          log.push(`- ${doStrip ? 'Stripped metadata' : 'Included PDF'}: ${outName}`);
          await yieldToUI();
        }
      }
    }

    if (log.length === 0) {
      throw new Error('None of the selected files matched the checked steps.');
    }

    const manifest = [
      'TextPolish — Submission Pack Manifest',
      'Processed 100% locally in your browser.',
      '',
      'Included files:',
      ...log
    ].join('\n');

    zipEntries['manifest.txt'] = strToU8(manifest + '\n');
    options.onProgress?.('Building submission-pack.zip…');
    const zipped = zipSync(zipEntries, { level: 6 });

    return {
      summary: `Packaged ${log.length} output${log.length === 1 ? '' : 's'} into submission-pack.zip.`,
      previewText: manifest,
      outputs: [
        {
          name: 'submission-pack.zip',
          blob: new Blob([zipped.slice().buffer], { type: 'application/zip' })
        }
      ]
    };
  }
};
