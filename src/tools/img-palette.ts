import { escapeHtml } from '../utils/format';
import {
  baseNameWithoutExt,
  decodeImageToCanvas,
  extractDominantColors,
  parseFiniteInRange,
  validateRasterImageFile
} from '../utils/image-processing';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

export const imgPaletteTool: Tool = {
  id: 'img-palette',
  name: 'Image Palette',
  accepts: ['.png', '.jpg', '.jpeg', '.webp'],
  needs: 1,
  maxFiles: 1,
  desc: 'Extract dominant color swatches from any photo.',
  icon: '<circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
  optionFields: [
    { type: 'number', key: 'colorCount', label: 'Number of swatches (3–12)', defaultValue: '6', min: 3 },
    {
      type: 'select',
      key: 'outputFormat',
      label: 'Export format',
      defaultValue: 'css',
      choices: [
        { value: 'css', label: 'CSS custom properties' },
        { value: 'json', label: 'JSON' },
        { value: 'txt', label: 'Plain text' }
      ]
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    const file = files[0];
    if (!file) throw new Error('Select an image file to extract colors.');

    const colorCount = Math.round(parseFiniteInRange(options.values.colorCount, 'colorCount', 'Swatch count', 3, 12, 6));
    const exportFormat = String(options.values.outputFormat ?? 'css');

    const { bytes, format } = await validateRasterImageFile(file, ['png', 'jpeg', 'webp'], options.signal);
    const decoded = await decodeImageToCanvas(bytes, format, file.name, options.signal);

    // Downsample to <=128px for fast, deterministic quantization
    const scale = Math.min(1, 128 / Math.max(decoded.width, decoded.height));
    const sampleW = Math.max(1, Math.round(decoded.width * scale));
    const sampleH = Math.max(1, Math.round(decoded.height * scale));
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = sampleW;
    sampleCanvas.height = sampleH;
    const sampleCtx = sampleCanvas.getContext('2d');
    if (!sampleCtx) throw new Error('Canvas 2D context is unavailable.');
    sampleCtx.drawImage(decoded.canvas, 0, 0, sampleW, sampleH);
    const rgba = sampleCtx.getImageData(0, 0, sampleW, sampleH).data;

    const swatches = extractDominantColors(rgba, colorCount);
    if (swatches.length === 0) {
      throw new Error(`"${file.name}" has no visible opaque pixels to sample.`);
    }

    const lines = swatches.map((s, i) => `${i + 1}. ${s.hex}  rgb(${s.r}, ${s.g}, ${s.b})  ${s.hsl}  (${s.percentage}%)`);
    let outputText: string;
    let ext: string;
    let mime: string;

    if (exportFormat === 'json') {
      outputText = JSON.stringify(swatches, null, 2);
      ext = 'json';
      mime = 'application/json;charset=utf-8';
    } else if (exportFormat === 'txt') {
      outputText = lines.join('\n');
      ext = 'txt';
      mime = 'text/plain;charset=utf-8';
    } else {
      outputText = `:root {\n${swatches.map((s, i) => `  --palette-${i + 1}: ${s.hex};`).join('\n')}\n}\n`;
      ext = 'css';
      mime = 'text/css;charset=utf-8';
    }

    const swatchCards = swatches
      .map(
        s =>
          `<div style="display:flex;align-items:center;gap:0.75rem;padding:0.4rem 0.6rem;border:1px solid rgba(128,128,128,0.22);border-radius:6px;">` +
          `<span style="width:28px;height:28px;border-radius:4px;background:${escapeHtml(s.hex)};border:1px solid rgba(0,0,0,0.18);flex:0 0 auto;"></span>` +
          `<code style="font-weight:600;">${escapeHtml(s.hex)}</code>` +
          `<span style="font-size:0.8rem;opacity:0.8;">${escapeHtml(s.hsl)} · ${s.percentage}%</span>` +
          `</div>`
      )
      .join('');

    const outName = `${baseNameWithoutExt(file.name)}-palette.${ext}`;
    const summary = `Extracted ${swatches.length} color swatches from ${file.name}`;

    return {
      summary,
      previewText: `${summary}\n\n${lines.join('\n')}`,
      previewHtml: `<div class="studio-preview"><div style="display:grid;gap:0.5rem;">${swatchCards}</div></div>`,
      copyableItems: swatches.map(s => s.hex),
      outputs: [{ name: outName, blob: new Blob([outputText], { type: mime }) }]
    };
  }
};
