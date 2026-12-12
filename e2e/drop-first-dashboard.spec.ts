import { expect, test, type Page } from '@playwright/test';

import { PDFDocument } from 'pdf-lib';

// Origin is the default full-viewport shell; these specs exercise the classic workspace.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
});

const recentTools = [
  { toolId: 'clean-text', toolName: 'Clean text' },
  { toolId: 'count-words', toolName: 'Count words' },
  { toolId: 'citation-formatter', toolName: 'Citation formatter' },
  { toolId: 'text-diff', toolName: 'Text diff' }
];

async function seedRecentHistory(page: Page, count: number): Promise<void> {
  const rows = recentTools.slice(0, count).map((tool, index) => ({
    ...tool,
    fileNames: index === 0 ? ['draft.docx'] : ['pasted text'],
    time: Date.now() - index * 1000
  }));

  await page.evaluate(async items => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('textpolish-db', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('recent', 'readwrite');
      const store = transaction.objectStore('recent');
      store.clear();
      for (const item of items) store.add(item);
      transaction.oncomplete = () => {
        db.close();
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
    });
  }, rows);
}

async function refreshDashboardHistory(page: Page, count: number): Promise<void> {
  await seedRecentHistory(page, count);
  await page.locator('.sidebar .nav-item[data-view="recent"]').click();
  await expect(page.locator('#recent-list .recent-item')).toHaveCount(count);
  await page.locator('.sidebar .nav-item[data-view="home"]').click();
}

test('hides Continue without eligible history and shows Popular for the selected role', async ({ page }) => {
  await page.goto('app/');

  await expect(page.locator('#continue-section')).toHaveCount(0);
  await expect(page.locator('#dash-popular-root')).toContainText('Popular for everyone');
  await expect(page.locator('#dash-popular-root [data-dashboard-tool-id]')).toHaveCount(3);

  await page.locator('#sidebar-workspaces-root [data-workspace-id="students"]').click();
  await page.locator('.sidebar .nav-item[data-view="home"]').click();
  await expect(page.locator('#dash-popular-root')).toContainText('Popular for students');
  await expect(page.locator('#dash-popular-root [data-dashboard-tool-id="count-words"]')).toBeVisible();
});

test('shows one to three eligible runs, caps Continue at three, and opens the selected tool', async ({
  page
}) => {
  await page.goto('app/');
  await expect(page.locator('#registered-tool-count')).toBeVisible();

  for (const count of [1, 2, 3]) {
    await refreshDashboardHistory(page, count);
    await expect(page.locator('#continue-section article')).toHaveCount(count);
  }

  await refreshDashboardHistory(page, 4);
  await expect(page.locator('#continue-section article')).toHaveCount(3);
  await expect(page.locator('#continue-section')).toContainText(
    'Select the file again after opening the tool'
  );
  await expect(page.locator('#continue-section button')).toHaveText([
    'Open tool',
    'Open tool',
    'Open tool'
  ]);
  await page
    .locator('#continue-section article')
    .first()
    .locator('button[data-dashboard-tool-id="clean-text"]')
    .click();

  await expect(page.locator('#main')).toHaveAttribute('data-view', 'tools');
  await expect(page.locator('#tools-grid button[data-tool-id="clean-text"]')).toBeVisible();
  await expect(page.locator('#panel')).toBeHidden();
});

test('reports mixed-category drops and filters compatible tools to the selected files', async ({ page }) => {
  await page.goto('app/');
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 400]);
  const pdfBytes = Array.from(await pdf.save());

  await page.locator('#home-dropzone').evaluate((dropzone, bytes) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(
      new File([new Uint8Array(bytes)], 'paper.pdf', { type: 'application/pdf' })
    );
    dataTransfer.items.add(new File(['A short note'], 'notes.txt', { type: 'text/plain' }));
    dropzone.dispatchEvent(
      new DragEvent('drop', {
        bubbles: true,
        cancelable: true,
        dataTransfer
      })
    );
  }, pdfBytes);

  await expect(page.locator('#home-import-note')).toBeVisible();
  await expect(page.locator('#home-import-note')).toContainText(
    'Other dropped file types are in your list but not selected'
  );
  await expect(page.locator('#selected-count')).toHaveText('1 selected');
  await expect(page.locator('#file-list li')).toHaveCount(2);
  await expect(page.locator('#dash-compatible-root')).not.toContainText('Text diff');
  await expect(page.locator('#dash-compatible-root [data-dashboard-tool-id="text-diff"]')).toHaveCount(0);

  await page.locator('#file-list input.file-check').nth(1).check();
  await expect(page.locator('#home-import-note')).toBeHidden();
});

test('keeps mobile navigation keyboard-accessible and avoids horizontal overflow in Arabic RTL', async ({
  page
}) => {
  await page.goto('app/');
  const collapseToggle = page.locator('#sidebar-collapse-toggle');
  await collapseToggle.click();
  await expect(collapseToggle).toHaveAttribute('aria-expanded', 'false');
  await collapseToggle.click();
  await expect(collapseToggle).toHaveAttribute('aria-expanded', 'true');

  await page.setViewportSize({ width: 390, height: 844 });
  const menuToggle = page.locator('#mobile-nav-toggle');
  await menuToggle.click();
  await expect(page.locator('#mobile-nav-close')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.sidebar .nav-item[data-view="home"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menuToggle).toBeFocused();
  await expect(page.locator('#main-sidebar')).toHaveAttribute('inert', '');
  await expect(page.locator('#main')).not.toHaveAttribute('inert', '');

  await page.locator('.topbar select[data-lang-select]').selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
});
