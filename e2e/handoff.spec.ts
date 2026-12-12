import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// Origin is the default full-viewport shell; these specs exercise the classic workspace.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
});


test('opens a tool deep link, highlights it, and asks for a file when none is selected', async ({ page }) => {
  await page.goto('app/#tool=merge-pdfs');

  await expect(page.locator('#view-title')).toHaveText('Tools');
  const mergeButton = page.locator('button[data-tool-id="merge-pdfs"]');
  await expect(mergeButton).toHaveClass(/is-highlighted/);
  await expect(page.locator('#tools-hint')).toHaveText('Add a file to start.');
});

test('shows one combined toast when adding a file larger than 50 MB', async ({ page }, testInfo) => {
  await page.goto('app/');
  await expect(page.locator('#hero-title')).toBeVisible();

  // Playwright limits inline buffers to 50 MB, so write the fixture to a temp path.
  const largeFile = testInfo.outputPath('large-notes.txt');
  await writeFile(largeFile, Buffer.alloc(51 * 1024 * 1024, 0x61));
  await page.locator('#file-input').setInputFiles(largeFile);

  const toast = page.locator('#toast');
  await expect(toast).toContainText('Added 1 file locally');
  await expect(toast).toContainText('over 50 MB');
});
