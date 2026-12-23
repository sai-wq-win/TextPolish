import {
  assertSafeImageDimensions,
  baseNameWithoutExt,
  buildImagePreviewHtml,
  encodeCanvasToBlob,
  MAX_SVG_BYTES,
  parseSvgDimensions,
  sanitizeSvgMarkup
} from '../utils/image-processing';
import { throwIfAborted, UserInputError } from '../utils/pdf-utils';
import type { Tool } from './types';

export const svgRasterTool: Tool = {
  id: 'svg-raster',
  name: 'SVG to PNG',
  accepts: ['.svg'],
  needs: 1,
  maxFiles: 1,
  desc: 'Export crisp 1x–4x PNGs from raw SVG markup.',
  icon: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  optionFields: [
    {
      type: 'select',
      key: 'scale',
      label: 'Scale factor',
      defaultValue: '2',
      choices: [
        { value: '1', label: '1× (original)' },
        { value: '2', label: '2× (Retina)' },
        { value: '3', label: '3×' },
        { value: '4', label: '4× (Ultra crisp)' }
      ]
    },
    {
      type: 'select',
      key: 'background',
      label: 'Background',
      defaultValue: 'transparent',
      choices: [
        { value: 'transparent', label: 'Transparent' },
        { value: 'white', label: 'White (#ffffff)' },
        { value: 'black', label: 'Black (#000000)' }
      ]
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    const file = files[0];
    if (!file) throw new UserInputError('Select an SVG file to rasterize.');
    if (file.size === 0) throw new UserInputError(`"${file.name}" is empty (0 bytes).`);
    if (file.size > MAX_SVG_BYTES) {
      throw new UserInputError(`"${file.name}" exceeds the 10 MB SVG size limit.`);
    }

    const scale = Math.max(1, Math.min(4, Number(options.values.scale ?? 2) || 2));
    const background = String(options.values.background ?? 'transparent');

    const rawText = await file.text();
    throwIfAborted(options.signal);
    const sanitizedSvg = sanitizeSvgMarkup(rawText);
    const baseDims = parseSvgDimensions(sanitizedSvg);
    const outW = Math.round(baseDims.width * scale);
    const outH = Math.round(baseDims.height * scale);
    assertSafeImageDimensions(outW, outH, file.name);

    if (typeof document === 'undefined') {
      throw new Error('SVG rasterization requires a browser environment with Canvas support.');
    }

    const svgBlob = new Blob([sanitizedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`Failed to render "${file.name}" as SVG.`));
        el.src = url;
      });
      throwIfAborted(options.signal);

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context is unavailable.');

      if (background === 'white') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
      } else if (background === 'black') {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, outW, outH);
      }
      ctx.drawImage(img, 0, 0, outW, outH);

      const pngBlob = await encodeCanvasToBlob(canvas, 'png', 100, options.signal);
      const outName = `${baseNameWithoutExt(file.name)}-${scale}x.png`;
      const summary = `Rasterized ${file.name} to ${outW}×${outH} px PNG (${scale}×)`;

      return {
        summary,
        previewText: summary,
        previewHtml: buildImagePreviewHtml(pngBlob, outName, summary),
        outputs: [{ name: outName, blob: pngBlob }]
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
};
