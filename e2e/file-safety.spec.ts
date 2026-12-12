import { expect, test } from '@playwright/test';

// Origin is the default full-viewport shell; these specs exercise the classic workspace.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
});


test('warns about a renamed file while retaining extension-based tool compatibility', async ({
  page
}) => {
  await page.goto('app/');
  await page.locator('#file-input').setInputFiles({
    name: 'renamed.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  });

  await expect(page.locator('#file-list .file-format-warning')).toContainText('PNG');
  await expect(page.locator('#file-list .file-badge')).toHaveText('PDF');
  await expect(
    page.locator('#dash-compatible-root [data-dashboard-tool-id="remove-pdf-metadata"]')
  ).toBeVisible();
});
