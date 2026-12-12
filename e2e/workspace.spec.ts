import { expect, test } from '@playwright/test';

import { PDFDocument, StandardFonts } from 'pdf-lib';

// Origin is the default full-viewport shell; these specs exercise the classic workspace.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
});

async function buildBlankPdfBuffer(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage([300, 400]);
  const bytes = await doc.save();
  return Buffer.from(bytes);
}

test('dashboard hero search, 6 workspace cards, recently used strip, and favourites view', async ({ page }) => {
  await page.goto('');

  await expect(page.locator('.workspace-card')).toHaveCount(6);

  // Hero search surfaces tools, workflows, and templates cleanly.
  const heroSearch = page.locator('#hero-search');
  await heroSearch.fill('BibTeX');
  await expect(page.locator('#hero-search-results .hero-search-item').first()).toContainText('BibTeX cleaner');

  // Toggle Recently used drawer cleanly.
  const recentTrigger = page.locator('.recent-strip-trigger');
  await expect(recentTrigger).toHaveAttribute('aria-expanded', 'false');
  await recentTrigger.click();
  await expect(recentTrigger).toHaveAttribute('aria-expanded', 'true');

  await expect(page.locator('footer a[href="https://github.com/sai-wq-win/TextPolish"]')).toBeVisible();

  // Star a tool in /app/ and verify it appears under the Favorites sidebar view.
  await page.goto('app/#view=tools');
  const firstFav = page.locator('#workbench-results .fav-btn').first();
  await firstFav.click();
  await expect(firstFav).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.sidebar button[data-view="favorites"]').click();
  await expect(page.locator('#favorites-card')).toBeVisible();
  await expect(page.locator('#favorites-list .tool-btn')).toHaveCount(1);
});

test('supports all 7 languages, persists choice, switches Arabic to RTL, and translates static tool pages', async ({ page }) => {
  await page.goto('app/');
  const langSelect = page.locator('.topbar select[data-lang-select]');

  const cases: Array<{ code: string; dir: 'ltr' | 'rtl'; expectedHeading: string }> = [
    { code: 'ja', dir: 'ltr', expectedHeading: '文書と向き合う、より良い作業空間。' },
    { code: 'ko', dir: 'ltr', expectedHeading: '문서를 다루는 더 나은 방법.' },
    { code: 'zh-CN', dir: 'ltr', expectedHeading: '更专注于文档的工作方式。' },
    { code: 'ar', dir: 'rtl', expectedHeading: 'طريقة أفضل للعمل مع المستندات.' },
    { code: 'fr', dir: 'ltr', expectedHeading: 'Une meilleure façon de travailler vos documents.' },
    { code: 'es', dir: 'ltr', expectedHeading: 'Una mejor forma de trabajar con documentos.' },
    { code: 'en', dir: 'ltr', expectedHeading: 'A better way to work with documents.' }
  ];

  for (const c of cases) {
    await langSelect.selectOption(c.code);
    await expect(page.locator('html')).toHaveAttribute('lang', c.code);
    await expect(page.locator('html')).toHaveAttribute('dir', c.dir);
    await expect(page.locator('#hero-title')).toHaveText(c.expectedHeading);
  }

  // Verify Arabic RTL persists across reload and translates error/validation strings.
  await langSelect.selectOption('ar');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('#hero-title')).toHaveText('طريقة أفضل للعمل مع المستندات.');

  // Verify static tool guide page also renders in Arabic RTL cleanly, including FAQ heading.
  await page.goto('tools/count-words/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('h1')).toHaveText('عدّ الكلمات');
  await expect(page.locator('#tool-faq-heading')).toHaveText('الأسئلة الشائعة');

  // Reset to English so subsequent specs aren't affected within same context.
  // Static tool pages use .site-header (single header select there).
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
  await page.locator('.topbar select[data-lang-select]').selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(overflow).toBe(false);
});
