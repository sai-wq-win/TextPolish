import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

async function buildSamplePdf(pageCount: number): Promise<Buffer> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let i = 0; i < pageCount; i++) {
    const p = doc.addPage([612, 792]);
    p.drawRectangle({ x: 36, y: 36, width: 540, height: 720, borderWidth: 1.5, borderColor: rgb(0.2, 0.35, 0.65) });
    p.drawText(`Workspace Onboarding — Page ${i + 1}`, { x: 64, y: 700, size: 20, font, color: rgb(0.1, 0.12, 0.2) });
  }
  return Buffer.from(await doc.save());
}

async function measureContrast(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) throw new Error(`Missing ${sel}`);
    const parse = (raw: string): [number, number, number, number] => {
      const m = raw.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
      if (!m) return [0, 0, 0, 1];
      return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
    };
    const blend = (fg: [number, number, number, number], bg: [number, number, number]): [number, number, number] => [
      fg[0] * fg[3] + bg[0] * (1 - fg[3]),
      fg[1] * fg[3] + bg[1] * (1 - fg[3]),
      fg[2] * fg[3] + bg[2] * (1 - fg[3])
    ];
    let bg: [number, number, number] = [255, 255, 255];
    const chain: [number, number, number, number][] = [];
    let cur: HTMLElement | null = el;
    while (cur) {
      const c = parse(getComputedStyle(cur).backgroundColor);
      if (c[3] > 0) chain.unshift(c);
      cur = cur.parentElement;
    }
    for (const layer of chain) bg = blend(layer, bg);
    const fg = blend(parse(getComputedStyle(el).color), bg);
    const lum = (rgb: [number, number, number]) => {
      const ch = rgb.map(v => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const l1 = lum(fg);
    const l2 = lum(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }, selector);
}

test.describe('Workspace-first UX, Onboarding, Clear Recent & Footer Polish', () => {
  test('captures all required screenshots and verifies workspace-first onboarding, Clear Recent popover, and Blueprint footer contrast', async ({ page }) => {
    const outDir = path.resolve(process.cwd(), 'artifacts', 'workspace-onboarding-ux');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('app/');

    // Seed recent tools so we can test & capture Clear Recent popover
    await page.evaluate(() => {
      localStorage.setItem('textpolish-recent-tools', JSON.stringify(['pdf-organizer', 'clean-text', 'csv-json']));
    });
    await page.reload();
    await expect(page.locator('[data-origin-recent]')).toBeVisible();

    // Footer contrast & screenshots in Light, Dark, Blueprint
    for (const theme of ['light', 'dark', 'blueprint'] as const) {
      await page.locator(`[data-set-theme="${theme}"]`).click();
      await expect(page.locator('html')).toHaveAttribute('data-origin-theme', theme);
      await page.locator('.site-footer').scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);

      const linkRatio = await measureContrast(page, '.site-footer .footer-col a');
      const headingRatio = await measureContrast(page, '.site-footer .footer-col h3');
      const bottomRatio = await measureContrast(page, '.site-footer .footer-bottom');
      expect(linkRatio, `${theme} footer link contrast`).toBeGreaterThanOrEqual(4.5);
      expect(headingRatio, `${theme} footer heading contrast`).toBeGreaterThanOrEqual(4.5);
      expect(bottomRatio, `${theme} footer bottom contrast`).toBeGreaterThanOrEqual(4.5);

      await page.screenshot({ path: path.join(outDir, `home-footer-${theme}.png`) });
    }

    // Back to Light for Clear Recent popover test
    await page.locator('[data-set-theme="light"]').click();
    await page.locator('[data-origin-recent]').scrollIntoViewIfNeeded();
    await page.locator('[data-origin-clear-recent]').click();
    const popover = page.locator('[data-origin-clear-popover]');
    await expect(popover).toHaveClass(/is-open/);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(outDir, 'clear-recent-popover.png') });

    // Cancel keeps history intact
    await page.locator('[data-origin-clear-cancel]').click();
    await expect(popover).toBeHidden();
    await expect(page.locator('[data-origin-recent]')).toBeVisible();

    // Confirm clears history and hides ribbon
    await page.locator('[data-origin-clear-recent]').click();
    await page.locator('[data-origin-clear-confirm]').click();
    await expect(page.locator('[data-origin-recent]')).toBeHidden();

    // 1. PDF Organizer empty workspace (reusable onboarding)
    await page.locator('[data-origin-search]').fill('organizer');
    await page.getByRole('button', { name: /PDF Page Organizer/i }).and(page.locator('button.row')).click();
    const pdfWb = page.locator('[data-workbench-tool="pdf-organizer"]');
    await expect(pdfWb.locator('[data-wb-empty]')).toBeVisible();
    await expect(pdfWb.locator('.wb-onboarding-formats')).toContainText('PDF');
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(outDir, 'pdf-organizer-empty.png') });

    // Load PDF -> stays in workspace
    const pdfBuf = await buildSamplePdf(2);
    await pdfWb.locator('[data-wb-file-input]').setInputFiles({
      name: 'onboarding.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuf
    });
    await expect(pdfWb.locator('.wb-canvas-frame canvas').first()).toBeVisible();
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(outDir, 'pdf-organizer-loaded.png') });
    await pdfWb.locator('[data-wb-close]').click();
    await expect(pdfWb).toHaveCount(0);

    // 2. Text Cleaner empty & loaded
    await page.locator('[data-origin-search]').fill('clean text');
    await page.getByRole('button', { name: /^Clean text/ }).and(page.locator('button.row')).click();
    const cleanWb = page.locator('[data-workbench-tool="clean-text"]');
    await expect(cleanWb.locator('[data-wb-text-input]')).toBeVisible();
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(outDir, 'text-cleaner-empty.png') });
    await cleanWb.locator('[data-wb-sample]').click();
    await expect(cleanWb.locator('[data-wb-text-output]')).toContainText('"Straight quotes"');
    await page.screenshot({ path: path.join(outDir, 'text-cleaner-loaded.png') });
    await cleanWb.locator('[data-wb-close]').click();
    await cleanWb.locator('[data-wb-discard]').click();

    // 3. CSV/JSON empty workspace
    await page.locator('[data-origin-search]').fill('csv');
    await page.getByRole('button', { name: /CSV <-> JSON/i }).and(page.locator('button.row')).click();
    const csvWb = page.locator('[data-workbench-tool="csv-json"]');
    await expect(csvWb).toBeVisible();
    await page.screenshot({ path: path.join(outDir, 'csv-json-empty.png') });

    // Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: path.join(outDir, 'mobile-390x844.png') });
    await csvWb.locator('[data-wb-close]').click();

    // Arabic RTL workspace
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('[data-lang-select]').first().selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.locator('[data-origin-search]').fill('PDF');
    await page.getByRole('button', { name: /منظم صفحات PDF/i }).and(page.locator('button.row')).click();
    await expect(pdfWb.locator('[data-wb-empty]')).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(outDir, 'arabic-rtl.png') });
  });
});
