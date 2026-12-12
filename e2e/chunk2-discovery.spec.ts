import { expect, test } from '@playwright/test';

// Origin is the default full-viewport shell; these specs exercise the classic workspace.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
});


test.describe('Chunk 2 unified 6-workspace discovery, command search & dashboard UI', () => {
  test('renders 6 workspace cards on landing and filters workspace across all 6 audiences', async ({
    page
  }) => {
    await page.goto('');

    for (const wsTitle of [
      'For Writers',
      'For Researchers',
      'For Students',
      'For Professionals',
      'For Analysts',
      'For Business'
    ]) {
      await expect(page.locator('.workspace-card', { hasText: wsTitle })).toBeVisible();
    }

    await page.locator('button[data-workspace-select="professionals"]').click();
    await expect(page).toHaveURL(/app\/#workspace=professionals/);
    await expect(page.locator('#workbench-results button[data-tool-id="ats-analyzer"]')).toBeVisible();

    for (const audLabel of ['For Writers', 'For Researchers', 'For Students', 'For Analysts', 'For Business']) {
      const btn = page.locator('#tools-grid .pill-btn', { hasText: audLabel });
      await expect(btn).toBeVisible();
      await btn.click();
      await expect(btn).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.workbench-audience-note')).toBeVisible();
      expect(await page.locator('#workbench-results .tool-btn').count()).toBeGreaterThan(0);
    }
  });

  test('command search discovers tools and opens the selected tool', async ({
    page
  }) => {
    await page.goto('app/');
    await page.locator('#search-trigger').click();
    const searchInput = page.locator('#palette-input');
    await expect(searchInput).toBeVisible();
    await searchInput.focus();
    await searchInput.fill('bib');
    await expect(searchInput).toBeFocused();

    await expect(page.locator('#palette-list .palette-item').first()).toContainText('BibTeX cleaner');
    await page.locator('#palette-list .palette-item').first().click();
    await expect(page.locator('#workbench-results button[data-tool-id="bibtex-cleaner"]')).toBeVisible();

    await page.locator('#search-trigger').click();
    const reopenedSearchInput = page.locator('#palette-input');
    await reopenedSearchInput.fill('zzzz-nomatch');
    await expect(page.locator('.palette-empty')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#palette-backdrop')).toBeHidden();
  });

  test('expanded 7-audience controls wrap without horizontal overflow on 390px LTR and ar RTL', async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const locale of ['en', 'ar']) {
      await page.goto('app/');
      await page.locator('.topbar select[data-lang-select]').selectOption(locale);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);
    }
    await page.locator('.topbar select[data-lang-select]').selectOption('en');
  });
});
