import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import { inferImageMime, rgbaToPngBlob } from './png-encode';
import type { Tool } from './types';

export type ColorBlindnessType = 'protanopia' | 'deuteranopia' | 'tritanopia';

/**
 * Simulation matrices (Brettel et al. / Vienot et al.).
 * These transform RGB values to approximate how they appear with each type
 * of color vision deficiency.
 */
const SIMULATION_MATRICES: Record<ColorBlindnessType, number[][]> = {
  protanopia: [
    [0.567, 0.433, 0.000],
    [0.558, 0.442, 0.000],
    [0.000, 0.242, 0.758]
  ],
  deuteranopia: [
    [0.625, 0.375, 0.000],
    [0.700, 0.300, 0.000],
    [0.000, 0.300, 0.700]
  ],
  tritanopia: [
    [0.950, 0.050, 0.000],
    [0.000, 0.433, 0.567],
    [0.000, 0.475, 0.525]
  ]
};

const TYPE_LABELS: Record<ColorBlindnessType, string> = {
  protanopia: 'Protanopia (red-blind)',
  deuteranopia: 'Deuteranopia (green-blind)',
  tritanopia: 'Tritanopia (blue-blind)'
};

export function simulateColorBlindness(
  imageData: { data: Uint8ClampedArray; width: number; height: number },
  type: ColorBlindnessType
): { data: Uint8ClampedArray; width: number; height: number } {
  const matrix = SIMULATION_MATRICES[type];
  const data = imageData.data;
  const result = new Uint8ClampedArray(data.length);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const nr = Math.round(matrix[0][0] * r + matrix[0][1] * g + matrix[0][2] * b);
    const ng = Math.round(matrix[1][0] * r + matrix[1][1] * g + matrix[1][2] * b);
    const nb = Math.round(matrix[2][0] * r + matrix[2][1] * g + matrix[2][2] * b);

    result[i] = nr;
    result[i + 1] = ng;
    result[i + 2] = nb;
    result[i + 3] = data[i + 3]; // preserve alpha
  }

  return { data: result, width: imageData.width, height: imageData.height };
}

export function decodeImage(arrayBuffer: ArrayBuffer, mimeType = 'image/png'): Promise<{ width: number; height: number; data: Uint8ClampedArray } | null> {
  if (typeof HTMLImageElement === 'undefined' || typeof HTMLCanvasElement === 'undefined') {
    return Promise.resolve(null);
  }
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

export const colorBlindnessSimulatorTool: Tool = {
  id: 'color-blindness-simulator',
  name: 'Color Blindness Simulator',
  accepts: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'],
  needs: 0,
  maxFiles: 1,
  desc: 'Simulate protanopia, deuteranopia, and tritanopia on an uploaded image with before/after preview.',
  icon: '<path d="M12 3v18"/><path d="M6 8h4"/><path d="M14 8h4"/><path d="M17 6v4"/><path d="M5 16h4"/>',

  optionFields: [
    {
      type: 'select',
      key: 'type',
      label: 'Color blindness type',
      defaultValue: 'protanopia',
      choices: [
        { value: 'protanopia', label: 'Protanopia (red-blind)' },
        { value: 'deuteranopia', label: 'Deuteranopia (green-blind)' },
        { value: 'tritanopia', label: 'Tritanopia (blue-blind)' }
      ]
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    if (files.length === 0) {
      return {
        summary: t('tool.color-blindness-simulator.name'),
        previewText: t('empty.colorBlindness'),
        copyableItems: [],
        outputs: []
      };
    }

    const file = files[0];
    const arrayBuffer = await file.arrayBuffer();
    throwIfAborted(options.signal);

    const type = (String(options.values.type ?? 'protanopia') as ColorBlindnessType) || 'protanopia';

    const image = await decodeImage(arrayBuffer, inferImageMime(file));
    throwIfAborted(options.signal);

    if (!image) {
      return {
        summary: 'Image could not be decoded',
        previewText: 'Canvas image decoding is unavailable in this environment.',
        copyableItems: [],
        outputs: []
      };
    }

    const simulated = simulateColorBlindness(
      new ImageData(new Uint8ClampedArray(image.data as Uint8ClampedArray), image.width, image.height),
      type
    );
    throwIfAborted(options.signal);

    const pngBlob = await rgbaToPngBlob(simulated.width, simulated.height, simulated.data);
    throwIfAborted(options.signal);

    return {
      summary: `Simulated ${TYPE_LABELS[type]} on image (${image.width}×${image.height}).`,
      previewText: `Simulated ${TYPE_LABELS[type]} on "${file.name}" (${image.width}×${image.height}). The image below shows how it appears with this type of color vision deficiency.`,
      copyableItems: [TYPE_LABELS[type]],
      outputs: [
        {
          name: `${file.name.replace(/\.[^/.]+$/, '')}-${type}.png`,
          blob: pngBlob
        }
      ]
    };
  }
};
