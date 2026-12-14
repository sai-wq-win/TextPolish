import { expect, test } from '@playwright/test';

function getBasePath(): string {
  const raw = (process.env.VITE_BASE || '/').trim();
  if (!raw || raw === '/') return '/';
  const withLead = raw.startsWith('/') ? raw : `/${raw}`;
  return withLead.endsWith('/') ? withLead : `${withLead}/`;
}

test.describe('Origin first-paint and no-JS fallback', () => {
  for (const relPath of ['', 'app/']) {
    test(`hides legacy .shell-frame before main JS executes and mounts Origin on /${relPath}`, async ({ page }) => {
      const basePath = getBasePath();
      let preJsState: {
        hasOriginShellActive: boolean;
        shellFrameDisplay: string | null;
        tabbarDisplay: string | null;
        stylesheetCount: number;
      } | null = null;

      await page.route('**/assets/main-*.js', async route => {
        // Hold main JS until stylesheets are loaded and the browser would perform First Paint
        await page.waitForFunction(() => document.styleSheets.length >= 2, { timeout: 5000 }).catch(() => {});
        preJsState = await page.evaluate(() => {
          const sf = document.querySelector('.shell-frame');
          const tb = document.querySelector('.tabbar');
          return {
            hasOriginShellActive: document.body.classList.contains('origin-shell-active'),
            shellFrameDisplay: sf ? getComputedStyle(sf).display : null,
            tabbarDisplay: tb ? getComputedStyle(tb).display : null,
            stylesheetCount: document.styleSheets.length
          };
        });
        await route.continue();
      });

      await page.goto(`${basePath}${relPath}`, { waitUntil: 'networkidle' });
      expect(preJsState).not.toBeNull();
      expect(preJsState!.stylesheetCount).toBeGreaterThanOrEqual(2);
      expect(preJsState!.hasOriginShellActive).toBe(true);
      expect(preJsState!.shellFrameDisplay).toBe('none');
      if (preJsState!.tabbarDisplay !== null) {
        expect(preJsState!.tabbarDisplay).toBe('none');
      }

      await expect(page.locator('[data-origin-search]')).toBeVisible();
      await expect(page.locator('#origin-root')).toBeVisible();
    });

    test(`shows .noscript-banner and keeps legacy .shell-frame hidden with JS disabled on /${relPath}`, async ({ browser }) => {
      const basePath = getBasePath();
      const context = await browser.newContext({ javaScriptEnabled: false });
      try {
        const page = await context.newPage();
        await page.goto(`${basePath}${relPath}`, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('.noscript-banner')).toBeVisible();
        const shellFrameDisplay = await page.evaluate(() => {
          const sf = document.querySelector('.shell-frame');
          return sf ? getComputedStyle(sf).display : null;
        });
        expect(shellFrameDisplay).toBe('none');
      } finally {
        await context.close();
      }
    });
  }

  test('renders light, dark, and blueprint Origin themes cleanly after first-paint fix', async ({ page }) => {
    const basePath = getBasePath();
    await page.goto(`${basePath}app/`, { waitUntil: 'networkidle' });
    await expect(page.locator('[data-origin-search]')).toBeVisible();

    for (const theme of ['light', 'dark', 'blueprint'] as const) {
      const btn = page.locator(`[data-origin-theme-btn="${theme}"]`);
      if (await btn.count()) {
        await btn.first().click();
        await expect(page.locator('html')).toHaveAttribute('data-origin-theme', theme);
      } else {
        await page.evaluate(t => {
          document.documentElement.setAttribute('data-origin-theme', t);
        }, theme);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow).toBe(false);
      await expect(page.locator('[data-origin-search]')).toBeVisible();
    }
  });
});
