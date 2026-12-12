import { expect, test } from '@playwright/test';

// Origin is the only user-facing workspace.


test.describe('Chunk 2 unified 6-workspace discovery, command search & dashboard UI', () => {
  test('renders six Origin studios on landing and search filters tools across studios', async ({
    page
  }) => {
    await page.goto('');

    const groups = page.locator('[data-origin-groups] > section.grp');
    await expect(groups).toHaveCount(6);
    await expect(page.locator('[data-origin-groups] > section.grp .grp-h h2')).toHaveText([
      'Documents',
      'Images',
      'Writing',
      'Data',
      'Design',
      'Security'
    ]);

    // Search filters the catalogue across studios; clearing restores all six.
    const search = page.locator('[data-origin-search]');
    await search.fill('BibTeX');
    await expect(page.locator('[data-origin-studio-list="data"]')).toContainText('BibTeX cleaner');
    await search.fill('');
    await expect(groups).toHaveCount(6);
  });

  test('Origin search discovers tools and opens the selected tool', async ({
    page
  }) => {
    await page.goto('app/');
    await page.locator('[data-origin-file-input]').setInputFiles({
      name: 'refs.bib',
      mimeType: 'text/plain',
      buffer: Buffer.from('@article{x2024, author={Smith, J}, title={Tools}, year={2024}}')
    });

    const searchInput = page.locator('[data-origin-search]');
    await searchInput.focus();
    await searchInput.fill('bib');
    await expect(searchInput).toBeFocused();

    const bibRow = page.locator('[data-origin-groups] button.row', { hasText: 'BibTeX cleaner' });
    await expect(bibRow.first()).toBeVisible();
    await bibRow.first().click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/BibTeX/);
    await page.locator('#panel-close').click();

    await searchInput.fill('zzzz-nomatch');
    // Scope to the six real studio groups; the collapsed WIP section keeps
    // its own rows regardless of the catalogue search.
    await expect(page.locator('[data-origin-groups] > section.grp button.row')).toHaveCount(0);
    await expect(page.locator('[data-origin-groups] .empty')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(searchInput).toHaveValue('');
    await expect(page.locator('[data-origin-groups] button.row').first()).toBeVisible();
  });

  test('expanded 7-audience controls wrap without horizontal overflow on 390px LTR and ar RTL', async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const locale of ['en', 'ar']) {
      await page.goto('app/');
      await page.locator('.origin-app select[data-lang-select]').selectOption(locale);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);
    }
    await page.locator('.origin-app select[data-lang-select]').selectOption('en');
  });
});
