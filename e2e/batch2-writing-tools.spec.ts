import { expect, test } from '@playwright/test';

test.describe('Batch 2: Writing tools (case-convert, line-tools, md-preview, md-print)', () => {
  test('discovers, launches, runs, copies/exports all four tools with safe Markdown handling and zero external requests', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const externalRequests: string[] = [];
    page.on('request', req => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    await page.goto('app/');
    await expect(page.locator('[data-origin-visible-count]')).toHaveText('93');

    // 1. Case Converter
    await page.locator('[data-origin-search]').fill('case');
    await page.getByRole('button', { name: /Case Converter/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/Case Converter/i);
    await page.locator('#opt-mode').selectOption('snake');
    await page.locator('#opt-textInput').fill('Hello World Test');
    await expect(page.locator('#panel-preview')).toContainText('hello_world_test');
    await page.locator('#panel-copy-btn').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('hello_world_test');
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // 2. Line Tools (Two-Pane Text Workbench)
    await page.locator('[data-origin-search]').fill('line');
    await page.getByRole('button', { name: /Line Tools/i }).and(page.locator('button.row')).click();
    const lineWb = page.locator('[data-workbench-tool="line-tools"]');
    await expect(lineWb).toBeVisible();
    await lineWb.locator('[data-wb-opt-sort]').selectOption('asc');
    await lineWb.locator('[data-wb-opt-dedup]').selectOption('exact');
    await lineWb.locator('[data-wb-text-input]').fill('zeta\nalpha\nalpha\nbeta');
    await expect(lineWb.locator('[data-wb-text-output]')).toContainText('alpha\nbeta\nzeta');
    await lineWb.locator('[data-wb-close]').click();
    await lineWb.locator('[data-wb-discard]').click();
    await expect(lineWb).toHaveCount(0);

    // 3. Markdown Preview (including XSS/javascript: link protection)
    await page.locator('[data-origin-search]').fill('markdown preview');
    await page.getByRole('button', { name: /Markdown Preview/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/Markdown Preview/i);
    await page.locator('#opt-textInput').fill('# Title\n\n<script>alert(1)</script>\n\n[Bad](javascript:alert(1))');
    await expect(page.locator('#panel-preview .studio-preview')).toContainText('Title');
    await expect(page.locator('#panel-preview script')).toHaveCount(0);
    await expect(page.locator('#panel-preview')).not.toContainText('javascript:');
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // 4. Markdown Print (self-contained print HTML download)
    await page.locator('[data-origin-search]').fill('markdown print');
    await page.getByRole('button', { name: /Markdown Print/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/Markdown Print/i);
    await page.locator('#opt-title').fill('Thesis Draft');
    await page.locator('#opt-textInput').fill('# Chapter 1\n\nReady for print.');
    await expect(page.locator('#panel-preview .studio-preview')).toContainText('Chapter 1');
    await expect(page.locator('#export-btn')).toBeEnabled();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#export-btn').click()
    ]);
    expect(download.suggestedFilename()).toBe('markdown-print.html');
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const { readFileSync } = await import('node:fs');
    const downloadedHtml = readFileSync(downloadPath!, 'utf8');
    expect(downloadedHtml).toContain('@page');
    expect(downloadedHtml).toContain('Thesis Draft');

    expect(externalRequests).toEqual([]);
  });
});
