import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

import { PDFDocument } from 'pdf-lib';

// Origin is the only user-facing workspace; drive tools through the Origin surface.
async function launchOriginTool(page: Page, name: RegExp): Promise<void> {
  await page.getByRole('button', { name }).and(page.locator('button.row')).click();
}

async function launchBySearch(page: Page, query: string, name: RegExp): Promise<void> {
  await page.locator('[data-origin-search]').fill(query);
  await launchOriginTool(page, name);
}

test.describe('Chunk 4 Academic Formatting Studio & Research Utilities', () => {
  test('Academic Formatting Studio generates a multi-page thesis PDF with TOC and Research/Reference auditors flag gaps', async ({
    page
  }) => {
    // The classic workflow bar is internal compatibility only; run the same
    // three academic tools through the Origin catalogue instead.
    await page.goto('app/');
    // Seed the structured manuscript as the selected file: Academic Formatting
    // Studio reads the selected file (its pasted-text option carries a
    // non-empty default), while the checker/auditor prefer pasted text.
    await page.locator('[data-origin-file-input]').setInputFiles({
      name: 'manuscript.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(
        '# Abstract\nBrief study.\n# Introduction\nTable 1 and Table 3.\n# Methods\nDone.'
      )
    });

    // Step 1: Research Structure Checker
    await launchBySearch(page, 'Research structure', /^Research structure checker/);
    await expect(page.locator('#panel')).toBeVisible();
    await page.locator('#opt-manuscriptText').fill(
      '# Abstract\nBrief study.\n# Introduction\nTable 1 and Table 3.\n# Methods\nDone.'
    );
    await expect(page.locator('#panel-summary')).toContainText('IMRaD sections');
    await expect(page.locator('#panel-preview')).toContainText('Missing Table: [2]');
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // Step 2: Citation & Reference Auditor
    await launchBySearch(page, 'reference auditor', /^Citation & reference auditor/);
    await expect(page.locator('#panel')).toBeVisible();
    await page.locator('#opt-manuscriptText').fill('See [@smith2024] and [@missing2025].');
    await page
      .locator('#opt-bibText')
      .fill('@article{smith2024, author={Smith, J}, title={Paper}, year={2024}, doi={10.1000/abc}}');
    await expect(page.locator('#panel-summary')).toContainText('1 missing keys');
    await page.locator('#panel-close').click();
    await expect(page.locator('#panel')).toBeHidden();

    // Step 3: Academic Formatting Studio thesis PDF export (reads the seeded file)
    await launchBySearch(page, 'Academic formatting', /^Academic formatting studio/);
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
