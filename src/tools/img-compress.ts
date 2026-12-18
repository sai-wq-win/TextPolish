import {
  assertSafeImageDimensions,
  baseNameWithoutExt,
  buildImagePreviewHtml,
  computeResizeDimensions,
  decodeImageToCanvas,
  encodeCanvasToBlob,
  extForFormat,
  formatCompressionSummary,
  parseFiniteInRange,
  parseOutputFormat,
  validateRasterImageFile
} from '../utils/image-processing';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

export const imgCompressTool: Tool = {
  id: 'img-compress',
  name: 'Compress Image',
  accepts: ['.png', '.jpg', '.jpeg', '.webp'],
  needs: 1,
  maxFiles: 1,
  desc: 'Shrink images to WebP and see the size saved.',
  icon: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  optionFields: [
    {
      type: 'select',
      key: 'outputFormat',
      label: 'Output format',
      defaultValue: 'webp',
      choices: [
        { value: 'webp', label: 'WebP (smallest)' },
        { value: 'jpeg', label: 'JPEG' }
      ]
    },
    { type: 'number', key: 'quality', label: 'Quality (10–100)', defaultValue: '80', min: 10 },
    { type: 'number', key: 'maxWidth', label: 'Max width px (optional)', defaultValue: '', min: 1 }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    const file = files[0];
    if (!file) throw new Error('Select an image file to compress.');

    const outputFormat = parseOutputFormat(options.values.outputFormat, 'webp');
    const quality = parseFiniteInRange(options.values.quality, 'quality', 'Quality', 10, 100, 80);
    const rawMaxW = options.values.maxWidth;
    const maxWidth =
      rawMaxW !== undefined && rawMaxW !== null && String(rawMaxW).trim() !== ''
        ? parseFiniteInRange(rawMaxW, 'maxWidth', 'Max width', 1, 16384, 0)
        : null;

    const { bytes, format } = await validateRasterImageFile(file, ['png', 'jpeg', 'webp'], options.signal);
    const decoded = await decodeImageToCanvas(bytes, format, file.name, options.signal);

    const target =
      maxWidth && decoded.width > maxWidth
        ? computeResizeDimensions(decoded.width, decoded.height, maxWidth, null, true)
        : { width: decoded.width, height: decoded.height };
    assertSafeImageDimensions(target.width, target.height, file.name);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = target.width;
    outCanvas.height = target.height;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) throw new Error('Canvas 2D context is unavailable.');

    if (outputFormat === 'jpeg') {
      outCtx.fillStyle = '#ffffff';
      outCtx.fillRect(0, 0, target.width, target.height);
    }
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(decoded.canvas, 0, 0, target.width, target.height);

    const blob = await encodeCanvasToBlob(outCanvas, outputFormat, quality, options.signal);
    const outName = `${baseNameWithoutExt(file.name)}-compressed.${extForFormat(outputFormat)}`;
    const compressionLine = formatCompressionSummary(file.size, blob.size, outputFormat);
    const summary = `Compressed ${target.width}×${target.height} px · ${compressionLine}`;

    return {
      summary,
      previewText: summary,
      previewHtml: buildImagePreviewHtml(blob, outName, summary),
      outputs: [{ name: outName, blob }]
    };
  }
};
