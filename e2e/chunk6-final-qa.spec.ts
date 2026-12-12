import { expect, test, type Page } from '@playwright/test';

import { PDFDocument } from 'pdf-lib';

// Origin is the only user-facing workspace; drive tools through the Origin surface.
async function launchOriginTool(page: Page, name: RegExp): Promise<void> {
  await page.getByRole('button', { name }).and(page.locator('button.row')).click();
}

test.describe('Chunk 6 Web Workers, Multilingual Studios & Arabic RTL Final Verification', () => {
  test('executes Split PDF and large 300-line Text diff via Web Worker cleanly under worker-src self CSP', async ({
    page
  }) => {
    const errors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', err => errors.push(err.message));

    await page.goto('app/');

    // 1) Multi-page Split PDF (ZIP built via Web Worker fflate)
    const pdf = await PDFDocument.create();
    pdf.addPage([300, 400]);
    pdf.addPage([300, 400]);
    const pdfBuf = Buffer.from(await pdf.save());

    await page.locator('[data-origin-file-input]').setInputFiles({
      name: 'split-worker.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuf
    });
    await launchOriginTool(page, /^Split PDF/);
    await expect(page.locator('#panel-summary')).toContainText('2');
    const zipDl = page.waitForEvent('download');
    await page.locator('#export-btn').click();
    const zip = await zipDl;
    expect(zip.suggestedFilename()).toBe('split-worker-pages.zip');
    await expect(page.locator('#panel')).toBeHidden();

    // 2) Large 300-line Text Diff (>200 lines threshold triggers off-thread worker diff)
    const draftA = Array.from({ length: 300 }, (_, i) => `Paragraph line ${i + 1}`).join('\n');
    const draftB = Array.from({ length: 300 }, (_, i) =>
      i === 149 ? 'Paragraph line 150 EDITED IN WORKER' : `Paragraph line ${i + 1}`
    ).join('\n');

    await page.locator('[data-origin-file-input]').setInputFiles([
      { name: 'draft-v1.txt', mimeType: 'text/plain', buffer: Buffer.from(draftA, 'utf8') },
      { name: 'draft-v2.txt', mimeType: 'text/plain', buffer: Buffer.from(draftB, 'utf8') }
    ]);
    await launchOriginTool(page, /^Text diff/);
    await expect(page.locator('#panel-summary')).toContainText('+1');
    await expect(page.locator('#panel-preview')).toContainText('EDITED IN WORKER');

    expect(errors).toEqual([]);
  });

  test('switches all 7 languages cleanly and renders 1.1 studios in Arabic RTL on 390px mobile without overflow', async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('app/');

    const langSelect = page.locator('.origin-app select[data-lang-select]');
    for (const code of ['ja', 'ko', 'zh-CN', 'fr', 'es', 'ar']) {
      await langSelect.selectOption(code);
      await expect(page.locator('html')).toHaveAttribute('lang', code);
    }

    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

    // Origin search replaces the hidden classic palette: seed a PDF, search ATS,
    // and launch the matching tool without leaving the Origin surface.
    const pdf = await PDFDocument.create();
    pdf.addPage([300, 400]);
    await page.locator('[data-origin-file-input]').setInputFiles({
      name: 'resume.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await pdf.save())
    });
    await page.locator('[data-origin-search]').fill('ATS');
    // The ATS row is identified by its language-independent io tag, not its
    // localized title (other rows can also match the search query).
    const atsRow = page.locator('[data-origin-groups] button.row', { hasText: 'resume>audit' });
    await expect(atsRow).toBeVisible();
    await atsRow.click();
    await expect(page.locator('#panel')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);

    await page.locator('#panel-close').click();
    await langSelect.selectOption('en');
  });
});
