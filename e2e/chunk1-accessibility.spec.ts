import { expect, test } from '@playwright/test';

// Origin is the only user-facing workspace.


const PAGES = ['', 'app/', 'tools/count-words/', 'privacy.html', 'about.html', '404.html'];

test.describe('Chunk 1 hardening & accessibility verification', () => {
  test('every page loads with zero console errors, zero uncaught page errors, and a functional skip link', async ({
    page
  }) => {
    const errors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('pageerror', err => {
      errors.push(`pageerror: ${err.message}`);
    });

    for (const route of PAGES) {
      await page.goto(route);
      const skip = page.locator('a.skip-link');
      await expect(skip).toHaveCount(1);
      const href = await skip.getAttribute('href');
      expect(href).toMatch(/^#(main|main-content|origin-root)$/);
      const targetId = href!.slice(1);
      await expect(page.locator(`#${targetId}`)).toHaveCount(1);
      await expect(page.locator('h1:visible')).toHaveCount(1);
    }

    expect(errors).toEqual([]);
  });

  test('keyboard navigation preserves visible focus, restores trigger focus on Escape, and honours reduced motion', async ({
    page
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('app/');

    // Keyboard focus lands on the skip link first, then the Origin brand with
    // a visible :focus-visible outline.
    await page.keyboard.press('Tab');
    await expect(page.locator('a.skip-link')).toBeFocused();
    await page.keyboard.press('Tab');
    const brand = page.locator('[data-origin-brand]').first();
    await expect(brand).toBeFocused();
    expect(await brand.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');

    // Shortcuts dialog via '?' from a non-typing element; Escape restores focus.
    await page.keyboard.press('?');
    await expect(page.locator('#shortcuts-dialog')).toBeVisible();
    await expect(page.locator('#shortcuts-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#shortcuts-dialog')).toBeHidden();
    await expect(brand).toBeFocused();

    // Ctrl+K routes to the Origin search (the classic palette is internal only);
    // Escape inside search clears the query.
    await page.keyboard.press('Control+k');
    const search = page.locator('[data-origin-search]');
    await expect(search).toBeFocused();
    await search.fill('bib');
    await page.keyboard.press('Escape');
    await expect(search).toHaveValue('');
  });

  test('tool row format badge never overflows its row across LTR, RTL, tablet (768px), and mobile (390px)', async ({
    page
  }) => {
    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 }
    ]) {
      await page.setViewportSize(viewport);
      for (const locale of ['en', 'ar']) {
        await page.goto('app/');
        await page.locator('.origin-app select[data-lang-select]').selectOption(locale);

        const overflowRow = await page.evaluate(() => {
          const rows = Array.from(document.querySelectorAll<HTMLElement>('.origin-app button.row'));
          for (const row of rows) {
            const badge = row.querySelector<HTMLElement>('.io');
            if (!badge) continue;
            const rr = row.getBoundingClientRect();
            if (rr.width === 0) continue;
            const br = badge.getBoundingClientRect();
            // Badges are intentionally hidden at narrow widths (display:none);
            // only a rendered badge can overflow its row.
            if (br.width === 0) continue;
            if (br.left < rr.left - 1 || br.right > rr.right + 1) {
              return row.textContent?.trim().slice(0, 60);
            }
          }
          return null;
        });
        expect(overflowRow).toBeNull();

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1
        );
        expect(overflow).toBe(false);
      }
      await page.locator('.origin-app select[data-lang-select]').selectOption('en');
    }
  });

  test('all 3 Origin themes switch cleanly without horizontal overflow', async ({ page }) => {
    await page.goto('app/');

    for (const theme of ['light', 'dark', 'blueprint']) {
      await page.locator(`[data-set-theme="${theme}"]`).click();
      await expect(page.locator('html')).toHaveAttribute('data-origin-theme', theme);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);
    }
  });
});
