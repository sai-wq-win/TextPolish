import { expect, test, type Page } from '@playwright/test';

import { PDFDocument } from 'pdf-lib';

// Origin is the only user-facing workspace; the classic dashboard widgets
// (Continue / Popular-by-role / sidebar) are internal compatibility only.
// These specs cover the Origin equivalents: the recent-tools ribbon, mixed
// drop filtering, and mobile keyboard/RTL behaviour.

const recentTools = [
  { toolId: 'clean-text', toolName: 'Clean text' },
  { toolId: 'count-words', toolName: 'Count words' },
  { toolId: 'citation-formatter', toolName: 'Citation formatter' },
  { toolId: 'text-diff', toolName: 'Text diff' }
];

async function seedRecentHistory(page: Page, count: number): Promise<void> {
  // Origin's recent ribbon reads the localStorage recent-tools list
  // (newest first), not the classic IndexedDB recent store.
  const ids = recentTools.slice(0, count).map(tool => tool.toolId);
  await page.evaluate(items => {
    localStorage.setItem('textpolish-recent-tools', JSON.stringify(items));
  }, ids);
}

async function refreshRecentRibbon(page: Page, count: number): Promise<void> {
  await seedRecentHistory(page, count);
  await page.reload();
  await expect(page.locator('[data-origin-recent-chips] button.chip')).toHaveCount(count);
}

test('hides the recent ribbon without eligible history and shows popular tag shortcuts', async ({ page }) => {
  await page.goto('app/');

  await expect(page.locator('[data-origin-recent]')).toBeHidden();
  await expect(page.locator('[data-origin-footer-tags] button').first()).toBeVisible();
});

test('surfaces one to four recent tools as chips and opens the selected tool', async ({
  page
}) => {
  await page.goto('app/');

  for (const count of [1, 2, 3]) {
    await refreshRecentRibbon(page, count);
  }

  await refreshRecentRibbon(page, 4);
  await expect(page.locator('[data-origin-recent]')).toBeVisible();

  // Opening a recent tool with a compatible file seeded runs the real panel.
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'draft.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('  hello   world  ')
  });
  await page.locator('[data-origin-recent-chips] button.chip').first().click();
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#panel-title')).toContainText(/Clean text/);
});

test('reports mixed-category drops and filters compatible tools to the selected files', async ({ page }) => {
  await page.goto('app/');
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 400]);
  const pdfBytes = Array.from(await pdf.save());

  // Drop a PDF + TXT pair on the Origin surface (window-level drop handling).
  await page.evaluate(bytes => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(
      new File([new Uint8Array(bytes)], 'paper.pdf', { type: 'application/pdf' })
    );
    dataTransfer.items.add(new File(['A short note'], 'notes.txt', { type: 'text/plain' }));
    window.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer })
    );
  }, pdfBytes);

  // First-category (PDF) files are auto-selected; the toast reports the mix.
  await expect(page.locator('[data-origin-drop-in] h2')).toContainText('paper.pdf');
  await expect(page.locator('#toast')).toContainText('not selected');
  // Compatible tools are filtered to the selected PDF; Text diff needs two
  // text files, so it must not be offered for this selection.
  await expect(page.locator('[data-origin-drop-in]')).not.toContainText('Text diff');
  await expect(
    page.getByRole('button', { name: /^Extract pages/ }).and(page.locator('button.row'))
  ).toBeVisible();
});

test('keeps header keyboard navigation reachable and avoids horizontal overflow in Arabic RTL at mobile width', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('app/');

  // Tab order reaches the Origin header controls with visible focus.
  await page.keyboard.press('Tab');
  await expect(page.locator('a.skip-link')).toBeFocused();
  await page.keyboard.press('Tab');
  const brand = page.locator('[data-origin-brand]').first();
  await expect(brand).toBeFocused();
  expect(await brand.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');

  await page.locator('.origin-app select[data-lang-select]').selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
});
