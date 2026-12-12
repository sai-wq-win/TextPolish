import { expect, test } from '@playwright/test';

import { strToU8, zipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';

// Origin is the default full-viewport shell; these specs exercise the classic workspace.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
});

function makeMinimalDocx(text: string): Buffer {
  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>` +
    `<w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`;
  const contentTypes =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `</Types>`;
  const rels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;
  const zipped = zipSync({
    '[Content_Types].xml': strToU8(contentTypes),
    '_rels/.rels': strToU8(rels),
    'word/document.xml': strToU8(documentXml)
  });
  return Buffer.from(zipped);
}

async function makeMultiPagePdf(dims: Array<[number, number]>): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (const [w, h] of dims) {
    const page = doc.addPage([w, h]);
    page.drawText(`Page ${doc.getPageCount()} (${w}x${h})`, { x: 24, y: h - 48, size: 14 });
  }
  return Buffer.from(await doc.save());
}

test.describe('Universal Live Document Preview System', () => {
  test('shows immediate original PDF preview, live rotated output PDF, side-by-side comparison, and split ZIP inspection', async ({
    page
  }) => {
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
    const pdfBuf = await makeMultiPagePdf([
      [300, 460],
      [300, 460]
    ]);
    await page.locator('#file-input').setInputFiles({
      name: 'manuscript.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuf
    });

    // 1. Immediate original document preview on upload
    const origCard = page.locator('#original-preview-card');
    await expect(origCard).toBeVisible();
    await expect(origCard.locator('.pdf-page-indicator')).toHaveText('Page 1 of 2', { timeout: 15_000 });
    await expect(origCard.locator('canvas.pdf-page-canvas')).toBeVisible();
    await origCard.getByRole('button', { name: 'Next page' }).click();
    await expect(origCard.locator('.pdf-page-indicator')).toHaveText('Page 2 of 2');

    // 2. Open Rotate & delete pages -> real output PDF canvas + live rotation + Compare mode
    await page.locator('button[data-tool-id="rotate-delete-pages"]').click();
    await expect(page.locator('#panel')).toBeVisible();
    const outMount = page.locator('#panel-preview-stage .preview-visual-mount');
    const outCanvas = outMount.locator('.pdf-canvas-viewport canvas.pdf-page-canvas');
    await expect(outCanvas).toBeVisible({ timeout: 15_000 });
    await expect(outMount.locator('.pdf-status-note')).toBeHidden({ timeout: 15_000 });

    // Default rotation option on rotate-delete-pages is 90°, so 300x460 input renders landscape output
    const beforeBox = await outCanvas.boundingBox();
    expect(beforeBox).not.toBeNull();
    expect(beforeBox!.width).toBeGreaterThan(beforeBox!.height);

    // Changing rotation to 0° updates the live canvas immediately to portrait
    await page.locator('#opt-rotation').selectOption('0');
    await expect
      .poll(async () => {
        const box = await outCanvas.boundingBox();
        return box ? box.height > box.width : false;
      }, { timeout: 10_000 })
      .toBe(true);

    // Switch back to 90° and verify side-by-side Compare mode (Original portrait vs Proposed Output landscape)
    await page.locator('#opt-rotation').selectOption('90');
    await page.locator('#panel-preview-stage button[data-preview-tab="compare"]').click();
    await expect(page.locator('.compare-split-grid .pdf-canvas-viewport canvas.pdf-page-canvas')).toHaveCount(2, {
      timeout: 10_000
    });

    await page.locator('#panel-close').click();

    // 3. Split PDF inspects generated ZIP entries directly
    await page.locator('button[data-tool-id="split-pdf"]').click();
    await expect(page.locator('#panel')).toBeVisible();
    const artifactSelect = page.locator('.preview-artifact-select');
    await expect(artifactSelect).toBeVisible({ timeout: 10_000 });
    await expect(artifactSelect.locator('option')).toHaveCount(2);
    await expect(page.locator('#panel-preview-stage .preview-visual-mount canvas.pdf-page-canvas')).toBeVisible({ timeout: 15_000 });
    await page.locator('#panel-close').click();

    expect(externalRequests).toEqual([]);
  });

  test('renders Template Studio genuine PDF preview, switches fidelity on DOCX, and stays responsive on mobile 390px', async ({
    page
  }) => {
    await page.goto('app/#tool=template-studio');
    await expect(page.locator('#panel')).toBeVisible();

    // Default PDF output renders genuine PDF canvas and Exact preview pill
    await expect(page.locator('.preview-pill.is-exact')).toBeVisible();
    await expect(page.locator('#panel-preview-stage .preview-visual-mount canvas.pdf-page-canvas')).toBeVisible({ timeout: 15_000 });

    // Switching to DOCX switches to approximate rich document preview
    await page.locator('#opt-exportFormat').selectOption('docx');
    await expect(page.locator('.preview-pill.is-approx')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#panel-preview')).toContainText('IMRaD Research Paper Blueprint');

    // Mobile 390px check inside open two-panel workspace
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);
  });

  test('provides before/after text comparison for Clean text without altering original file', async ({ page }) => {
    await page.goto('app/');
    await page.locator('#file-input').setInputFiles({
      name: 'messy.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('  Hello   world  \n\n\n  “Smart quotes”  ', 'utf8')
    });

    await page.locator('button[data-tool-id="clean-text"]').click();
    await expect(page.locator('#panel')).toBeVisible();
    await page.locator('#panel-preview-stage button[data-preview-tab="compare"]').click();
    await expect(page.locator('.compare-split-grid')).toBeVisible();
    await expect(page.locator('.compare-text-box').first()).toContainText('“Smart quotes”');
    await expect(page.locator('.compare-text-box').nth(1)).toContainText('"Smart quotes"');
  });

  test('keeps the original-file tab content when a slower earlier render resolves late', async ({ page }) => {
    // Delay the lazily loaded DOCX parser so the first file's render is guaranteed to be slow.
    await page.route(/vendor-mammoth-.*\.js$/, async route => {
      await new Promise(resolve => setTimeout(resolve, 1200));
      await route.continue();
    });

    await page.goto('app/');
    await page.locator('#file-input').setInputFiles([
      {
        name: 'first.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: makeMinimalDocx('DOCX ORIGINAL CONTENT')
      },
      { name: 'second.txt', mimeType: 'text/plain', buffer: Buffer.from('TXT SELECTED CONTENT', 'utf8') }
    ]);

    // Only the DOCX (first category) is auto-selected; add the TXT file to the selection.
    await page.locator('#file-list li[data-file-id]').nth(1).locator('input.file-check').check();
    const tabs = page.locator('#original-preview-mount .orig-file-tabs button');
    await expect(tabs).toHaveCount(2);

    // Switch to the TXT tab while the delayed DOCX render is still in flight.
    await tabs.nth(1).click();
    const textBox = page.locator('#original-preview-mount .orig-text-box');
    await expect(textBox).toContainText('TXT SELECTED CONTENT');

    // Once the stale DOCX render resolves it must not replace the selected TXT tab.
    await page.waitForTimeout(1600);
    await expect(textBox).toContainText('TXT SELECTED CONTENT');
    await expect(textBox).not.toContainText('DOCX ORIGINAL CONTENT');
  });

  test('rejects a high-ratio generated ZIP in the worker while keeping the interface responsive', async ({
    page
  }) => {
    await page.goto('app/');
    await page.evaluate(() => {
      document.body.dataset.responsiveTicks = '0';
      window.setInterval(() => {
        document.body.dataset.responsiveTicks = String(
          Number(document.body.dataset.responsiveTicks ?? 0) + 1
        );
      }, 10);
    });
    await page.locator('#file-input').setInputFiles({
      name: 'repeated.txt',
      mimeType: 'text/plain',
      buffer: Buffer.alloc(1024 * 1024, 65)
    });
    await page.locator('button[data-tool-id="submission-pack"]').click();
    await expect(page.locator('#panel-preview')).toContainText('100:1', { timeout: 15_000 });
    await page.waitForTimeout(100);

    const ticks = Number(await page.locator('body').getAttribute('data-responsive-ticks'));
    expect(ticks).toBeGreaterThan(5);
  });
});
