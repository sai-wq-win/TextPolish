import { expect, test } from '@playwright/test';

test.describe('Batch 3: Core Data Utilities (json-format, csv-json, base64-tool, time-epoch)', () => {
  test('json-format: visible in Data studio, formats, validates invalid JSON, copies, and clears', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const externalRequests: string[] = [];
    const consoleErrors: string[] = [];
    page.on('request', req => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('app/');
    await expect(page.locator('[data-origin-visible-count]')).toHaveText('68');

    const dataStudio = page.locator('[data-origin-studio-list="data"]');
    await expect(dataStudio.locator('button.row').filter({ hasText: /JSON Formatter/i })).toBeVisible();
    await expect(dataStudio.locator('button.row').filter({ hasText: /CSV <-> JSON/i })).toBeVisible();
    await expect(dataStudio.locator('button.row').filter({ hasText: /Base64/i })).toBeVisible();
    await expect(dataStudio.locator('button.row').filter({ hasText: /Unix Timestamp/i })).toBeVisible();

    await page.locator('[data-origin-search]').fill('json formatter');
    await page.getByRole('button', { name: /JSON Formatter/i }).and(page.locator('button.row')).click();
    const jsonWb = page.locator('[data-workbench-tool="json-format"]');
    await expect(jsonWb).toBeVisible();

    await jsonWb.locator('[data-wb-data-input]').fill('{"bad":}');
    await expect(jsonWb.locator('[data-wb-validation]')).toContainText(/Invalid JSON/i);

    await jsonWb.locator('[data-wb-data-input]').fill('{"b":1,"a":true}');
    await jsonWb.locator('[data-wb-view-code]').click();
    await expect(jsonWb.locator('[data-wb-data-output]')).toContainText('"b": 1');
    await jsonWb.locator('[data-wb-copy]').click();
    const copiedJson = await page.evaluate(() => navigator.clipboard.readText());
    expect(copiedJson.replace(/\r\n/g, '\n')).toBe('{\n  "b": 1,\n  "a": true\n}');

    await jsonWb.locator('[data-wb-clear]').click();
    await jsonWb.locator('[data-wb-close]').click();
    await expect(jsonWb).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('csv-json: converts CSV to JSON and exports converted.json', async ({ page }) => {
    await page.goto('app/');
    await page.locator('[data-origin-search]').fill('csv');
    await page.getByRole('button', { name: /CSV <-> JSON/i }).and(page.locator('button.row')).click();
    const csvWb = page.locator('[data-workbench-tool="csv-json"]');
    await expect(csvWb).toBeVisible();

    await csvWb.locator('[data-wb-data-input]').fill('name,role\nAda,Analyst');
    await expect(csvWb.locator('[data-wb-data-output]')).toContainText('Analyst');
    await csvWb.locator('[data-wb-view-code]').click();
    await expect(csvWb.locator('[data-wb-data-output]')).toContainText('"role": "Analyst"');
    await expect(csvWb.locator('[data-wb-export]')).toBeEnabled();

    const [csvDownload] = await Promise.all([
      page.waitForEvent('download'),
      csvWb.locator('[data-wb-export]').click()
    ]);
    expect(csvDownload.suggestedFilename()).toBe('converted.json');
  });

  test('base64-tool: encodes UTF-8 with emoji, shows non-encryption note, and flags invalid Base64', async ({ page }) => {
    await page.goto('app/');
    await page.locator('[data-origin-search]').fill('base64');
    await page.getByRole('button', { name: /Base64/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();

    await page.locator('#opt-textInput').fill('café 🌍');
    await expect(page.locator('#panel-preview')).toContainText('Base64 is an encoding format, not encryption.');
    await expect(page.locator('#panel-preview')).toContainText('Y2Fmw6kg8J+MjQ==');

    await page.locator('#opt-mode').selectOption('decode');
    await page.locator('#opt-textInput').fill('not@base64!');
    await expect(page.locator('#panel-error')).toContainText(/Invalid Base64/i);
  });

  test('time-epoch: converts Unix timestamp 0 to UTC ISO and provides 3 copyable items', async ({ page }) => {
    await page.goto('app/');
    await page.locator('[data-origin-search]').fill('unix timestamp');
    await page.getByRole('button', { name: /Unix Timestamp/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();

    await page.locator('#opt-textInput').fill('0');
    await expect(page.locator('#panel-preview')).toContainText('1970-01-01T00:00:00.000Z');
    await expect(page.locator('#panel-copy-items .copy-item-row')).toHaveCount(3);
  });

  test('renders cleanly on 390x844 mobile and Arabic RTL without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('app/');
    await page.locator('[data-lang-select]').first().selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

    await page.locator('[data-origin-search]').fill('json');
    await page.getByRole('button', { name: /JSON/i }).and(page.locator('button.row')).first().click();
    await expect(page.locator('#panel')).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBe(false);
  });
});
