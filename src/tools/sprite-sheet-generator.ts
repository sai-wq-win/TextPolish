import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import { zipSync } from 'fflate';
import { encodeRgbaToPng, inferImageMime } from './png-encode';
import type { Tool } from './types';

export interface SpriteImage {
  name: string;
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface SpriteCell {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export function computeSpriteLayout(
  images: SpriteImage[],
  options: { columns: number; spacing: number; padding: number }
): { cells: SpriteCell[]; sheetWidth: number; sheetHeight: number } {
  const { columns: cols, spacing, padding } = options;
  const colsN = Math.max(1, cols);
  const rows = Math.ceil(images.length / colsN);
  const maxW = Math.max(0, ...images.map(i => i.width));
  const maxH = Math.max(0, ...images.map(i => i.height));
  const cellW = maxW + 2 * padding;
  const cellH = maxH + 2 * padding;
  const sheetWidth = padding + colsN * cellW + Math.max(0, colsN - 1) * spacing;
  const sheetHeight = padding + rows * cellH + Math.max(0, rows - 1) * spacing;

  const cells: SpriteCell[] = [];
  for (let i = 0; i < images.length; i++) {
    const col = i % colsN;
    const row = Math.floor(i / colsN);
    const x = padding + col * (cellW + spacing);
    const y = padding + row * (cellH + spacing);
    cells.push({ name: images[i].name, x, y, width: images[i].width, height: images[i].height });
  }
  return { cells, sheetWidth, sheetHeight };
}

export function generateSpriteCss(cells: SpriteCell[], sheetWidth: number, sheetHeight: number, prefix = 'sprite'): string {
  const lines: string[] = [];
  lines.push(`.${prefix}-sheet { width: ${sheetWidth}px; height: ${sheetHeight}px; display: inline-block; }`);
  for (const cell of cells) {
    const className = `${prefix}-${cell.name.replace(/[^a-z0-9_-]/gi, '-')}`;
    lines.push(`.${className} { width: ${cell.width}px; height: ${cell.height}px; background-position: ${-cell.x}px ${-cell.y}px; }`);
  }
  return lines.join('\n');
}

export const spriteSheetGeneratorTool: Tool = {
  id: 'sprite-sheet-generator',
  name: 'Sprite Sheet Generator',
  accepts: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'],
  needs: 0,
  maxFiles: 0,
  desc: 'Combine images into a sprite sheet with configurable grid, spacing, and CSS output.',
  icon: '<path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10H7v3h10v-3zM9 7H7V5h2V7zM13 7h-2V5h2V7zM13 11h-2V9h2V11z"/>',

  optionFields: [
    {
      type: 'text',
      key: 'columns',
      label: 'Columns',
      defaultValue: '4',
      placeholder: 'e.g. 4'
    },
    {
      type: 'text',
      key: 'spacing',
      label: 'Spacing (px)',
      defaultValue: '4',
      placeholder: 'e.g. 4'
    },
    {
      type: 'text',
      key: 'padding',
      label: 'Padding (px)',
      defaultValue: '4',
      placeholder: 'e.g. 4'
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    if (files.length === 0) {
      return {
        summary: t('tool.sprite-sheet-generator.name'),
        previewText: t('empty.spriteSheet'),
        copyableItems: [],
        outputs: []
      };
    }
    const columns = Math.max(1, Number(String(options.values.columns ?? '4')) || 4);
    const spacing = Math.max(0, Number(String(options.values.spacing ?? '4')) || 4);
    const padding = Math.max(0, Number(String(options.values.padding ?? '4')) || 4);

    const images: SpriteImage[] = [];
    for (const file of files) {
      throwIfAborted(options.signal);
      const arrayBuffer = await file.arrayBuffer();
      throwIfAborted(options.signal);
      const decoded = await decodeImage(arrayBuffer, inferImageMime(file));
      if (decoded) images.push({ name: file.name, width: decoded.width, height: decoded.height, data: decoded.data });
    }
    throwIfAborted(options.signal);

    if (images.length === 0) {
      return {
        summary: 'No decodable images',
        previewText: 'No images could be decoded.',
        copyableItems: [],
        outputs: []
      };
    }

    const layout = computeSpriteLayout(images, { columns, spacing, padding });
    throwIfAborted(options.signal);

    const css = generateSpriteCss(layout.cells, layout.sheetWidth, layout.sheetHeight);
    const entries: Record<string, Uint8Array> = {
      'sprite.css': new TextEncoder().encode(css)
    };

    if (typeof HTMLCanvasElement !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = layout.sheetWidth;
      canvas.height = layout.sheetHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'transparent';
        ctx.fillRect(0, 0, layout.sheetWidth, layout.sheetHeight);
        for (let i = 0; i < images.length; i++) {
          throwIfAborted(options.signal);
          const cell = layout.cells[i];
          const img = images[i];
          const tmp = document.createElement('canvas');
          tmp.width = img.width;
          tmp.height = img.height;
          const tctx = tmp.getContext('2d');
          if (!tctx) continue;
          const tImageData = tctx.createImageData(img.width, img.height);
          tImageData.data.set(img.data);
          tctx.putImageData(tImageData, 0, 0);
          ctx.drawImage(tmp, cell.x, cell.y);
        }
        try {
          const id = ctx.getImageData(0, 0, layout.sheetWidth, layout.sheetHeight);
          entries['sprite.png'] = encodeRgbaToPng(layout.sheetWidth, layout.sheetHeight, id.data);
        } catch { /* png skipped if canvas read fails */ }
      }
    }

    const zip = zipSync(entries, { level: 6 });
    throwIfAborted(options.signal);

    return {
      summary: `Sprite sheet: ${images.length} image(s) → ${layout.cells.length} cells (${layout.sheetWidth}×${layout.sheetHeight}).`,
      previewText: css,
      copyableItems: [css],
      outputs: [
        {
          name: 'sprite-sheet.zip',
          blob: new Blob([zip], { type: 'application/zip' })
        }
      ]
    };
  }
};

async function decodeImage(arrayBuffer: ArrayBuffer, mimeType = 'image/png'): Promise<SpriteImage | null> {
  if (typeof HTMLImageElement === 'undefined' || typeof HTMLCanvasElement === 'undefined') return null;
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
        resolve({ name: '', width: canvas.width, height: canvas.height, data: id.data });
      } catch { resolve(null); }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
  });
}
