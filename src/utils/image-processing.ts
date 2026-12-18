import { escapeHtml, formatBytes } from './format';
import { PNG_MAX_MEGAPIXELS, readPngSize } from './image-utils';
import { FieldValidationError, throwIfAborted } from './pdf-utils';

export type RasterImageFormat = 'png' | 'jpeg' | 'webp' | 'gif' | 'bmp';
export type OutputImageFormat = 'png' | 'jpeg' | 'webp';

export const MAX_IMAGE_DIMENSION = 16384;
export const MAX_IMAGE_MEGAPIXELS = PNG_MAX_MEGAPIXELS; // 50 MP
export const MAX_SVG_BYTES = 10 * 1024 * 1024; // 10 MB

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface HeaderImageInfo extends ImageDimensions {
  format: RasterImageFormat;
}

export function detectImageFormat(bytes: Uint8Array): RasterImageFormat | null {
  if (bytes.length < 4) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  // GIF: GIF87a or GIF89a
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'gif';
  }
  // BMP: BM
  if (bytes.length >= 26 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'bmp';
  }
  return null;
}

function readJpegSize(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1];
    if (marker === 0xff) {
      offset++;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null;
    const segLen = view.getUint16(offset + 2);
    if (segLen < 2) return null;
    // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && offset + 9 <= bytes.length) {
      const height = view.getUint16(offset + 5);
      const width = view.getUint16(offset + 7);
      return { width, height };
    }
    offset += 2 + segLen;
  }
  return null;
}

function readWebpSize(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 30) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (tag === 'VP8 ' && bytes.length >= 30) {
    // Keyframe start code 9d 01 2a at byte 23..25
    if (bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      const width = view.getUint16(26, true) & 0x3fff;
      const height = view.getUint16(28, true) & 0x3fff;
      return { width, height };
    }
  } else if (tag === 'VP8L' && bytes.length >= 25) {
    if (bytes[20] === 0x2f) {
      const b0 = bytes[21];
      const b1 = bytes[22];
      const b2 = bytes[23];
      const b3 = bytes[24];
      const width = 1 + (((b1 & 0x3f) << 8) | b0);
      const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
      return { width, height };
    }
  } else if (tag === 'VP8X' && bytes.length >= 30) {
    const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
    const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
    return { width, height };
  }
  return null;
}

function readGifSize(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 10) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
}

function readBmpSize(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 26) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = Math.abs(view.getInt32(18, true));
  const height = Math.abs(view.getInt32(22, true));
  return { width, height };
}

export function readImageHeaderInfo(bytes: Uint8Array): HeaderImageInfo | null {
  const format = detectImageFormat(bytes);
  if (!format) return null;
  let dims: ImageDimensions | null = null;
  switch (format) {
    case 'png':
      dims = readPngSize(bytes);
      break;
    case 'jpeg':
      dims = readJpegSize(bytes);
      break;
    case 'webp':
      dims = readWebpSize(bytes);
      break;
    case 'gif':
      dims = readGifSize(bytes);
      break;
    case 'bmp':
      dims = readBmpSize(bytes);
      break;
  }
  if (!dims || dims.width <= 0 || dims.height <= 0) return null;
  return { format, width: dims.width, height: dims.height };
}

export function assertSafeImageDimensions(width: number, height: number, fileName: string): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error(`Invalid image dimensions in "${fileName}".`);
  }
  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    throw new Error(
      `"${fileName}" is ${width}×${height} px, which exceeds the ${MAX_IMAGE_DIMENSION} px dimension limit.`
    );
  }
  const megapixels = (width * height) / 1_000_000;
  if (megapixels > MAX_IMAGE_MEGAPIXELS) {
    throw new Error(
      `"${fileName}" is ${megapixels.toFixed(1)} MP, which exceeds the ${MAX_IMAGE_MEGAPIXELS} MP safety limit.`
    );
  }
}

export async function validateRasterImageFile(
  file: File,
  allowedFormats: RasterImageFormat[] = ['png', 'jpeg', 'webp'],
  signal?: AbortSignal
): Promise<{ bytes: Uint8Array; info: HeaderImageInfo | null; format: RasterImageFormat }> {
  throwIfAborted(signal);
  const buffer = await file.arrayBuffer();
  throwIfAborted(signal);
  if (buffer.byteLength === 0) {
    throw new Error(`"${file.name}" is empty (0 bytes).`);
  }
  const bytes = new Uint8Array(buffer);
  const format = detectImageFormat(bytes);
  if (!format) {
    throw new Error(`"${file.name}" is not a valid or supported image file (corrupt or unrecognized header).`);
  }
  if (!allowedFormats.includes(format)) {
    throw new Error(`"${file.name}" has format ${format.toUpperCase()}, which is not supported by this tool.`);
  }
  const info = readImageHeaderInfo(bytes);
  if (info) {
    assertSafeImageDimensions(info.width, info.height, file.name);
  }
  return { bytes, info, format };
}

export function mimeTypeForFormat(format: OutputImageFormat): string {
  switch (format) {
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'png':
    default:
      return 'image/png';
  }
}

export function extForFormat(format: OutputImageFormat): string {
  return format === 'jpeg' ? 'jpg' : format;
}

export function baseNameWithoutExt(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export function parseOutputFormat(raw: unknown, fallback: OutputImageFormat = 'png'): OutputImageFormat {
  const v = String(raw ?? fallback).toLowerCase();
  if (v === 'jpeg' || v === 'jpg') return 'jpeg';
  if (v === 'webp') return 'webp';
  return 'png';
}

export function parseFiniteInRange(
  raw: unknown,
  fieldKey: string,
  label: string,
  min: number,
  max: number,
  fallback: number
): number {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new FieldValidationError(fieldKey, `${label} must be between ${min} and ${max}.`);
  }
  return n;
}

export interface DecodedRasterImage {
  width: number;
  height: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

export async function decodeImageToCanvas(
  bytes: Uint8Array,
  format: RasterImageFormat,
  fileName: string,
  signal?: AbortSignal
): Promise<DecodedRasterImage> {
  throwIfAborted(signal);
  if (typeof document === 'undefined') {
    throw new Error('Image decoding requires a browser environment with Canvas support.');
  }
  const blob = new Blob([bytes as unknown as BlobPart], {
    type: format === 'jpeg' ? 'image/jpeg' : `image/${format}`
  });

  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    try {
      throwIfAborted(signal);
      assertSafeImageDimensions(bitmap.width, bitmap.height, fileName);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context is unavailable.');
      ctx.drawImage(bitmap, 0, 0);
      return { width: bitmap.width, height: bitmap.height, canvas, ctx };
    } finally {
      bitmap.close();
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Failed to decode "${fileName}".`));
      el.src = url;
    });
    throwIfAborted(signal);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    assertSafeImageDimensions(width, height, fileName);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    ctx.drawImage(img, 0, 0);
    return { width, height, canvas, ctx };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function encodeCanvasToBlob(
  canvas: HTMLCanvasElement,
  format: OutputImageFormat,
  qualityPct = 92,
  signal?: AbortSignal
): Promise<Blob> {
  throwIfAborted(signal);
  const mime = mimeTypeForFormat(format);
  const quality = Math.max(0.05, Math.min(1, qualityPct / 100));
  const blob = await new Promise<Blob | null>(resolve => {
    if (format === 'png') {
      canvas.toBlob(resolve, mime);
    } else {
      canvas.toBlob(resolve, mime, quality);
    }
  });
  throwIfAborted(signal);
  if (!blob || blob.size === 0) {
    throw new Error(`Failed to encode image as ${format.toUpperCase()}.`);
  }
  return blob;
}

export function buildImagePreviewHtml(blob: Blob, alt: string, caption: string): string {
  const url = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : '';
  const safeAlt = escapeHtml(alt);
  const safeCaption = escapeHtml(caption);
  if (!url) {
    return `<div class="studio-preview"><p>${safeCaption}</p></div>`;
  }
  return `<div class="studio-preview"><p style="margin:0 0 0.75rem;font-size:0.875rem;opacity:0.85;">${safeCaption}</p><img src="${escapeHtml(url)}" alt="${safeAlt}" style="max-width:100%;max-height:420px;height:auto;border-radius:6px;border:1px solid rgba(128,128,128,0.25);display:block;" /></div>`;
}

export function applyPhotoAdjustmentsToRgba(
  data: Uint8ClampedArray,
  opts: { brightness: number; contrast: number; saturation: number }
): void {
  const bOffset = (Math.max(-100, Math.min(100, opts.brightness)) / 100) * 255;
  const cVal = Math.max(-100, Math.min(100, opts.contrast));
  const cFactor = (259 * (cVal + 255)) / (255 * (259 - cVal));
  const satFactor = 1 + Math.max(-100, Math.min(100, opts.saturation)) / 100;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i] + bOffset;
    let g = data[i + 1] + bOffset;
    let b = data[i + 2] + bOffset;

    r = cFactor * (r - 128) + 128;
    g = cFactor * (g - 128) + 128;
    b = cFactor * (b - 128) + 128;

    if (satFactor !== 1) {
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = lum + satFactor * (r - lum);
      g = lum + satFactor * (g - lum);
      b = lum + satFactor * (b - lum);
    }

    data[i] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
    data[i + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
    data[i + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
  }
}

export function computeResizeDimensions(
  srcW: number,
  srcH: number,
  targetW: number | null,
  targetH: number | null,
  lockAspect: boolean
): ImageDimensions {
  let w = targetW && targetW > 0 ? Math.round(targetW) : 0;
  let h = targetH && targetH > 0 ? Math.round(targetH) : 0;

  if (w === 0 && h === 0) {
    return { width: srcW, height: srcH };
  }
  if (lockAspect) {
    if (w > 0 && h === 0) {
      h = Math.max(1, Math.round((w * srcH) / srcW));
    } else if (h > 0 && w === 0) {
      w = Math.max(1, Math.round((h * srcW) / srcH));
    } else if (w > 0 && h > 0) {
      // Width drives height when both are supplied and lockAspect is true
      h = Math.max(1, Math.round((w * srcH) / srcW));
    }
  } else {
    if (w === 0) w = srcW;
    if (h === 0) h = srcH;
  }

  return { width: w, height: h };
}

export type CropRatioKey = '1:1' | '16:9' | '4:3' | '9:16' | '3:2' | '4:5';
export type CropAnchor = 'center' | 'top' | 'bottom' | 'left' | 'right';

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export function parseRatioPair(ratioKey: CropRatioKey): [number, number] {
  switch (ratioKey) {
    case '16:9':
      return [16, 9];
    case '4:3':
      return [4, 3];
    case '9:16':
      return [9, 16];
    case '3:2':
      return [3, 2];
    case '4:5':
      return [4, 5];
    case '1:1':
    default:
      return [1, 1];
  }
}

export function computeCropRect(
  srcW: number,
  srcH: number,
  ratioKey: CropRatioKey,
  anchor: CropAnchor = 'center'
): CropRect {
  const [rw, rh] = parseRatioPair(ratioKey);
  const targetAspect = rw / rh;
  const srcAspect = srcW / srcH;

  let sw: number;
  let sh: number;
  if (srcAspect > targetAspect) {
    sh = srcH;
    sw = Math.max(1, Math.round(srcH * targetAspect));
  } else {
    sw = srcW;
    sh = Math.max(1, Math.round(srcW / targetAspect));
  }

  sw = Math.min(srcW, sw);
  sh = Math.min(srcH, sh);

  let sx = Math.floor((srcW - sw) / 2);
  let sy = Math.floor((srcH - sh) / 2);

  if (anchor === 'left') sx = 0;
  else if (anchor === 'right') sx = srcW - sw;
  else if (anchor === 'top') sy = 0;
  else if (anchor === 'bottom') sy = srcH - sh;

  return { sx, sy, sw, sh };
}

export interface PaletteSwatch {
  hex: string;
  r: number;
  g: number;
  b: number;
  hsl: string;
  percentage: number;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHslString(r: number, g: number, b: number): string {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

export function extractDominantColors(rgba: Uint8ClampedArray, count: number): PaletteSwatch[] {
  const buckets = new Map<number, { count: number; rSum: number; gSum: number; bSum: number }>();
  let totalPixels = 0;

  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 16) continue;
    totalPixels++;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    // 5-bit per channel quantization (32 levels)
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const existing = buckets.get(key);
    if (existing) {
      existing.count++;
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
    } else {
      buckets.set(key, { count: 1, rSum: r, gSum: g, bSum: b });
    }
  }

  if (totalPixels === 0) return [];

  const sorted = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
  const picked: Array<{ r: number; g: number; b: number; count: number }> = [];

  for (const bucket of sorted) {
    const r = Math.round(bucket.rSum / bucket.count);
    const g = Math.round(bucket.gSum / bucket.count);
    const b = Math.round(bucket.bSum / bucket.count);
    const tooClose = picked.some(p => {
      const dr = p.r - r;
      const dg = p.g - g;
      const db = p.b - b;
      return dr * dr + dg * dg + db * db < 30 * 30;
    });
    if (!tooClose) {
      picked.push({ r, g, b, count: bucket.count });
      if (picked.length >= count) break;
    }
  }

  // If image has fewer distinct clusters than requested, fill from remaining top buckets
  if (picked.length < count) {
    for (const bucket of sorted) {
      if (picked.length >= count) break;
      const r = Math.round(bucket.rSum / bucket.count);
      const g = Math.round(bucket.gSum / bucket.count);
      const b = Math.round(bucket.bSum / bucket.count);
      const exact = picked.some(p => p.r === r && p.g === g && p.b === b);
      if (!exact) picked.push({ r, g, b, count: bucket.count });
    }
  }

  return picked.map(p => ({
    hex: rgbToHex(p.r, p.g, p.b),
    r: p.r,
    g: p.g,
    b: p.b,
    hsl: rgbToHslString(p.r, p.g, p.b),
    percentage: Math.round((p.count / totalPixels) * 1000) / 10
  }));
}

export function sanitizeSvgMarkup(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || !/<svg[\s>]/i.test(trimmed)) {
    throw new Error('Input does not contain a valid <svg> element.');
  }
  let clean = trimmed
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<script[^>]*\/\s*>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<foreignObject[^>]*\/\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*(?:"(?:javascript:|vbscript:|data:text\/html|https?:|\/\/)[^"]*"|'(?:javascript:|vbscript:|data:text\/html|https?:|\/\/)[^']*')/gi, '')
    .replace(/url\(\s*(?:"|')?\s*(?:https?:|\/\/|javascript:|vbscript:)[^)]*\)/gi, 'none');

  if (!/<svg[\s>]/i.test(clean)) {
    throw new Error('SVG markup became empty after sanitization.');
  }
  return clean;
}

export function parseSvgDimensions(svgMarkup: string): ImageDimensions {
  const svgTagMatch = svgMarkup.match(/<svg\b([^>]*)>/i);
  const attrs = svgTagMatch ? svgTagMatch[1] : '';

  const readNumericAttr = (attrName: string): number | null => {
    const m = attrs.match(new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
    if (!m) return null;
    const rawVal = (m[1] ?? m[2] ?? '').trim();
    if (!rawVal || rawVal.endsWith('%')) return null;
    const num = parseFloat(rawVal);
    return Number.isFinite(num) && num > 0 ? num : null;
  };

  let width = readNumericAttr('width');
  let height = readNumericAttr('height');

  if (!width || !height) {
    const vbMatch = attrs.match(/\bviewBox\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (vbMatch) {
      const parts = (vbMatch[1] ?? vbMatch[2] ?? '')
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3]) && parts[2] > 0 && parts[3] > 0) {
        width = width ?? parts[2];
        height = height ?? parts[3];
      }
    }
  }

  return {
    width: Math.max(1, Math.round(width ?? 300)),
    height: Math.max(1, Math.round(height ?? 150))
  };
}

export function formatCompressionSummary(origBytes: number, outBytes: number, format: OutputImageFormat): string {
  const diff = origBytes - outBytes;
  const pct = origBytes > 0 ? ((diff / origBytes) * 100).toFixed(1) : '0.0';
  const direction = diff >= 0 ? `${pct}% smaller` : `${Math.abs(Number(pct)).toFixed(1)}% larger`;
  return `${formatBytes(origBytes)} → ${formatBytes(outBytes)} (${direction}, ${format.toUpperCase()})`;
}
