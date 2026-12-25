import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import { inferImageMime, rgbaToPngBlob } from './png-encode';
import type { Tool } from './types';

type Interpolation = 'lanczos' | 'bicubic' | 'bilinear';

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function sinc(x: number): number {
  if (Math.abs(x) < 1e-12) return 1;
  return Math.sin(Math.PI * x) / (Math.PI * x);
}

function lanczos(x: number, a: number): number {
  if (Math.abs(x) >= a) return 0;
  return sinc(x) * sinc(x / a);
}

function cubicWeight(x: number): number {
  const ax = Math.abs(x);
  if (ax < 1) return 1.5 * ax * ax * ax - 2.5 * ax * ax + 1;
  if (ax < 2) return -0.5 * ax * ax * ax + 2.5 * ax * ax - 4 * ax + 2;
  return 0;
}

function getPixel(data: Uint8ClampedArray, width: number, height: number, x: number, y: number, channel: number): number {
  x = clamp(Math.round(x), 0, width - 1);
  y = clamp(Math.round(y), 0, height - 1);
  const idx = (y * width + x) * 4 + channel;
  return data[idx];
}

function interpolateChannel(data: Uint8ClampedArray, width: number, height: number, sx: number, sy: number, channel: number, method: Interpolation): number {
  if (method === 'bilinear') {
    const x0 = Math.floor(sx);
    const y0 = Math.floor(sy);
    const dx = sx - x0;
    const dy = sy - y0;
    const w00 = (1 - dx) * (1 - dy);
    const w10 = dx * (1 - dy);
    const w01 = (1 - dx) * dy;
    const w11 = dx * dy;
    const samples: Array<[number, number, number, number]> = [
      [x0, y0, w00, channel], [x0 + 1, y0, w10, channel], [x0, y0 + 1, w01, channel], [x0 + 1, y0 + 1, w11, channel]
    ];
    let acc = 0;
    let wsum = 0;
    for (const [px, py, w, ch] of samples) {
      const v = getPixel(data, width, height, px, py, ch);
      acc += v * w;
      wsum += w;
    }
    return wsum > 0 ? acc / wsum : 0;
  }

  const radius = method === 'lanczos' ? 3 : 2;
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  let acc = 0;
  let wsum = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    const py = y0 + dy;
    const wy = method === 'lanczos' ? lanczos(sy - py, radius) : cubicWeight(sy - py);
    for (let dx = -radius; dx <= radius; dx++) {
      const px = x0 + dx;
      const wx = method === 'lanczos' ? lanczos(sx - px, radius) : cubicWeight(sx - px);
      const w = wx * wy;
      const v = getPixel(data, width, height, px, py, channel);
      acc += v * w;
      wsum += w;
    }
  }
  return wsum !== 0 ? acc / wsum : getPixel(data, width, height, Math.round(sx), Math.round(sy), channel);
}

function upscale(data: Uint8ClampedArray, width: number, height: number, scale: number, method: Interpolation): Uint8ClampedArray {
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));
  const out = new Uint8ClampedArray(outW * outH * 4);
  const invScale = 1 / scale;
  for (let oy = 0; oy < outH; oy++) {
    const sy = (oy + 0.5) * invScale - 0.5;
    for (let ox = 0; ox < outW; ox++) {
      const sx = (ox + 0.5) * invScale - 0.5;
      const base = (oy * outW + ox) * 4;
      for (let c = 0; c < 4; c++) {
        out[base + c] = clamp(Math.round(interpolateChannel(data, width, height, sx, sy, c, method)), 0, 255);
      }
    }
  }
  return out;
}

export function upscaleImage(data: Uint8ClampedArray, width: number, height: number, scale: number, method: Interpolation): {
  width: number;
  height: number;
  data: Uint8ClampedArray;
} {
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)), data: upscale(data, width, height, scale, method) };
}

export const imageUpscalerTool: Tool = {
  id: 'image-upscaler',
  name: 'Image Upscaler',
  accepts: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'],
  needs: 0,
  maxFiles: 1,
  desc: 'Upscale images using classical Lanczos/Bicubic interpolation (not AI).',
  icon: '<path d="M3 3h18v18H3V3zm2 16h14V5H5v14zm2-12h10V7H7v4zm8 8h-4V7h4v4z"/>',

  optionFields: [
    {
      type: 'select',
      key: 'scale',
      label: 'Scale factor',
      defaultValue: '2',
      choices: [
        { value: '2', label: '2×' },
        { value: '3', label: '3×' },
        { value: '4', label: '4×' }
      ]
    },
    {
      type: 'select',
      key: 'method',
      label: 'Method',
      defaultValue: 'bicubic',
      choices: [
        { value: 'lanczos', label: 'Lanczos' },
        { value: 'bicubic', label: 'Bicubic' },
        { value: 'bilinear', label: 'Bilinear' }
      ]
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    if (files.length === 0) {
      return {
        summary: t('tool.image-upscaler.name'),
        previewText: t('empty.imageUpscaler'),
        copyableItems: [],
        outputs: []
      };
    }
    const file = files[0];
    const arrayBuffer = await file.arrayBuffer();
    throwIfAborted(options.signal);

    const scale = Number(String(options.values.scale ?? '2'));
    const method = (String(options.values.method ?? 'bicubic') as Interpolation) || 'bicubic';

    let image: { width: number; height: number; data: Uint8ClampedArray } | null = null;
    if (typeof HTMLImageElement !== 'undefined' && typeof HTMLCanvasElement !== 'undefined') {
      image = await decodeImage(arrayBuffer, inferImageMime(file));
    }
    throwIfAborted(options.signal);

    if (!image) {
      return {
        summary: 'Image could not be decoded',
        previewText: 'Canvas image decoding is unavailable in this environment.',
        copyableItems: [],
        outputs: []
      };
    }

    const scaled = upscaleImage(image.data, image.width, image.height, scale, method);
    throwIfAborted(options.signal);

    const pngBlob = await rgbaToPngBlob(scaled.width, scaled.height, scaled.data);
    throwIfAborted(options.signal);

    const preview = `Upscaled ${image.width}×${image.height} → ${scaled.width}×${scaled.height} using ${method} interpolation at ${scale}×. This is classical interpolation, not AI.`;
    return {
      summary: `Upscaled ${scale}× using ${method} interpolation (${scaled.width}×${scaled.height}).`,
      previewText: preview,
      copyableItems: [preview],
      outputs: [
        {
          name: `${file.name.replace(/\.[^/.]+$/, '')}-${scale}x-${method}.png`,
          blob: pngBlob
        }
      ]
    };
  }
};

async function decodeImage(arrayBuffer: ArrayBuffer, mimeType = 'image/png'): Promise<{ width: number; height: number; data: Uint8ClampedArray } | null> {
  return new Promise(resolve => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([arrayBuffer], { type: mimeType }));
    img.src = url;
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) { resolve(null); return; }
        ctx.drawImage(img, 0, 0);
        const id = ctx.getImageData(0, 0, canvas.width, canvas.height);
        resolve({ width: canvas.width, height: canvas.height, data: id.data });
      } catch { resolve(null); }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
  });
}
