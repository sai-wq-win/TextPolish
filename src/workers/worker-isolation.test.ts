import { afterEach, describe, expect, it, vi } from 'vitest';

class ControlledWorker {
  static instances: ControlledWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  requestId = 0;
  terminated = false;

  constructor(_url: URL, _options: WorkerOptions) {
    ControlledWorker.instances.push(this);
  }

  postMessage(message: { id: number }): void {
    this.requestId = message.id;
  }

  terminate(): void {
    this.terminated = true;
  }

  respond(): void {
    this.onmessage?.({
      data: { id: this.requestId, ok: true, kind: 'diff', diff: [] }
    } as MessageEvent);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  ControlledWorker.instances = [];
});

describe('worker request cancellation isolation', () => {
  it('cancelling one request leaves an unrelated pending request alive', async () => {
    vi.stubGlobal('Worker', ControlledWorker);
    const { computeLineDiffOffThread } = await import('./worker-client');
    const firstController = new AbortController();
    const secondController = new AbortController();
    const lines = Array.from({ length: 120 }, (_, index) => `Line ${index}`);
    const first = computeLineDiffOffThread(lines, [...lines], firstController.signal);
    const second = computeLineDiffOffThread(lines, [...lines], secondController.signal);
    const [firstWorker, secondWorker] = ControlledWorker.instances;

    expect(ControlledWorker.instances).toHaveLength(2);
    firstController.abort();
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    expect(firstWorker.terminated).toBe(true);
    expect(secondWorker.terminated).toBe(false);

    secondWorker.respond();
    await expect(second).resolves.toEqual([]);
    expect(secondWorker.terminated).toBe(true);
  });
});
