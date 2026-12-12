import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// Origin is the only user-facing workspace; drive tools through the Origin surface.


test('opens a tool deep link, preselects it, and prompts for matching files', async ({ page }) => {
  await page.goto('app/#tool=merge-pdfs');

  await expect(page.locator('[data-origin-search]')).toBeVisible();
  await expect(page.locator('#toast')).toContainText('Highlighted "Merge PDFs"');
  await expect(
    page.getByRole('button', { name: /^Merge PDFs/ }).and(page.locator('button.row'))
  ).toBeVisible();
});

test('shows one combined toast when adding a file larger than 50 MB', async ({ page }, testInfo) => {
  await page.goto('app/');
  await expect(page.locator('[data-origin-search]')).toBeVisible();

  // Playwright limits inline buffers to 50 MB, so write the fixture to a temp path.
  const largeFile = testInfo.outputPath('large-notes.txt');
  await writeFile(largeFile, Buffer.alloc(51 * 1024 * 1024, 0x61));
  await page.locator('[data-origin-file-input]').setInputFiles(largeFile);

  const toast = page.locator('#toast');
  await expect(toast).toContainText('Added 1 file locally');
  await expect(toast).toContainText('over 50 MB');
});
