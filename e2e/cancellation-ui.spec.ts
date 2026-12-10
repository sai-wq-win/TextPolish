import { expect, test } from '@playwright/test';

test('closing a running tool cancels its worker and allows a fresh run', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await page.addInitScript(() => {
    class ControlledWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      terminated = false;
      requestId = 0;

      constructor(_url: URL, _options: WorkerOptions) {
        state.workers.push(this);
      }

      postMessage(message: { id: number }): void {
        this.requestId = message.id;
        state.requests.push(message.id);
      }

      terminate(): void {
        this.terminated = true;
      }
    }

    const state = {
      workers: [] as ControlledWorker[],
      requests: [] as number[]
    };
    Object.defineProperty(window, '__cancellationWorkerState', {
      configurable: true,
      value: state
    });
    Object.defineProperty(window, 'Worker', {
      configurable: true,
      writable: true,
      value: ControlledWorker
    });
  });

  await page.goto('app/');
  const original = Array.from({ length: 240 }, (_, index) => `Line ${index}`).join('\n');
  const revised = original.replace('Line 120', 'Line 120 revised');
  await page.locator('#file-input').setInputFiles([
    { name: 'original.txt', mimeType: 'text/plain', buffer: Buffer.from(original) },
    { name: 'revised.txt', mimeType: 'text/plain', buffer: Buffer.from(revised) }
  ]);
  await page.locator('button[data-tool-id="text-diff"]').click();
  await expect(page.locator('#panel')).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as Window & { __cancellationWorkerState?: { requests: number[] } })
            .__cancellationWorkerState?.requests.length ?? 0
      )
    )
    .toBe(1);

  await page.locator('#panel-close').click();
  await expect(page.locator('#panel')).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as Window & {
            __cancellationWorkerState?: { workers: Array<{ terminated: boolean }> };
          }).__cancellationWorkerState?.workers[0]?.terminated ?? false
      )
    )
    .toBe(true);

  await page.locator('button[data-tool-id="text-diff"]').click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as Window & { __cancellationWorkerState?: { requests: number[] } })
            .__cancellationWorkerState?.requests.length ?? 0
      )
    )
    .toBe(2);
  await page.evaluate(() => {
    const state = (window as Window & {
      __cancellationWorkerState?: {
        workers: Array<{
          requestId: number;
          onmessage: ((event: MessageEvent) => void) | null;
        }>;
        requests: number[];
      };
    }).__cancellationWorkerState;
    const worker = state?.workers[1];
    worker?.onmessage?.({
      data: { id: state?.requests[1], ok: true, kind: 'diff', diff: [] }
    } as MessageEvent);
  });

  await expect(page.locator('#export-btn')).toBeEnabled();
  await expect(page.locator('#panel-preview')).toBeVisible();
  expect(pageErrors).toEqual([]);
});
