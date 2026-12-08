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

interface ActiveCanvasRender {
  task: { cancel(): void } | null;
  promise: Promise<void>;
}

const MAX_CANVAS_PIXELS = 24_000_000;
const MAX_CANVAS_DIMENSION = 16_384;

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

  const activeRenders = new Map<HTMLCanvasElement, ActiveCanvasRender>();
  let destroyed = false;

  return {
    numPages: doc.numPages,

    async renderPage(pageNum: number, canvas: HTMLCanvasElement, options: PdfRenderOptions = {}): Promise<void> {
      if (destroyed || options.signal?.aborted) return;

      const previous = activeRenders.get(canvas);
      if (previous?.task) {
        try {
          previous.task.cancel();
        } catch {
          // Ignore already-completed task cancellation
        }
      }

      const state: ActiveCanvasRender = {
        task: null,
        promise: Promise.resolve()
      };
      activeRenders.set(canvas, state);

      const operation = (async () => {
        try {
          await previous?.promise.catch(() => undefined);
          if (destroyed || options.signal?.aborted || activeRenders.get(canvas) !== state) return;

          const clampedPage = Math.max(1, Math.min(doc.numPages, pageNum));
          const page = await doc.getPage(clampedPage);
          if (destroyed || options.signal?.aborted || activeRenders.get(canvas) !== state) return;

          const rotationDelta = (((options.rotationDelta ?? 0) % 360) + 360) % 360;
          const rotation = (page.rotate + rotationDelta) % 360;
          const baseViewport = page.getViewport({ scale: 1, rotation });

          let scale = options.scale ?? 1;
          if (typeof options.fitWidth === 'number' && options.fitWidth > 0 && baseViewport.width > 0) {
            scale = options.fitWidth / baseViewport.width;
          }
          if (!Number.isFinite(scale) || scale <= 0) scale = 1;

          const cssViewport = page.getViewport({ scale, rotation });
          const requestedDpr =
            typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
              ? Math.max(1, window.devicePixelRatio)
              : 1;
          const pixelBudgetScale = Math.sqrt(
            MAX_CANVAS_PIXELS / Math.max(1, cssViewport.width * cssViewport.height)
          );
          const dimensionBudgetScale = Math.min(
            MAX_CANVAS_DIMENSION / Math.max(1, cssViewport.width),
            MAX_CANVAS_DIMENSION / Math.max(1, cssViewport.height)
          );
          const outputScale = Math.min(requestedDpr, pixelBudgetScale, dimensionBudgetScale);
          const viewport = page.getViewport({ scale: scale * outputScale, rotation });

          canvas.width = Math.max(1, Math.floor(viewport.width));
          canvas.height = Math.max(1, Math.floor(viewport.height));
          canvas.style.width = `${cssViewport.width}px`;
          canvas.style.height = `${cssViewport.height}px`;

          const ctx = canvas.getContext('2d');
          if (!ctx) return;

          const renderTask = page.render({ canvasContext: ctx, viewport });
          state.task = renderTask;

          try {
            await renderTask.promise;
          } catch (err) {
            const name = err instanceof Error ? err.name : '';
            if (name !== 'RenderingCancelledException' && !options.signal?.aborted && !destroyed) {
              throw err;
            }
          } finally {
            if (state.task === renderTask) state.task = null;
          }
        } finally {
          if (activeRenders.get(canvas) === state) activeRenders.delete(canvas);
        }
      })();
      state.promise = operation;
      await operation;
    },

    async destroy(): Promise<void> {
      if (destroyed) return;
      destroyed = true;
      const renders = [...activeRenders.values()];
      for (const render of renders) {
        try {
          render.task?.cancel();
        } catch {
          // Ignore already-completed task cancellation
        }
      }
      await Promise.all(renders.map(render => render.promise.catch(() => undefined)));
      activeRenders.clear();
      await doc.destroy();
    }
  };
}
