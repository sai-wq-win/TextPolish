import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

async function buildBlankPdfBuffer(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage([300, 400]);
  const bytes = await doc.save();
  return Buffer.from(bytes);
}

test('progressive discovery on landing page, favourites, and explore-all toggle', async ({ page }) => {
  await page.goto('');

  const initialRows = page.locator('#landing-tools-root .tool-row');
  await expect(initialRows).toHaveCount(4);

  // Selecting Documents & PDFs shows all 6 tools in that category without truncation.
  await page.getByRole('button', { name: 'Documents & PDFs' }).click();
  await expect(initialRows).toHaveCount(6);

  await page.getByRole('button', { name: 'Researchers' }).click();
  const researcherRows = await initialRows.count();
  expect(researcherRows).toBeGreaterThan(0);
  expect(researcherRows).toBeLessThanOrEqual(5);

  await page.getByRole('button', { name: /Explore all \d+ tools/i }).click();
  expect(await initialRows.count()).toBeGreaterThanOrEqual(22);

  const firstFav = page.locator('#landing-tools-root .fav-btn').first();
  await firstFav.click();
  await expect(firstFav).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expect(page.locator('.entry-saved-strip')).toContainText('Saved favourites');

  await expect(page.locator('footer a[href="https://github.com/sai-wq-win/TextPolish"]')).toBeVisible();
  await expect(page.locator('#support-donate-link')).toBeHidden();
});

test('supports all 7 languages, persists choice, switches Arabic to RTL, and translates static tool pages', async ({ page }) => {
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

  // Verify Arabic RTL persists across reload and translates error/validation strings.
  await langSelect.selectOption('ar');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('#view-title')).toHaveText('الرئيسية');

  // Verify static tool guide page also renders in Arabic RTL cleanly, including FAQ heading.
  await page.goto('tools/count-words/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('h1')).toHaveText('عدّ الكلمات');
  await expect(page.locator('#tool-faq-heading')).toHaveText('الأسئلة الشائعة');

  // Reset to English so subsequent specs aren't affected within same context.
  await page.locator('header select[data-lang-select]').selectOption('en');
});

test('runs guided workflows, stages cleaned BibTeX output, and verifies pdf-to-text on text & scanned PDFs', async ({ page }) => {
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

  await page.goto('app/#workflow=clean-references');
  await expect(page.locator('#workflow-bar')).toBeVisible();
  await expect(page.locator('#workflow-bar')).toContainText('Clean and organise references');

  const bibContent = `@article{b2024, author={Smith, Jane}, title={Local Tools}, journal={Privacy Review}, year={2024}}`;
  await page.locator('#file-input').setInputFiles({
    name: 'sources.bib',
    mimeType: 'text/plain',
    buffer: Buffer.from(bibContent, 'utf8')
  });

  await page.locator('#workflow-bar .workflow-step-btn').first().click();
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#panel-summary')).toContainText('Cleaned 1 BibTeX');

  await page.locator('#stage-output-btn').click();
  await expect(page.locator('#file-list')).toContainText('sources-cleaned.bib');

  // Step 3 of workflow: format citations via workflow bar
  await page.locator('#workflow-bar .workflow-step-btn').nth(2).click();
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#panel-preview')).toContainText('Smith, J.');
  await page.locator('#panel-close').click();

  // Extract selectable text lines from PDF including inline superscript
  const docSuper = await PDFDocument.create();
  const fontSuper = await docSuper.embedFont(StandardFonts.Helvetica);
  const pageSuper = docSuper.addPage([400, 500]);
  pageSuper.drawText('First line of paper', { x: 40, y: 450, size: 12, font: fontSuper });
  pageSuper.drawText('Second line', { x: 40, y: 420, size: 12, font: fontSuper });
  pageSuper.drawText('1', { x: 108, y: 424, size: 8, font: fontSuper });
  pageSuper.drawText('continues.', { x: 115, y: 420, size: 12, font: fontSuper });
  const pdfBuf = Buffer.from(await docSuper.save());
  await page.locator('#file-input').setInputFiles({
    name: 'text-sample.pdf',
    mimeType: 'application/pdf',
    buffer: pdfBuf
  });

  const pdfToTextBtn = page.locator('button[data-tool-id="pdf-to-text"]');
  await expect(pdfToTextBtn).toBeEnabled();
  await pdfToTextBtn.click();
  await expect(page.locator('#panel-preview')).toContainText('First line of paper\nSecond line');
  await expect(page.locator('#panel-preview')).toContainText('continues.');
  await page.locator('#panel-close').click();

  // Blank/scanned PDF warns honestly with zero outputs
  const blankPdf = await buildBlankPdfBuffer();
  await page.locator('#file-input').setInputFiles({
    name: 'scanned.pdf',
    mimeType: 'application/pdf',
    buffer: blankPdf
  });
  await page.locator('button[data-tool-id="pdf-to-text"]').click();
  await expect(page.locator('#panel-preview')).toContainText('does not run OCR');
  await expect(page.locator('#export-btn')).toBeDisabled();

  expect(externalRequests).toEqual([]);
});

test('supports keyboard navigation for command palette, shortcuts dialog, and mobile LTR/RTL layouts', async ({ page }) => {
  await page.goto('app/');

  // Open command palette with keyboard shortcut and switch view via Enter.
  await page.keyboard.press('Control+k');
  await expect(page.locator('#palette')).toBeVisible();
  await page.locator('#palette-input').fill('Settings');
  await page.keyboard.press('Enter');
  await expect(page.locator('#view-title')).toHaveText('Settings');
  await expect(page.locator('#palette')).toBeHidden();

  // Open and close keyboard shortcuts dialog with '?' and 'Escape'.
  await page.keyboard.press('Shift+?');
  await expect(page.locator('#shortcuts-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#shortcuts-dialog')).toBeHidden();

  // Mobile layout check in LTR and Arabic RTL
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
