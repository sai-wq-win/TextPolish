import { describe, expect, it } from 'vitest';
import { imageMetadataInspectorTool, detectFormat, parseDimensions, inspectImage, stripExifFromJpeg } from './image-metadata-inspector';

describe('image-metadata-inspector', () => {
  it('detects formats from magic bytes', () => {
    expect(detectFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe('png');
    expect(detectFormat(new Uint8Array([0xff, 0xd8]))).toBe('jpeg');
    expect(detectFormat(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBe('gif');
    expect(detectFormat(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe('webp');
    expect(detectFormat(new Uint8Array([0x42, 0x4d]))).toBe('bmp');
    expect(detectFormat(new Uint8Array([0x3c, 0x73, 0x76, 0x67]))).toBe('svg');
    expect(detectFormat(new Uint8Array([1, 2, 3]))).toBe('unknown');
  });

  it('parses PNG dimensions from IHDR', () => {
    // PNG: signature + IHDR chunk (width=100, height=50 at bytes 16-23, big-endian)
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, // signature
      0, 0, 0, 13, // IHDR length
      0x49, 0x48, 0x44, 0x52, // "IHDR"
      0, 0, 0, 100, // width = 100
      0, 0, 0, 50, // height = 50
      8, 6, 0, 0, 0 // bit depth, color type, compression, filter, interlace
    ]);
    const r = inspectImage(png);
    expect(r.ok).toBe(true);
    expect(r.format).toBe('png');
    expect(r.width).toBe(100);
    expect(r.height).toBe(50);
  });

  it('parseDimensions works standalone', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 7, 0, 0, 0, 9, 8, 6, 0, 0, 0]);
    const d = parseDimensions(png, 'png');
    expect(d).toEqual({ width: 7, height: 9 });
  });

  it('parses EXIF from a JPEG APP1 segment', () => {
    // Build a minimal JPEG with APP1 containing "Exif\0\0" + TIFF little-endian + one entry (Make=Test)
    const exif = new TextEncoder().encode('Exif\0\0');
    const tiff = new Uint8Array([0x49, 0x47, 0x2a, 0x00, 8, 0, 0, 0, // endian, magic, ifd offset
      1, 0, // count = 1
      0x0f, 0x01, // tag = Make (0x010F)
      2, 0, // type = ASCII
      4, 0, 0, 0, // count = 4
      0x54, 0x65, 0x73, 0x74 // value = "Test" (inline, fits in 4 bytes)
    ]);
    const app1 = new Uint8Array([0xff, 0xe1, 0, exif.length + tiff.length + 2, ...exif, ...tiff]);
    const jpeg = new Uint8Array([0xff, 0xd8, ...app1, 0xff, 0xd9]);
    const r = inspectImage(jpeg);
    expect(r.ok).toBe(true);
    expect(r.format).toBe('jpeg');
    expect(Object.keys(r.exif).length).toBeGreaterThan(0);
  });

  it('strips Exif from JPEG', () => {
    const exif = new TextEncoder().encode('Exif\0\0');
    const tiff = new Uint8Array([0x49, 0x47, 0x2a, 0x00, 0, 0, 0, 0]);
    const app1 = new Uint8Array([0xff, 0xe1, 0, exif.length + tiff.length + 2, ...exif, ...tiff]);
    const jpeg = new Uint8Array([0xff, 0xd8, ...app1, 0xff, 0xd9]);
    const stripped = stripExifFromJpeg(jpeg);
    expect(stripped[0]).toBe(0xff);
    expect(stripped[1]).toBe(0xd8);
    expect(new TextDecoder().decode(stripped)).not.toContain('Exif');
    expect(jpeg.length).toBeGreaterThan(stripped.length);
  });

  it('tool.run with no files is graceful', async () => {
    const result = await imageMetadataInspectorTool.run([], { values: { strip: 'false' }, signal: undefined });
    expect(result.outputs.length).toBe(0);
  });

  it('tool.run reads image from file', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 3, 0, 0, 0, 4, 8, 6, 0, 0, 0]);
    const file = new File([png], 'tiny.png', { type: 'image/png' });
    const result = await imageMetadataInspectorTool.run([file], { values: { strip: 'false' }, signal: undefined });
    expect(result.previewText).toContain('3 × 4');
    expect(result.outputs.length).toBe(1);
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(imageMetadataInspectorTool.run([], { values: { strip: 'false' }, signal: controller.signal }))
      .rejects.toThrow(/Abort|Cancelled/);
  });
});
