import { afterEach, describe, expect, it, vi } from 'vitest';

const mockPdfJs = vi.hoisted(() => ({ loadPdfJs: vi.fn() }));

vi.mock('../utils/pdfjs-loader', () => ({
  BundledCMapReaderFactory: class {},
  classifyPdfJsError: (error: unknown) => error instanceof Error ? error : new Error('Invalid PDF'),
  loadPdfJs: mockPdfJs.loadPdfJs
}));

import { extractPdfTextPages } from './pdf-to-text';

afterEach(() => {
  mockPdfJs.loadPdfJs.mockReset();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('PDF.js cancellation lifecycle', () => {
  it('does not load PDF.js or read the file when already aborted', async () => {
    const file = new File(['synthetic'], 'cancelled.pdf');
    let reads = 0;
    Object.defineProperty(file, 'arrayBuffer', { value: async () => { reads++; return new ArrayBuffer(8); } });
    const controller = new AbortController();
    controller.abort();

    await expect(extractPdfTextPages(file, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(mockPdfJs.loadPdfJs).not.toHaveBeenCalled();
    expect(reads).toBe(0);
  });

  it('destroys a loading task if cancellation occurs while PDF.js is loading', async () => {
    const taskCreated = deferred<void>();
    const loading = deferred<{ numPages: number; getPage: () => Promise<never> }>();
    const destroy = vi.fn(async () => { loading.reject(new Error('Destroyed')); });
    mockPdfJs.loadPdfJs.mockResolvedValue({
      getDocument: () => {
        taskCreated.resolve();
        return { promise: loading.promise, destroy };
      }
    });
    const file = new File(['synthetic'], 'pending.pdf');
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new ArrayBuffer(8) });
    const controller = new AbortController();
    const extraction = extractPdfTextPages(file, { signal: controller.signal });

    await taskCreated.promise;
    controller.abort();

    await expect(extraction).rejects.toMatchObject({ name: 'AbortError' });
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('destroys the loaded document and discards late text after cancellation', async () => {
    const textStarted = deferred<void>();
    const textContent = deferred<{ items: [] }>();
    const destroy = vi.fn(async () => undefined);
    const page = {
      getTextContent: () => {
        textStarted.resolve();
        return textContent.promise;
      },
      cleanup: vi.fn()
    };
    mockPdfJs.loadPdfJs.mockResolvedValue({
      getDocument: () => ({
        promise: Promise.resolve({ numPages: 1, getPage: async () => page }),
        destroy
      })
    });
    const file = new File(['synthetic'], 'pending-text.pdf');
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new ArrayBuffer(8) });
    const controller = new AbortController();
    const extraction = extractPdfTextPages(file, { signal: controller.signal });

    await textStarted.promise;
    controller.abort();
    textContent.resolve({ items: [] });

    await expect(extraction).rejects.toMatchObject({ name: 'AbortError' });
    expect(destroy).toHaveBeenCalledTimes(1);
  });
});

