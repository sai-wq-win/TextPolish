import { expect, test } from '@playwright/test';

// Origin is the default full-viewport shell; these specs exercise the classic workspace.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
});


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
test('option changes cancel active work and invalidate stale results immediately', async ({ page }) => {
  await page.addInitScript(() => {
    const state = { aborts: 0, reads: 0, resolvers: [] as Array<(text: string) => void> };
    Object.defineProperty(window, '__optionChangeState', { configurable: true, value: state });
    const originalAbort = AbortController.prototype.abort;
    AbortController.prototype.abort = function (reason?: unknown) {
      state.aborts++;
      return originalAbort.call(this, reason);
    };
  });

  await page.goto('app/');
  await page.locator('#file-input').setInputFiles({
    name: 'draft.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('A small test document with enough words.')
  });
  await page.locator('button[data-tool-id="count-words"]').click();
  await expect(page.locator('#export-btn')).toBeEnabled();
  await page.clock.install();
  await page.evaluate(() => {
    const state = (window as Window & {
      __optionChangeState?: { reads: number; resolvers: Array<(text: string) => void> };
    }).__optionChangeState;
    Object.defineProperty(File.prototype, 'text', {
      configurable: true,
      value() {
        if (!state) throw new Error('Missing option-change test state');
        state.reads++;
        return new Promise<string>(resolve => state.resolvers.push(resolve));
      }
    });
  });

  const limit = page.locator('#opt-wordLimit');
  await limit.fill('100');
  const state = () => page.evaluate(() => (window as Window & {
    __optionChangeState?: { aborts: number; reads: number };
  }).__optionChangeState);
  expect((await state())?.aborts).toBe(1);
  await expect(page.locator('#export-btn')).toBeDisabled();
  await page.clock.runFor(220);
  await expect.poll(async () => (await state())?.reads).toBe(1);
  await limit.fill('200');
  expect((await state())?.aborts).toBe(2);
  await expect(page.locator('#export-btn')).toBeDisabled();
  await page.locator('#panel-close').click();
  await expect(page.locator('#panel')).toBeHidden();
});
