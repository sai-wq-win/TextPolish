import { t } from '../i18n';
import { createAbortError, throwIfAborted, yieldToUI } from '../utils/pdf-utils';
import { BundledCMapReaderFactory, classifyPdfJsError, loadPdfJs } from '../utils/pdfjs-loader';
import type { Tool } from './types';

export { BundledCMapReaderFactory };

export interface ExtractedPdfPages {
  pageCount: number;
  pages: string[];
  extractedCharCount: number;
}

export async function extractPdfTextPages(
  file: File,
  options: { signal?: AbortSignal; onProgress?: (message: string) => void } = {}
): Promise<ExtractedPdfPages> {
  throwIfAborted(options.signal);
  const pdfjs = await loadPdfJs(options.onProgress);
  throwIfAborted(options.signal);

  let loadingTask: ReturnType<typeof pdfjs.getDocument> | undefined;
  let destroyPromise: Promise<void> | undefined;
  const destroyLoadingTask = (): Promise<void> => {
    if (!destroyPromise) {
      destroyPromise = loadingTask ? loadingTask.destroy() : Promise.resolve();
    }
    return destroyPromise;
  };
  const onAbort = () => {
    void destroyLoadingTask().catch(() => undefined);
  };

  let doc;
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    throwIfAborted(options.signal);
    if (data.byteLength === 0) {
      throw new Error('EMPTY_PDF');
    }
    loadingTask = pdfjs.getDocument({
      data,
      CMapReaderFactory: BundledCMapReaderFactory as never,
      cMapPacked: true,
      useWorkerFetch: false,
      isEvalSupported: false // CSP has no 'unsafe-eval'
    });
    options.signal?.addEventListener('abort', onAbort, { once: true });
    doc = await loadingTask.promise;
    throwIfAborted(options.signal);
  } catch (err) {
    if (loadingTask) {
      options.signal?.removeEventListener('abort', onAbort);
      await destroyLoadingTask();
    }
    if (options.signal?.aborted) throw createAbortError();
    throw classifyPdfJsError(err, file.name);
  }

  const totalPages = doc.numPages;
  if (totalPages === 0) {
    options.signal?.removeEventListener('abort', onAbort);
    await destroyLoadingTask();
    throw new Error(t('err.pdfZeroPages', { name: file.name }));
  }

  const pages: string[] = [];
  let extractedCharCount = 0;

  const isCjkChar = (ch: string | undefined) =>
    Boolean(ch && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(ch));

  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      throwIfAborted(options.signal);
      options.onProgress?.(t('prog.readingPage', { current: pageNum, total: totalPages }));
      const page = await doc.getPage(pageNum);
      throwIfAborted(options.signal);
      const content = await page.getTextContent();
      throwIfAborted(options.signal);

      const lines: string[] = [];
      let currentLine = '';
      let baselineY: number | null = null;
      let prevEndX: number | null = null;

      for (const item of content.items) {
        if (!('str' in item) || typeof item.str !== 'string') continue;
        const tr = Array.isArray(item.transform) ? item.transform : null;
        const x = tr && typeof tr[4] === 'number' ? tr[4] : null;
        const y = tr && typeof tr[5] === 'number' ? tr[5] : null;
        const itemWidth = 'width' in item && typeof item.width === 'number' ? item.width : 0;
        const itemHeight =
          'height' in item && typeof item.height === 'number' && item.height > 0 ? item.height : 10;

        if (baselineY !== null && y !== null && currentLine.trim()) {
          const dy = Math.abs(y - baselineY);
          const movedLeft = x !== null && prevEndX !== null && x < prevEndX - 10;
          // Keep inline superscripts/subscripts (small y shift while advancing left-to-right) on the same line.
          if (dy > Math.max(5.5, itemHeight * 0.55) || (movedLeft && dy > 2)) {
            lines.push(currentLine.replace(/[ \t]{2,}/g, ' ').trim());
            currentLine = '';
            baselineY = y;
            prevEndX = null;
          }
        }

        const piece = item.str;
        if (piece) {
          const gap = x !== null && prevEndX !== null ? x - prevEndX : null;
          const bothCjk =
            isCjkChar(currentLine[currentLine.length - 1]) && isCjkChar(piece[0]);
          const needsSpace =
            currentLine.length > 0 &&
            !/\s$/.test(currentLine) &&
            !/^\s/.test(piece) &&
            !bothCjk &&
            (gap === null || gap > 1.5);

          if (needsSpace) currentLine += ' ';
          currentLine += piece;
          if (baselineY === null && y !== null) baselineY = y;
        }

        if (x !== null) prevEndX = x + itemWidth;

        if ('hasEOL' in item && item.hasEOL) {
          if (currentLine.trim()) {
            lines.push(currentLine.replace(/[ \t]{2,}/g, ' ').trim());
          }
          currentLine = '';
          baselineY = null;
          prevEndX = null;
        }
      }
      if (currentLine.trim()) {
        lines.push(currentLine.replace(/[ \t]{2,}/g, ' ').trim());
      }

      const text = lines.join('\n').trim();
      page.cleanup();

      extractedCharCount += text.length;
      pages.push(text);

      if (pageNum % 5 === 0) {
        await yieldToUI();
        throwIfAborted(options.signal);
      }
    }
  } catch (error) {
    if (options.signal?.aborted) throw createAbortError();
    throw error;
  } finally {
    options.signal?.removeEventListener('abort', onAbort);
    await destroyLoadingTask();
  }

  throwIfAborted(options.signal);
  return { pageCount: totalPages, pages, extractedCharCount };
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
    const { pageCount: totalPages, pages, extractedCharCount } = await extractPdfTextPages(file, options);

    if (extractedCharCount === 0) {
      return {
        summary: t('sum.pdfToTextEmpty', { name: file.name, total: totalPages }),
        previewText: t('note.scannedPdfPreview'),
        outputs: []
      };
    }

    const pageBlocks = pages.map((text, idx) => {
      const header = t(format === 'md' ? 'prev.pdfPageHeaderMd' : 'prev.pdfPageHeaderTxt', {
        page: idx + 1
      });
      return `${header}\n${text || t('prev.pdfNoPageText')}`;
    });

    const fullOutput = pageBlocks.join('\n\n');
    const preview =
      fullOutput.length > 2000 ? `${fullOutput.slice(0, 2000)}\n\n${t('prev.truncated')}` : fullOutput;
    const baseName = file.name.replace(/\.pdf$/i, '');
    const mime = format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';

    return {
      summary: t('sum.pdfToText', { total: totalPages, name: file.name }),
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
