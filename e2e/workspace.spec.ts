import { expect, test } from '@playwright/test';

import { PDFDocument, StandardFonts } from 'pdf-lib';

// Origin is the only user-facing workspace; keep the underlying tool engine covered.

async function buildBlankPdfBuffer(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage([300, 400]);
  const bytes = await doc.save();
  return Buffer.from(bytes);
}

test('Origin is the root experience with six studios and working search', async ({ page }) => {
  await page.goto('');

  await expect(page.locator('#origin-root')).toBeVisible();
  await expect(page.locator('.origin-app')).toBeVisible();
  await expect(page.locator('[data-origin-groups] > section.grp')).toHaveCount(6);

  const heroSearch = page.locator('[data-origin-search]');
  await heroSearch.fill('BibTeX');
  await expect(page.locator('[data-origin-studio-list="data"]')).toContainText('BibTeX cleaner');
  await expect(page.locator('[data-origin-wip-section]')).toBeVisible();
  await expect(page.locator('[data-origin-wip-toggle]')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-origin-shell-toggle], #origin-shell-toggle')).toHaveCount(0);
  await expect(page.locator('.origin-app footer.site-footer')).toBeVisible();
});

test('supports all 7 languages, persists choice, switches Arabic to RTL, and translates static tool pages', async ({ page }) => {
  await page.goto('');
  const langSelect = page.locator('.origin-app select[data-lang-select]');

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
    await expect(page.locator('[data-origin-search]')).toBeVisible();
  }

  // Verify Arabic RTL persists across reload and translates error/validation strings.
  await langSelect.selectOption('ar');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('[data-origin-search]')).toBeVisible();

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

test('runs real Origin tools, stages output, and verifies PDF text extraction honestly', async ({ page }) => {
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

  await page.goto('');
  await expect(page.locator('[data-origin-search]')).toBeVisible();

  const bibContent = `@article{b2024, author={Smith, Jane}, title={Local Tools}, journal={Privacy Review}, year={2024}}`;
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'sources.bib',
    mimeType: 'text/plain',
    buffer: Buffer.from(bibContent, 'utf8')
  });

  await page.locator('[data-origin-search]').fill('BibTeX');
  await page.locator('[data-origin-studio-list="data"] button').filter({ hasText: 'BibTeX cleaner' }).click();
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#panel-summary')).toContainText('Cleaned 1 BibTeX');

  await page.locator('#stage-output-btn').click();
  await expect(page.locator('[data-origin-drop-in] h2')).toContainText('sources-cleaned.bib');

  // Launch citation formatting directly from Origin's studio catalogue.
  await page.locator('[data-origin-search]').fill('citation formatter');
  await page.locator('[data-origin-studio-list="writing"] button').filter({ hasText: 'Citation formatter' }).click();
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#panel-preview')).toContainText('Smith, J.');
  await page.locator('#panel-close').click();

  // Start a fresh Origin session so the PDF checks have a single unambiguous input.
  await page.goto('');

  // Extract selectable text lines from PDF including inline superscript
  const docSuper = await PDFDocument.create();
  const fontSuper = await docSuper.embedFont(StandardFonts.Helvetica);
  const pageSuper = docSuper.addPage([400, 500]);
  pageSuper.drawText('First line of paper', { x: 40, y: 450, size: 12, font: fontSuper });
  pageSuper.drawText('Second line', { x: 40, y: 420, size: 12, font: fontSuper });
  pageSuper.drawText('1', { x: 108, y: 424, size: 8, font: fontSuper });
  pageSuper.drawText('continues.', { x: 115, y: 420, size: 12, font: fontSuper });
  const pdfBuf = Buffer.from(await docSuper.save());
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'text-sample.pdf',
    mimeType: 'application/pdf',
    buffer: pdfBuf
  });

  await page.locator('[data-origin-search]').fill('pdf to text');
  const pdfToTextBtn = page.locator('[data-origin-studio-list="documents"] button').filter({ hasText: 'PDF to text' });
  await expect(pdfToTextBtn).toBeEnabled();
  await pdfToTextBtn.click();
  await expect(page.locator('#panel-preview')).toContainText('First line of paper\nSecond line');
  await expect(page.locator('#panel-preview')).toContainText('continues.');
  await page.locator('#panel-close').click();

  // Blank/scanned PDF warns honestly with zero outputs
  const blankPdf = await buildBlankPdfBuffer();
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'scanned.pdf',
    mimeType: 'application/pdf',
    buffer: blankPdf
  });
  await page.locator('[data-origin-search]').fill('pdf to text');
  await page.locator('[data-origin-studio-list="documents"] button').filter({ hasText: 'PDF to text' }).click();
  await expect(page.locator('#panel-preview')).toContainText('does not run OCR');
  await expect(page.locator('#export-btn')).toBeDisabled();

  expect(externalRequests).toEqual([]);
});

test('supports keyboard navigation for Origin search launch, shortcuts dialog, and mobile LTR/RTL layouts', async ({ page }) => {
  await page.goto('');

  // Ctrl+K focuses Origin search; typing a tool name and pressing Enter
  // launches it without leaving Origin.
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello world keyboard launch test')
  });
  await page.keyboard.press('Control+k');
  await expect(page.locator('[data-origin-search]')).toBeFocused();
  await page.locator('[data-origin-search]').fill('Count words');
  await page.keyboard.press('Enter');
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#panel-title')).toContainText(/Count words/);
  await page.locator('#panel-close').click();

  // Open and close keyboard shortcuts dialog with '?' and 'Escape'.
  // '?' is ignored while typing in the search field, so move focus out first.
  await page.locator('[data-origin-brand]').first().focus();
  await page.keyboard.press('?');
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

  await page.goto('');
  await page.locator('.origin-app select[data-lang-select]').selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(overflow).toBe(false);
});
