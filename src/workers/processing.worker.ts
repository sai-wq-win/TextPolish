import { zipSync } from 'fflate';
import { computeLineDiff, type DiffLine } from '../utils/line-diff';

export type WorkerRequestPayload =
  | {
      type: 'zip';
      entries: Array<[string, ArrayBuffer]>;
      level?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
    }
  | {
      type: 'diff';
      aLines: string[];
      bLines: string[];
    };

export type WorkerEnvelope = WorkerRequestPayload & { id: number };

export type WorkerResponse =
  | { id: number; ok: true; kind: 'zip'; buffer: ArrayBuffer }
  | { id: number; ok: true; kind: 'diff'; diff: DiffLine[] }
  | { id: number; ok: false; error: string };

self.addEventListener('message', (event: MessageEvent<WorkerEnvelope>) => {
  const msg = event.data;
  try {
    if (msg.type === 'zip') {
      const zipInput: Record<string, Uint8Array> = {};
      for (const [name, buf] of msg.entries) {
        zipInput[name] = new Uint8Array(buf);
      }
      const zipped = zipSync(zipInput, { level: msg.level ?? 6 });
      const outBuf = zipped.slice().buffer;
      (self as unknown as { postMessage(m: WorkerResponse, transfer: Transferable[]): void }).postMessage(
        { id: msg.id, ok: true, kind: 'zip', buffer: outBuf },
        [outBuf]
      );
      return;
    }

    if (msg.type === 'diff') {
      const diff = computeLineDiff(msg.aLines, msg.bLines);
      (self as unknown as { postMessage(m: WorkerResponse): void }).postMessage({
        id: msg.id,
        ok: true,
        kind: 'diff',
        diff
      });
    }
  } catch (err) {
    (self as unknown as { postMessage(m: WorkerResponse): void }).postMessage({
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Worker processing failed'
    });
  }
});
