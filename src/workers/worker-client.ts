import { computeLineDiff, type DiffLine } from '../utils/line-diff';
import { createAbortError, throwIfAborted } from '../utils/pdf-utils';
import type { ZipDirectoryEntry } from '../utils/zip-directory';
import { ZipPreviewError } from '../utils/zip-limits';
import type { WorkerRequestPayload, WorkerResponse } from './processing.worker';

let nextRequestId = 1;

function createWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('./processing.worker.ts', import.meta.url), {
      type: 'module'
    });
  } catch {
    return null;
  }
}

async function runInWorker(
  payload: WorkerRequestPayload,
  transfer: Transferable[],
  signal?: AbortSignal
): Promise<WorkerResponse | null> {
  throwIfAborted(signal);
  const worker = createWorker();
  if (!worker) return null;

  const id = nextRequestId++;
  return new Promise<WorkerResponse>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
    };
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };
    const onAbort = () => {
      finish(() => reject(createAbortError()));
    };

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      if (response.id !== id) return;
      finish(() => {
        if (response.ok) resolve(response);
        else reject(response.errorCode ? new ZipPreviewError(response.errorCode) : new Error(response.error));
      });
    };
    worker.onerror = () => {
      finish(() => reject(new Error('Worker crashed')));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) {
      onAbort();
      return;
    }

    try {
      worker.postMessage({ id, ...payload }, transfer);
    } catch (error) {
      finish(() => reject(error instanceof Error ? error : new Error(String(error))));
    }
  });
}

async function runZipPreviewWorker(
  payload: Extract<WorkerRequestPayload, { type: 'zip-preview-index' | 'zip-preview-entry' }>,
  signal?: AbortSignal
): Promise<Extract<WorkerResponse, { ok: true }>> {
  try {
    const response = await runInWorker(payload, [], signal);
    if (!response) throw new ZipPreviewError('worker');
    if (response.ok === false) {
      throw new ZipPreviewError(response.errorCode ?? 'worker');
    }
    return response;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof ZipPreviewError) throw error;
    throw new ZipPreviewError('worker');
  }
}

export async function inspectZipPreviewEntries(
  blob: Blob,
  signal?: AbortSignal
): Promise<ZipDirectoryEntry[]> {
  const response = await runZipPreviewWorker({ type: 'zip-preview-index', blob }, signal);
  if (response.kind !== 'zip-preview-index') throw new ZipPreviewError('worker');
  return response.entries;
}

export async function extractZipPreviewEntry(
  blob: Blob,
  archiveIndex: number,
  signal?: AbortSignal
): Promise<Blob> {
  const response = await runZipPreviewWorker(
    { type: 'zip-preview-entry', blob, archiveIndex },
    signal
  );
  if (response.kind !== 'zip-preview-entry') throw new ZipPreviewError('worker');
  return response.blob;
}

export async function zipEntriesOffThread(
  entries: Record<string, Uint8Array>,
  options: { level?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9; signal?: AbortSignal } = {}
): Promise<Uint8Array> {
  throwIfAborted(options.signal);
  const workerEntries: Array<[string, ArrayBuffer]> = [];
  const transfers: Transferable[] = [];
  for (const [name, u8] of Object.entries(entries)) {
    const copyBuf = u8.slice().buffer;
    workerEntries.push([name, copyBuf]);
    transfers.push(copyBuf);
  }

  try {
    const res = await runInWorker(
      { type: 'zip', entries: workerEntries, level: options.level ?? 6 },
      transfers,
      options.signal
    );
    if (res && res.ok && res.kind === 'zip') {
      return new Uint8Array(res.buffer);
    }
  } catch (err) {
    if (options.signal?.aborted) throw err;
    // Fallback cleanly to main-thread fflate if Web Worker fails to boot
  }

  throwIfAborted(options.signal);
  const { zipSync } = await import('fflate');
  return zipSync(entries, { level: options.level ?? 6 });
}

export async function computeLineDiffOffThread(
  aLines: string[],
  bLines: string[],
  signal?: AbortSignal
): Promise<DiffLine[]> {
  throwIfAborted(signal);
  // Offload multi-line diffs larger than 200 lines so large manuscript compares stay responsive.
  if (aLines.length + bLines.length >= 200) {
    try {
      const res = await runInWorker({ type: 'diff', aLines, bLines }, [], signal);
      if (res && res.ok && res.kind === 'diff') {
        return res.diff;
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }

  throwIfAborted(signal);
  return computeLineDiff(aLines, bLines);
}
