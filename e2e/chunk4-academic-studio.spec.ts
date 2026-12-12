import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

import { PDFDocument } from 'pdf-lib';

// Origin is the default full-viewport shell; these specs exercise the classic workspace.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
});

test.describe('Chunk 4 Academic Formatting Studio & Research Utilities', () => {
  test('Academic Formatting Studio generates a multi-page thesis PDF with TOC and Research/Reference auditors flag gaps', async ({
    page
  }) => {
    await page.goto('app/#workflow=academic-manuscript-prep');
    await expect(page.locator('#workflow-bar')).toBeVisible();
    await expect(page.locator('#workflow-bar')).toContainText('Academic manuscript & thesis preparation');

    // Step 1: Research Structure Checker via workflow bar
    await page.locator('#workflow-bar .workflow-step-btn').nth(0).click();
    await expect(page.locator('#panel')).toBeVisible();
    await page.locator('#opt-manuscriptText').fill(
      '# Abstract\nBrief study.\n# Introduction\nTable 1 and Table 3.\n# Methods\nDone.'
    );
    await expect(page.locator('#panel-summary')).toContainText('IMRaD sections');
    await expect(page.locator('#panel-preview')).toContainText('Missing Table: [2]');
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // Step 2: Reference Auditor
    await page.locator('#workflow-bar .workflow-step-btn').nth(1).click();
    await expect(page.locator('#panel')).toBeVisible();
    await page.locator('#opt-manuscriptText').fill('See [@smith2024] and [@missing2025].');
    await page
      .locator('#opt-bibText')
      .fill('@article{smith2024, author={Smith, J}, title={Paper}, year={2024}, doi={10.1000/abc}}');
    await expect(page.locator('#panel-summary')).toContainText('1 missing keys');
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // Step 3: Academic Formatting Studio thesis PDF export
    await page.locator('#workflow-bar .workflow-step-btn').nth(2).click();
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-preview')).toContainText('Table of Contents');

    const dlPromise = page.waitForEvent('download');
    await page.locator('#export-btn').click();
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toMatch(/-formatted\.pdf$/);
    const pdfBytes = await readFile((await dl.path())!);
    const doc = await PDFDocument.load(pdfBytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(2);
  });
});
