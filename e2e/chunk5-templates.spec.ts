import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

import { PDFDocument } from 'pdf-lib';

// Origin is the default full-viewport shell; these specs exercise the classic workspace.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
});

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

    // Import custom blueprint, reload, and compile from persisted storage
    await page.locator('button[data-tool-id="template-studio"]').first().click();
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
