import { expect, test } from '@playwright/test';

const LOCALES = ['en', 'ja', 'ko', 'zh-CN', 'ar', 'fr', 'es'] as const;

test.describe('Origin review system & motion', () => {
  test('tray is closed and inert by default, opens/closes cleanly, and returns focus', async ({ page }) => {
    const errors: string[] = [];
    const external: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('request', req => {
      const url = req.url();
      if (/^https?:/i.test(url) && !url.startsWith('http://127.0.0.1:4173')) external.push(url);
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('app/');

    const dockBtn = page.locator('#fxDockReviewBtn');
    const shell = page.locator('#fxCollapseShell');
    const hideBtn = page.locator('#fxDockCloseBtn');

    await dockBtn.scrollIntoViewIfNeeded();
    await expect(shell).toHaveAttribute('aria-hidden', 'true');
    await expect(shell).toHaveAttribute('inert', '');
    await expect(dockBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#footer-support')).toHaveCount(0);
    await expect(page.locator('#fxDockSupportBtn')).toHaveCount(0);

    // Confirm zero rAF loops running while tray is closed
    const closedRafs = await page.evaluate(
      () =>
        new Promise<number>(resolve => {
          const orig = window.requestAnimationFrame;
          let count = 0;
          window.requestAnimationFrame = cb => {
            count++;
            return orig.call(window, cb);
          };
          setTimeout(() => {
            window.requestAnimationFrame = orig;
            resolve(count);
          }, 200);
        })
    );
    expect(closedRafs).toBe(0);

    // Open review tray
    await dockBtn.click();
    await expect(shell).toHaveAttribute('aria-hidden', 'false');
    expect(await shell.evaluate(el => (el as HTMLElement).inert)).toBe(false);
    await expect(dockBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(hideBtn).toBeVisible();

    // Hide returns focus to dock button and restores inert
    await hideBtn.click();
    await expect(shell).toHaveAttribute('aria-hidden', 'true');
    expect(await shell.evaluate(el => (el as HTMLElement).inert)).toBe(true);
    await expect(dockBtn).toBeFocused();

    // Header Feedback link opens drawer and focuses textarea
    await page.locator('[data-origin-nav-feedback]').click();
    await expect(shell).toHaveAttribute('aria-hidden', 'false');
    await page.waitForTimeout(300);
    await expect(page.locator('#fxText')).toBeFocused();

    // Escape closes drawer and returns focus
    await page.keyboard.press('Escape');
    await expect(shell).toHaveAttribute('aria-hidden', 'true');
    await expect(dockBtn).toBeFocused();

    // Footer bug & suggest buttons open drawer with topic selected
    await page.locator('[data-origin-footer-review="bug"]').click();
    await expect(page.locator('[data-fx-type="bug"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-origin-footer-review="missing"]').click();
    await expect(page.locator('[data-fx-type="missing"]')).toHaveAttribute('aria-pressed', 'true');

    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('eyebrows move with valid transforms, dual particles fire at 5 stars, keyboard rating works in LTR & RTL', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('app/');

    await page.locator('#fxDockReviewBtn').click();
    await page.waitForTimeout(250);

    const star1 = page.locator('#fxStars button[data-n="1"]');
    const star5 = page.locator('#fxStars button[data-n="5"]');

    // Single roving tab stop initially on star 1
    await expect(star1).toHaveAttribute('tabindex', '0');
    await expect(star5).toHaveAttribute('tabindex', '-1');

    // Click star 1 -> non-identity brow transform (fixes reference unit bug)
    await star1.click();
    await expect
      .poll(
        () => page.locator('#fxBrowL').evaluate(el => getComputedStyle(el).transform),
        { timeout: 2500, message: 'Left eyebrow transform should move off identity at 1 star' }
      )
      .not.toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
    await expect
      .poll(
        () => page.locator('#fxBrowR').evaluate(el => getComputedStyle(el).transform),
        { timeout: 2500, message: 'Right eyebrow transform should move off identity at 1 star' }
      )
      .not.toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
    await expect(page.locator('#footer-feedback-desk')).toHaveAttribute('data-mood', 'low');
    await expect(star1).toHaveAttribute('aria-checked', 'true');

    // Click star 5 -> non-identity brow transform + BOTH canvas and 16 DOM .fx-bit squares
    await page.evaluate(() => {
      const host = document.getElementById('footer-feedback-desk')!;
      const win = window as unknown as { __fxBitsCount?: number; __fxBitsObserver?: MutationObserver };
      win.__fxBitsCount = 0;
      const obs = new MutationObserver(records => {
        for (const r of records) {
          for (const n of Array.from(r.addedNodes)) {
            if (n instanceof HTMLElement && n.classList.contains('fx-bit')) {
              win.__fxBitsCount = (win.__fxBitsCount ?? 0) + 1;
            }
          }
        }
      });
      obs.observe(host, { childList: true });
      win.__fxBitsObserver = obs;
    });
    await star5.click();
    await expect
      .poll(
        () => page.evaluate(() => (window as unknown as { __fxBitsCount?: number }).__fxBitsCount ?? 0),
        { timeout: 2500, message: 'All 16 DOM .fx-bit squares should spawn on 5-star click' }
      )
      .toBe(16);
    const canvasCount = await page.evaluate(() => {
      (window as unknown as { __fxBitsObserver?: MutationObserver }).__fxBitsObserver?.disconnect();
      return document.querySelectorAll('#footer-feedback-desk canvas.fx-particle-canvas').length;
    });
    expect(canvasCount).toBe(1);

    await expect
      .poll(
        () => page.locator('#fxBrowL').evaluate(el => getComputedStyle(el).transform),
        { timeout: 2500, message: 'Left eyebrow transform should move off identity at 5 stars' }
      )
      .not.toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
    await expect
      .poll(
        () => page.locator('#fxBrowR').evaluate(el => getComputedStyle(el).transform),
        { timeout: 2500, message: 'Right eyebrow transform should move off identity at 5 stars' }
      )
      .not.toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
    await expect(page.locator('#footer-feedback-desk')).toHaveAttribute('data-mood', 'love');
    await expect(star5).toHaveAttribute('tabindex', '0');
    await expect(star1).toHaveAttribute('tabindex', '-1');

    // LTR keyboard rating: ArrowLeft goes 5 -> 4
    await star5.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#fxStars button[data-n="4"]')).toHaveAttribute('aria-checked', 'true');

    // RTL keyboard rating: ArrowLeft increments 4 -> 5
    await page.locator('[data-lang-select]').first().selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.locator('#fxStars button[data-n="4"]').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(star5).toHaveAttribute('aria-checked', 'true');
  });

  test('draft persistence, corrupt JSON recovery, meter warning, Copy my note, and public GitHub link', async ({
    page,
    context
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('app/');

    // Seed corrupt JSON draft before reload
    await page.evaluate(() => localStorage.setItem('origin-feedback-draft', '{corrupt json'));
    await page.reload();
    await page.locator('#fxDockReviewBtn').click();
    await expect(page.locator('#fxText')).toHaveValue('');

    // Empty submit shows validation alert
    await page.locator('#fxSend').click();
    await expect(page.locator('#fxAlert')).toBeVisible();

    // Near limit warning at >= 850 chars
    await page.locator('#fxText').fill('a'.repeat(855));
    await expect(page.locator('#fxMeter')).toHaveClass(/near/);

    // Verify public GitHub link attributes and disclosure
    const ghLink = page.locator('#fxGithubLink');
    await expect(ghLink).toHaveAttribute('target', '_blank');
    await expect(ghLink).toHaveAttribute('rel', /noopener/);
    await expect(ghLink).toHaveAttribute('rel', /noreferrer/);
    await expect(ghLink).toHaveAttribute('href', /\/TextPolish\/issues\/new\?/);
    await expect(page.locator('[data-fx-gh-note]')).toContainText(/public/i);
    await expect(page.locator('[data-fx-gh-note]')).toContainText(/account/i);

    // Reload verifies draft persisted in localStorage
    await page.locator('#fxText').fill('Testing local draft persistence');
    await page.locator('#fxStars button[data-n="4"]').click();
    await page.reload();
    await page.locator('#fxDockReviewBtn').click();
    await expect(page.locator('#fxText')).toHaveValue('Testing local draft persistence');
    await expect(page.locator('#fxStars button[data-n="4"]')).toHaveAttribute('aria-checked', 'true');

    // Submit copies locally and shows honest "Copied, not sent"
    await page.locator('#fxSend').click();
    await expect(page.locator('#fxDone')).toBeVisible();
    await expect(page.locator('#fxDoneTitle')).toHaveText('Copied, not sent');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('rating: 4/5');
    expect(copied).toContain('Testing local draft persistence');
  });

  test('reduced motion creates zero canvases, runs zero animations, and opens companion bot after panel export', async ({
    browser
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce'
    });
    const page = await context.newPage();
    await page.goto('app/');

    await page.locator('#fxDockReviewBtn').click();
    await page.locator('#fxStars button[data-n="5"]').click();
    await page.locator('#fxText').fill('Reduced motion feedback note');
    await page.locator('#fxSend').click();

    await expect(page.locator('#fxDone')).toBeVisible();
    await expect(page.locator('#footer-feedback-desk canvas.fx-particle-canvas')).toHaveCount(0);
    await expect(page.locator('#footer-feedback-desk .fx-bit')).toHaveCount(0);
    const activeAnims = await page.evaluate(
      () => document.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length
    );
    expect(activeAnims).toBe(0);

    // Export from a panel tool under reduced motion -> bot opens immediately despite 170ms panel.hidden delay
    await page.locator('[data-origin-search]').fill('uuid');
    await page.locator('[data-origin-studio-list] button:not([disabled]):not(.star-btn)').first().click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#export-btn')).toBeEnabled({ timeout: 15_000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#export-btn').click()]);
    expect(dl.suggestedFilename()).toBeTruthy();
    await expect(page.locator('#originBot')).toHaveClass(/is-open/, { timeout: 2000 });
    await context.close();
  });

  test('face pupils stay visibly distinct from sclera across Light, Dark, and Blueprint themes', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('app/');
    await page.locator('#fxDockReviewBtn').click();

    for (const theme of ['light', 'dark', 'blueprint'] as const) {
      await page.locator(`[data-set-theme="${theme}"]`).click();
      const colors = await page.evaluate(() => {
        const sclera = document.querySelector('#fxFace .sclera')!;
        const pupil = document.querySelector('#fxEyes .pupil')!;
        return {
          scleraFill: getComputedStyle(sclera).fill,
          pupilFill: getComputedStyle(pupil).fill,
          pupilCount: document.querySelectorAll('#fxEyes .pupil').length
        };
      });
      expect(colors.pupilCount).toBe(2);
      expect(colors.pupilFill, `${theme} pupil fill must contrast with sclera`).not.toBe(colors.scleraFill);
    }
  });

  test('validation and expected UserInputError do not trigger the companion bot', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('app/');

    // 1. FieldValidationError (UUID count = 0)
    await page.locator('[data-origin-search]').fill('uuid');
    await page.locator('[data-origin-studio-list] button:not([disabled]):not(.star-btn)').first().click();
    await expect(page.locator('#panel')).toBeVisible();
    await page.locator('#opt-count').fill('0');
    await expect(page.locator('#panel-summary')).toContainText(/highlighted field|fix/i, { timeout: 10_000 });
    await page.locator('#panel-close').click();
    await page.waitForTimeout(450);
    await expect(page.locator('#originBot')).not.toHaveClass(/is-open/);

    // 2. Expected UserInputError (invalid Base64 decode)
    await page.locator('[data-origin-search]').fill('base64');
    await page.locator('[data-origin-studio-list] button:not([disabled]):not(.star-btn)').first().click();
    await expect(page.locator('#panel')).toBeVisible();
    await page.locator('#opt-mode').selectOption('decode');
    await page.locator('#opt-textInput').fill('!!!not-base64!!!');
    await expect(page.locator('#panel-error')).toBeVisible({ timeout: 10_000 });
    await page.locator('#panel-close').click();
    await page.waitForTimeout(450);
    await expect(page.locator('#originBot')).not.toHaveClass(/is-open/);
  });

  test('genuine runtime error triggers the companion bot error state', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    // Force Worker constructor to throw so Regex Tester hits its genuine runtime error path
    await page.addInitScript(() => {
      Object.defineProperty(window, 'Worker', {
        configurable: true,
        value: class BrokenWorker {
          constructor() {
            throw new Error('Simulated Worker launch failure');
          }
        }
      });
    });
    await page.goto('app/');

    await page.locator('[data-origin-search]').fill('regex');
    await page.locator('[data-origin-studio-list] button:not([disabled]):not(.star-btn)').first().click();
    await expect(page.locator('#panel')).toBeVisible();
    await page.locator('#opt-pattern').fill('hello');
    await page.locator('#opt-textInput').fill('hello world');
    await expect(page.locator('#panel-error')).toBeVisible({ timeout: 10_000 });
    await page.locator('#panel-close').click();
    await expect(page.locator('#originBot')).toHaveClass(/is-open/, { timeout: 2000 });
    await expect(page.locator('#originBot')).toHaveClass(/is-error/);
  });

  test('companion bot triggers once after real export and preserves existing draft without inserting text', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('app/');

    // Seed an existing draft first
    await page.evaluate(() =>
      localStorage.setItem(
        'origin-feedback-draft',
        JSON.stringify({ text: 'My existing draft', rating: 3, topic: 'rough' })
      )
    );
    await page.reload();

    // Run a zero-file tool (UUID Generator) and export to trigger a real completed download
    await page.locator('[data-origin-search]').fill('uuid');
    await page.locator('[data-origin-studio-list] button:not([disabled]):not(.star-btn)').first().click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#export-btn')).toBeEnabled({ timeout: 15_000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#export-btn').click()]);
    expect(dl.suggestedFilename()).toBeTruthy();

    // Bot opens 360ms after export without stealing focus
    await expect(page.locator('#originBot')).toHaveClass(/is-open/, { timeout: 3000 });
    await page.locator('[data-bot-action="worked-review"]').click();

    // Existing draft & topic are preserved untouched — zero auto-inserted text
    await expect(page.locator('#fxText')).toHaveValue('My existing draft');
    await expect(page.locator('[data-fx-type="rough"]')).toHaveAttribute('aria-pressed', 'true');

    // sessionStorage holds only the minimal '1' flag (no tool names, text, or file data)
    const sessionValue = await page.evaluate(() => sessionStorage.getItem('origin-bot-shown'));
    expect(sessionValue).toBe('1');

    // Reload within the same browser session -> exporting again must NOT show the bot a second time
    await page.reload();
    await page.locator('[data-origin-search]').fill('uuid');
    await page.locator('[data-origin-studio-list] button:not([disabled]):not(.star-btn)').first().click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#export-btn')).toBeEnabled({ timeout: 15_000 });
    await Promise.all([page.waitForEvent('download'), page.locator('#export-btn').click()]);
    await page.waitForTimeout(550);
    await expect(page.locator('#originBot')).not.toHaveClass(/is-open/);
  });

  test('companion bot can appear again in a fresh browser session', async ({ browser }) => {
    const firstCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const firstPage = await firstCtx.newPage();
    await firstPage.goto('app/');
    await firstPage.locator('[data-origin-search]').fill('uuid');
    await firstPage.locator('[data-origin-studio-list] button:not([disabled]):not(.star-btn)').first().click();
    await expect(firstPage.locator('#export-btn')).toBeEnabled({ timeout: 15_000 });
    await Promise.all([firstPage.waitForEvent('download'), firstPage.locator('#export-btn').click()]);
    await expect(firstPage.locator('#originBot')).toHaveClass(/is-open/, { timeout: 3000 });
    await firstCtx.close();

    // New browser context = new sessionStorage -> bot appears once again
    const secondCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const secondPage = await secondCtx.newPage();
    await secondPage.goto('app/');
    await secondPage.locator('[data-origin-search]').fill('uuid');
    await secondPage.locator('[data-origin-studio-list] button:not([disabled]):not(.star-btn)').first().click();
    await expect(secondPage.locator('#export-btn')).toBeEnabled({ timeout: 15_000 });
    await Promise.all([secondPage.waitForEvent('download'), secondPage.locator('#export-btn').click()]);
    await expect(secondPage.locator('#originBot')).toHaveClass(/is-open/, { timeout: 3000 });
    await secondCtx.close();
  });

  test('all 7 locales render cleanly at 390px without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('app/');
    await page.locator('#fxDockReviewBtn').click();

    for (const locale of LOCALES) {
      await page.locator('[data-lang-select]').first().selectOption(locale);
      await page.waitForTimeout(80);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow, `Overflow in locale ${locale}`).toBeLessThanOrEqual(0);
      await expect(page.locator('#fxReviewTitle')).toBeVisible();
    }
  });
});
