import { expect, test, type Locator, type Page } from '@playwright/test';

import { PDFDocument } from 'pdf-lib';

// Origin is the only user-facing workspace. The classic original-preview card
// is internal compatibility DOM; the same PDF preview component (toolbar,
// zoom, canvases, thumbnails) is exercised through the result panel instead.

async function makePdf(pageCount = 1, width = 1200, height = 1600): Promise<Buffer> {
  const document = await PDFDocument.create();
  for (let index = 0; index < pageCount; index++) {
    const page = document.addPage([width, height]);
    page.drawText(`Page ${index + 1}`, { x: 48, y: height - 100, size: 48 });
  }
  return Buffer.from(await document.save());
}

async function seedPdf(
  page: Page,
  pageCount = 1,
  width = 1200,
  height = 1600
): Promise<void> {
  await page.goto('app/');
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'zoom-test.pdf',
    mimeType: 'application/pdf',
    buffer: await makePdf(pageCount, width, height)
  });
}

async function openRotatePreview(
  page: Page,
  pageCount = 1,
  width = 1200,
  height = 1600
): Promise<void> {
  await seedPdf(page, pageCount, width, height);
  await page.locator('[data-origin-search]').fill('Rotate');
  await page
    .getByRole('button', { name: /^Rotate & delete pages/ })
    .and(page.locator('button.row'))
    .click();
  await expect(page.locator('#panel')).toBeVisible();
  // Rotation 0 keeps the output geometry equal to the source page geometry,
  // which the exact zoom-dimension assertions below rely on.
  await page.locator('#opt-rotation').selectOption('0');
  await expect(
    page.locator('#panel-preview-stage .preview-visual-mount canvas.pdf-page-canvas')
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.locator('#panel-preview-stage .preview-visual-mount .pdf-status-note')
  ).toBeHidden({ timeout: 15_000 });
}

async function setZoom(page: Page, targetPercent: number): Promise<void> {
  const controls = page.locator('#panel-preview-stage .preview-visual-mount');
  const zoomLabel = controls.locator('.pdf-nav-toolbar .pdf-nav-group').nth(1).locator('button').nth(1);
  const zoomIn = controls.getByRole('button', { name: 'Zoom in' });
  const zoomOut = controls.getByRole('button', { name: 'Zoom out' });

  if ((await zoomLabel.textContent()) === 'Fit width') {
    await zoomIn.evaluate(button => {
      button.click();
      button.parentElement?.querySelectorAll('button')[0]?.click();
    });
  }

  const percent = Number((await zoomLabel.textContent())?.replace('%', ''));
  const stepCount = Math.abs(targetPercent - percent) / 10;
  const zoomButton = targetPercent > percent ? zoomIn : zoomOut;
  await zoomButton.evaluate((button, count) => {
    for (let index = 0; index < count; index++) button.click();
  }, stepCount);
  await expect(zoomLabel).toHaveText(`${targetPercent}%`);
  await expect(controls.locator('.pdf-status-note')).toBeHidden();
}

test('rerenders PDF canvases at the requested zoom without CSS enlargement', async ({ page }) => {
  await openRotatePreview(page, 1, 600, 800);
  const card = page.locator('#panel-preview-stage .preview-visual-mount');
  const canvas = card.locator('canvas.pdf-page-canvas');
  const viewport = card.locator('.pdf-canvas-viewport');
  const devicePixelRatio = await page.evaluate(() => window.devicePixelRatio);

  for (const zoom of [100, 150, 200, 300]) {
    await setZoom(page, zoom);
    await expect(card.locator('.pdf-status-note')).toBeHidden();
    await expect
      .poll(async () => canvas.evaluate(element => element.width))
      .toBeGreaterThan(0);

    const dimensions = await canvas.evaluate(element => ({
      backingWidth: element.width,
      cssWidth: Number.parseFloat(element.style.width),
      renderedWidth: element.getBoundingClientRect().width
    }));

    expect(dimensions.cssWidth).toBeCloseTo(600 * (zoom / 100), 0);
    expect(dimensions.renderedWidth).toBeCloseTo(dimensions.cssWidth, 0);
    expect(dimensions.backingWidth).toBeGreaterThanOrEqual(
      Math.floor(dimensions.cssWidth * devicePixelRatio)
    );
    const scrollDimensions = await viewport.evaluate(element => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth
    }));
    expect(scrollDimensions.scrollWidth).toBeGreaterThanOrEqual(dimensions.renderedWidth);
    if (dimensions.cssWidth > scrollDimensions.clientWidth) {
      expect(scrollDimensions.scrollWidth).toBeGreaterThan(scrollDimensions.clientWidth);
    }
  }
});

test.describe('HiDPI PDF rendering', () => {
  test.use({ deviceScaleFactor: 3 });

  test('uses the display pixel ratio at 200% zoom within the canvas memory budget', async ({ page }) => {
    await openRotatePreview(page, 1, 400, 600);
    await setZoom(page, 200);

    const canvas = page.locator('#panel-preview-stage .preview-visual-mount canvas.pdf-page-canvas');
    const devicePixelRatio = await page.evaluate(() => window.devicePixelRatio);
    await expect(page.locator('#panel-preview-stage .preview-visual-mount .pdf-status-note')).toBeHidden();
    const dimensions = await canvas.evaluate(element => ({
      width: element.width,
      height: element.height,
      cssWidth: Number.parseFloat(element.style.width),
      cssHeight: Number.parseFloat(element.style.height)
    }));

    expect(dimensions.width).toBeGreaterThanOrEqual(
      Math.floor(dimensions.cssWidth * devicePixelRatio)
    );
    expect(dimensions.height).toBeGreaterThanOrEqual(
      Math.floor(dimensions.cssHeight * devicePixelRatio)
    );
    expect(dimensions.width * dimensions.height).toBeLessThanOrEqual(24_000_000);
  });
});

test('keeps fit-width responsive and supports page navigation after zoom', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openRotatePreview(page, 2);

  const card = page.locator('#panel-preview-stage .preview-visual-mount');
  const canvas = card.locator('canvas.pdf-page-canvas');
  const viewport = card.locator('.pdf-canvas-viewport');
  const fitWidthButton = card.locator('.pdf-nav-toolbar .pdf-nav-group').nth(1).locator('button').nth(1);
  const initialWidth = await canvas.evaluate(element => Number.parseFloat(element.style.width));
  const availableWidth = await viewport.evaluate(element => element.clientWidth);
  expect(initialWidth).toBeLessThanOrEqual(availableWidth);

  await page.setViewportSize({ width: 700, height: 900 });
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(700);
  await viewport.evaluate(element => {
    element.style.flex = '0 0 500px';
  });
  await expect
    .poll(async () => canvas.evaluate(element => Number.parseFloat(element.style.width)))
    .toBeLessThan(initialWidth - 80);

  await setZoom(page, 150);
  await card.getByRole('button', { name: 'Next page' }).click();
  await expect(card.locator('.pdf-page-indicator')).toHaveText('Page 2 of 2');

  // Regression: Firefox used to let the canvas's intrinsic width expand the shell to ~1834px,
  // which clipped the zoom toolbar outside the card and made Fit width unclickable.
  const shellWidth = await card
    .locator('.pdf-nav-shell')
    .evaluate(element => element.getBoundingClientRect().width);
  const cardWidth = await card.evaluate(element => element.getBoundingClientRect().width);
  expect(shellWidth).toBeLessThanOrEqual(cardWidth + 1);
  const fitBox = await fitWidthButton.boundingBox();
  expect(fitBox).not.toBeNull();
  expect((fitBox?.x ?? 0) + (fitBox?.width ?? 0)).toBeLessThanOrEqual(700);

  await fitWidthButton.click();
  const resizedFitWidth = await canvas.evaluate(element => Number.parseFloat(element.style.width));
  const resizedAvailableWidth = await viewport.evaluate(element => element.clientWidth);
  expect(resizedFitWidth).toBeLessThanOrEqual(resizedAvailableWidth);
});

test('cancels rapid obsolete renders and finishes on the latest zoom', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await openRotatePreview(page);

  const card = page.locator('#panel-preview-stage .preview-visual-mount');
  const zoomIn = card.getByRole('button', { name: 'Zoom in' });
  const zoomLabel = card.locator('.pdf-nav-toolbar .pdf-nav-group').nth(1).locator('button').nth(1);
  await zoomIn.evaluate(button => {
    for (let index = 0; index < 20; index++) button.click();
  });

  await expect(zoomLabel).toHaveText('300%');
  await expect(card.locator('.pdf-status-note')).toBeHidden();
  const canvas = card.locator('canvas.pdf-page-canvas');
  await expect
    .poll(async () => canvas.evaluate(element => Number.parseFloat(element.style.width)))
    .toBeCloseTo(3600, 0);
  expect(pageErrors).toEqual([]);
});

test('bounds thumbnail canvases and page backing stores for large PDFs', async ({ page }) => {
  await openRotatePreview(page, 70);

  const card = page.locator('#panel-preview-stage .preview-visual-mount');
  await expect(card.locator('.pdf-thumb-btn')).toHaveCount(60);
  await expect(card.locator('.pdf-status-note')).toBeHidden();

  const renderedCanvasSizes = await card.locator('canvas').evaluateAll(canvases =>
    canvases
      .filter(canvas => canvas.width > 0 && canvas.height > 0)
      .filter(canvas => Boolean(canvas.style.width))
      .map(canvas => ({ width: canvas.width, height: canvas.height }))
  );
  expect(renderedCanvasSizes.length).toBeLessThanOrEqual(10);
  for (const size of renderedCanvasSizes) {
    expect(size.width).toBeLessThanOrEqual(16_384);
    expect(size.height).toBeLessThanOrEqual(16_384);
    expect(size.width * size.height).toBeLessThanOrEqual(24_000_000);
  }
});

test('keeps image previews as images rather than rasterizing other preview types', async ({ page }) => {
  await page.goto('app/');
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'pixel.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
      'base64'
    )
  });
  await page.locator('[data-origin-search]').fill('Images to PDF');
  await page
    .getByRole('button', { name: /^Images to PDF/ })
    .and(page.locator('button.row'))
    .click();
  await expect(page.locator('#panel')).toBeVisible();

  // The panel defaults to the Output (PDF) tab; the Original tab shows the
  // source image itself, which must stay an <img>, not a rasterized canvas.
  await page.locator('[data-preview-tab="original"]').click();
  const mount = page.locator('#panel-preview-stage .preview-visual-mount');
  const image = mount.locator('img.preview-image-el');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBe(1);
  await expect(mount.locator('canvas.pdf-page-canvas')).toHaveCount(0);
});

test('comparison keeps zoom independent by default and synchronizes it on request', async ({ page }) => {
  await seedPdf(page, 2);
  await page.locator('[data-origin-search]').fill('Rotate');
  await page
    .getByRole('button', { name: /^Rotate & delete pages/ })
    .and(page.locator('button.row'))
    .click();

  const outputCanvas = page.locator('#panel-preview-stage .preview-visual-mount canvas.pdf-page-canvas');
  await expect(outputCanvas).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#panel-preview-stage .pdf-status-note')).toBeHidden({
    timeout: 15_000
  });
  await page.locator('#panel-preview-stage button[data-preview-tab="compare"]').click();

  const panes = page.locator('.compare-split-grid .compare-pane');
  await expect(panes).toHaveCount(2);
  const leftPane = panes.nth(0);
  const rightPane = panes.nth(1);
  const zoomLabel = (pane: Locator) =>
    pane.locator('.pdf-nav-toolbar .pdf-nav-group').nth(1).locator('button').nth(1);
  const syncZoom = page.getByRole('checkbox', { name: 'Synchronize zoom' });

  await expect(syncZoom).not.toBeChecked();
  await leftPane.getByRole('button', { name: 'Zoom in' }).click();
  await expect(zoomLabel(leftPane)).toHaveText('110%');
  await expect(zoomLabel(rightPane)).toHaveText('Fit width');

  await syncZoom.check();
  await expect(zoomLabel(rightPane)).toHaveText('110%');
  await rightPane.getByRole('button', { name: 'Zoom in' }).click();
  await expect(zoomLabel(leftPane)).toHaveText('120%');
  await expect(zoomLabel(rightPane)).toHaveText('120%');

  await leftPane.getByRole('button', { name: 'Next page' }).click();
  await expect(leftPane.locator('.pdf-page-indicator')).toHaveText('Page 2 of 2');
  await expect(rightPane.locator('.pdf-page-indicator')).toHaveText('Page 2 of 2');
});
