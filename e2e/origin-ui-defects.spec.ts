import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

async function buildSamplePdfBuffer(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage([300, 400]);
  return Buffer.from(await doc.save());
}

/** Compute WCAG 2.2 relative luminance and contrast ratio inside the page. */
async function measureContrast(page: Page, selector: string): Promise<{ ratio: number; fg: string; bg: string; fontSize: number }> {
  return page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) throw new Error(`Missing element for contrast check: ${sel}`);

    const parseRgba = (raw: string): [number, number, number, number] => {
      const m = raw.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
      if (!m) return [0, 0, 0, 1];
      return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
    };

    const blend = (fg: [number, number, number, number], bg: [number, number, number]): [number, number, number] => {
      const a = fg[3];
      return [
        fg[0] * a + bg[0] * (1 - a),
        fg[1] * a + bg[1] * (1 - a),
        fg[2] * a + bg[2] * (1 - a)
      ];
    };

    const getEffectiveBg = (node: HTMLElement): [number, number, number] => {
      const chain: [number, number, number, number][] = [];
      let cur: HTMLElement | null = node;
      while (cur) {
        const c = parseRgba(getComputedStyle(cur).backgroundColor);
        if (c[3] > 0) chain.unshift(c);
        cur = cur.parentElement;
      }
      let rgb: [number, number, number] = [255, 255, 255];
      for (const layer of chain) {
        rgb = blend(layer, rgb);
      }
      return rgb;
    };

    const lum = ([r, g, b]: [number, number, number]): number => {
      const chan = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
    };

    const cs = getComputedStyle(el);
    const fgRaw = parseRgba(cs.color);
    let effectiveOpacity = 1;
    let opNode: HTMLElement | null = el;
    while (opNode) {
      effectiveOpacity *= parseFloat(getComputedStyle(opNode).opacity || '1');
      opNode = opNode.parentElement;
    }
    const bgRgb = getEffectiveBg(el);
    const fgRgb = blend([fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * effectiveOpacity], bgRgb);
    const l1 = lum(fgRgb);
    const l2 = lum(bgRgb);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    return {
      ratio,
      fg: `${cs.color} (opacity ${effectiveOpacity.toFixed(2)})`,
      bg: `rgb(${bgRgb.map((n) => Math.round(n)).join(', ')})`,
      fontSize: parseFloat(cs.fontSize)
    };
  }, selector);
}

test.describe('Defect A: Tool selection and empty-file states', () => {
  test('shows accepted formats, explains incompatible files, prevents duplicate staging, and runs BibTeX cleaner on drop or select', async ({ page }) => {
    await page.goto('app/');
    await expect(page.locator('[data-origin-search]')).toBeVisible();

    // 1. Open a file-dependent tool without a file
    await page.getByRole('button', { name: /BibTeX cleaner/i }).and(page.locator('button.row')).click();
    await expect(page.locator('[data-origin-drop-in] h2')).toContainText(/BibTeX cleaner/i);
    await expect(page.locator('.origin-empty-formats')).toContainText(/bib/i);
    await expect(page.locator('[data-origin-choose]')).toBeVisible();
    await expect(page.locator('[data-origin-choose]')).toBeFocused();
    await expect(page.locator('#panel')).toBeHidden();

    // 2. Select an incompatible PDF file -> explains why & does not enter broken ready state
    const pdfBuf = await buildSamplePdfBuffer();
    await page.locator('[data-origin-file-input]').setInputFiles({
      name: 'wrong-type.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuf
    });
    await expect(page.locator('#panel')).toBeHidden();
    await expect(page.locator('.origin-empty-incompatible')).toBeVisible();
    await expect(page.locator('.origin-empty-incompatible')).toContainText('wrong-type.pdf');
    await expect(page.locator('.origin-empty-incompatible')).toContainText(/bib/i);

    // 3. Drop a compatible .bib file -> immediately launches BibTeX cleaner once
    const bibContent = '@article{smith2024, author={Smith, A.}, title={Local Tools}, year={2024}}';
    await page.evaluate((text) => {
      const dt = new DataTransfer();
      dt.items.add(new File([text], 'library.bib', { type: 'text/plain' }));
      window.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    }, bibContent);

    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/BibTeX cleaner/i);

    // Close panel and verify Escape/cancel resets empty prompt cleanly
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // Re-open BibTeX cleaner via search + Enter and select compatible file via file input
    await page.locator('[data-origin-file-input]').setInputFiles([]);
    await page.locator('[data-origin-brand]').first().click();
    await page.getByRole('button', { name: /BibTeX cleaner/i }).and(page.locator('button.row')).click();
    await expect(page.locator('[data-origin-choose]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-origin-specimen-title]')).toBeVisible();

    await page.getByRole('button', { name: /BibTeX cleaner/i }).and(page.locator('button.row')).click();
    await page.locator('[data-origin-file-input]').setInputFiles({
      name: 'refs.bib',
      mimeType: 'text/plain',
      buffer: Buffer.from(bibContent)
    });
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/BibTeX cleaner/i);

    // 4. Duplicate file drop/selection: dropping the same file twice keeps 1 staged file and 1 tool launch
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();
    await page.locator('[data-origin-file-input]').setInputFiles({
      name: 'refs.bib',
      mimeType: 'text/plain',
      buffer: Buffer.from(bibContent)
    });
    await expect(page.locator('[data-origin-drop-in] h2')).toHaveText('refs.bib');
    await expect(page.locator('[data-origin-drop-in] h2')).not.toContainText('+1');
    await page.getByRole('button', { name: /BibTeX cleaner/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toHaveCount(1);
    await expect(page.locator('#panel')).toBeVisible();
  });
});

test.describe('Defect B: Origin theme consistency and WCAG AA contrast', () => {
  for (const theme of ['light', 'dark', 'blueprint'] as const) {
    test(`applies ${theme} tokens consistently and meets WCAG AA contrast across text & unavailable states`, async ({ page }) => {
      await page.goto('app/');
      await page.locator(`[data-set-theme="${theme}"]`).click();
      await expect(page.locator('html')).toHaveAttribute('data-origin-theme', theme);

      // Trigger empty/incompatible state and expand WIP section so all disabled/unavailable states are measured
      await page.locator('[data-origin-wip-toggle]').click();
      await expect(page.locator('[data-origin-wip-list]')).toBeVisible();
      await page.getByRole('button', { name: /BibTeX cleaner/i }).and(page.locator('button.row')).click();
      await page.locator('[data-origin-file-input]').setInputFiles({
        name: 'bad.pdf',
        mimeType: 'application/pdf',
        buffer: await buildSamplePdfBuffer()
      });
      await expect(page.locator('.origin-empty-incompatible')).toBeVisible();

      const checks: Array<{ selector: string; minRatio: number }> = [
        { selector: '.hero h1', minRatio: 3.0 },
        { selector: '.grp-h h2', minRatio: 3.0 },
        { selector: '.grp-h p', minRatio: 4.5 },
        { selector: '[data-origin-drop-in] > p', minRatio: 4.5 },
        { selector: '.rt b', minRatio: 4.5 },
        { selector: '.rt small', minRatio: 4.5 },
        { selector: '.btn-spatial-primary', minRatio: 4.5 },
        { selector: '.studio-count-badge', minRatio: 4.5 },
        { selector: '.studio-empty-note', minRatio: 4.5 },
        { selector: '.wip-badge', minRatio: 4.5 },
        { selector: '[data-origin-wip-list] .row:disabled .rt b', minRatio: 4.5 },
        { selector: '[data-origin-wip-list] .row:disabled .rt small', minRatio: 4.5 },
        { selector: '.origin-empty-formats', minRatio: 4.5 },
        { selector: '.origin-empty-incompatible', minRatio: 4.5 }
      ];

      for (const { selector, minRatio } of checks) {
        const res = await measureContrast(page, selector);
        expect(res.ratio, `${theme} ${selector} contrast (${res.fg} on ${res.bg})`).toBeGreaterThanOrEqual(minRatio);
      }
    });
  }

  test('preserves legacy theme switching cycle on static pages', async ({ page }) => {
    await page.goto('about.html');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await page.evaluate(() => localStorage.getItem('textpolish-theme'))).toBeNull();

    // Click 1: system -> light (preference saved as light, resolved light)
    await page.locator('#theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await page.evaluate(() => localStorage.getItem('textpolish-theme'))).toBe('light');

    // Click 2: light -> dark
    await page.locator('#theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(() => localStorage.getItem('textpolish-theme'))).toBe('dark');

    // Clicks 3-6: paper -> midnight -> high-contrast -> system (restores light)
    const expected = [
      { pref: 'paper', attr: 'paper' },
      { pref: 'midnight', attr: 'midnight' },
      { pref: 'high-contrast', attr: 'high-contrast' },
      { pref: 'system', attr: 'light' }
    ];
    for (const step of expected) {
      await page.locator('#theme-toggle').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', step.attr);
      expect(await page.evaluate(() => localStorage.getItem('textpolish-theme'))).toBe(step.pref);
    }
  });
});

test.describe('Defect C: Responsive headings and text wrapping', () => {
  const viewports = [1440, 1024, 768, 390];
  const locales = ['en', 'fr', 'es', 'ar', 'ja', 'ko', 'zh-CN'];

  for (const width of viewports) {
    test(`renders Index and Deck headings without mid-word breaks or overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('app/');

      for (const view of ['index', 'deck'] as const) {
        await page.locator(`[data-origin-view="${view}"]`).click();
        await expect(page.locator(`[data-origin-view="${view}"]`)).toHaveAttribute('aria-pressed', 'true');

        await expect(page.locator('.hero h1')).toBeVisible();
        await expect(page.locator('h1:visible')).toHaveCount(1);

        const metrics = await page.evaluate(() => {
          const h1 = document.querySelector<HTMLElement>('.hero h1');
          const h2 = document.querySelector<HTMLElement>('.grp-h h2, .deck-group-head h2');
          return {
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            h1Hyphens: h1 ? getComputedStyle(h1).hyphens : '',
            h1Wrap: h1 ? getComputedStyle(h1).overflowWrap : '',
            h2Hyphens: h2 ? getComputedStyle(h2).hyphens : ''
          };
        });
        expect(metrics.overflow).toBeLessThanOrEqual(0);
        expect(metrics.h1Hyphens).toBe('manual');
        expect(metrics.h1Wrap).toBe('normal');
        expect(metrics.h2Hyphens).toBe('manual');
      }
    });
  }

  test('preserves Arabic RTL and CJK typography at 390px mobile in both Index and Deck views', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('app/');

    for (const locale of locales) {
      await page.locator('[data-lang-select]').first().selectOption(locale);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      if (locale === 'ar') {
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      } else {
        await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
      }

      for (const view of ['index', 'deck'] as const) {
        await page.locator(`[data-origin-view="${view}"]`).click();
        await expect(page.locator('.hero h1')).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        expect(overflow, `${locale} ${view} horizontal overflow`).toBeLessThanOrEqual(0);
      }
    }
  });
});

test.describe('Defect D: Empty studios, single-tool studio, and WIP availability', () => {
  test('labels empty studios as work in progress, keeps 1-tool security functional, and filters search cleanly', async ({ page }) => {
    await page.goto('app/');

    for (const view of ['index', 'deck'] as const) {
      await page.locator(`[data-origin-view="${view}"]`).click();

      // Empty studios (images, design) must show clear unavailability notice
      const emptyStudios = page.locator('[data-origin-studio-empty="true"]');
      await expect(emptyStudios).toHaveCount(2);
      await expect(emptyStudios.first()).toContainText(/Work in progress|Coming later/i);

      // Populated studio (security) remains functional (redact-helper + Batch 1 security tools)
      await expect(page.locator('[data-origin-studio-list="security"] button')).toHaveCount(4);

      // Multi-tool studio (documents) remains populated
      const docCount = await page.locator('[data-origin-studio-list="documents"] button').count();
      expect(docCount).toBeGreaterThan(1);
    }

    // WIP section expands and keeps WIP entries disabled
    const wipToggle = page.locator('[data-origin-wip-toggle]');
    await wipToggle.click();
    await expect(wipToggle).toHaveAttribute('aria-expanded', 'true');
    const firstWipBtn = page.locator('[data-origin-wip-list] button').first();
    await expect(firstWipBtn).toBeDisabled();
    await expect(firstWipBtn).toHaveAttribute('aria-disabled', 'true');

    // Search hides empty studios and reveals matching working tools
    await page.locator('[data-origin-search]').fill('pdf');
    await expect(page.locator('[data-origin-studio-empty="true"]')).toHaveCount(0);
    await expect(page.locator('[data-origin-studio-list="documents"] button').first()).toBeVisible();
  });
});
