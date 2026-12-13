import { expect, test } from '@playwright/test';

test.describe('Batch 1: Security & Productivity tools (pass-forge, hash-gen, uuid-gen, lorem-gen)', () => {
  test('discovers all four Batch 1 tools in Origin and runs them with zero external network requests', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const externalRequests: string[] = [];
    page.on('request', req => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    await page.goto('app/');
    await expect(page.locator('[data-origin-visible-count]')).toHaveText('38');

    // 1. Password Generator (pass-forge)
    await page.locator('[data-origin-search]').fill('password');
    await page.getByRole('button', { name: /Password Generator/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/Password Generator/i);
    await page.locator('#opt-count').fill('2');
    await expect(page.locator('#panel-copy-items .copy-item-row')).toHaveCount(2);
    await page.locator('#panel-copy-btn').click();
    await page.locator('#panel-regenerate-btn').click();
    await expect(page.locator('#panel-copy-items .copy-item-row')).toHaveCount(2);
    await page.locator('#panel-clear-btn').click();
    await expect(page.locator('#panel-copy-items')).toBeHidden();
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // 2. Hash Generator (hash-gen)
    await page.locator('[data-origin-search]').fill('hash');
    await page.getByRole('button', { name: /Hash Generator/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await page.locator('#opt-textInput').fill('abc');
    await expect(page.locator('#panel-preview')).toContainText(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    await page.locator('#panel-copy-btn').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    await page.locator('#panel-clear-btn').click();
    await page.locator('#panel-close').click();

    // 3. UUID Generator (uuid-gen)
    await page.locator('[data-origin-search]').fill('uuid');
    await page.getByRole('button', { name: /UUID Generator/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-copy-items .copy-item-row')).toHaveCount(5);
    await page.locator('#panel-regenerate-btn').click();
    await page.locator('#panel-close').click();

    // 4. Placeholder Text (lorem-gen)
    await page.locator('[data-origin-search]').fill('placeholder');
    await page.getByRole('button', { name: /Placeholder Text/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-preview')).toContainText('Lorem ipsum');
    await page.locator('#panel-regenerate-btn').click();
    await page.locator('#panel-clear-btn').click();
    await page.locator('#panel-close').click();

    expect(externalRequests).toEqual([]);
  });
});
