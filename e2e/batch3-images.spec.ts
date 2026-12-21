import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Valid 4x4 RGBA PNG (2x2 red, 2x2 blue) generated cleanly in Node via zlib
import { deflateSync } from 'node:zlib';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makeTestPng(width = 40, height = 20): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const rawRows: number[] = [];
  for (let y = 0; y < height; y++) {
    rawRows.push(0); // filter none
    for (let x = 0; x < width; x++) {
      const isLeft = x < width / 2;
      rawRows.push(isLeft ? 220 : 30, isLeft ? 40 : 90, isLeft ? 40 : 220, 255);
    }
  }
  const idat = deflateSync(Buffer.from(rawRows));
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

test.describe('Batch 3: Image tools', () => {
  test('runs all 7 image tools in Origin with real PNG/SVG files, downloads, and zero external requests', async ({ page }) => {
    const externalRequests: string[] = [];
    page.on('request', req => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    const pngBuf = makeTestPng(40, 20);
    const svgText = '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30"><rect width="60" height="30" fill="#2563eb"/></svg>';

    await page.goto('app/');
    await expect(page.locator('[data-origin-visible-count]')).toHaveText('68');

    // Helper to stage PNG and open a tool
    async function openWithFile(search: string, nameRegex: RegExp, fileName: string, mimeType: string, buffer: Buffer) {
      await page.locator('[data-origin-file-input]').setInputFiles([]);
      await page.locator('[data-origin-search]').fill(search);
      await page.getByRole('button', { name: nameRegex }).and(page.locator('button.row')).click();
      await expect(page.locator('#panel')).toBeVisible();
      await page.locator('[data-panel-file-input]').setInputFiles({ name: fileName, mimeType, buffer });
      await expect(page.locator('[data-panel-onboarding]')).toHaveCount(0);
    }

    // Helper to assert output image preview renders, decodes, and has nonzero dimensions
    async function expectDecodedOutputImage(expectedWidth?: number, expectedHeight?: number): Promise<string> {
      const img = page.locator('.preview-visual-mount img.preview-image-el');
      await expect(img).toBeVisible();
      await expect
        .poll(async () =>
          img.evaluate(el => {
            const i = el as HTMLImageElement;
            return i.complete && i.naturalWidth > 0 && i.naturalHeight > 0 ? i.naturalWidth : 0;
          })
        )
        .toBeGreaterThan(0);
      const info = await img.evaluate(el => {
        const i = el as HTMLImageElement;
        return { src: i.src, w: i.naturalWidth, h: i.naturalHeight };
      });
      expect(info.src.startsWith('blob:')).toBe(true);
      if (expectedWidth !== undefined) expect(info.w).toBe(expectedWidth);
      if (expectedHeight !== undefined) expect(info.h).toBe(expectedHeight);
      return info.src;
    }

    // 1. Adjust Photo (photo-studio) — PNG output + Compare view
    await openWithFile('adjust photo', /Adjust Photo/i, 'sample.png', 'image/png', pngBuf);
    await page.locator('#opt-brightness').fill('15');
    await page.locator('#opt-rotation').selectOption('90');
    await expect(page.locator('#panel-preview')).toContainText('20×40 px');
    const photoPreviewUrl = await expectDecodedOutputImage(20, 40);

    // Compare tab shows both original and output images side-by-side
    await page.locator('[data-preview-tab="compare"]').click();
    await expect(page.locator('.compare-pane img.preview-image-el')).toHaveCount(2);
    await page.locator('[data-preview-tab="output"]').click();

    const [dl1] = await Promise.all([page.waitForEvent('download'), page.locator('#export-btn').click()]);
    expect(dl1.suggestedFilename()).toBe('sample-adjusted.png');
    expect(readFileSync((await dl1.path())!).subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    await expect(page.locator('#panel')).toBeHidden();
    // Verify temporary blob URL was revoked after closing workspace
    expect(await page.evaluate(async url => { try { await fetch(url); return false; } catch { return true; } }, photoPreviewUrl)).toBe(true);

    // 2. Resize Image (img-resize) — changing option updates preview & revokes old blob URL
    await openWithFile('resize image', /Resize Image/i, 'sample.png', 'image/png', pngBuf);
    await page.locator('#opt-width').fill('80');
    await expect(page.locator('#panel-preview')).toContainText('80×40 px');
    const resizeUrl1 = await expectDecodedOutputImage(80, 40);
    await page.locator('#opt-width').fill('120');
    await expect(page.locator('#panel-preview')).toContainText('120×60 px');
    const resizeUrl2 = await expectDecodedOutputImage(120, 60);
    expect(resizeUrl2).not.toBe(resizeUrl1);
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.locator('#export-btn').click()]);
    expect(dl2.suggestedFilename()).toBe('sample-120x60.png');
    await expect(page.locator('#panel')).toBeHidden();

    // 3. Compress Image (img-compress) — WebP output preview
    await openWithFile('compress image', /Compress Image/i, 'sample.png', 'image/png', pngBuf);
    await expect(page.locator('#panel-preview')).toContainText('WEBP');
    await expectDecodedOutputImage(40, 20);
    const [dl3] = await Promise.all([page.waitForEvent('download'), page.locator('#export-btn').click()]);
    expect(dl3.suggestedFilename()).toBe('sample-compressed.webp');
    await expect(page.locator('#panel')).toBeHidden();

    // 4. Convert Image (img-convert) — JPEG output preview
    await openWithFile('convert image', /Convert Image/i, 'sample.png', 'image/png', pngBuf);
    await page.locator('#opt-outputFormat').selectOption('jpeg');
    await expect(page.locator('#panel-preview')).toContainText('JPEG');
    await expectDecodedOutputImage(40, 20);
    const [dl4] = await Promise.all([page.waitForEvent('download'), page.locator('#export-btn').click()]);
    expect(dl4.suggestedFilename()).toBe('sample.jpg');
    expect(readFileSync((await dl4.path())!).subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    await expect(page.locator('#panel')).toBeHidden();

    // 5. Crop to Ratio (img-crop) — PNG output preview
    await openWithFile('crop to ratio', /Crop to Ratio/i, 'sample.png', 'image/png', pngBuf);
    await page.locator('#opt-aspectRatio').selectOption('1:1');
    await expect(page.locator('#panel-preview')).toContainText('20×20 px');
    await expectDecodedOutputImage(20, 20);
    const [dl5] = await Promise.all([page.waitForEvent('download'), page.locator('#export-btn').click()]);
    expect(dl5.suggestedFilename()).toBe('sample-crop-1x1.png');
    await expect(page.locator('#panel')).toBeHidden();

    // 6. Image Palette (img-palette)
    await openWithFile('image palette', /Image Palette/i, 'sample.png', 'image/png', pngBuf);
    await expect(page.locator('#panel-preview')).toContainText('#DC2828');
    await expect(page.locator('#panel-preview')).toContainText('#1E5ADC');
    const [dl6] = await Promise.all([page.waitForEvent('download'), page.locator('#export-btn').click()]);
    expect(dl6.suggestedFilename()).toBe('sample-palette.css');
    await expect(page.locator('#panel')).toBeHidden();

    // 7. SVG to PNG (svg-raster) — PNG output preview
    await openWithFile('svg to png', /SVG to PNG/i, 'graphic.svg', 'image/svg+xml', Buffer.from(svgText, 'utf8'));
    await page.locator('#opt-scale').selectOption('2');
    await expect(page.locator('#panel-preview')).toContainText('120×60 px');
    const svgOutUrl = await expectDecodedOutputImage(120, 60);
    const [dl7] = await Promise.all([page.waitForEvent('download'), page.locator('#export-btn').click()]);
    expect(dl7.suggestedFilename()).toBe('graphic-2x.png');
    expect(readFileSync((await dl7.path())!).subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    await expect(page.locator('#panel')).toBeHidden();
    expect(await page.evaluate(async url => { try { await fetch(url); return false; } catch { return true; } }, svgOutUrl)).toBe(true);

    // Re-open SVG to PNG for mobile & Arabic RTL check
    await openWithFile('svg to png', /SVG to PNG/i, 'graphic.svg', 'image/svg+xml', Buffer.from(svgText, 'utf8'));

    // Mobile & Arabic RTL check on SVG to PNG
    await page.setViewportSize({ width: 390, height: 667 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.locator('[data-lang-select]').first().selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.locator('[data-origin-search]').fill('svg');
    await expect(page.getByRole('button', { name: /SVG إلى PNG/i }).and(page.locator('button.row'))).toBeVisible();

    expect(externalRequests).toEqual([]);
  });
});
