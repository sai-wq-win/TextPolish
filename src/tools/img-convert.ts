import {
  baseNameWithoutExt,
  buildImagePreviewHtml,
  decodeImageToCanvas,
  encodeCanvasToBlob,
  extForFormat,
  parseFiniteInRange,
  parseOutputFormat,
  validateRasterImageFile
} from '../utils/image-processing';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

export const imgConvertTool: Tool = {
  id: 'img-convert',
  name: 'Convert Image',
  accepts: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'],
  needs: 1,
  maxFiles: 1,
  desc: 'Convert cleanly between PNG, JPEG, and WebP.',
  icon: '<path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  optionFields: [
    {
      type: 'select',
      key: 'outputFormat',
      label: 'Target format',
      defaultValue: 'png',
      choices: [
        { value: 'png', label: 'PNG (lossless)' },
        { value: 'jpeg', label: 'JPEG' },
        { value: 'webp', label: 'WebP' }
      ]
    },
    { type: 'number', key: 'quality', label: 'Quality (10–100, JPEG/WebP)', defaultValue: '92', min: 10 },
    { type: 'text', key: 'background', label: 'Background for JPEG', defaultValue: '#ffffff', placeholder: '#ffffff' }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    const file = files[0];
    if (!file) throw new Error('Select an image file to convert.');

    const outputFormat = parseOutputFormat(options.values.outputFormat, 'png');
    const quality = parseFiniteInRange(options.values.quality, 'quality', 'Quality', 10, 100, 92);
    const bg = String(options.values.background ?? '#ffffff').trim() || '#ffffff';

    const { bytes, format } = await validateRasterImageFile(
      file,
      ['png', 'jpeg', 'webp', 'gif', 'bmp'],
      options.signal
    );
    const decoded = await decodeImageToCanvas(bytes, format, file.name, options.signal);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = decoded.width;
    outCanvas.height = decoded.height;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) throw new Error('Canvas 2D context is unavailable.');

    if (outputFormat === 'jpeg') {
      outCtx.fillStyle = bg;
      outCtx.fillRect(0, 0, decoded.width, decoded.height);
    }
    outCtx.drawImage(decoded.canvas, 0, 0);

    const blob = await encodeCanvasToBlob(outCanvas, outputFormat, quality, options.signal);
    const outName = `${baseNameWithoutExt(file.name)}.${extForFormat(outputFormat)}`;
    const summary = `Converted ${format.toUpperCase()} → ${outputFormat.toUpperCase()} (${decoded.width}×${decoded.height} px)`;

    return {
      summary,
      previewText: summary,
      previewHtml: buildImagePreviewHtml(blob, outName, summary),
      outputs: [{ name: outName, blob }]
    };
  }
};
