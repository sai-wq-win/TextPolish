import { throwIfAborted } from '../utils/pdf-utils';
import { zipSync } from 'fflate';
import { encodeRgbaToPng, inferImageMime } from './png-encode';
import type { Tool } from './types';

export { encodeRgbaToPng };

const DEFAULT_SIZES = [16, 32, 48, 180];

function rgbaToBgraFlipped(data: Uint8Array, width: number, height: number): Uint8Array {
  const stride = width * 4;
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * stride; // bottom-up
    const dstRow = y * stride;
    for (let x = 0; x < width; x++) {
      const s = srcRow + x * 4;
      const d = dstRow + x * 4;
      out[d] = data[s + 2]; // B
      out[d + 1] = data[s + 1]; // G
      out[d + 2] = data[s]; // R
      out[d + 3] = data[s + 3]; // A
    }
  }
  return out;
}

function encodeBmp32(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const stride = width * 4;
  const imageSize = stride * height;
  const headerSize = 14 + 40; // file header + DIB header
  const fileSize = headerSize + imageSize;
  const buf = new Uint8Array(fileSize);
  const dv = new DataView(buf.buffer);
  // BMP file header
  buf[0] = 0x42; buf[1] = 0x4D; // 'BM'
  dv.setUint32(2, fileSize, true);
  dv.setUint32(6, 0, true); // reserved
  dv.setUint32(10, headerSize, true); // pixel offset
  // DIB header (BITMAPINFOHEADER)
  dv.setUint32(14, 40, true); // header size
  dv.setInt32(18, width, true);
  dv.setInt32(22, height, true);
  dv.setUint16(26, 1, true); // planes
  dv.setUint16(28, 32, true); // bit count
  dv.setUint32(30, 0, true); // compression (BI_RGB)
  dv.setUint32(34, imageSize, true);
  dv.setUint32(38, 0, true);
  dv.setUint32(42, 0, true);
  dv.setUint32(46, 0, true);
  dv.setUint32(50, 0, true);
  const pixels = rgbaToBgraFlipped(rgba, width, height);
  buf.set(pixels, headerSize);
  return buf;
}

function encodeIco(images: Array<{ width: number; height: number; bmp: Uint8Array }>): Uint8Array {
  const count = images.length;
  const dirSize = 6 + count * 16;
  let offset = dirSize;
  const imageData: Uint8Array[] = [];
  for (const img of images) {
    imageData.push(img.bmp);
    offset += img.bmp.length;
  }
  const buf = new Uint8Array(offset);
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, 0, true); // reserved
  dv.setUint16(2, 1, true); // type = icon
  dv.setUint16(4, count, true);
  let off = dirSize;
  for (let i = 0; i < count; i++) {
    const img = images[i];
    const base = 6 + i * 16;
    const w = img.width >= 256 ? 0 : img.width;
    const h = img.height >= 256 ? 0 : img.height;
    buf[base + 0] = w;
    buf[base + 1] = h;
    buf[base + 2] = 0; // color count
    buf[base + 3] = 0; // reserved
    dv.setUint16(base + 4, 1, true); // planes
    dv.setUint16(base + 6, 32, true); // bit count
    dv.setUint32(base + 8, img.bmp.length, true); // bytes in res
    dv.setUint32(base + 12, off, true); // image offset
    off += img.bmp.length;
  }
  // Place images at their offsets.
  let placed = dirSize;
  for (const bmp of imageData) {
    buf.set(bmp, placed);
    placed += bmp.length;
  }
  return buf;
}

export function svgFavicon(size: number, fill = '#000000'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${fill}"/></svg>`;
}

export function htmlSnippet(sizes: number[], formats: Set<string>): string[] {
  const lines: string[] = [];
  if (formats.has('ico')) lines.push(`<link rel="icon" href="/favicon.ico" sizes="any">`);
  if (formats.has('png')) {
    for (const s of sizes) lines.push(`<link rel="icon" href="/favicon-${s}x${s}.png" sizes="${s}x${s}" type="image/png">`);
  }
  if (formats.has('svg')) lines.push(`<link rel="icon" href="/favicon.svg" type="image/svg+xml">`);
  lines.push(`<link rel="apple-touch-icon" href="/apple-touch-icon-${sizes[sizes.length - 1] || 180}x${sizes[sizes.length - 1] || 180}.png">`);
  return lines;
}

export const faviconGeneratorTool: Tool = {
  id: 'favicon-generator',
  name: 'Favicon Generator',
  accepts: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Generate multi-size favicons from an image with HTML head snippet and ZIP export.',
  icon: '<path d="M4 4h5v5H4zM4 9.5h5v5H4zM9 4h5v5H9zM9 9.5h5v5H9z"/><path d="M2 2h16v16H2z"/>',

  optionFields: [
    {
      type: 'text',
      key: 'sizes',
      label: 'Sizes',
      defaultValue: '16,32,48,180',
      placeholder: '16,32,48,180'
    },
    {
      type: 'select',
      key: 'formats',
      label: 'Formats',
      defaultValue: 'png',
      choices: [
        { value: 'png', label: 'PNG' },
        { value: 'ico', label: 'ICO' },
        { value: 'svg', label: 'SVG' }
      ]
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    const sizesInput = String(options.values.sizes ?? '16,32,48,180');
    const sizes = sizesInput.split(',').map(s => Number(s.trim())).filter(n => Number.isFinite(n) && n > 0);
    if (sizes.length === 0) sizes.push(...DEFAULT_SIZES);
    const formatValues = String(options.values.formats ?? 'png');
    const formats = new Set(formatValues.split(',').map(s => s.trim()).filter(Boolean));
    const needsRaster = formats.has('png') || formats.has('ico');

    if (needsRaster && files.length === 0) {
      throw new Error('Select an image file (PNG, JPG, WebP, GIF, BMP, or SVG) to generate PNG or ICO favicons.');
    }

    const entries: Record<string, Uint8Array> = {};
    const pngImages: Array<{ width: number; height: number; bmp: Uint8Array }> = [];

    if (files.length > 0) {
      const file = files[0];
      const arrayBuffer = await file.arrayBuffer();
      throwIfAborted(options.signal);
      const mime = inferImageMime(file);
      const img = await decodeImage(arrayBuffer, mime);
      throwIfAborted(options.signal);
      if (!img) {
        if (needsRaster) {
          throw new Error(`Unable to decode image "${file.name}". Please choose a valid image file.`);
        }
      } else {
        for (const size of sizes) {
          const { rgba, png } = await renderPng(img, size);
          throwIfAborted(options.signal);
          if (formats.has('png')) entries[`favicon-${size}x${size}.png`] = png;
          if (formats.has('ico')) pngImages.push({ width: size, height: size, bmp: encodeBmp32(size, size, rgba) });
        }
      }
    }

    if (formats.has('svg')) {
      for (const size of sizes) {
        entries[`favicon-${size}x${size}.svg`] = new TextEncoder().encode(svgFavicon(size));
      }
    }

    if (formats.has('ico') && pngImages.length > 0) {
      entries['favicon.ico'] = encodeIco(pngImages);
    }

    // Always emit an HTML head snippet even without an input image (reference only).
    const snippet = htmlSnippet(sizes, formats).join('\n');
    entries['favicon.html'] = new TextEncoder().encode(
      '<!-- Favicons -->\n' + snippet + '\n<!-- Place generated files in your site root and update href paths. -->\n'
    );

    const zip = zipSync(entries, { level: 6 });
    throwIfAborted(options.signal);

    return {
      summary: `Generated favicons (${sizes.join(', ')}px; formats: ${Array.from(formats).join(', ')})`,
      previewText: snippet,
      copyableItems: [snippet],
      outputs: [
        {
          name: 'favicons.zip',
          blob: new Blob([zip], { type: 'application/zip' })
        }
      ]
    };
  }
};

async function decodeImage(arrayBuffer: ArrayBuffer, mimeType = 'image/png'): Promise<{ width: number; height: number; data: Uint8ClampedArray } | null> {
  if (typeof HTMLImageElement === 'undefined' || typeof HTMLCanvasElement === 'undefined') return null;
  return new Promise(resolve => {
    const url = URL.createObjectURL(new Blob([arrayBuffer], { type: mimeType }));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) { URL.revokeObjectURL(url); resolve(null); return; }
      ctx.drawImage(img, 0, 0);
      try {
        const id = ctx.getImageData(0, 0, canvas.width, canvas.height);
        resolve({ width: canvas.width, height: canvas.height, data: id.data });
      } catch { resolve(null); }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

async function renderPng(
  image: { width: number; height: number; data: Uint8ClampedArray },
  size: number
): Promise<{ rgba: Uint8Array; png: Uint8Array }> {
  if (typeof HTMLCanvasElement === 'undefined') {
    const empty = new Uint8Array(size * size * 4);
    return { rgba: empty, png: encodeRgbaToPng(size, size, empty) };
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const empty = new Uint8Array(size * size * 4);
    return { rgba: empty, png: encodeRgbaToPng(size, size, empty) };
  }
  const tmp = document.createElement('canvas');
  tmp.width = image.width;
  tmp.height = image.height;
  const tctx = tmp.getContext('2d');
  if (!tctx) {
    const empty = new Uint8Array(size * size * 4);
    return { rgba: empty, png: encodeRgbaToPng(size, size, empty) };
  }
  const tImageData = tctx.createImageData(image.width, image.height);
  tImageData.data.set(image.data);
  tctx.putImageData(tImageData, 0, 0);
  ctx.drawImage(tmp, 0, 0, image.width, image.height, 0, 0, size, size);
  const rgba = new Uint8Array(ctx.getImageData(0, 0, size, size).data);
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    if (blob) {
      return { rgba, png: new Uint8Array(await blob.arrayBuffer()) };
    }
  }
  return { rgba, png: encodeRgbaToPng(size, size, rgba) };
}

export { encodeIco, encodeBmp32 };
