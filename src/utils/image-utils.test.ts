import { describe, expect, it } from 'vitest';
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { imagesToPdfTool } from '../tools/images-to-pdf';
import { PNG_MAX_MEGAPIXELS, placeOrientedImage, readJpegOrientation, readPngSize } from './image-utils';

/** Minimal JPEG: SOI + APP1(Exif, one Orientation tag) + EOI. Parsers only need the header. */
function jpegWithOrientation(value: number, little = true): Uint8Array {
  const tiff = [
    ...(little ? [0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0] : [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8]),
    ...(little ? [1, 0] : [0, 1]),
    ...(little ? [0x12, 0x01, 3, 0, 1, 0, 0, 0, value, 0, 0, 0] : [0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0]),
    0, 0, 0, 0
  ];
  const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const len = payload.length + 2;
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 0xff, ...payload, 0xff, 0xd9]);
}

function pngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  bytes[24] = 8; bytes[25] = 6;
  return bytes;
}

describe('readJpegOrientation', () => {
  it('reads little- and big-endian EXIF orientation', () => {
    for (const v of [1, 3, 6, 8]) {
      expect(readJpegOrientation(jpegWithOrientation(v, true))).toBe(v);
      expect(readJpegOrientation(jpegWithOrientation(v, false))).toBe(v);
    }
  });
  it('defaults to 1 for non-JPEG, truncated or out-of-range data', () => {
    expect(readJpegOrientation(new Uint8Array([1, 2, 3]))).toBe(1);
    expect(readJpegOrientation(jpegWithOrientation(6).slice(0, 12))).toBe(1);
    expect(readJpegOrientation(jpegWithOrientation(9))).toBe(1);
  });
});

describe('readPngSize', () => {
  it('reads dimensions from IHDR without decoding', () => {
    expect(readPngSize(pngHeader(4000, 3000))).toEqual({ width: 4000, height: 3000 });
    expect(readPngSize(new Uint8Array(40))).toBeNull();
  });
});

/** Maps a local image corner through pdf-lib's translate → rotate → (width,height) transform. */
function corner(p: ReturnType<typeof placeOrientedImage>, u: number, v: number): [number, number] {
  const r = (p.rotateDeg * Math.PI) / 180;
  const lx = u * p.width;
  const ly = v * p.height;
  return [p.x + lx * Math.cos(r) - ly * Math.sin(r), p.y + lx * Math.sin(r) + ly * Math.cos(r)];
}

describe('placeOrientedImage', () => {
  const box = { x: 0, y: 0, width: 600, height: 800 };

  it('orientation 1 draws upright, scaled to fit and centred', () => {
    const p = placeOrientedImage(1, 400, 200, box);
    expect(p).toMatchObject({ x: 0, y: 250, width: 600, height: 300, rotateDeg: 0, mirrored: false });
  });

  it('orientation 6 (rotate 90° CW to display) stays inside the box with the stored bottom-left at displayed top-left', () => {
    const p = placeOrientedImage(6, 400, 200, box); // displayed 200×400 portrait, scaled to fit
    const bl = corner(p, 0, 0);
    const tl = corner(p, 0, 1);
    const br = corner(p, 1, 0);
    const tr = corner(p, 1, 1);
    const xs = [bl, tl, br, tr].map(c => c[0]);
    const ys = [bl, tl, br, tr].map(c => c[1]);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-1e-6);
    expect(Math.max(...xs)).toBeLessThanOrEqual(600 + 1e-6);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(-1e-6);
    expect(Math.max(...ys)).toBeLessThanOrEqual(800 + 1e-6);
    // After a 90° CW turn the stored bottom-left is the displayed top-left; stored top-left is displayed top-right.
    expect(bl[1]).toBeCloseTo(Math.max(...ys), 6);
    expect(bl[0]).toBeCloseTo(Math.min(...xs), 6);
    expect(tl[0]).toBeCloseTo(Math.max(...xs), 6);
    expect(tl[1]).toBeCloseTo(Math.max(...ys), 6);
  });

  it('orientation 8 (90° CCW) puts the stored top-left at the displayed bottom-left', () => {
    const p = placeOrientedImage(8, 400, 200, box);
    const tl = corner(p, 0, 1);
    const all = [corner(p, 0, 0), tl, corner(p, 1, 0), corner(p, 1, 1)];
    expect(tl[0]).toBeCloseTo(Math.min(...all.map(c => c[0])), 6);
    expect(tl[1]).toBeCloseTo(Math.min(...all.map(c => c[1])), 6);
  });

  it('orientation 3 (180°) stays inside the box and flips corners', () => {
    const p = placeOrientedImage(3, 400, 200, box);
    const bl = corner(p, 0, 0);
    const tr = corner(p, 1, 1);
    expect(bl[0]).toBeGreaterThan(tr[0]);
    expect(bl[1]).toBeGreaterThan(tr[1]);
    expect(Math.min(bl[0], tr[0])).toBeGreaterThanOrEqual(-1e-6);
    expect(Math.min(bl[1], tr[1])).toBeGreaterThanOrEqual(-1e-6);
  });

  it('flags mirrored orientations instead of silently drawing them wrong', () => {
    expect(placeOrientedImage(2, 10, 10, box).mirrored).toBe(true);
    expect(placeOrientedImage(6, 10, 10, box).mirrored).toBe(false);
  });
});

const JPEG_B64: Record<number, string> = {
  1: '/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAEAAAAAAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAIABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDHooorhPqD/9k=',
  6: '/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAIABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDHooorhPqD/9k=',
  8: '/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAgAAAAAAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAIABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDHooorhPqD/9k=',
  3: '/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAMAAAAAAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAIABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDHooorhPqD/9k='
};

function b64ToFile(b64: string, name: string): File {
  return new File([Buffer.from(b64, 'base64')], name);
}

/** Returns the [a b c d e f] matrix of the first `cm` operator in the page's content stream. */
async function firstMatrix(pdfBytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  const contents = doc.getPage(0).node.Contents();
  const parts = contents instanceof PDFArray ? Array.from({ length: contents.size() }, (_, i) => contents.lookup(i)) : [contents];
  const text = parts
    .map(part => Buffer.from(decodePDFRawStream(part as PDFRawStream).decode()).toString('latin1'))
    .join('\n');
  // pdf-lib emits translate, rotate and scale as separate `cm` operators; PDF concatenates them
  // as CTM' = M × CTM (row vectors), so compose them in order up to the image `Do`.
  const beforeDo = text.slice(0, text.indexOf(' Do'));
  const num = '(-?[\\d.]+(?:e-?\\d+)?)';
  const re = new RegExp(`${num} ${num} ${num} ${num} ${num} ${num} cm`, 'g');
  let ctm = [1, 0, 0, 1, 0, 0];
  for (const match of beforeDo.matchAll(re)) {
    const [a, b, c, d, e, f] = match.slice(1, 7).map(Number);
    const [A, B, C, D, E, F] = ctm;
    ctm = [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F];
  }
  return ctm;
}

describe('imagesToPdfTool EXIF orientation (end to end, real JPEGs)', () => {
  const run = async (orientation: number) => {
    const res = await imagesToPdfTool.run([b64ToFile(JPEG_B64[orientation], `o${orientation}.jpg`)], {
      values: { pageSize: 'a4', margin: '36' }
    });
    return firstMatrix(new Uint8Array(await res.outputs[0].blob.arrayBuffer()));
  };

  it('orientation 1 is not rotated', async () => {
    const [a, b, c, d] = await run(1);
    expect(a).toBeGreaterThan(0);
    expect(d).toBeGreaterThan(0);
    expect(Math.abs(b)).toBeLessThan(1e-6);
    expect(Math.abs(c)).toBeLessThan(1e-6);
  });

  it('orientation 6 is rotated 90° clockwise (was drawn sideways before the fix)', async () => {
    const [a, b, c, d] = await run(6);
    expect(Math.abs(a)).toBeLessThan(1e-6);
    expect(Math.abs(d)).toBeLessThan(1e-6);
    expect(b).toBeLessThan(0);
    expect(c).toBeGreaterThan(0);
  });

  it('orientation 8 is rotated 90° counter-clockwise', async () => {
    const [a, b, c, d] = await run(8);
    expect(Math.abs(a)).toBeLessThan(1e-6);
    expect(Math.abs(d)).toBeLessThan(1e-6);
    expect(b).toBeGreaterThan(0);
    expect(c).toBeLessThan(0);
  });

  it('orientation 3 is rotated 180°', async () => {
    const [a, b, c, d] = await run(3);
    expect(a).toBeLessThan(0);
    expect(d).toBeLessThan(0);
    expect(Math.abs(b)).toBeLessThan(1e-6);
    expect(Math.abs(c)).toBeLessThan(1e-6);
  });
});

describe('imagesToPdfTool guards', () => {
  it('refuses a PNG whose header declares more than the pixel limit, before decoding', async () => {
    const side = Math.ceil(Math.sqrt((PNG_MAX_MEGAPIXELS + 5) * 1_000_000));
    const bomb = new File([pngHeader(side, side).slice().buffer as ArrayBuffer], 'bomb.png');
    await expect(imagesToPdfTool.run([bomb], { values: {} })).rejects.toThrow(/megapixel/i);
  });
});
