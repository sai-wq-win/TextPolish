import { expect, test } from '@playwright/test';
import path from 'node:path';

async function buildSamplePdf(pageCount: number): Promise<Buffer> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let i = 0; i < pageCount; i++) {
    const p = doc.addPage([612, 792]);
    p.drawRectangle({ x: 36, y: 36, width: 540, height: 720, borderWidth: 1.5, borderColor: rgb(0.2, 0.35, 0.65) });
    p.drawText(`Academic Manuscript — Page ${i + 1}`, { x: 64, y: 700, size: 20, font, color: rgb(0.1, 0.12, 0.2) });
    p.drawText(`Body text on page ${i + 1} for workbench visual verification.`, { x: 64, y: 650, size: 13, font, color: rgb(0.3, 0.35, 0.45) });
  }
  return Buffer.from(await doc.save());
}

test.describe('TextPolish Workbench Design System', () => {
  test('captures all required screenshots and verifies tokens, data-cat, themes, mobile 390px, RTL, and switches', async ({ page }) => {
    const outDir = path.resolve(process.cwd(), 'artifacts', 'workbench-redesign');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('app/');

    // 1. PDF Organizer (data-cat="documents-pdfs")
    await page.locator('[data-origin-search]').fill('organizer');
    await page.getByRole('button', { name: /PDF Page Organizer/i }).and(page.locator('button.row')).click();
    const pdfWb = page.locator('[data-workbench-tool="pdf-organizer"]');
    await expect(pdfWb).toBeVisible();
    await expect(pdfWb).toHaveAttribute('data-cat', 'documents-pdfs');

    const pdfBuf = await buildSamplePdf(3);
    await pdfWb.locator('[data-wb-file-input]').setInputFiles({
      name: 'manuscript.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuf
    });
    await expect(pdfWb.locator('[data-wb-status-pages]')).toContainText('3 pages');
    await expect(pdfWb.locator('.wb-canvas-frame canvas').first()).toBeVisible();
    await page.waitForTimeout(200);

    // Header 54px & 32px icon button check
    const headerHeight = await pdfWb.locator('.wb-header').evaluate(el => Math.round(el.getBoundingClientRect().height));
    expect(headerHeight).toBeGreaterThanOrEqual(52);
    expect(headerHeight).toBeLessThanOrEqual(56);
    const undoBtnHeight = await pdfWb.locator('[data-wb-undo]').evaluate(el => Math.round(el.getBoundingClientRect().height));
    expect(undoBtnHeight).toBe(32);

    await page.screenshot({ path: path.join(outDir, 'pdf-organizer-desktop.png') });
    await page.screenshot({ path: path.join(outDir, 'theme-light.png') });

    // Selected-page state (rotate page 2)
    await pdfWb.locator('.wb-page-card').nth(1).click();
    await pdfWb.locator('[data-wb-rotate-right]').click();
    await expect(pdfWb.locator('[data-wb-inspector]')).toContainText('90°');
    await page.screenshot({ path: path.join(outDir, 'pdf-organizer-selected-page.png') });

    // Dark & Blueprint themes
    await page.evaluate(() => document.documentElement.setAttribute('data-origin-theme', 'dark'));
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(outDir, 'theme-dark.png') });

    await page.evaluate(() => document.documentElement.setAttribute('data-origin-theme', 'blueprint'));
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(outDir, 'theme-blueprint.png') });

    await page.evaluate(() => document.documentElement.setAttribute('data-origin-theme', 'light'));

    // Menu dropdown & unsaved dialog screenshot
    await pdfWb.locator('[data-wb-menu="page"]').click();
    await expect(pdfWb.locator('.wb-menu-dropdown:not([hidden])')).toBeVisible();
    await page.screenshot({ path: path.join(outDir, 'dialogs-and-menus.png') });

    await pdfWb.locator('[data-wb-close]').click();
    await expect(pdfWb.locator('[data-wb-discard]')).toBeVisible();
    await pdfWb.locator('[data-wb-discard]').click();
    await expect(pdfWb).toHaveCount(0);

    // 2. Text Cleaner (data-cat="writing")
    await page.locator('[data-origin-search]').fill('clean text');
    await page.getByRole('button', { name: /^Clean text/ }).and(page.locator('button.row')).click();
    const cleanWb = page.locator('[data-workbench-tool="clean-text"]');
    await expect(cleanWb).toBeVisible();
    await expect(cleanWb).toHaveAttribute('data-cat', 'writing');
    await cleanWb.locator('[data-wb-sample]').click();
    await expect(cleanWb.locator('[data-wb-text-output]')).toContainText('"Straight quotes"');
    await page.screenshot({ path: path.join(outDir, 'text-cleaner.png') });
    await cleanWb.locator('[data-wb-close]').click();
    await cleanWb.locator('[data-wb-discard]').click();

    // 3. Remove Duplicate Lines / Line Sorter (data-cat="writing", switch controls)
    await page.locator('[data-origin-search]').fill('line');
    await page.getByRole('button', { name: /Line Tools/i }).and(page.locator('button.row')).click();
    const lineWb = page.locator('[data-workbench-tool="line-tools"]');
    await expect(lineWb).toBeVisible();
    await expect(lineWb).toHaveAttribute('data-cat', 'writing');
    await lineWb.locator('[data-wb-sample]').click();
    await lineWb.locator('[data-wb-opt-blank]').click();
    await lineWb.locator('[data-wb-opt-dedup]').selectOption('exact');
    await lineWb.locator('[data-wb-opt-sort]').selectOption('asc');
    const numSwitch = lineWb.locator('[data-wb-opt-numbers]');
    await expect(numSwitch).toHaveAttribute('role', 'switch');
    await expect(numSwitch).toHaveAttribute('aria-checked', 'false');
    await numSwitch.click();
    await expect(numSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(lineWb.locator('[data-wb-text-output]')).toContainText('1. alpha');
    await page.screenshot({ path: path.join(outDir, 'remove-duplicate-lines.png') });
    await lineWb.locator('[data-wb-close]').click();
    await lineWb.locator('[data-wb-discard]').click();

    // 4. Data Workbench: CSV <-> JSON & JSON Formatter (data-cat="utilities")
    await page.locator('[data-origin-search]').fill('csv');
    await page.getByRole('button', { name: /CSV <-> JSON/i }).and(page.locator('button.row')).click();
    const csvWb = page.locator('[data-workbench-tool="csv-json"]');
    await expect(csvWb).toBeVisible();
    await expect(csvWb).toHaveAttribute('data-cat', 'utilities');
    await csvWb.locator('[data-wb-sample]').click();
    await expect(csvWb.locator('.wb-data-table tbody tr')).toHaveCount(3);
    await page.screenshot({ path: path.join(outDir, 'data-workbench-csv-json.png') });

    // Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: path.join(outDir, 'mobile-390x844.png') });
    await csvWb.locator('[data-wb-close]').click();
    await csvWb.locator('[data-wb-discard]').click();

    // JSON Formatter (Tree view)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('[data-origin-search]').fill('json formatter');
    await page.getByRole('button', { name: /JSON Formatter/i }).and(page.locator('button.row')).click();
    const jsonWb = page.locator('[data-workbench-tool="json-format"]');
    await expect(jsonWb).toBeVisible();
    await jsonWb.locator('[data-wb-sample]').click();
    await expect(jsonWb.locator('.wb-tree-view')).toBeVisible();
    await page.screenshot({ path: path.join(outDir, 'data-workbench-json-format.png') });
    await jsonWb.locator('[data-wb-close]').click();
    await jsonWb.locator('[data-wb-discard]').click();

    // 5. Arabic RTL
    await page.locator('[data-lang-select]').first().selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.locator('[data-origin-search]').fill('PDF');
    await page.getByRole('button', { name: /منظم صفحات PDF/i }).and(page.locator('button.row')).click();
    await expect(pdfWb).toBeVisible();
    await page.screenshot({ path: path.join(outDir, 'arabic-rtl.png') });
  });
});
