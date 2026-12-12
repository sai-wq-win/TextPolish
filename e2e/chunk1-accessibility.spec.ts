import { expect, test } from '@playwright/test';

// Origin is the default full-viewport shell; these specs exercise the classic workspace.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
});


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
      expect(href).toMatch(/^#(main|main-content)$/);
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

    // Trigger shortcuts dialog and verify focus restores to trigger button on Escape.
    const trigger = page.locator('#shortcuts-trigger');
    await trigger.focus();
    await trigger.click();
    await expect(page.locator('#shortcuts-dialog')).toBeVisible();
    await expect(page.locator('#shortcuts-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#shortcuts-dialog')).toBeHidden();
    await expect(trigger).toBeFocused();

    // Open command palette and confirm palette-input retains visible outline on keyboard focus.
    await page.keyboard.press('Control+k');
    const paletteInput = page.locator('#palette-input');
    await expect(paletteInput).toBeFocused();
    const outlineStyle = await paletteInput.evaluate(el => getComputedStyle(el).outlineStyle);
    expect(outlineStyle).not.toBe('none');
    await page.keyboard.press('Escape');
    await expect(page.locator('#palette')).toBeHidden();
  });

  test('tool card favourite button never overlaps format badge across LTR, RTL, tablet (768px), and mobile (390px)', async ({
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
        await page.locator('.topbar select[data-lang-select]').selectOption(locale);

        const overlap = await page.evaluate(() => {
          const cards = Array.from(document.querySelectorAll<HTMLElement>('.tool-btn-wrap'));
          for (const wrap of cards) {
            const fav = wrap.querySelector<HTMLElement>('.fav-btn');
            const fmt = wrap.querySelector<HTMLElement>('.tool-fmt');
            if (!fav || !fmt) continue;
            const fr = fav.getBoundingClientRect();
            const mr = fmt.getBoundingClientRect();
            const hitsX = fr.left < mr.right && fr.right > mr.left;
            const hitsY = fr.top < mr.bottom && fr.bottom > mr.top;
            if (hitsX && hitsY) return `${wrap.textContent?.trim()}`;
          }
          return null;
        });
        expect(overlap).toBeNull();

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1
        );
        expect(overflow).toBe(false);
      }
      await page.locator('.topbar select[data-lang-select]').selectOption('en');
    }
  });

  test('all 5 themes switch cleanly in workspace without horizontal overflow', async ({ page }) => {
    await page.goto('app/');
    await page.getByRole('button', { name: 'Settings' }).first().click();

    for (const theme of ['light', 'dark', 'paper', 'midnight', 'high-contrast']) {
      await page.locator(`#theme-opts button[data-pref="${theme}"]`).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);
    }
  });
});
