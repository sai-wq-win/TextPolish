import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

async function buildSamplePdf(pageCount: number): Promise<Buffer> {
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pageCount; i++) {
    const p = doc.addPage([300, 400]);
    p.drawText(`Page ${i + 1}`, { x: 40, y: 340, size: 18, font });
  }
  return Buffer.from(await doc.save());
}

test.describe('Workbench: PDF Page Organizer (E1)', () => {
  test('lazy-loads workbench only on launch, performs mouse & keyboard operations, undo/redo, unsaved guard, and verified export', async ({ page }) => {
    const requestedUrls: string[] = [];
    const externalRequests: string[] = [];
    page.on('request', req => {
      const url = req.url();
      requestedUrls.push(url);
      if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    await page.goto('app/');
    await expect(page.locator('[data-origin-visible-count]')).toHaveText('93');

    // Home screen must NOT request workbench or pdf-lib/pdfjs chunks eagerly
    expect(requestedUrls.some(u => /workbench|host-|pdf-organizer-view|vendor-pdf/.test(u))).toBe(false);

    // 1. Launch from empty state -> shows choose PDF prompt, then open PDF inside workbench
    await page.locator('[data-origin-search]').fill('organizer');
    const launcher = page.getByRole('button', { name: /PDF Page Organizer/i }).and(page.locator('button.row'));
    await launcher.click();

    const wb = page.locator('[data-workbench-tool="pdf-organizer"]');
    await expect(wb).toBeVisible();
    await expect(wb.locator('[data-wb-empty]')).toBeVisible();

    const pdf3 = await buildSamplePdf(3);
    await wb.locator('[data-wb-file-input]').setInputFiles({
      name: 'sample-3.pdf',
      mimeType: 'application/pdf',
      buffer: pdf3
    });
    await expect(wb.locator('[data-wb-status-pages]')).toContainText('3 pages');
    await expect(wb.locator('[data-wb-fit-page]')).toHaveAttribute('aria-pressed', 'true');
    await expect(wb.locator('[data-wb-status-zoom]')).toContainText('Fit page');

    // Menu Bar (File, Edit, View, Page, Help) & Properties Inspector
    for (const menu of ['file', 'edit', 'view', 'page', 'help'] as const) {
      await expect(wb.locator(`[data-wb-menu="${menu}"]`)).toBeVisible();
    }
    const inspector = wb.locator('[data-wb-inspector]');
    await expect(inspector).toBeVisible();
    await expect(inspector).toContainText('0°');

    // 2. Rotate right, insert blank, duplicate, reorder with keyboard (Alt+ArrowUp) and button, delete, undo/redo
    await wb.locator('[data-wb-rotate-right]').click();
    await expect(wb.locator('[data-wb-status-changes]')).toContainText('1 changes');
    await expect(inspector).toContainText('90°');

    // Menu Bar action: Page -> Rotate left -> restores 0°
    await wb.locator('[data-wb-menu="page"]').click();
    await wb.getByRole('menuitem', { name: /Rotate left/i }).click();
    await expect(inspector).toContainText('0°');
    await wb.locator('[data-wb-undo]').click();
    await expect(wb.locator('[data-wb-status-changes]')).toContainText('1 changes');

    await wb.locator('[data-wb-insert-blank]').click();
    await expect(wb.locator('[data-wb-status-pages]')).toContainText('4 pages');

    await wb.locator('[data-wb-duplicate]').click();
    await expect(wb.locator('[data-wb-status-pages]')).toContainText('5 pages');

    // Keyboard reorder (Alt+ArrowUp) on focused page card
    const secondCard = wb.locator('.wb-page-card').nth(1);
    await secondCard.focus();
    await page.keyboard.press('Alt+ArrowUp');
    await expect(wb.locator('[data-wb-status-changes]')).toContainText('4 changes');

    // Undo and Redo
    await wb.locator('[data-wb-undo]').click();
    await expect(wb.locator('[data-wb-status-changes]')).toContainText('3 changes');
    await wb.locator('[data-wb-redo]').click();
    await expect(wb.locator('[data-wb-status-changes]')).toContainText('4 changes');

    // 3. Export & verify downloaded PDF with pdf-lib
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      wb.locator('[data-wb-export]').click()
    ]);
    expect(dl.suggestedFilename()).toBe('organized.pdf');
    const outBytes = readFileSync((await dl.path())!);
    const { PDFDocument } = await import('pdf-lib');
    const outPdf = await PDFDocument.load(outBytes);
    expect(outPdf.getPageCount()).toBe(5);
    await expect(wb.locator('.wb-export-note')).toContainText('Exported & verified 5 pages');

    // 4. Unsaved changes guard: make another change, attempt close -> confirm dialog -> Keep -> Discard
    await wb.locator('[data-wb-rotate-left]').click();
    await wb.locator('[data-wb-close]').click();
    await expect(wb.locator('[data-wb-keep]')).toBeVisible();
    await wb.locator('[data-wb-keep]').click();
    await expect(wb).toBeVisible();

    await wb.locator('[data-wb-close]').click();
    await wb.locator('[data-wb-discard]').click();
    await expect(wb).toHaveCount(0);

    // Focus restored to launcher
    await expect(launcher).toBeFocused();
    expect(externalRequests).toEqual([]);
  });

  test('handles 200-page PDF responsively, mobile 390px, Arabic RTL, and all 3 Origin themes', async ({ page }) => {
    await page.goto('app/');
    const pdf200 = await buildSamplePdf(200);
    await page.locator('[data-origin-search]').fill('organizer');
    await page.getByRole('button', { name: /PDF Page Organizer/i }).and(page.locator('button.row')).click();
    await page.locator('[data-origin-file-input]').setInputFiles([]);
    const wb = page.locator('[data-workbench-tool="pdf-organizer"]');
    await wb.locator('[data-wb-file-input]').setInputFiles({
      name: 'large-200.pdf',
      mimeType: 'application/pdf',
      buffer: pdf200
    });
    await expect(wb.locator('[data-wb-status-pages]')).toContainText('200 pages');

    // Only visible canvases should be rendered (well under 200)
    const renderedCanvases = await wb.locator('.wb-canvas-area canvas').count();
    expect(renderedCanvases).toBeLessThan(30);

    // Theme contrast checks & screenshots
    const outDir = path.resolve(process.cwd(), 'artifacts', 'workbench-review');
    for (const theme of ['light', 'dark', 'blueprint'] as const) {
      await page.evaluate(t => {
        document.documentElement.setAttribute('data-origin-theme', t);
      }, theme);
      const exportContrast = await wb.locator('[data-wb-export]').evaluate(el => {
        const s = getComputedStyle(el);
        const parse = (c: string) => {
          const m = c.match(/\d+/g)?.map(Number) ?? [0, 0, 0];
          const lin = (v: number) => {
            const x = v / 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * lin(m[0]) + 0.7152 * lin(m[1]) + 0.0722 * lin(m[2]);
        };
        const l1 = parse(s.color);
        const l2 = parse(s.backgroundColor);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      });
      expect(exportContrast).toBeGreaterThanOrEqual(4.5);
      await page.screenshot({ path: path.join(outDir, `workbench-${theme}.png`) });
    }

    // Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: path.join(outDir, 'workbench-mobile-390.png') });

    // Close & verify canvases released
    await wb.locator('[data-wb-close]').click();
    await expect(wb).toHaveCount(0);

    // Arabic RTL
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.locator('[data-lang-select]').first().selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.locator('[data-origin-search]').fill('PDF');
    await page.getByRole('button', { name: /منظم صفحات PDF/i }).and(page.locator('button.row')).click();
    await expect(wb).toBeVisible();
    await page.screenshot({ path: path.join(outDir, 'workbench-ar-rtl.png') });
  });

  test('works completely offline after initial service worker precache', async ({ page, context }) => {
    await page.goto('app/');
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });
    // Reload so SW controls the page
    await page.reload();
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    await context.setOffline(true);
    await page.reload();

    await page.locator('[data-origin-search]').fill('organizer');
    await page.getByRole('button', { name: /PDF Page Organizer/i }).and(page.locator('button.row')).click();
    const wb = page.locator('[data-workbench-tool="pdf-organizer"]');
    await expect(wb).toBeVisible();

    const pdf2 = await buildSamplePdf(2);
    await wb.locator('[data-wb-file-input]').setInputFiles({
      name: 'offline.pdf',
      mimeType: 'application/pdf',
      buffer: pdf2
    });
    await expect(wb.locator('[data-wb-status-pages]')).toContainText('2 pages');
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      wb.locator('[data-wb-export]').click()
    ]);
    expect(dl.suggestedFilename()).toBe('organized.pdf');
    await context.setOffline(false);
  });
});
