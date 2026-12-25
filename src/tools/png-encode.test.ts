import { describe, expect, it } from 'vitest';
import { PNG_MAGIC, encodeRgbaToPng, inferImageMime, rgbaToPngBlob } from './png-encode';

describe('png-encode shared helper', () => {
  it('encodes RGBA pixels into spec-compliant PNG bytes (magic + IHDR + zlib IDAT + IEND)', () => {
    const w = 8;
    const h = 8;
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = 45;
      rgba[i + 1] = 89;
      rgba[i + 2] = 50;
      rgba[i + 3] = 255;
    }
    const png = encodeRgbaToPng(w, h, rgba);
    expect(Array.from(png.slice(0, 8))).toEqual(Array.from(PNG_MAGIC));
    // First chunk after 8-byte signature must be IHDR (bytes 12..15)
    expect(String.fromCharCode(...png.slice(12, 16))).toBe('IHDR');
    // Must not be a raw width * height * 4 buffer
    expect(png.length).not.toBe(rgba.length);
    // Final chunk type must be IEND (8 bytes from end: type + 4-byte CRC)
    expect(String.fromCharCode(...png.slice(png.length - 8, png.length - 4))).toBe('IEND');
  });

  it('rgbaToPngBlob returns a Blob with image/png MIME and valid PNG magic bytes', async () => {
    const rgba = new Uint8ClampedArray(4 * 4 * 4);
    rgba.fill(180);
    const blob = await rgbaToPngBlob(4, 4, rgba);
    expect(blob.type).toBe('image/png');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(Array.from(bytes.slice(0, 8))).toEqual(Array.from(PNG_MAGIC));
    expect(bytes.length).not.toBe(rgba.length);
  });

  it('inferImageMime prefers declared image/* MIME and falls back to filename extension', () => {
    expect(inferImageMime({ name: 'a.bin', type: 'image/webp' })).toBe('image/webp');
    expect(inferImageMime({ name: 'photo.jpg', type: '' })).toBe('image/jpeg');
    expect(inferImageMime({ name: 'photo.JPEG', type: '' })).toBe('image/jpeg');
    expect(inferImageMime({ name: 'anim.gif', type: '' })).toBe('image/gif');
    expect(inferImageMime({ name: 'vec.svg', type: '' })).toBe('image/svg+xml');
    expect(inferImageMime({ name: 'old.bmp', type: '' })).toBe('image/bmp');
    expect(inferImageMime({ name: 'icon.png', type: '' })).toBe('image/png');
  });
});
