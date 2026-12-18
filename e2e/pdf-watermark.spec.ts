import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.describe('PDF Watermark tool', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  });

  test('discovers, launches, runs PDF Watermark with page range selection, verifies output, keyboard access, mobile, RTL', async ({ page, context }) => {
    test.setTimeout(60000);
    const externalRequests: string[] = [];
    page.on('request', req => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    // 1. Discover PDF Watermark in Origin
    await page.goto('app/');
    await expect(page.locator('[data-origin-visible-count]')).toHaveText('67');

    // 2. Stage a test PDF fixture FIRST (required for file-dependent tools)
    const pdfBase64 = await createTestPdfBase64(3);
    await page.locator('[data-origin-file-input]').setInputFiles({
      name: 'test-3page.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(pdfBase64, 'base64')
    });

    // Verify file is staged
    await expect(page.locator('[data-origin-drop-in] h2')).toContainText('test-3page.pdf');

    // 3. Now launch the tool - panel should become visible
    await page.locator('[data-origin-search]').fill('watermark');
    await page.getByRole('button', { name: /Watermark PDF/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/Watermark PDF/i);

    // 4. Configure watermark options
    await page.locator('#opt-watermarkText').fill('CONFIDENTIAL');
    await page.locator('#opt-opacity').fill('0.2');
    await page.locator('#opt-fontSize').fill('60');
    await page.locator('#opt-rotation').selectOption('-45');
    // Wait for panel to fully render options - use a generic wait
    await page.waitForTimeout(1000);
    // Try to find and uncheck the allPages checkbox with various possible selectors
    const allPagesCheckbox = page.locator('#opt-allPages, [data-opt-key="allPages"], input[name="allPages"], input[type="checkbox"]:has-text("Apply to all pages"), label:has-text("Apply to all pages") input').first();
    await expect(allPagesCheckbox).toBeAttached({ timeout: 10000 });
    await allPagesCheckbox.uncheck();
    await page.locator('#opt-pageRange').fill('1,3');

    // 5. Test keyboard accessibility - verify panel is keyboard navigable
    // Focus the first field and press Tab to verify focus moves
    await page.locator('#opt-watermarkText').click();
    await page.keyboard.press('Tab');
    // Verify focus moved (active element changed)
    const focusedId = await page.evaluate(() => document.activeElement?.id);
    expect(focusedId).toBeTruthy();
    // Press Tab a few more times to verify continued navigation
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const focusedId2 = await page.evaluate(() => document.activeElement?.id);
    expect(focusedId2).toBeTruthy();

    // 6. Run the tool
    await expect(page.locator('#export-btn')).toBeEnabled();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#export-btn').click()
    ]);

    // 7. Verify output
    expect(download.suggestedFilename()).toBe('watermarked.pdf');
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();

    // Verify the downloaded PDF has correct page count AND content using pdfjs-dist
    const { PDFDocument } = await import('pdf-lib');
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const downloadedBuffer = readFileSync(downloadPath!);
    const downloadedBytes = new Uint8Array(downloadedBuffer);
    const outputPdf = await PDFDocument.load(downloadedBytes);
    expect(outputPdf.getPageCount()).toBe(3);

    // Use pdfjs-dist to extract text and verify watermark presence
    const loadingTask = pdfjsLib.getDocument({ data: downloadedBytes });
    const pdf = await loadingTask.promise;
    const pageTexts: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const pdfPage = await pdf.getPage(i);
      const content = await pdfPage.getTextContent();
      const text = content.items.map((item: any) => item.str).join(' ');
      pageTexts.push(text);
    }

    // Page 1: original text + watermark
    expect(pageTexts[0]).toContain('Page 1');
    expect(pageTexts[0]).toContain('CONFIDENTIAL');

    // Page 2: original text only, no watermark
    expect(pageTexts[1]).toContain('Page 2');
    expect(pageTexts[1]).not.toContain('CONFIDENTIAL');

    // Page 3: original text + watermark
    expect(pageTexts[2]).toContain('Page 3');
    expect(pageTexts[2]).toContain('CONFIDENTIAL');

    // 8. Test mobile viewport at 390px
    await page.setViewportSize({ width: 390, height: 667 });
    await page.locator('[data-origin-search]').fill('watermark');
    await page.getByRole('button', { name: /Watermark PDF/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toBeVisible();
    await expect(page.locator('#opt-watermarkText')).toBeVisible();
    await expect(page.locator('#export-btn')).toBeVisible();

    // Real horizontal overflow check: compare scrollWidth vs clientWidth
    const panelOverflow = await page.evaluate(() => {
      const panel = document.querySelector('#panel');
      if (!panel) return 1;
      return panel.scrollWidth - panel.clientWidth;
    });
    expect(panelOverflow).toBeLessThanOrEqual(0);

    // Close panel before switching locale
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // 9. Test Arabic RTL layout
    await page.setViewportSize({ width: 1280, height: 720 });
    // Switch to Arabic using the language selector combobox
    await page.locator('[data-lang-select]').first().selectOption('ar');
    // Wait for locale to switch and RTL to apply
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl', { timeout: 10000 });
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');

    // Re-stage the file since locale change may have cleared it
    await page.locator('[data-origin-file-input]').setInputFiles({
      name: 'test-3page.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(pdfBase64, 'base64')
    });
    await expect(page.locator('[data-origin-drop-in] h2')).toContainText('test-3page.pdf');

    await page.locator('[data-origin-search]').fill('watermark');
    // In Arabic locale, the button name is Arabic
    await page.getByRole('button', { name: /علامة مائية على PDF/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#panel-title')).toContainText(/علامة مائية على PDF/i);

    expect(externalRequests).toEqual([]);
  });
});

// Helper function to create a test PDF as base64
async function createTestPdfBase64(pageCount: number): Promise<string> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([612, 792]);
    page.drawText(`Page ${i + 1}`, {
      x: 50,
      y: 700,
      size: 24,
      font,
      color: rgb(0, 0, 0),
    });
    if (i === 1) {
      page.setRotation({ type: 'degrees', angle: 90 });
    } else if (i === 2) {
      page.setRotation({ type: 'degrees', angle: 180 });
    }
  }

  const pdfBytes = await doc.save();
  return Buffer.from(pdfBytes).toString('base64');
}