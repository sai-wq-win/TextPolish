import { expect, test } from '@playwright/test';

import { PDFDocument } from 'pdf-lib';

// Origin is the default full-viewport shell; these specs exercise the classic workspace.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
});

async function buildSamplePdfBuffer(pageCount: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    doc.addPage([300, 400]);
  }
  const bytes = await doc.save();
  return Buffer.from(bytes);
}

test('extracts PDF pages locally with zero external network requests', async ({ page }) => {
  const externalRequests: string[] = [];

  page.on('request', req => {
    const url = req.url();
    if (
      url.startsWith('http://127.0.0.1:4173') ||
      url.startsWith('http://localhost:4173') ||
      url.startsWith('blob:') ||
      url.startsWith('data:')
    ) {
      return;
    }
    externalRequests.push(url);
  });

  await page.goto('app/');
  await expect(page.locator('#hero-title')).toBeVisible();

  const pdfBuffer = await buildSamplePdfBuffer(3);
  await page.locator('#file-input').setInputFiles({
    name: 'sample-3-pages.pdf',
    mimeType: 'application/pdf',
    buffer: pdfBuffer
  });

  await expect(page.locator('#selected-count')).toHaveText('1 selected');

  const extractBtn = page.locator('button[data-tool-id="extract-pages"]');
  await expect(extractBtn).toBeEnabled();
  await extractBtn.click();

  await expect(page.locator('#panel')).toBeVisible();
  const rangeInput = page.locator('#opt-pageRange');
  await rangeInput.fill('1-2');

  const exportBtn = page.locator('#export-btn');
  await expect(exportBtn).toBeEnabled();

  const downloadPromise = page.waitForEvent('download');
  await exportBtn.click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toBe('sample-3-pages-extracted.pdf');
  expect(externalRequests).toEqual([]);
});

test('merges two PDFs after the production app has loaded and gone offline', async ({ page, context }) => {
  await page.goto('app/');
  await expect(page.locator('#hero-title')).toBeVisible();

  // Allow the production service worker to install and cache the generated asset manifest.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) {
    await page.reload();
  }
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  // From this point onward, the merge must use only the cached production assets.
  await context.setOffline(true);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);

  const firstPdf = await buildSamplePdfBuffer(1);
  const secondPdf = await buildSamplePdfBuffer(2);
  await page.locator('#file-input').setInputFiles([
    { name: 'first.pdf', mimeType: 'application/pdf', buffer: firstPdf },
    { name: 'second.pdf', mimeType: 'application/pdf', buffer: secondPdf }
  ]);

  const mergeButton = page.locator('button[data-tool-id="merge-pdfs"]');
  await expect(mergeButton).toBeEnabled();
  await mergeButton.click();
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#export-btn')).toBeEnabled();

  const downloadPromise = page.waitForEvent('download');
  await page.locator('#export-btn').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('merged.pdf');

  const outputPath = await download.path();
  expect(outputPath).not.toBeNull();
  const mergedBytes = await import('node:fs/promises').then(fs => fs.readFile(outputPath!));
  const merged = await PDFDocument.load(mergedBytes);
  expect(merged.getPageCount()).toBe(3);
});
