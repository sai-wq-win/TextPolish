import {
  assertSafeImageDimensions,
  baseNameWithoutExt,
  buildImagePreviewHtml,
  computeResizeDimensions,
  decodeImageToCanvas,
  encodeCanvasToBlob,
  extForFormat,
  parseFiniteInRange,
  parseOutputFormat,
  validateRasterImageFile
} from '../utils/image-processing';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

export const imgResizeTool: Tool = {
  id: 'img-resize',
  name: 'Resize Image',
  accepts: ['.png', '.jpg', '.jpeg', '.webp'],
  needs: 1,
  maxFiles: 1,
  desc: 'Scale images to exact pixel dimensions with ratio lock.',
  icon: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  optionFields: [
    { type: 'number', key: 'width', label: 'Width (px)', defaultValue: '800', min: 1 },
    { type: 'number', key: 'height', label: 'Height (px, optional if locked)', defaultValue: '', min: 1 },
    { type: 'checkbox', key: 'lockAspect', label: 'Lock aspect ratio', defaultValue: true },
    {
      type: 'select',
      key: 'outputFormat',
      label: 'Output format',
      defaultValue: 'png',
      choices: [
        { value: 'png', label: 'PNG' },
        { value: 'jpeg', label: 'JPEG' },
        { value: 'webp', label: 'WebP' }
      ]
    },
    { type: 'number', key: 'quality', label: 'Quality (10–100, JPEG/WebP)', defaultValue: '92', min: 10 }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    const file = files[0];
    if (!file) throw new Error('Select an image file to resize.');

    const rawW = options.values.width;
    const rawH = options.values.height;
    const widthVal =
      rawW !== undefined && rawW !== null && String(rawW).trim() !== ''
        ? parseFiniteInRange(rawW, 'width', 'Width', 1, 16384, 800)
        : null;
    const heightVal =
      rawH !== undefined && rawH !== null && String(rawH).trim() !== ''
        ? parseFiniteInRange(rawH, 'height', 'Height', 1, 16384, 600)
        : null;
    const lockAspect = options.values.lockAspect !== false;
    const outputFormat = parseOutputFormat(options.values.outputFormat, 'png');
    const quality = parseFiniteInRange(options.values.quality, 'quality', 'Quality', 10, 100, 92);

    const { bytes, format } = await validateRasterImageFile(file, ['png', 'jpeg', 'webp'], options.signal);
    const decoded = await decodeImageToCanvas(bytes, format, file.name, options.signal);

    const target = computeResizeDimensions(decoded.width, decoded.height, widthVal, heightVal, lockAspect);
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
    const outName = `${baseNameWithoutExt(file.name)}-${target.width}x${target.height}.${extForFormat(outputFormat)}`;
    const summary = `Resized ${decoded.width}×${decoded.height} → ${target.width}×${target.height} px (${outputFormat.toUpperCase()})`;

    return {
      summary,
      previewText: summary,
      previewHtml: buildImagePreviewHtml(blob, outName, summary),
      outputs: [{ name: outName, blob }]
    };
  }
};
