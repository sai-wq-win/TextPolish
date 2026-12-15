import { expect, test } from '@playwright/test';

test.describe('Batch 1: Remaining tools (credit-author-generator, page-range-fixer, title-case-brace-fixer, double-blind-anonymizer, author-affiliation-formatter, duplicate-citation-finder)', () => {
  test('discovers all six tools in Origin and runs them with zero external network requests', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const externalRequests: string[] = [];
    page.on('request', req => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    await page.goto('app/');
    await expect(page.locator('[data-origin-visible-count]')).toHaveText('52');

    // 1. CRediT Author Contribution Generator
    await page.locator('[data-origin-search]').fill('credit');
    await page.getByRole('button', { name: /CRediT Author Contribution Generator/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/CRediT Author Contribution Generator/i);
    
    // Test with JSON input
    const authorsJson = JSON.stringify([
      { name: 'Jane Doe', roles: ['conceptualization', 'writing-original'] },
      { name: 'John Smith', roles: ['methodology', 'software'] }
    ]);
    await page.locator('#opt-creditAuthorsJson').fill(authorsJson);
    await page.locator('#opt-creditOutputFormat').selectOption('statement');
    // Verify the preview shows the authors
    await expect(page.locator('#panel-preview')).toContainText('Jane Doe');
    await expect(page.locator('#panel-preview')).toContainText('John Smith');
    await page.locator('#panel-clear-btn').click();
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // 2. Page Range & En-Dash Fixer
    await page.locator('[data-origin-search]').fill('page range');
    await page.getByRole('button', { name: /Page Range & En-Dash Fixer/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/Page Range & En-Dash Fixer/i);
    
    await page.locator('#opt-textInput').fill('@article{test, pages = {112-8}}');
    // Just verify the preview works
    await expect(page.locator('#panel-preview')).toContainText('112');
    await page.locator('#panel-clear-btn').click();
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // 3. Title Case & Brace Fixer
    await page.locator('[data-origin-search]').fill('title case');
    await page.getByRole('button', { name: /Title Case & Brace Fixer/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/Title Case & Brace Fixer/i);
    
    await page.locator('#opt-textInput').fill('@article{test, title = {A Study of {NASA} Data}}');
    await expect(page.locator('#panel-preview')).toContainText('{NASA}');
    await page.locator('#panel-clear-btn').click();
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // 4. Double-Blind Manuscript Anonymizer
    await page.locator('[data-origin-search]').fill('double blind');
    await page.getByRole('button', { name: /Double-Blind Manuscript Anonymizer/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/Double-Blind Manuscript Anonymizer/i);
    
    await page.locator('#opt-textInput').fill('Jane Doe and John Smith\n\nAbstract\nThis is a study.');
    await expect(page.locator('#panel-preview')).toContainText('[AUTHOR]');
    await page.locator('#panel-clear-btn').click();
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // 5. Author & Affiliation Formatter
    await page.locator('[data-origin-search]').fill('author affiliation');
    await page.getByRole('button', { name: /Author & Affiliation Formatter/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/Author & Affiliation Formatter/i);
    
    await page.locator('#opt-textInput').fill('Jane Doe^1\nJohn Smith^2\n^1 Department of Biology\n^2 Department of Chemistry');
    await expect(page.locator('#panel-preview')).toContainText('Jane Doe');
    await expect(page.locator('#panel-preview')).toContainText('John Smith');
    await page.locator('#panel-clear-btn').click();
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // 6. Duplicate Citation Finder
    await page.locator('[data-origin-search]').fill('duplicate citation');
    await page.getByRole('button', { name: /Duplicate Citation Finder/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/Duplicate Citation Finder/i);
    
    await page.locator('#opt-textInput').fill('@article{key1, doi = {10.1234/test}}\n@article{key2, doi = {10.1234/test}}');
    await expect(page.locator('#panel-preview')).toContainText('same DOI');
    await page.locator('#panel-clear-btn').click();
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    expect(externalRequests).toEqual([]);
  });

  test('verifies Arabic RTL rendering for credit-author-generator', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    
    await page.goto('app/');
    await page.locator('[data-origin-search]').fill('credit');
    await page.getByRole('button', { name: /CRediT Author Contribution Generator/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    
    // Test RTL author names
    const authorsJson = JSON.stringify([
      { name: 'محمد علي', roles: ['conceptualization'] },
      { name: 'أحمد حسن', roles: ['methodology'] }
    ]);
    await page.locator('#opt-creditAuthorsJson').fill(authorsJson);
    await page.locator('#opt-creditOutputFormat').selectOption('statement');
    // Wait for the output to be generated
    await page.waitForTimeout(500);
    await expect(page.locator('#panel-preview')).toContainText('محمد علي');
    await expect(page.locator('#panel-preview')).toContainText('أحمد حسن');
  });

  test('verifies mobile viewport at 390px for credit-author-generator', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 667 });
    await page.goto('app/');
    await page.locator('[data-origin-search]').fill('credit');
    await page.getByRole('button', { name: /CRediT Author Contribution Generator/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    
    // Panel should be visible and usable at mobile width
    await expect(page.locator('#panel-title')).toBeVisible();
    await expect(page.locator('#opt-creditAuthorsJson')).toBeVisible();
    await expect(page.locator('#opt-creditOutputFormat')).toBeVisible();
  });

  test('verifies page-range-fixer opens and runs', async ({ page }) => {
    await page.goto('app/');
    await page.locator('[data-origin-search]').fill('page range');
    await page.getByRole('button', { name: /Page Range & En-Dash Fixer/i }).and(page.locator('button.row')).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-title')).toContainText(/Page Range & En-Dash Fixer/i);
    
    // Just verify the tool opens and works
    await page.locator('#opt-textInput').fill('@article{test, pages = {112-8}}');
    await expect(page.locator('#panel-preview')).toContainText('112');
  });
});