import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

test('keeps PDF toolbar controls reachable after tablet and mobile resizes', async ({ page }) => {
  const pdf = await PDFDocument.create();
  pdf.addPage([612, 792]);
  pdf.addPage([612, 792]);

  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('app/');
  await page.locator('input[type=file]').first().setInputFiles({
    name: 'responsive-preview.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save())
  });

  const card = page.locator('#original-preview-card');
  await expect(card.locator('.pdf-page-indicator')).toHaveText('Page 1 of 2');
  await expect(card.locator('.pdf-status-note')).toBeHidden();

  const toolbar = card.locator('.pdf-nav-toolbar');
  const fitWidthButton = toolbar.locator('.pdf-nav-group').nth(1).locator('button').nth(1);

  for (const width of [700, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
    await card.locator('.pdf-canvas-viewport').evaluate(element => {
      element.style.flex = '0 0 500px';
    });

    const buttons = await toolbar.locator('button').evaluateAll(elements =>
      elements.map(element => {
        const bounds = element.getBoundingClientRect();
        return { left: bounds.left, right: bounds.right };
      })
    );
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.every(bounds => bounds.left >= 0 && bounds.right <= width)).toBe(true);

    for (let step = 0; step < 5; step++) {
      await card.getByRole('button', { name: 'Zoom in' }).click();
    }
    await expect(fitWidthButton).toHaveText('150%');
    await card.getByRole('button', { name: 'Next page' }).click();
    await expect(card.locator('.pdf-page-indicator')).toHaveText('Page 2 of 2');
    await fitWidthButton.click();

    const canvasWidth = Number.parseFloat(
      await card.locator('canvas.pdf-page-canvas').evaluate(element => element.style.width)
    );
    const availableWidth = await card.locator('.pdf-canvas-viewport').evaluate(element => element.clientWidth);
    expect(canvasWidth).toBeLessThanOrEqual(availableWidth);

    if (width !== 390) {
      await card.getByRole('button', { name: 'Previous page' }).click();
      await expect(card.locator('.pdf-page-indicator')).toHaveText('Page 1 of 2');
    }
  }
});
