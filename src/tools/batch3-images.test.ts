import { describe, expect, it } from 'vitest';
import {
  applyPhotoAdjustmentsToRgba,
  assertSafeImageDimensions,
  computeCropRect,
  computeResizeDimensions,
  detectImageFormat,
  extractDominantColors,
  parseSvgDimensions,
  readImageHeaderInfo,
  sanitizeSvgMarkup,
  validateRasterImageFile
} from '../utils/image-processing';
import { photoStudioTool } from './photo-studio';
import { imgResizeTool } from './img-resize';
import { imgCompressTool } from './img-compress';
import { imgConvertTool } from './img-convert';
import { imgCropTool } from './img-crop';
import { imgPaletteTool } from './img-palette';
import { svgRasterTool } from './svg-raster';

function makeFakePngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12); // IHDR
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

describe('Batch 3: Image processing helpers & validation', () => {
  it('detects PNG, JPEG, WebP, GIF, and BMP headers and rejects corrupt bytes', () => {
    expect(detectImageFormat(makeFakePngHeader(100, 50))).toBe('png');
    expect(detectImageFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(
      detectImageFormat(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))
    ).toBe('webp');
    expect(detectImageFormat(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))).toBe('gif');
    expect(detectImageFormat(new Uint8Array(26).fill(0x42, 0, 1).fill(0x4d, 1, 2))).toBe('bmp');
    expect(detectImageFormat(new Uint8Array([0x00, 0x01, 0x02, 0x03]))).toBeNull();
  });

  it('reads PNG header dimensions and rejects oversized images (>50 MP or >16384px)', () => {
    const info = readImageHeaderInfo(makeFakePngHeader(1920, 1080));
    expect(info).toEqual({ format: 'png', width: 1920, height: 1080 });
    expect(() => assertSafeImageDimensions(20000, 100, 'huge.png')).toThrow(/dimension limit/i);
    expect(() => assertSafeImageDimensions(8000, 8000, 'huge.png')).toThrow(/safety limit/i);
  });

  it('rejects empty, corrupt, and disallowed-format image files', async () => {
    const empty = new File([], 'empty.png', { type: 'image/png' });
    await expect(validateRasterImageFile(empty)).rejects.toThrow(/empty/i);

    const corrupt = new File([new Uint8Array([1, 2, 3, 4, 5])], 'fake.png', { type: 'image/png' });
    await expect(validateRasterImageFile(corrupt)).rejects.toThrow(/not a valid/i);

    const gifBytes = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 10, 0, 10, 0]);
    const gifFile = new File([gifBytes], 'anim.gif', { type: 'image/gif' });
    await expect(validateRasterImageFile(gifFile, ['png', 'jpeg', 'webp'])).rejects.toThrow(/not supported/i);
  });

  it('applies brightness, contrast, and saturation adjustments to RGBA pixels', () => {
    const px = new Uint8ClampedArray([100, 150, 200, 255]);
    applyPhotoAdjustmentsToRgba(px, { brightness: 20, contrast: 0, saturation: 0 });
    expect(px[0]).toBeGreaterThan(100);
    expect(px[3]).toBe(255);

    const sat = new Uint8ClampedArray([255, 0, 0, 255]);
    applyPhotoAdjustmentsToRgba(sat, { brightness: 0, contrast: 0, saturation: -100 });
    // Fully desaturated red becomes neutral gray
    expect(sat[0]).toBe(sat[1]);
    expect(sat[1]).toBe(sat[2]);
  });

  it('computes resize dimensions with and without aspect ratio lock', () => {
    expect(computeResizeDimensions(1600, 800, 400, null, true)).toEqual({ width: 400, height: 200 });
    expect(computeResizeDimensions(1600, 800, null, 200, true)).toEqual({ width: 400, height: 200 });
    expect(computeResizeDimensions(1600, 800, 500, 500, false)).toEqual({ width: 500, height: 500 });
  });

  it('computes crop rectangles for aspect ratios and anchors', () => {
    expect(computeCropRect(1600, 800, '1:1', 'center')).toEqual({ sx: 400, sy: 0, sw: 800, sh: 800 });
    expect(computeCropRect(1600, 800, '1:1', 'left')).toEqual({ sx: 0, sy: 0, sw: 800, sh: 800 });
    expect(computeCropRect(1600, 800, '1:1', 'right')).toEqual({ sx: 800, sy: 0, sw: 800, sh: 800 });
    expect(computeCropRect(800, 1600, '1:1', 'bottom')).toEqual({ sx: 0, sy: 800, sw: 800, sh: 800 });
  });

  it('extracts dominant palette swatches sorted by frequency', () => {
    const rgba = new Uint8ClampedArray([
      255, 0, 0, 255,
      255, 0, 0, 255,
      255, 0, 0, 255,
      0, 0, 255, 255
    ]);
    const swatches = extractDominantColors(rgba, 2);
    expect(swatches).toHaveLength(2);
    expect(swatches[0].hex).toBe('#FF0000');
    expect(swatches[0].percentage).toBe(75);
    expect(swatches[1].hex).toBe('#0000FF');
    expect(swatches[1].percentage).toBe(25);
  });

  it('sanitizes SVG markup by stripping scripts, event handlers, foreignObject, and external links', () => {
    const dirty =
      '<svg width="120" height="80" onload="alert(1)"><script>alert(1)</script><foreignObject><div>x</div></foreignObject><a href="https://evil.com"><rect width="10" height="10" onclick="evil()"/></a></svg>';
    const clean = sanitizeSvgMarkup(dirty);
    expect(clean).not.toMatch(/<script/i);
    expect(clean).not.toMatch(/foreignObject/i);
    expect(clean).not.toMatch(/onload|onclick/i);
    expect(clean).not.toMatch(/https:\/\/evil\.com/i);
    expect(parseSvgDimensions(clean)).toEqual({ width: 120, height: 80 });
  });

  it('parses SVG viewBox dimensions when width/height attributes are absent', () => {
    expect(parseSvgDimensions('<svg viewBox="0 0 640 480"></svg>')).toEqual({ width: 640, height: 480 });
  });

  it('rejects missing/empty/corrupt files across all 7 Batch 3 tools', async () => {
    const tools = [
      photoStudioTool,
      imgResizeTool,
      imgCompressTool,
      imgConvertTool,
      imgCropTool,
      imgPaletteTool,
      svgRasterTool
    ];
    for (const tool of tools) {
      await expect(tool.run([], { values: {} })).rejects.toThrow();
      const empty = new File([], tool.id === 'svg-raster' ? 'empty.svg' : 'empty.png');
      await expect(tool.run([empty], { values: {} })).rejects.toThrow(/empty/i);
    }
  });
});
