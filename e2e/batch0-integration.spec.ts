import { expect, test } from '@playwright/test';

test.describe('Batch 0: Origin dashboard integration for bibliography and LaTeX tools', () => {
  const integratedTools = [
    { query: 'bibliography', name: /Bibliography format converter/i },
    { query: 'table', name: /LaTeX Table Generator/i },
    { query: 'escaper', name: /LaTeX Escaper/i },
    { query: 'acronym', name: /Acronym Auditor/i }
  ];

  test('finds all four newly integrated tools in Origin search and opens their workspaces', async ({ page }) => {
    await page.goto('app/');
    const search = page.locator('[data-origin-search]');
    await expect(search).toBeVisible();
    await expect(page.locator('[data-origin-visible-count]')).toHaveText('42');

    for (const item of integratedTools) {
      await search.fill(item.query);
      const row = page.getByRole('button', { name: item.name }).and(page.locator('button.row'));
      await expect(row).toBeVisible();
    }

    // Launch a file-optional integrated tool (LaTeX Escaper) directly from Origin
    await search.fill('escaper');
    await page.getByRole('button', { name: /LaTeX Escaper/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/LaTeX Escaper/i);
  });
});
