import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

async function buildTextPdfBuffer(lines: string[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([400, 500]);
  let y = 450;
  for (const line of lines) {
    page.drawText(line, { x: 40, y, size: 14, font });
    y -= 28;
  }
  const bytes = await doc.save();
  return Buffer.from(bytes);
}

test('progressive discovery on landing page, favourites, and explore-all toggle', async ({ page }) => {
  await page.goto('');

  // First-time visitors see a restrained subset rather than all 18 tools at once.
  const initialRows = page.locator('#landing-tools-root .tool-row');
  await expect(initialRows).toHaveCount(4);

  // Audience filter updates contextual tool suggestions.
  await page.getByRole('button', { name: 'Researchers' }).click();
  const researcherRows = await initialRows.count();
  expect(researcherRows).toBeGreaterThan(0);
  expect(researcherRows).toBeLessThanOrEqual(5);

  // Explore all 18 tools expands the full catalogue.
  await page.getByRole('button', { name: /Explore all 18 tools/i }).click();
  await expect(initialRows).toHaveCount(18);

  // Save a favourite and verify it persists after reload.
  const firstFav = page.locator('#landing-tools-root .fav-btn').first();
  await firstFav.click();
  await expect(firstFav).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expect(page.locator('.entry-saved-strip')).toContainText('Saved favourites');

  // GitHub link is present in footer and support section; empty donation URL remains hidden.
  await expect(page.locator('footer a[href="https://github.com/sai-wq-win/TextPolish"]')).toBeVisible();
  await expect(page.locator('#support-donate-link')).toBeHidden();
});

test('supports all 7 languages, persists choice, and switches Arabic to RTL', async ({ page }) => {
  await page.goto('app/');
  const langSelect = page.locator('header select[data-lang-select]');

  const cases: Array<{ code: string; dir: 'ltr' | 'rtl'; expectedHeading: string }> = [
    { code: 'ja', dir: 'ltr', expectedHeading: 'ホーム' },
    { code: 'ko', dir: 'ltr', expectedHeading: '홈' },
    { code: 'zh-CN', dir: 'ltr', expectedHeading: '首页' },
    { code: 'ar', dir: 'rtl', expectedHeading: 'الرئيسية' },
    { code: 'fr', dir: 'ltr', expectedHeading: 'Accueil' },
    { code: 'es', dir: 'ltr', expectedHeading: 'Inicio' },
    { code: 'en', dir: 'ltr', expectedHeading: 'Home' }
  ];

  for (const c of cases) {
    await langSelect.selectOption(c.code);
    await expect(page.locator('html')).toHaveAttribute('lang', c.code);
    await expect(page.locator('html')).toHaveAttribute('dir', c.dir);
    await expect(page.locator('#view-title')).toHaveText(c.expectedHeading);
  }

  // Verify Arabic RTL persists across reload.
  await langSelect.selectOption('ar');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('#view-title')).toHaveText('الرئيسية');
});

test('runs guided workflow, stages cleaned BibTeX output, and extracts PDF text lines', async ({ page }) => {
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

  // Launch guided workflow for references.
  await page.goto('app/#workflow=clean-references');
  await expect(page.locator('#workflow-bar')).toBeVisible();
  await expect(page.locator('#workflow-bar')).toContainText('Clean and organise references');

  const bibContent = `@article{b2024, author={Smith, Jane}, title={Local Tools}, journal={Privacy Review}, year={2024}}`;
  await page.locator('#file-input').setInputFiles({
    name: 'sources.bib',
    mimeType: 'text/plain',
    buffer: Buffer.from(bibContent, 'utf8')
  });

  // Step 1: BibTeX cleaner
  await page.locator('#workflow-bar .workflow-step-btn').first().click();
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#panel-summary')).toContainText('Cleaned 1 BibTeX entry');

  // Stage cleaned output into workspace for the next step.
  await page.locator('#stage-output-btn').click();
  await expect(page.locator('#file-list')).toContainText('sources-cleaned.bib');

  // Test pdf-to-text preserves line structure with zero external requests.
  const pdfBuf = await buildTextPdfBuffer(['First line of paper', 'Second line of paper']);
  await page.locator('#file-input').setInputFiles({
    name: 'text-sample.pdf',
    mimeType: 'application/pdf',
    buffer: pdfBuf
  });

  const pdfToTextBtn = page.locator('button[data-tool-id="pdf-to-text"]');
  await expect(pdfToTextBtn).toBeEnabled();
  await pdfToTextBtn.click();
  await expect(page.locator('#panel-preview')).toContainText('First line of paper\nSecond line of paper');
  expect(externalRequests).toEqual([]);
});

test('maintains clean mobile layout without horizontal overflow in LTR and Arabic RTL', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('');
  let overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(overflow).toBe(false);

  await page.goto('app/');
  await page.locator('header select[data-lang-select]').selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(overflow).toBe(false);
});
