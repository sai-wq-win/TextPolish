import { yieldToUI } from '../utils/pdf-utils';
import type { Tool } from './types';

let pdfjsReady = false;

async function loadPdfJs(onProgress?: (message: string) => void) {
  onProgress?.('Loading PDF text engine…');
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjsReady) {
    const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
    pdfjsReady = true;
  }
  return pdfjs;
}

export const pdfToTextTool: Tool = {
  id: 'pdf-to-text',
  name: 'PDF to text',
  accepts: ['.pdf'],
  needs: 1,
  maxFiles: 1,
  desc: 'Extract plain text page by page',
  icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" x2="8" y1="13" y2="13"/><line x1="16" x2="8" y1="17" y2="17"/>',
  optionFields: [
    {
      type: 'select',
      key: 'format',
      label: 'Output format',
      defaultValue: 'txt',
      choices: [
        { value: 'txt', label: 'Plain text (.txt)' },
        { value: 'md', label: 'Markdown (.md)' }
      ]
    }
  ],

  async run(files, options) {
    const file = files[0];
    const format = options.values.format === 'md' ? 'md' : 'txt';
    const pdfjs = await loadPdfJs(options.onProgress);

    let doc;
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      const task = pdfjs.getDocument({ data });
      doc = await task.promise;
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('password')) {
        throw new Error(`"${file.name}" is password-protected. Please unlock it first.`);
      }
      throw new Error(`"${file.name}" could not be read. It may be corrupted or not a valid PDF.`);
    }

    const totalPages = doc.numPages;
    const pageBlocks: string[] = [];
    let extractedCharCount = 0;

    try {
      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        options.onProgress?.(`Reading page ${pageNum} of ${totalPages}…`);
        const page = await doc.getPage(pageNum);
        const content = await page.getTextContent();
        const text = content.items
          .map(item => ('str' in item && typeof item.str === 'string' ? item.str : ''))
          .join(' ')
          .replace(/[ \t]{2,}/g, ' ')
          .trim();

        extractedCharCount += text.length;
        const header = format === 'md' ? `## Page ${pageNum}` : `--- Page ${pageNum} ---`;
        pageBlocks.push(`${header}\n${text || '(no text on this page)'}`);

        if (pageNum % 5 === 0) {
          await yieldToUI();
        }
      }
    } finally {
      await doc.destroy();
    }

    if (extractedCharCount === 0) {
      return {
        summary: `No selectable text found in "${file.name}" (${totalPages} pages).`,
        previewText:
          'No text was found in this PDF.\n\nIt may be a scanned PDF (made of images). TextPolish extracts embedded text only and does not run OCR.',
        outputs: []
      };
    }

    const fullOutput = pageBlocks.join('\n\n');
    const preview = fullOutput.length > 2000 ? `${fullOutput.slice(0, 2000)}\n\n… (truncated in preview)` : fullOutput;
    const baseName = file.name.replace(/\.pdf$/i, '');
    const mime = format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';

    return {
      summary: `Extracted text from ${totalPages} page${totalPages === 1 ? '' : 's'} of "${file.name}".`,
      previewText: preview,
      outputs: [
        {
          name: `${baseName}.${format}`,
          blob: new Blob([fullOutput], { type: mime })
        }
      ]
    };
  }
};
