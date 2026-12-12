import { expect, test, type Page } from '@playwright/test';

// Origin is the only user-facing workspace; drive tools through the Origin surface.
async function launchOriginTool(page: Page, name: RegExp): Promise<void> {
  await page.getByRole('button', { name }).and(page.locator('button.row')).click();
}


test('warns about a renamed file while retaining extension-based tool compatibility', async ({
  page
}) => {
  await page.goto('app/');
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'renamed.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  });

  // The file is accepted by extension (.pdf), so PDF tools stay available in Origin.
  await expect(page.locator('[data-origin-drop-in] h2')).toContainText('renamed.pdf');
  await expect(
    page.getByRole('button', { name: /^Remove PDF metadata/ }).and(page.locator('button.row'))
  ).toBeVisible();

  // Launching proves the engine receives the file by extension and then honestly
  // rejects the mismatched content instead of silently treating PNG bytes as a PDF.
  await launchOriginTool(page, /^Remove PDF metadata/);
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#panel-error')).toBeVisible();
  await expect(page.locator('#panel-error')).toContainText(/PDF/i);
});
