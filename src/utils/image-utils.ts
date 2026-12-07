/**
 * Small, dependency-free helpers for the Images → PDF tool.
 *
 * pdf-lib embeds JPEG bytes as-is (so it never applies EXIF Orientation) and fully decodes PNGs
 * into raw pixel arrays on the main thread. These helpers let the tool (a) rotate JPEGs the way
 * every viewer would show them and (b) refuse PNGs that would freeze or crash the tab *before* any
 * decoding starts.
 */

/**
 * Measured with pdf-lib 1.17 in Node (random-noise RGBA/RGB PNGs, worst case for deflate):
 *   12 MP RGBA ≈ +300 MB RSS, ≈ 3 s     48 MP RGB ≈ +880 MB RSS, ≈ 9 s
 * i.e. roughly 18 bytes and 0.2 s per megapixel, all of it blocking the UI thread.
 * 12 MP is a typical phone photo saved as PNG: above it we warn. 50 MP (~0.9 GB) is where a
 * desktop tab starts to fail and a phone tab certainly does, so above it we refuse.
 * JPEG is not decoded (bytes are copied), so it has no pixel limit here.
 */
export const PNG_WARN_MEGAPIXELS = 12;
export const PNG_MAX_MEGAPIXELS = 50;

export function readPngSize(bytes: Uint8Array): { width: number; height: number } | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || sig.some((b, i) => bytes[i] !== b)) return null;
  // Bytes 12..15 must spell "IHDR"; width and height are big-endian uint32 at 16 and 20.
  if (bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** Returns the EXIF Orientation (1–8) of a JPEG, or 1 when absent/unreadable. */
export function readJpegOrientation(bytes: Uint8Array): number {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return 1;
    const marker = bytes[offset + 1];
    if (marker === 0xff) { offset++; continue; } // fill byte
    if (marker === 0xda || marker === 0xd9) return 1; // start of scan / EOI: no EXIF before pixels
    const length = view.getUint16(offset + 2);
    if (length < 2) return 1;
    if (marker === 0xe1 && offset + 10 <= bytes.length) {
      const start = offset + 4;
      const isExif =
        bytes[start] === 0x45 && bytes[start + 1] === 0x78 && bytes[start + 2] === 0x69 &&
        bytes[start + 3] === 0x66 && bytes[start + 4] === 0 && bytes[start + 5] === 0;
      if (isExif) return readTiffOrientation(view, start + 6, Math.min(bytes.length, offset + 2 + length));
    }
    offset += 2 + length;
  }
  return 1;
}

function readTiffOrientation(view: DataView, tiff: number, end: number): number {
  if (tiff + 8 > end) return 1;
  const order = view.getUint16(tiff);
  const little = order === 0x4949;
  if (!little && order !== 0x4d4d) return 1;
  if (view.getUint16(tiff + 2, little) !== 0x002a) return 1;
  const ifd = tiff + view.getUint32(tiff + 4, little);
  if (ifd + 2 > end) return 1;
  const count = view.getUint16(ifd, little);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > end) return 1;
    if (view.getUint16(entry, little) === 0x0112) {
      const value = view.getUint16(entry + 8, little);
      return value >= 1 && value <= 8 ? value : 1;
    }
  }
  return 1;
}

export interface ImagePlacement {
  x: number;
  y: number;
  /** Un-rotated drawing size passed to pdf-lib's drawImage. */
  width: number;
  height: number;
  /** Counter-clockwise degrees about (x, y), as pdf-lib expects. */
  rotateDeg: number;
  /** EXIF orientations 2, 4, 5 and 7 need a mirror that pdf-lib's drawImage cannot express. */
  mirrored: boolean;
}

/**
 * Fits an image into `box` (PDF user space, origin bottom-left) honouring EXIF orientation.
 * `orientation` is the EXIF value 1–8; widths/heights are the stored (un-rotated) pixel sizes.
 */
export function placeOrientedImage(
  orientation: number,
  imgW: number,
  imgH: number,
  box: { x: number; y: number; width: number; height: number }
): ImagePlacement {
  const quarterTurn = orientation >= 5 && orientation <= 8;
  const displayW = quarterTurn ? imgH : imgW;
  const displayH = quarterTurn ? imgW : imgH;
  const scale = Math.min(box.width / displayW, box.height / displayH);
  const W = imgW * scale;
  const H = imgH * scale;
  const shownW = quarterTurn ? H : W;
  const shownH = quarterTurn ? W : H;
  const bx = box.x + (box.width - shownW) / 2;
  const by = box.y + (box.height - shownH) / 2;
  const mirrored = orientation === 2 || orientation === 4 || orientation === 5 || orientation === 7;

  // Rotation component only: 3/4 → 180°, 6/5 → 90° clockwise, 8/7 → 90° counter-clockwise.
  if (orientation === 3 || orientation === 4) {
    return { x: bx + W, y: by + H, width: W, height: H, rotateDeg: 180, mirrored };
  }
  if (orientation === 6 || orientation === 5) {
    return { x: bx, y: by + W, width: W, height: H, rotateDeg: -90, mirrored };
  }
  if (orientation === 8 || orientation === 7) {
    return { x: bx + H, y: by, width: W, height: H, rotateDeg: 90, mirrored };
  }
  return { x: bx, y: by, width: W, height: H, rotateDeg: 0, mirrored };
}
