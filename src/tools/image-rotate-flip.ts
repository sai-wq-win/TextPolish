import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import { inferImageMime } from './png-encode';
import type { Tool } from './types';

type Rotation = 'none' | '90' | '180' | '270';
type Flip = 'none' | 'horizontal' | 'vertical';

const MAX_IMAGE_DIMENSION = 4096; // 4 GB RAM safe cap for canvas pixel buffers

/**
 * Rotate and flip image pixel data in a new buffer.
 * - Rotations are clockwise: 90, 180, 270.
 * - Flip is applied after rotation.
 * Returns new dimensions and pixel data.
 */
export function rotateFlipPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  rotation: Rotation,
  flip: Flip
): { width: number; height: number; data: Uint8ClampedArray } {
  let outW = width;
  let outH = height;

  // Determine output dimensions after rotation
  if (rotation === '90' || rotation === '270') {
    outW = height;
    outH = width;
  }

  const out = new Uint8ClampedArray(outW * outH * 4);

  for (let iy = 0; iy < height; iy++) {
    throwIfAborted(undefined); // honor abort on each row
    for (let ix = 0; ix < width; ix++) {
      // Forward rotation: map input pixel to output coordinates
      let ox: number;
      let oy: number;

      if (rotation === 'none') {
        ox = ix;
        oy = iy;
      } else if (rotation === '90') {
        // 90° CW: (x,y) -> (H-1-y, x)
        ox = height - 1 - iy;
        oy = ix;
      } else if (rotation === '180') {
        // (x,y) -> (W-1-x, H-1-y)
        ox = width - 1 - ix;
        oy = height - 1 - iy;
      } else {
        // rotation === '270'
        // 270° CW (= 90° CCW): (x,y) -> (y, W-1-x)
        ox = iy;
        oy = width - 1 - ix;
      }

      // Apply flip in output space
      if (flip === 'horizontal') ox = outW - 1 - ox;
      if (flip === 'vertical') oy = outH - 1 - oy;

      const inIdx = (iy * width + ix) * 4;
      const outIdx = (oy * outW + ox) * 4;
      out[outIdx] = data[inIdx];     // R
      out[outIdx + 1] = data[inIdx + 1]; // G
      out[outIdx + 2] = data[inIdx + 2]; // B
      out[outIdx + 3] = data[inIdx + 3]; // A
    }
  }

  return { width: outW, height: outH, data: out };
}

async function decodeImageToPixels(arrayBuffer: ArrayBuffer, mimeType = 'image/png', signal?: AbortSignal): Promise<{ width: number; height: number; data: Uint8ClampedArray } | null> {
  if (typeof HTMLImageElement === 'undefined' || typeof HTMLCanvasElement === 'undefined') {
    return null;
  }
  throwIfAborted(signal);

  return new Promise(resolve => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([arrayBuffer], { type: mimeType }));
    img.src = url;
    img.onload = () => {
      try {
        throwIfAborted(signal);
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) { URL.revokeObjectURL(url); resolve(null); return; }
        ctx.drawImage(img, 0, 0);
        const id = ctx.getImageData(0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve({ width: canvas.width, height: canvas.height, data: id.data });
      } catch {
        URL.revokeObjectURL(url);
        resolve(null);
      }
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
  });
}

function pixelsToPngBlob(data: Uint8ClampedArray, width: number, height: number): Blob | null {
  if (typeof HTMLCanvasElement === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const id = ctx.createImageData(width, height);
  id.data.set(data);
  ctx.putImageData(id, 0, 0);
  try {
    const dataUrl = canvas.toDataURL('image/png');
    // Convert data URL to Blob
    const byteString = atob(dataUrl.split(',')[1]);
    const mimeString = dataUrl.split(',')[0].split(':')[1].split(';')[0];
    const ab = new ArrayBuffer(byteString.length);
    const ia = new Uint8Array(ab);
    for (let i = 0; i < byteString.length; i++) {
      ia[i] = byteString.charCodeAt(i);
    }
    return new Blob([ab], { type: mimeString });
  } catch {
    return null;
  }
}

export const imageRotateFlipTool: Tool = {
  id: 'image-rotate-flip',
  name: 'Image Rotate & Flip',
  accepts: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'],
  needs: 0,
  maxFiles: 1,
  allowEmptyFiles: false,
  allowClear: true,
  desc: 'Rotate images by 90/180/270 degrees and flip horizontally/vertically using Canvas; export as PNG.',
  icon: '<path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/><path d="M12 4v16M4 12h16"/>',

  optionFields: [
    {
      type: 'select',
      key: 'rotation',
      label: 'Rotation',
      defaultValue: 'none',
      choices: [
        { value: 'none', label: 'None' },
        { value: '90', label: '90° clockwise' },
        { value: '180', label: '180°' },
        { value: '270', label: '270° clockwise' }
      ]
    },
    {
      type: 'select',
      key: 'flip',
      label: 'Flip',
      defaultValue: 'none',
      choices: [
        { value: 'none', label: 'None' },
        { value: 'horizontal', label: 'Horizontal' },
        { value: 'vertical', label: 'Vertical' }
      ]
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    if (files.length === 0) {
      return {
        summary: t('tool.image-rotate-flip.name'),
        previewText: t('empty.imageRotateFlip'),
        copyableItems: [],
        outputs: []
      };
    }
    const file = files[0];
    const arrayBuffer = await file.arrayBuffer();
    throwIfAborted(options.signal);

    const rotation = (String(options.values.rotation ?? 'none') as Rotation) || 'none';
    const flip = (String(options.values.flip ?? 'none') as Flip) || 'none';

    const image = await decodeImageToPixels(arrayBuffer, inferImageMime(file), options.signal);
    throwIfAborted(options.signal);

    if (!image) {
      return {
        summary: 'Image could not be decoded',
        previewText: 'Canvas image decoding is unavailable in this environment.',
        copyableItems: [],
        outputs: []
      };
    }

    // Size guardrail: prevent OOM on 4 GB RAM devices
    if (image.width > MAX_IMAGE_DIMENSION || image.height > MAX_IMAGE_DIMENSION) {
      return {
        summary: 'Image too large',
        previewText: `Image dimensions (${image.width}×${image.height}) exceed the ${MAX_IMAGE_DIMENSION}×${MAX_IMAGE_DIMENSION} limit.`,
        copyableItems: [],
        outputs: []
      };
    }

    const result = rotateFlipPixels(image.data, image.width, image.height, rotation, flip);
    throwIfAborted(options.signal);

    const blob = pixelsToPngBlob(result.data, result.width, result.height);
    if (!blob) {
      return {
        summary: 'Image encoding failed',
        previewText: 'Could not encode the transformed image as PNG.',
        copyableItems: [],
        outputs: []
      };
    }

    const suffix = rotation === 'none' && flip === 'none' ? 'unchanged' : `${rotation}-${flip}`;
    const outName = `${file.name.replace(/\.[^/.]+$/, '')}-${suffix}.png`;

    return {
      summary: `Rotated ${rotation}°, flipped ${flip} (${result.width}×${result.height})`,
      previewText: `Rotated ${rotation}, flipped ${flip}: ${image.width}×${image.height} → ${result.width}×${result.height}`,
      copyableItems: [],
      outputs: [
        {
          name: outName,
          blob
        }
      ]
    };
  }
};
