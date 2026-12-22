import { expect, test } from '@playwright/test';

test.describe('Batch 4: Developer & Data Inspection Utilities (yaml-json, url-parser, regex-lab, jwt-decode)', () => {
  test('yaml-json: visible in Data studio, converts YAML to JSON, rejects unsupported tags, copies, and clears', async ({ page, context }) => {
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
    await expect(dataStudio.locator('button.row').filter({ hasText: /YAML <-> JSON/i })).toBeVisible();
    await expect(dataStudio.locator('button.row').filter({ hasText: /URL Parser/i })).toBeVisible();
    await expect(dataStudio.locator('button.row').filter({ hasText: /Regex Tester/i })).toBeVisible();
    await expect(dataStudio.locator('button.row').filter({ hasText: /JWT Decoder/i })).toBeVisible();

    await page.locator('[data-origin-search]').fill('yaml');
    await page.getByRole('button', { name: /YAML <-> JSON/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();

    await page.locator('#opt-textInput').fill('val: !custom foo');
    await expect(page.locator('#panel-error')).toContainText(/Unsupported YAML/i);

    await page.locator('#opt-textInput').fill('name: TextPolish\ncount: 46');
    await expect(page.locator('#panel-preview')).toContainText('"count": 46');
    await page.locator('#panel-copy-btn').click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.replace(/\r\n/g, '\n')).toBe('{\n  "name": "TextPolish",\n  "count": 46\n}');

    await page.locator('#panel-clear-btn').click();
    expect(consoleErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('url-parser: parses URL with duplicate query params and requires Base URL for relative URLs', async ({ page }) => {
    await page.goto('app/');
    await page.locator('[data-origin-search]').fill('url parser');
    await page.getByRole('button', { name: /URL Parser/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();

    await page.locator('#opt-textInput').fill('/docs/guide?x=1');
    await expect(page.locator('#panel-error')).toContainText(/Base URL/i);

    await page.locator('#opt-baseUrl').fill('https://example.com/');
    await page.locator('#opt-textInput').fill('/docs/guide?tag=b&tag=a');
    await expect(page.locator('#panel-preview')).toContainText('[1] tag = b');
    await expect(page.locator('#panel-preview')).toContainText('[2] tag = a');
  });

  test('regex-lab: matches named groups and reports invalid patterns', async ({ page }) => {
    await page.goto('app/');
    await page.locator('[data-origin-search]').fill('regex');
    await page.getByRole('button', { name: /Regex Tester/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();

    await page.locator('#opt-pattern').fill('[unclosed');
    await page.locator('#opt-textInput').fill('abc');
    await expect(page.locator('#panel-error')).toContainText(/Invalid regular expression/i);

    await page.locator('#opt-pattern').fill('(?<w>[a-z]+)-(\\d+)');
    await page.locator('#opt-textInput').fill('box-12 and box-34');
    await expect(page.locator('#panel-preview')).toContainText('[#1: box-12]');
  });

  test('jwt-decode: decodes 3-segment JWT, displays non-verification notice, and rejects invalid tokens', async ({ page }) => {
    await page.goto('app/');
    await page.locator('[data-origin-search]').fill('jwt');
    await page.getByRole('button', { name: /JWT Decoder/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();

    await page.locator('#opt-textInput').fill('only.two');
    await expect(page.locator('#panel-error')).toContainText(/three/i);

    // Header: {"alg":"HS256","typ":"JWT"} | Payload: {"sub":"12345","iss":"test"}
    const sampleJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NSIsImlzcyI6InRlc3QifQ.sig';
    await page.locator('#opt-textInput').fill(sampleJwt);
    await expect(page.locator('#panel-preview')).toContainText(
      'Decoding is not signature verification. This tool does not establish that a token is authentic, valid, or trustworthy.'
    );
    await expect(page.locator('#panel-preview')).toContainText('"sub": "12345"');
  });

  test('renders cleanly on 390x844 mobile and Arabic RTL without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('app/');
    await page.locator('[data-lang-select]').first().selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

    await page.locator('[data-origin-search]').fill('jwt');
    await page.getByRole('button', { name: /JWT/i }).and(page.locator('button.row')).first().click();
    await expect(page.locator('#panel')).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBe(false);
  });
});
