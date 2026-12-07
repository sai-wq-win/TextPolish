import { t } from '../i18n';
import { BundledCMapReaderFactory, classifyPdfJsError, loadPdfJs } from '../utils/pdfjs-loader';

export interface PdfRenderOptions {
  scale?: number;
  fitWidth?: number;
  rotationDelta?: number;
  signal?: AbortSignal;
}

export interface PdfPreviewHandle {
  numPages: number;
  renderPage(pageNum: number, canvas: HTMLCanvasElement, options?: PdfRenderOptions): Promise<void>;
  destroy(): Promise<void>;
}

async function toUint8Array(source: Blob | Uint8Array): Promise<Uint8Array> {
  if (source instanceof Uint8Array) return source;
  return new Uint8Array(await source.arrayBuffer());
}

/**
 * Opens a PDF Blob, File, or byte buffer with pdfjs-dist using bundled CMaps and worker (connect-src 'none').
 */
export async function openPdfPreviewDoc(source: Blob | Uint8Array, fileName: string): Promise<PdfPreviewHandle> {
  const pdfjs = await loadPdfJs();
  const data = await toUint8Array(source);
  if (data.byteLength === 0) {
    throw new Error(t('err.emptyFile', { name: fileName }));
  }

  let doc: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']>;
  try {
    const task = pdfjs.getDocument({
      data,
      CMapReaderFactory: BundledCMapReaderFactory as never,
      cMapPacked: true,
      useWorkerFetch: false,
      isEvalSupported: false
    });
    doc = await task.promise;
  } catch (err) {
    throw classifyPdfJsError(err, fileName);
  }

  if (doc.numPages === 0) {
    await doc.destroy();
    throw new Error(t('err.pdfZeroPages', { name: fileName }));
  }

  const activeTasks = new WeakMap<HTMLCanvasElement, { cancel(): void }>();
  let destroyed = false;

  return {
    numPages: doc.numPages,

    async renderPage(pageNum: number, canvas: HTMLCanvasElement, options: PdfRenderOptions = {}): Promise<void> {
      if (destroyed || options.signal?.aborted) return;

      const prevTask = activeTasks.get(canvas);
      if (prevTask) {
        try {
          prevTask.cancel();
        } catch {
          // Ignore already-completed task cancellation
        }
      }

      const clampedPage = Math.max(1, Math.min(doc.numPages, pageNum));
      const page = await doc.getPage(clampedPage);
      if (destroyed || options.signal?.aborted) return;

      const rotationDelta = (((options.rotationDelta ?? 0) % 360) + 360) % 360;
      const baseViewport = page.getViewport({ scale: 1, rotation: (page.rotate + rotationDelta) % 360 });

      let scale = options.scale ?? 1;
      if (typeof options.fitWidth === 'number' && options.fitWidth > 0 && baseViewport.width > 0) {
        scale = Math.max(0.35, Math.min(2.5, options.fitWidth / baseViewport.width));
      }

      const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
      const viewport = page.getViewport({ scale: scale * dpr, rotation: (page.rotate + rotationDelta) % 360 });
      const cssViewport = page.getViewport({ scale, rotation: (page.rotate + rotationDelta) % 360 });

      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      canvas.style.width = `${Math.max(1, Math.floor(cssViewport.width))}px`;
      canvas.style.height = `${Math.max(1, Math.floor(cssViewport.height))}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const renderTask = page.render({ canvasContext: ctx, viewport });
      activeTasks.set(canvas, renderTask);

      try {
        await renderTask.promise;
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'RenderingCancelledException' || options.signal?.aborted || destroyed) {
          return;
        }
        throw err;
      }
    },

    async destroy(): Promise<void> {
      if (destroyed) return;
      destroyed = true;
      await doc.destroy();
    }
  };
}
