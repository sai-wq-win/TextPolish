import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

async function buildSamplePdfBuffer(pageCount: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    doc.addPage([300, 400]);
  }
  return Buffer.from(await doc.save());
}

test('Origin occupies the full viewport by default and toggles to the classic workspace', async ({
  page
}) => {
  await page.goto('app/');

  await expect(page.locator('[data-origin-shell-toggle]')).toBeVisible();
  await expect(page.locator('.topbar')).toBeHidden();
  await expect(page.locator('a.skip-link')).toHaveAttribute('href', '#origin-root');

  const viewport = page.viewportSize();
  const originBox = await page.locator('#origin-root').boundingBox();
  expect(originBox).not.toBeNull();
  expect(Math.abs((originBox?.width ?? 0) - (viewport?.width ?? 0))).toBeLessThanOrEqual(2);
  expect(Math.abs((originBox?.height ?? 0) - (viewport?.height ?? 0))).toBeLessThanOrEqual(2);

  await page.locator('[data-origin-shell-toggle]').click();
  await expect(page.locator('#origin-shell-toggle')).toBeVisible();
  await expect(page.locator('#origin-shell-toggle')).toBeFocused();
  await expect(page.locator('a.skip-link')).toHaveAttribute('href', '#main');
  await expect(page.locator('#hero-title')).toBeVisible();
  await expect(page.locator('#origin-root')).toBeHidden();

  await page.locator('#origin-shell-toggle').click();
  await expect(page.locator('[data-origin-shell-toggle]')).toBeVisible();
  await expect(page.locator('[data-origin-search]')).toBeVisible();
  await expect(page.locator('[data-origin-search]')).toBeFocused();
});

test('Origin theme is decoupled from the legacy theme preference', async ({ page }) => {
  await page.goto('app/');
  await expect(page.locator('[data-set-theme="blueprint"]')).toBeVisible();

  const legacyBefore = await page.evaluate(() => localStorage.getItem('textpolish-theme'));
  const dataThemeBefore = await page.evaluate(() => document.documentElement.dataset.theme);

  await page.locator('[data-set-theme="blueprint"]').click();

  await expect(page.locator('html')).toHaveAttribute('data-origin-theme', 'blueprint');
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(dataThemeBefore);
  expect(await page.evaluate(() => localStorage.getItem('textpolish-theme'))).toBe(legacyBefore);
  expect(await page.evaluate(() => localStorage.getItem('origin-spatial-theme'))).toBe('blueprint');
});

test('launching a tool from Origin runs the real panel as a full-width sheet', async ({ page }) => {
  await page.goto('app/');
  await expect(page.locator('[data-origin-search]')).toBeVisible();

  const pdfBuffer = await buildSamplePdfBuffer(2);
  await page.locator('#file-input').setInputFiles({
    name: 'sample.pdf',
    mimeType: 'application/pdf',
    buffer: pdfBuffer
  });

  await page.getByRole('button', { name: /Extract pages/ }).click();

  await expect(page.locator('#panel')).toBeVisible();
  const viewport = page.viewportSize();
  const panelBox = await page.locator('#panel').boundingBox();
  expect(panelBox).not.toBeNull();
  expect(Math.abs((panelBox?.width ?? 0) - (viewport?.width ?? 0))).toBeLessThanOrEqual(2);

  await page.locator('#opt-pageRange').fill('1');
  await expect(page.locator('#export-btn')).toBeEnabled();
});

// Seed files created in-page (avoids huge Playwright upload buffers) via the Origin input.
async function seedOriginInPage(
  page: import('@playwright/test').Page,
  specs: Array<{ name: string; sizeMb: number; repeats?: number }>
): Promise<void> {
  await page.evaluate(specsArg => {
    const input = document.querySelector<HTMLInputElement>('[data-origin-file-input]');
    if (!input) throw new Error('origin file input not found');
    const dt = new DataTransfer();
    for (const spec of specsArg) {
      const buf = new Uint8Array(spec.sizeMb * 1024 * 1024);
      const parts: BlobPart[] = [];
      for (let i = 0; i < (spec.repeats ?? 1); i++) parts.push(buf);
      dt.items.add(new File(parts, spec.name, { type: 'text/plain' }));
    }
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, specs);
}

test('M1: two PDFs selected in Origin launch the real Merge PDFs panel with both files', async ({
  page
}) => {
  await page.goto('app/');
  await expect(page.locator('[data-origin-search]')).toBeVisible();

  const pdf = await buildSamplePdfBuffer(2);
  await page.locator('[data-origin-file-input]').setInputFiles([
    { name: 'first.pdf', mimeType: 'application/pdf', buffer: pdf },
    { name: 'second.pdf', mimeType: 'application/pdf', buffer: pdf }
  ]);
  await expect(page.locator('[data-origin-drop-in] h2')).toContainText('+1');

  await page.getByRole('button', { name: /^Merge PDFs/ }).and(page.locator('button.row')).click();
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#panel-title')).toContainText(/Merge/);
  await expect(page.locator('#export-btn')).toBeEnabled({ timeout: 30000 });

  const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
  await page.locator('#export-btn').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);
});

test('M1: two text files selected in Origin launch the real Text Diff panel', async ({ page }) => {
  await page.goto('app/');
  await expect(page.locator('[data-origin-search]')).toBeVisible();

  await page.locator('[data-origin-file-input]').setInputFiles([
    { name: 'old.txt', mimeType: 'text/plain', buffer: Buffer.from('alpha\nbeta\ngamma\n') },
    { name: 'new.txt', mimeType: 'text/plain', buffer: Buffer.from('alpha\nbeta changed\ngamma\n') }
  ]);
  await expect(page.locator('[data-origin-drop-in] h2')).toContainText('+1');

  await page.getByRole('button', { name: /^Text diff/ }).and(page.locator('button.row')).click();
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#panel-title')).toContainText(/Text diff/);
  await expect(page.locator('#export-btn')).toBeEnabled({ timeout: 30000 });
  await expect(page.locator('#panel-preview')).toContainText(/beta changed/);
});

test('M2: Classic multi-file drop keeps both files selected', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
  await page.goto('app/');
  await expect(page.locator('#hero-title')).toBeVisible();

  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['alpha '.repeat(50)], 'a.txt', { type: 'text/plain' }));
    dt.items.add(new File(['beta '.repeat(50)], 'b.txt', { type: 'text/plain' }));
    const dz = document.getElementById('dropzone');
    dz?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });

  await expect(page.locator('#selected-count')).toHaveText('2 selected');
});

test('M2: Classic paste does not replace the previous selection', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
  await page.goto('app/');
  await page.locator('#file-input').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('seeded selection text for classic paste guard')
  });
  await expect(page.locator('#selected-count')).toHaveText('1 selected');

  await page.evaluate(() => {
    const ev = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'clipboardData', {
      value: { files: [], getData: () => 'pasted hello world from audit' }
    });
    window.dispatchEvent(ev);
  });

  await expect(page.locator('#selected-count')).toHaveText('1 selected');
  await expect(page.locator('#file-list .file-name')).toHaveCount(1);
  await expect(page.locator('#file-list .file-name').first()).toContainText('notes.txt');
});

test('M2: Classic keyboard behaviour is untouched and Origin / still focuses its search', async ({
  page
}) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
  await page.goto('app/');
  await expect(page.locator('#hero-title')).toBeVisible();
  await page.locator('#file-input').setInputFiles({
    name: 'keys.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('keyboard guard seeded text')
  });
  await expect(page.locator('#selected-count')).toHaveText('1 selected');

  await page.locator('body').click();
  await page.keyboard.press('/');
  const originSearchFocusedClassic = await page.evaluate(
    () => document.activeElement === document.querySelector('[data-origin-search]')
  );
  expect(originSearchFocusedClassic).toBe(false);
  await expect(page.locator('#origin-root')).toBeHidden();

  await page.keyboard.press('Escape');
  await expect(page.locator('#selected-count')).toHaveText('1 selected');

  // Back in Origin mode the / shortcut still focuses the Origin search.
  await page.locator('#origin-shell-toggle').click();
  await expect(page.locator('[data-origin-search]')).toBeVisible();
  await page.keyboard.press('/');
  await expect(page.locator('[data-origin-search]')).toBeFocused();
});

test('M3: Origin seeding warns above 50 MB, refuses above 200 MB, and rejects unsupported types', async ({
  page
}) => {
  await page.goto('app/');
  await expect(page.locator('[data-origin-search]')).toBeVisible();

  // 60 MB: accepted with the Classic warning toast.
  await seedOriginInPage(page, [{ name: 'big.txt', sizeMb: 60 }]);
  await expect(page.locator('[data-origin-drop-in] h2')).toContainText('big.txt');
  await expect(page.locator('.toast.show')).toContainText(/50 MB/, { timeout: 10000 });

  // >200 MB (70 MB buffer x3 parts): refused, drop zone returns to the specimen.
  await seedOriginInPage(page, [{ name: 'huge.txt', sizeMb: 70, repeats: 3 }]);
  await expect(page.locator('[data-origin-stage]')).toBeVisible();
  await expect(page.locator('.toast.show')).toContainText(/200 MB/, { timeout: 10000 });

  // Unsupported extension: consistent Classic handling (toast + nothing seeded).
  await seedOriginInPage(page, [{ name: 'mystery.xyz', sizeMb: 1 }]);
  await expect(page.locator('[data-origin-stage]')).toBeVisible();
  await expect(page.locator('.toast.show')).toContainText(/Unsupported/, { timeout: 10000 });
});

test('M4: staged output becomes visible in Origin and launches the next tool', async ({ page }) => {
  await page.goto('app/');
  await expect(page.locator('[data-origin-search]')).toBeVisible();

  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'dirty.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('  hello   world  \n\n\nsecond   line  \n')
  });
  await expect(page.locator('[data-origin-drop-in] h2')).toContainText('dirty.txt');

  await page.getByRole('button', { name: /^Clean text/ }).and(page.locator('button.row')).click();
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#export-btn')).toBeEnabled({ timeout: 30000 });
  await expect(page.locator('#stage-output-btn')).toBeVisible();

  await page.locator('#stage-output-btn').click();
  await expect(page.locator('#panel')).toBeHidden();
  await expect(page.locator('[data-origin-drop-in] h2')).toContainText('dirty-cleaned');

  await page.getByRole('button', { name: /^Count words/ }).and(page.locator('button.row')).click();
  await expect(page.locator('#panel')).toBeVisible();
  await expect(page.locator('#panel-title')).toContainText(/Count words/);
  await expect(page.locator('#export-btn')).toBeEnabled({ timeout: 30000 });
});

test('mobile Origin: header fits the viewport and the studio panel is a full-viewport sheet', async ({
  page
}) => {
  // Header controls (theme switch, shell toggle, language select) stay fully
  // on-screen with no horizontal overflow at narrow mobile widths.
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('app/');
    await expect(page.locator('[data-origin-search]')).toBeVisible();

    const fits = await page.evaluate(() => {
      const top = document.querySelector('.origin-app .top');
      const doc = document.documentElement;
      return {
        top: top ? top.scrollWidth <= top.clientWidth : false,
        doc: doc.scrollWidth <= window.innerWidth
      };
    });
    expect(fits.top, `header overflow at ${width}px`).toBe(true);
    expect(fits.doc, `document overflow at ${width}px`).toBe(true);

    for (const selector of [
      '.origin-app select[data-lang-select]',
      '[data-origin-shell-toggle]',
      '.origin-app .theme-switch'
    ]) {
      const box = await page.locator(selector).boundingBox();
      expect(box, `${selector} at ${width}px`).not.toBeNull();
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width + 2);
      await expect(page.locator(selector)).toBeVisible();
    }
  }

  // Panel geometry assertions run at 390px (the loop ends there).
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'dirty.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('  hello   world  \n\nsecond   line  \n')
  });
  await expect(page.locator('[data-origin-drop-in] h2')).toContainText('dirty.txt');

  await page.getByRole('button', { name: /^Clean text/ }).and(page.locator('button.row')).click();
  await expect(page.locator('#panel')).toBeVisible();
  await expect
    .poll(
      async () => {
        const box = await page.locator('#panel').boundingBox();
        return box ? `${Math.round(box.width)}x${Math.round(box.height)}` : 'none';
      },
      { timeout: 10000 }
    )
    .toBe('390x844');

  const panelBox = await page.locator('#panel').boundingBox();
  expect(panelBox).not.toBeNull();
  expect(Math.abs((panelBox?.width ?? 0) - 390)).toBeLessThanOrEqual(2);
  expect(Math.abs((panelBox?.height ?? 0) - 844)).toBeLessThanOrEqual(2);

  const closeBox = await page.locator('#panel-close').boundingBox();
  expect(closeBox).not.toBeNull();
  expect(closeBox?.x).toBeGreaterThanOrEqual(0);
  expect((closeBox?.x ?? 0) + (closeBox?.width ?? 0)).toBeLessThanOrEqual(392);

  await page.locator('#panel-close').click();
  await expect(page.locator('#panel')).toBeHidden();
});

test('hidden shell exposes exactly one h1 and one inert state per mode; language selects stay in sync', async ({
  page
}) => {
  await page.goto('app/');
  await expect(page.locator('[data-origin-search]')).toBeVisible();
  // The dead studio-skeleton actions are gone from the DOM.
  await expect(page.locator('[data-origin-copy]')).toHaveCount(0);
  await expect(page.locator('[data-origin-download]')).toHaveCount(0);
  expect(await page.evaluate(() => document.getElementById('origin-root')?.inert)).toBe(false);

  const snapshotOrigin = await page.locator('body').ariaSnapshot();
  expect((snapshotOrigin.match(/heading .*level=1/g) ?? []).length).toBe(1);

  // Locale switch from Origin syncs every language select and its accessible name.
  await page.locator('.origin-app select[data-lang-select]').selectOption('ja');
  await expect(page.locator('#settings-lang-select')).toHaveValue('ja');
  await expect(page.locator('#settings-lang-select')).toHaveAttribute('aria-label', '言語');
  await page.locator('.origin-app select[data-lang-select]').selectOption('en');

  await page.locator('[data-origin-shell-toggle]').click();
  await expect(page.locator('#hero-title')).toBeVisible();
  await expect(page.locator('#origin-root')).toBeHidden();
  expect(await page.evaluate(() => document.getElementById('origin-root')?.inert)).toBe(true);
  expect(await page.evaluate(() => document.querySelector('.shell-frame')?.inert)).toBe(false);

  const snapshotClassic = await page.locator('body').ariaSnapshot();
  expect((snapshotClassic.match(/heading .*level=1/g) ?? []).length).toBe(1);
});
