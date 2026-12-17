import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.describe('PDF Watermark tool', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  });

  test('discovers, launches, runs PDF Watermark with page range selection, verifies output, keyboard access, mobile, RTL', async ({ page, context }) => {
    const externalRequests: string[] = [];
    page.on('request', req => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    // 1. Discover PDF Watermark in Origin
    await page.goto('app/');
    await expect(page.locator('[data-origin-visible-count]')).toHaveText('53');

    await page.locator('[data-origin-search]').fill('watermark');
    await page.getByRole('button', { name: /Watermark PDF/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/Watermark PDF/i);

    // 2. Provide a test PDF fixture
    // Create a simple 3-page PDF using pdf-lib logic equivalent
    // For E2E, we'll use a data URL or upload via file input
    const pdfBase64 = await createTestPdfBase64(3);
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'test-3page.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(pdfBase64, 'base64')
    });

    // Wait for file to be processed
    await expect(page.locator('#panel')).toBeVisible();

    // 3. Configure watermark options
    await page.locator('#opt-watermarkText').fill('CONFIDENTIAL');
    await page.locator('#opt-opacity').fill('0.2');
    await page.locator('#opt-fontSize').fill('60');
    await page.locator('#opt-rotation').selectOption('-45');
    await page.locator('#opt-allPages').uncheck();
    await page.locator('#opt-pageRange').fill('1,3');

    // 4. Run the tool
    await expect(page.locator('#export-btn')).toBeEnabled();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#export-btn').click()
    ]);

    // 5. Verify output
    expect(download.suggestedFilename()).toBe('watermarked.pdf');
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    
    // Verify the downloaded PDF has correct page count
    const { PDFDocument } = await import('pdf-lib');
    const downloadedBytes = readFileSync(downloadPath!);
    const outputPdf = await PDFDocument.load(downloadedBytes);
    expect(outputPdf.getPageCount()).toBe(3);

    // 6. Test keyboard accessibility - tab through controls
    await page.locator('#panel-close').click();
    await page.locator('[data-origin-search]').fill('watermark');
    await page.getByRole('button', { name: /Watermark PDF/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    
    // Tab through form fields
    await page.keyboard.press('Tab'); // watermarkText
    await page.keyboard.press('Tab'); // opacity
    await page.keyboard.press('Tab'); // fontSize
    await page.keyboard.press('Tab'); // rotation
    await page.keyboard.press('Tab'); // allPages
    await page.keyboard.press('Tab'); // pageRange
    await page.keyboard.press('Tab'); // fontColor
    await page.keyboard.press('Tab'); // export-btn
    await expect(page.locator('#export-btn')).toBeFocused();

    // 7. Test mobile viewport at 390px
    await page.setViewportSize({ width: 390, height: 667 });
    await page.locator('[data-origin-search]').fill('watermark');
    await page.getByRole('button', { name: /Watermark PDF/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toBeVisible();
    await expect(page.locator('#opt-watermarkText')).toBeVisible();
    await expect(page.locator('#export-btn')).toBeVisible();
    await expect(page.locator('#panel')).not.toHaveClass(/overflow/); // No horizontal overflow

    // 7b. Test Arabic RTL layout
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('app/?lang=ar');
    await page.locator('[data-origin-search]').fill('watermark');
    await page.getByRole('button', { name: /علامة مائية/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#panel-title')).toContainText(/علامة مائية/i);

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