import { expect, test } from '@playwright/test';

test.describe('Chunk 2 unified audience discovery, inline workbench search & Hallmark UI', () => {
  test('filters landing page and workspace across all 7 audiences including Career, Data analysts, and Business', async ({
    page
  }) => {
    await page.goto('');

    for (const audLabel of [
      'Career & job seekers',
      'Data analysts',
      'Business & professionals'
    ]) {
      const btn = page.locator('#landing-tools-root .pill-btn', { hasText: audLabel });
      await expect(btn).toBeVisible();
      await btn.click();
      await expect(btn).toHaveAttribute('aria-pressed', 'true');
      const count = await page.locator('#landing-tools-root .tool-row').count();
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThanOrEqual(5);
    }

    await page.goto('app/');
    for (const audLabel of [
      'Career & job seekers',
      'Data analysts',
      'Business & professionals'
    ]) {
      const btn = page.locator('#tools-grid .pill-btn', { hasText: audLabel });
      await expect(btn).toBeVisible();
      await btn.click();
      await expect(btn).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.workbench-audience-note')).toBeVisible();
      expect(await page.locator('#workbench-results .tool-btn').count()).toBeGreaterThan(0);
    }
  });

  test('inline workbench search filters live without losing input focus and resets cleanly', async ({
    page
  }) => {
    await page.goto('app/');
    const searchInput = page.locator('#workbench-search');
    await expect(searchInput).toBeVisible();
    await searchInput.focus();
    await searchInput.fill('bib');
    await expect(searchInput).toBeFocused();

    await expect(page.locator('#workbench-results button[data-tool-id="bibtex-cleaner"]')).toBeVisible();
    await searchInput.fill('zzzz-nomatch');
    await expect(page.locator('.workbench-empty')).toBeVisible();

    await page.locator('.workbench-empty button').click();
    await expect(searchInput).toHaveValue('');
    await expect(page.locator('#workbench-results .tool-btn').first()).toBeVisible();
  });

  test('expanded 7-audience controls wrap without horizontal overflow on 390px LTR and ar RTL', async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const locale of ['en', 'ar']) {
      await page.goto('app/');
      await page.locator('header select[data-lang-select]').selectOption(locale);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);
    }
    await page.locator('header select[data-lang-select]').selectOption('en');
  });
});
