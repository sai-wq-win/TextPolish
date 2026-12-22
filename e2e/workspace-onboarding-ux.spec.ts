import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const OUT_DIR = path.resolve(process.cwd(), 'test-results', 'pr38-visual-audit');

async function buildSamplePdf(pageCount: number, label = 'Page'): Promise<Buffer> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let i = 0; i < pageCount; i++) {
    const p = doc.addPage([612, 792]);
    p.drawRectangle({ x: 36, y: 36, width: 540, height: 720, borderWidth: 1.5, borderColor: rgb(0.2, 0.35, 0.65) });
    p.drawText(`${label} — ${i + 1}`, { x: 64, y: 700, size: 20, font, color: rgb(0.1, 0.12, 0.2) });
  }
  return Buffer.from(await doc.save());
}

async function measureContrast(page: Page, selector: string): Promise<{ ratio: number; fg: string; bg: string }> {
  return page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) throw new Error(`Missing ${sel}`);
    const parse = (raw: string): [number, number, number, number] => {
      const m = raw.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
      if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
      const cs = raw.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/i);
      if (cs) return [Number(cs[1]) * 255, Number(cs[2]) * 255, Number(cs[3]) * 255, cs[4] !== undefined ? Number(cs[4]) : 1];
      return [0, 0, 0, 0];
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
    let op = 1;
    let opNode: HTMLElement | null = el;
    while (opNode) {
      op *= parseFloat(getComputedStyle(opNode).opacity || '1');
      opNode = opNode.parentElement;
    }
    const fgRaw = parse(getComputedStyle(el).color);
    const fg = blend([fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * op], bg);
    const lum = (rgb: [number, number, number]) => {
      const ch = rgb.map(v => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const l1 = lum(fg);
    const l2 = lum(bg);
    return {
      ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05),
      fg: `rgba(${fg.map(Math.round).join(',')}, op=${op.toFixed(2)})`,
      bg: `rgb(${bg.map(Math.round).join(',')})`
    };
  }, selector);
}

test.describe('PR #38 Final Verification: Localization, Onboarding, Clear Recent & Footer', () => {
  test('footer WCAG AA contrast across all 3 themes (all footer elements)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('app/');

    const footerSelectors = [
      '.site-footer .footer-brand p',
      '.site-footer .footer-brand-sub',
      '.site-footer .footer-privacy-pill',
      '.site-footer .footer-col h3',
      '.site-footer .footer-col a',
      '.site-footer .footer-col button',
      '.site-footer .footer-version',
      '.site-footer .footer-tags-label',
      '.site-footer [data-origin-footer-tags] button',
      '.site-footer [data-origin-footer-tags] button span',
      '.site-footer .footer-bottom',
      '.site-footer .footer-shortcuts kbd'
    ];

    for (const theme of ['light', 'dark', 'blueprint'] as const) {
      await page.locator(`[data-set-theme="${theme}"]`).click();
      await expect(page.locator('html')).toHaveAttribute('data-origin-theme', theme);
      await page.locator('.site-footer').scrollIntoViewIfNeeded();
      await page.waitForTimeout(120);

      for (const sel of footerSelectors) {
        const res = await measureContrast(page, sel);
        expect(res.ratio, `${theme} ${sel} (${res.fg} on ${res.bg})`).toBeGreaterThanOrEqual(4.5);
      }

      await page.screenshot({ path: path.join(OUT_DIR, `footer-${theme}.png`) });
    }
  });

  test('Clear Recent popover: ARIA, Escape, outside click, reduced motion, storage isolation, RTL & mobile clamping', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('app/');
    await page.evaluate(() => {
      localStorage.setItem('textpolish-recent-tools', JSON.stringify(['pdf-organizer', 'clean-text', 'csv-json']));
      localStorage.setItem('textpolish-favourites', JSON.stringify(['merge-pdfs']));
      localStorage.setItem('origin-spatial-theme', 'dark');
    });
    await page.reload();

    const trigger = page.locator('[data-origin-clear-recent]');
    const popover = page.locator('[data-origin-clear-popover]');
    await expect(trigger).toHaveAttribute('aria-controls', 'recent-confirm-popover');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    // Open & capture desktop screenshot
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(popover).toHaveAttribute('role', 'alertdialog');
    await expect(popover).toHaveClass(/is-open/);
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT_DIR, 'clear-recent-desktop.png') });

    // Escape from inside popover restores focus to trigger
    await page.keyboard.press('Escape');
    await expect(popover).toBeHidden();
    await expect(trigger).toBeFocused();

    // Outside click dismisses without clearing
    await trigger.click();
    await expect(popover).toBeVisible();
    await page.locator('[data-origin-search]').click();
    await expect(popover).toBeHidden();
    await expect(page.locator('[data-origin-recent]')).toBeVisible();

    // Mobile 390x844 clamping check (LTR)
    await page.setViewportSize({ width: 390, height: 844 });
    await trigger.click();
    await expect(popover).toHaveClass(/is-open/);
    await page.waitForTimeout(200);
    const mobileBox = await popover.boundingBox();
    expect(mobileBox).not.toBeNull();
    expect(mobileBox!.x).toBeGreaterThanOrEqual(0);
    expect(mobileBox!.x + mobileBox!.width).toBeLessThanOrEqual(392);
    await page.screenshot({ path: path.join(OUT_DIR, 'clear-recent-mobile-390.png') });
    await page.locator('[data-origin-clear-cancel]').click();

    // Arabic RTL clamping check
    await page.locator('[data-lang-select]').first().selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await trigger.click();
    await expect(popover).toHaveClass(/is-open/);
    await page.waitForTimeout(200);
    const rtlBox = await popover.boundingBox();
    expect(rtlBox).not.toBeNull();
    expect(rtlBox!.x).toBeGreaterThanOrEqual(0);
    expect(rtlBox!.x + rtlBox!.width).toBeLessThanOrEqual(392);
    await page.screenshot({ path: path.join(OUT_DIR, 'clear-recent-ar-rtl-mobile.png') });
    await page.locator('[data-origin-clear-cancel]').click();

    // Reduced motion confirm clears ONLY textpolish-recent-tools and moves focus deterministically
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await trigger.click();
    await expect(popover).toBeVisible();
    await page.locator('[data-origin-clear-confirm]').click();
    await expect(page.locator('[data-origin-recent]')).toBeHidden();
    await expect(page.locator('[data-origin-search]')).toBeFocused();

    const stored = await page.evaluate(() => ({
      recent: localStorage.getItem('textpolish-recent-tools'),
      favs: localStorage.getItem('textpolish-favourites'),
      theme: localStorage.getItem('origin-spatial-theme')
    }));
    expect(stored.recent).toBeNull();
    expect(stored.favs).toBe('["merge-pdfs"]');
    expect(stored.theme).toBe('dark');
  });

  test('onboarding: multi-file merge-pdfs, drag-and-drop, stale-control isolation, background guards & PDF Organizer picker', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('app/');

    // 1. No-file generator tool opens straight into active workspace (no onboarding gate)
    await page.locator('[data-origin-search]').fill('uuid');
    await page.getByRole('button', { name: /UUID Generator/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('[data-panel-onboarding]')).toHaveCount(0);
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // 2. Switching to file tool leaves ZERO stale copy/regenerate/clear buttons and NO nested role="button"
    await page.locator('[data-origin-search]').fill('merge pdfs');
    await page.getByRole('button', { name: /^Merge PDFs/i }).and(page.locator('button.row')).click();
    const onboarding = page.locator('[data-panel-onboarding]');
    await expect(onboarding).toBeVisible();
    await expect(page.locator('#panel-copy-btn')).toBeHidden();
    await expect(page.locator('#panel-regenerate-btn')).toBeHidden();
    await expect(page.locator('#panel-clear-btn')).toBeHidden();
    await expect(page.locator('#panel-options-wrap')).toBeHidden();
    await expect(onboarding.locator('.wb-onboarding-dropzone')).not.toHaveAttribute('role', 'button');
    await expect(onboarding.locator('.wb-onboarding-dropzone')).not.toHaveAttribute('tabindex', '0');
    await page.screenshot({ path: path.join(OUT_DIR, 'merge-pdfs-onboarding-empty.png') });

    // 3. Multi-file progress + mixed invalid/valid warning preservation (without clobbering status)
    const pdf1 = await buildSamplePdf(1, 'First');
    const pdf2 = await buildSamplePdf(1, 'Second');
    await page.locator('[data-panel-file-input]').setInputFiles([
      { name: 'first.pdf', mimeType: 'application/pdf', buffer: pdf1 },
      { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a pdf') }
    ]);
    await expect(onboarding.locator('.wb-onboarding-status')).toBeVisible();
    await expect(onboarding.locator('.wb-onboarding-error')).toBeVisible();
    await page.screenshot({ path: path.join(OUT_DIR, 'merge-pdfs-onboarding-1-of-2.png') });

    // Add 2nd PDF via real DragEvent('drop') on dropzone -> background curtain must NOT show
    await page.evaluate(
      (bytesArr) => {
        const dt = new DataTransfer();
        dt.items.add(new File([new Uint8Array(bytesArr)], 'second.pdf', { type: 'application/pdf' }));
        const dz = document.querySelector('[data-panel-onboarding] .wb-onboarding-dropzone');
        dz?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      },
      Array.from(pdf2)
    );
    await expect(page.locator('[data-origin-curtain]')).not.toHaveClass(/show/);
    await expect(onboarding).toHaveCount(0);
    await expect(page.locator('#panel-options-wrap')).toBeVisible();
    await expect(page.locator('.reorder-list .reorder-item')).toHaveCount(2);
    await page.screenshot({ path: path.join(OUT_DIR, 'merge-pdfs-loaded-reorder.png') });
    await page.locator('#panel-close').click();

    // 4. Staged incompatible file notice + Escape does NOT clear staged Origin file
    await page.locator('[data-origin-file-input]').setInputFiles({
      name: 'staged.pdf',
      mimeType: 'application/pdf',
      buffer: pdf1
    });
    await page.locator('[data-origin-search]').fill('bibtex');
    await page.getByRole('button', { name: /BibTeX cleaner/i }).and(page.locator('button.row')).click();
    await expect(page.locator('[data-panel-onboarding] .wb-onboarding-error')).toContainText('staged.pdf');
    await page.keyboard.press('Escape');
    await expect(page.locator('#panel')).toBeHidden();
    await expect(page.locator('[data-origin-drop-in] h2')).toHaveText('staged.pdf');

    // 5. Clear staged file on dashboard, then PDF Organizer opens empty with inline validation
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-origin-specimen-title]')).toBeVisible();
    await page.locator('[data-origin-search]').fill('organizer');
    await page.getByRole('button', { name: /PDF Page Organizer/i }).and(page.locator('button.row')).click();
    const pdfWb = page.locator('[data-workbench-tool="pdf-organizer"]');
    await expect(pdfWb.locator('[data-wb-empty]')).toBeVisible();
    await expect(pdfWb.locator('[data-wb-choose-pdf]')).toBeFocused();
    await page.screenshot({ path: path.join(OUT_DIR, 'pdf-organizer-empty.png') });

    await pdfWb.locator('[data-wb-file-input]').setInputFiles({
      name: 'wrong.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not a pdf')
    });
    await expect(pdfWb.locator('.wb-onboarding-error')).toContainText('wrong.txt');

    await pdfWb.locator('[data-wb-file-input]').setInputFiles({
      name: 'valid.pdf',
      mimeType: 'application/pdf',
      buffer: pdf1
    });
    await expect(pdfWb.locator('.wb-canvas-frame canvas').first()).toBeVisible();
    await page.screenshot({ path: path.join(OUT_DIR, 'pdf-organizer-loaded.png') });
    await pdfWb.locator('[data-wb-close]').click();
  });

  test('renders translated onboarding & footer across all 7 locales and captures visual samples', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('app/');

    const localeSamples: Array<{ code: string; expectedFormatLabel: RegExp; expectedFooterSub: RegExp }> = [
      { code: 'en', expectedFormatLabel: /Supported formats:/i, expectedFooterSub: /by TextPolish/i },
      { code: 'ja', expectedFormatLabel: /対応形式:/, expectedFooterSub: /TextPolish 製/ },
      { code: 'ko', expectedFormatLabel: /지원 형식:/, expectedFooterSub: /TextPolish 제작/ },
      { code: 'zh-CN', expectedFormatLabel: /支持的格式：/, expectedFooterSub: /由 TextPolish 提供/ },
      { code: 'ar', expectedFormatLabel: /التنسيقات المدعومة:/, expectedFooterSub: /من TextPolish/ },
      { code: 'fr', expectedFormatLabel: /Formats pris en charge/, expectedFooterSub: /par TextPolish/ },
      { code: 'es', expectedFormatLabel: /Formatos compatibles:/, expectedFooterSub: /por TextPolish/ }
    ];

    for (const sample of localeSamples) {
      await page.locator('[data-lang-select]').first().selectOption(sample.code);
      if (sample.code === 'ar') {
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      } else {
        await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
      }
      await expect(page.locator('.footer-brand-sub')).toContainText(sample.expectedFooterSub);

      await page.locator('[data-origin-search]').fill('PDF');
      await page.locator('[data-origin-studio-list] button.row').first().click();
      await expect(page.locator('#panel .wb-onboarding-formats-label, .wb-overlay .wb-onboarding-formats-label').first()).toContainText(
        sample.expectedFormatLabel
      );

      if (sample.code !== 'en') {
        await page.screenshot({ path: path.join(OUT_DIR, `onboarding-locale-${sample.code}.png`) });
      }
      const closePanel = page.locator('#panel-close');
      if (await closePanel.isVisible()) await closePanel.click();
      else await page.locator('[data-wb-close]').click();
    }

    // Mobile 390x844 onboarding & footer check
    await page.locator('[data-lang-select]').first().selectOption('en');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.site-footer').scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: path.join(OUT_DIR, 'mobile-390-footer.png') });
  });
});
