import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

import { PDFDocument } from 'pdf-lib';

// Origin is the only user-facing workspace; drive tools through the Origin surface.
async function launchOriginTool(page: Page, name: RegExp): Promise<void> {
  await page.getByRole('button', { name }).and(page.locator('button.row')).click();
}

test.describe('Chunk 5 Reusable Structured Template Engine', () => {
  test('renders built-in blueprints to valid PDF and imports custom community JSON blueprint persistently', async ({
    page
  }) => {
    await page.goto('app/#tool=template-studio');
    await expect(page.locator('#panel')).toBeVisible();
    await expect(page.locator('#panel-preview')).toContainText('IMRaD Research Paper Blueprint');

    const pdfDl = page.waitForEvent('download');
    await page.locator('#export-btn').click();
    const dl = await pdfDl;
    expect(dl.suggestedFilename()).toBe('imrad-manuscript-v1.1.0.pdf');
    const doc = await PDFDocument.load(await readFile((await dl.path())!));
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
    await expect(page.locator('#panel')).toBeHidden();

    // Import custom blueprint, reload, and compile from persisted storage.
    // Relaunch through Origin with a seeded file (the classic grid is internal).
    await page.locator('[data-origin-file-input]').setInputFiles({
      name: 'brief.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{}')
    });
    await launchOriginTool(page, /^Template studio/);
    await expect(page.locator('#panel')).toBeVisible();
    await page.locator('#opt-action').selectOption('import-blueprint');
    const blueprint = JSON.stringify({
      schemaVersion: '1.0.0',
      id: 'community-brief',
      version: '1.0.0',
      title: 'Community Research Brief',
      summary: 'Custom seminar brief',
      category: 'research',
      audiences: ['researchers'],
      attribution: { author: 'Open Scholar', license: 'MIT' },
      fields: [
        { key: 'title', label: 'Title', defaultValue: 'Open Brief' },
        { key: 'summary', label: 'Summary', defaultValue: 'Verified locally.' }
      ],
      bodyTemplate: '# {{title}}\n\n{{summary}}'
    });
    await page.locator('#opt-customJson').fill(blueprint);
    await expect(page.locator('#panel-summary')).toContainText('Imported "Community Research Brief"');

    await page.reload();
    await expect(page.locator('#panel')).toBeVisible();
    await page.locator('#opt-templateId').selectOption('latest-custom');
    await expect(page.locator('#panel-preview')).toContainText('Community Research Brief');
    await expect(page.locator('#panel-preview')).toContainText('Open Scholar');
  });
});
