import { expect, test } from '@playwright/test';

test('first-run guide explains the basic workflow and links to help', async ({ page, context }) => {
  await context.clearCookies();
  await page.goto('app/');
  const guide = page.locator('#onboarding-banner');
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('Choose a file');
  await expect(guide).toContainText('Recent activity stores file names');
  await expect(guide.getByRole('link', { name: 'How privacy works' })).toHaveAttribute('href', '../privacy.html');
  await expect(guide.getByRole('link', { name: 'Read the tool guide' })).toHaveAttribute('href', /TOOL-GUIDE\.md/);
  await guide.getByRole('button', { name: 'Dismiss guide' }).click();
  await expect(guide).toBeHidden();
  await page.reload();
  await expect(guide).toBeHidden();
});

test('workspace remains usable at a narrow mobile viewport without horizontal page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('app/');
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible();
  await expect(page.locator('.sidebar')).toBeHidden();
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
  await expect(page.getByRole('button', { name: 'Tools' })).toBeVisible();
});

test('privacy page explains local browser storage and hosting metadata accurately', async ({ page }) => {
  await page.goto('../privacy.html');
  await expect(page.getByRole('heading', { name: 'What is stored in your browser?' })).toBeVisible();
  await expect(page.locator('main')).toContainText('GitHub Pages');
  await expect(page.locator('main')).toContainText('connect-src');
});
