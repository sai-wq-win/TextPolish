import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.describe('Batch 4: Design tools', () => {
  test('discovers and runs all 7 design tools in Origin with previews, downloads, mobile, RTL, and zero external requests', async ({ page }) => {
    const externalRequests: string[] = [];
    page.on('request', req => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    await page.goto('app/');
    await expect(page.locator('[data-origin-visible-count]')).toHaveText('67');

    // Also verify Work in Progress section is now empty (0 WIP instruments)
    await expect(page.locator('[data-origin-wip-count]')).toHaveCount(0);

    async function openDesignTool(search: string, nameRegex: RegExp) {
      await page.locator('[data-origin-search]').fill(search);
      await page.getByRole('button', { name: nameRegex }).and(page.locator('button.row')).click();
      await expect(page.locator('#panel')).toBeVisible();
    }

    // 1. Contrast Checker (color-studio)
    await openDesignTool('contrast', /Contrast Checker/i);
    await page.locator('#opt-foreground').fill('#000000');
    await page.locator('#opt-background').fill('#FFFFFF');
    await expect(page.locator('#panel-preview')).toContainText('21:1');
    await page.locator('#panel-close').click();

    // 2. Gradient Builder (gradient-lab)
    await openDesignTool('gradient', /Gradient Builder/i);
    await expect(page.locator('#panel-preview')).toContainText('linear-gradient');
    await page.locator('#panel-close').click();

    // 3. QR Code (qr-studio)
    await openDesignTool('qr code', /QR Code/i);
    await page.locator('#opt-textInput').fill('https://sai-wq-win.github.io/TextPolish/');
    await expect(page.locator('#panel-preview')).toContainText('29×29 modules');
    const [qrDl] = await Promise.all([page.waitForEvent('download'), page.locator('#export-btn').click()]);
    expect(qrDl.suggestedFilename()).toBe('qr-code.svg');
    expect(readFileSync((await qrDl.path())!, 'utf8')).toContain('<svg');
    await expect(page.locator('#panel')).toBeHidden();

    // 4. Shadow Builder (shadow-lab)
    await openDesignTool('shadow', /Shadow Builder/i);
    await expect(page.locator('#panel-preview')).toContainText('box-shadow:');
    await page.locator('#panel-close').click();

    // 5. Type Scale (type-scale)
    await openDesignTool('type scale', /Type Scale/i);
    await expect(page.locator('#panel-preview')).toContainText('16px');
    await page.locator('#panel-close').click();

    // 6. Unit Converter (unit-calc)
    await openDesignTool('unit converter', /Unit Converter/i);
    await page.locator('#opt-value').fill('32');
    await expect(page.locator('#panel-preview')).toContainText('2rem');
    await page.locator('#panel-close').click();

    // 7. CSS / HTML Minifier (code-minify)
    await openDesignTool('minifier', /CSS \/ HTML Minifier/i);
    await page.locator('#opt-codeInput').fill('/* note */ .btn { padding: 8px 12px; }');
    await expect(page.locator('#panel-preview')).toContainText('.btn{padding:8px 12px}');

    // Mobile viewport check
    await page.setViewportSize({ width: 390, height: 667 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Arabic RTL check
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.locator('[data-lang-select]').first().selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.locator('[data-origin-search]').fill('qr');
    await expect(page.getByRole('button', { name: /رمز QR/i }).and(page.locator('button.row'))).toBeVisible();

    expect(externalRequests).toEqual([]);
  });
});
