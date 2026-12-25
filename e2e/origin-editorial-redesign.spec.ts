import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

const SHOT_DIR = path.resolve(process.cwd(), 'test-results/redesign-audit');

async function ensureShotDir(): Promise<void> {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
}

async function buildSamplePdfBuffer(pageCount = 2): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([300, 400]);
    page.drawText(`Page ${i + 1}`, { x: 40, y: 340, size: 18 });
  }
  return Buffer.from(await doc.save());
}

async function measureContrast(page: Page, selector: string): Promise<{ ratio: number; fg: string; bg: string }> {
  return page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) throw new Error(`Missing element: ${sel}`);

    const parseColor = (raw: string): [number, number, number, number] => {
      const rgb = raw.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
      if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] !== undefined ? Number(rgb[4]) : 1];
      const srgb = raw.match(/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/i);
      if (srgb) {
        return [
          Number(srgb[1]) * 255,
          Number(srgb[2]) * 255,
          Number(srgb[3]) * 255,
          srgb[4] !== undefined ? Number(srgb[4]) : 1
        ];
      }
      return [0, 0, 0, 1];
    };

    const blend = (fg: [number, number, number, number], bg: [number, number, number]): [number, number, number] => {
      const a = fg[3];
      return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a)];
    };

    const getEffectiveBg = (node: HTMLElement): [number, number, number] => {
      const chain: [number, number, number, number][] = [];
      let cur: HTMLElement | null = node;
      while (cur) {
        const c = parseColor(getComputedStyle(cur).backgroundColor);
        if (c[3] > 0) chain.unshift(c);
        cur = cur.parentElement;
      }
      let rgb: [number, number, number] = [255, 255, 255];
      for (const layer of chain) rgb = blend(layer, rgb);
      return rgb;
    };

    const lum = ([r, g, b]: [number, number, number]): number => {
      const ch = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };

    const cs = getComputedStyle(el);
    const fgRaw = parseColor(cs.color);
    let op = 1;
    let node: HTMLElement | null = el;
    while (node) {
      op *= parseFloat(getComputedStyle(node).opacity || '1');
      node = node.parentElement;
    }
    const bgRgb = getEffectiveBg(el);
    const fgRgb = blend([fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * op], bgRgb);
    const l1 = lum(fgRgb);
    const l2 = lum(bgRgb);
    return {
      ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05),
      fg: cs.color,
      bg: `rgb(${bgRgb.map((n) => Math.round(n)).join(', ')})`
    };
  }, selector);
}

test.describe('Final Origin Editorial Redesign & Universal Workbench', () => {
  test.beforeAll(async () => {
    await ensureShotDir();
  });

  test('renders 3 themes with WCAG AA contrast and captures visual screenshots', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('app/');
    await expect(page.locator('[data-origin-total-tools]')).toHaveText('93');

    for (const theme of ['light', 'dark', 'blueprint'] as const) {
      await page.locator(`[data-set-theme="${theme}"]`).click();
      await expect(page.locator('html')).toHaveAttribute('data-origin-theme', theme);
      await page.locator('[data-origin-view="deck"]').click();
      await expect(page.locator('.deck-card').first()).toBeVisible();

      for (const { sel, min } of [
        { sel: '.hero h1', min: 3.0 },
        { sel: '.hero-sub', min: 4.5 },
        { sel: '.deck-card b', min: 4.5 },
        { sel: '.deck-card small', min: 4.5 },
        { sel: '.principles h2', min: 3.0 },
        { sel: '.principle-list p', min: 4.5 },
        { sel: '.footer-brand p', min: 4.5 }
      ]) {
        const res = await measureContrast(page, sel);
        expect(res.ratio, `${theme} ${sel} (${res.fg} on ${res.bg})`).toBeGreaterThanOrEqual(min);
      }

      await page.screenshot({ path: path.join(SHOT_DIR, `dashboard-${theme}-grid.png`), fullPage: false });
    }

    // Back to Light and check Local Proof popover + Privacy Note modal
    await page.locator('[data-set-theme="light"]').click();
    await page.locator('[data-origin-local-pill]').click();
    await expect(page.locator('#origin-local-proof-popover')).toBeVisible();
    await page.locator('.ed-local-proof-link').click();
    await expect(page.locator('.ed-modal-card')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.ed-modal-backdrop')).toHaveCount(0);
  });

  test('smart drop routing, magic-byte mismatch detection, studio filters, pinned favourites & deep links', async ({ page }) => {
    await page.goto('app/');

    // Rename PNG bytes as .pdf -> magic-byte mismatch warning shown inline
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    await page.locator('[data-origin-file-input]').setInputFiles({
      name: 'disguised.pdf',
      mimeType: 'application/pdf',
      buffer: pngBytes
    });
    await expect(page.locator('[data-origin-drop-in] .origin-empty-incompatible')).toBeVisible();
    await expect(page.locator('[data-origin-drop-in] .origin-empty-incompatible')).toContainText(/PNG/i);

    // Pin favourite tool and verify persistence across reload
    await page.locator('[data-origin-fav-toggle="merge-pdfs"]').first().click();
    await expect(page.locator('[data-origin-pinned]')).toBeVisible();
    await expect(page.locator('[data-origin-pinned-chips]')).toContainText(/Merge PDFs/i);
    await page.reload();
    await expect(page.locator('[data-origin-pinned]')).toBeVisible();
    await expect(page.locator('[data-origin-pinned-chips]')).toContainText(/Merge PDFs/i);

    // Studio filter pills
    await page.locator('[data-origin-filter-studio="security"]').click();
    await expect(page.locator('[data-origin-visible-count]')).toHaveText('7');
    await page.locator('[data-origin-filter-studio="all"]').click();
    await expect(page.locator('[data-origin-visible-count]')).toHaveText('93');

    // Deep link #tool=merge-pdfs opens directly in Origin workspace onboarding
    await page.goto('app/#tool=merge-pdfs');
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/Merge PDFs/i);
    await expect(page.locator('[data-panel-onboarding]')).toBeVisible();
  });

  test('file manager popover, smart export keep-open + continue-with bar & in-workspace drop choice', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 840 });
    await page.goto('app/');

    const pdf = await buildSamplePdfBuffer(1);
    await page.locator('[data-origin-search]').fill('merge pdfs');
    await page.getByRole('button', { name: /^Merge PDFs/i }).and(page.locator('button.row')).click();
    await expect(page.locator('[data-panel-onboarding]')).toBeVisible();

    await page.locator('[data-panel-file-input]').setInputFiles([
      { name: 'one.pdf', mimeType: 'application/pdf', buffer: pdf },
      { name: 'two.pdf', mimeType: 'application/pdf', buffer: pdf }
    ]);
    await expect(page.locator('#export-btn')).toBeEnabled({ timeout: 20000 });

    // Open Active File Manager popover
    await page.locator('[data-panel-file-mgr]').click();
    await expect(page.locator('#panel-file-mgr-popover')).toBeVisible();
    await expect(page.locator('.ed-file-mgr-row')).toHaveCount(2);
    await page.screenshot({ path: path.join(SHOT_DIR, 'panel-file-manager.png') });
    await page.keyboard.press('Escape');

    // Smart Export popover -> Export & keep open -> Continue with bar appears
    await page.locator('[data-panel-export-options]').click();
    await expect(page.locator('#panel-export-popover')).toBeVisible();
    const dlPromise = page.waitForEvent('download');
    await page.locator('#panel-export-popover button', { hasText: /keep open/i }).click();
    await dlPromise;
    await expect(page.locator('[data-panel-continue-bar]')).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, 'panel-continue-bar.png') });

    // Drop a PDF onto loaded panel -> choice popup Add / Replace
    await page.evaluate((bytes) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(bytes)], 'three.pdf', { type: 'application/pdf' }));
      document.getElementById('panel')?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    }, Array.from(pdf));
    await expect(page.locator('[data-ed-drop-add]')).toBeVisible();
    await page.locator('[data-ed-drop-add]').click();
    await expect(page.locator('[data-panel-file-mgr]')).toContainText('+2');

    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();
  });

  test('PDF Organizer floating page action bar works and mobile/ar RTL have zero overflow', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 840 });
    await page.goto('app/');
    const pdf = await buildSamplePdfBuffer(3);
    await page.locator('[data-origin-search]').fill('organizer');
    await page.getByRole('button', { name: /PDF Page Organizer/i }).and(page.locator('button.row')).click();
    const wb = page.locator('[data-workbench-tool="pdf-organizer"]');
    await expect(wb).toBeVisible();
    await wb.locator('[data-wb-file-input]').setInputFiles({ name: 'deck.pdf', mimeType: 'application/pdf', buffer: pdf });
    await expect(wb.locator('.wb-canvas-frame').first()).toBeVisible({ timeout: 20000 });
    await wb.locator('.wb-canvas-frame').first().click();
    await expect(page.locator('#wb-floating-page-bar')).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, 'pdf-organizer-floating-bar.png') });
    await page.locator('#wb-floating-page-bar button').nth(1).click(); // Rotate right
    await expect(wb.locator('[data-wb-inspector]')).toContainText('90°');
    // Localized Inspector move buttons must not use broken word-split "Reorder" label
    await expect(wb.locator('[data-wb-inspector]')).not.toContainText('Reorder');
    await expect(wb.locator('[data-wb-inspector]').getByRole('button', { name: 'Move page 1 up' })).toBeVisible();
    await expect(wb.locator('[data-wb-inspector]').getByRole('button', { name: 'Move page 1 down' })).toBeVisible();
    // Pressing Escape with a menubar dropdown open closes only the menu (not the workbench)
    await wb.locator('[data-wb-menu="file"]').click();
    await expect(wb.locator('[data-wb-menu="file"]')).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(wb.locator('[data-wb-menu="file"]')).toHaveAttribute('aria-expanded', 'false');
    await expect(wb).toBeVisible();
    await wb.locator('[data-wb-close]').click();
    await wb.locator('[data-wb-discard]').click();

    // Phase 1 regression: toast must stay compact (never stretch across viewport height)
    await page.locator('[data-origin-search]').fill('json format');
    await page.getByRole('button', { name: /JSON Formatter/i }).and(page.locator('button.row')).click();
    const jsonWb = page.locator('[data-workbench-tool="json-format"]');
    await expect(jsonWb).toBeVisible();
    // Phase 2 parity: shared Local proof pill, Related popover, Favourite star, and real Undo/Redo
    await expect(jsonWb.locator('[data-wb-local-badge]')).toBeVisible();
    await expect(jsonWb.locator('[data-wb-related]')).toBeVisible();
    await expect(jsonWb.locator('[data-wb-fav]')).toBeVisible();
    await jsonWb.locator('[data-wb-sample]').click();
    await expect(jsonWb.locator('[data-wb-undo]')).toBeEnabled();
    await jsonWb.locator('[data-wb-undo]').click();
    await expect(jsonWb.locator('[data-wb-redo]')).toBeEnabled();
    await jsonWb.locator('[data-wb-redo]').click();
    await jsonWb.locator('[data-wb-export]').click();
    const toastBox = await page.locator('#toast.show').boundingBox();
    expect(toastBox?.height ?? 999).toBeLessThan(80);
    const contBar = jsonWb.locator('[data-wb-continue-bar]');
    await expect(contBar).toBeVisible();
    await expect(contBar).toHaveAttribute('role', 'group');
    await expect(contBar).toHaveAttribute('aria-label', /.+/);
    // Clicking Continue-With switches cleanly to the next tool and closes the previous workbench
    const firstChip = contBar.locator('button.ed-continue-chip').first();
    await firstChip.focus();
    await page.keyboard.press('Enter');
    await expect(jsonWb).toBeHidden();
    const switchedDialog = page.locator('[data-workbench-tool], #panel.open').first();
    await expect(switchedDialog).toBeVisible();
    if (await page.locator('[data-workbench-tool]').count()) {
      await page.locator('[data-workbench-tool] [data-wb-close]').click();
    } else if (await page.locator('#panelClose').isVisible()) {
      await page.locator('#panelClose').click();
    }

    // Mobile 390px + Arabic RTL screenshot & zero overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('app/');
    await expect(page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).resolves.toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(SHOT_DIR, 'mobile-390-dashboard.png'), fullPage: false });

    await page.locator('[data-lang-select]').first().selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).resolves.toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(SHOT_DIR, 'mobile-390-ar-rtl.png'), fullPage: false });
  });
});
