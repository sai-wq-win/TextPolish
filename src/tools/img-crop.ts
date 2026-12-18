import {
  baseNameWithoutExt,
  buildImagePreviewHtml,
  computeCropRect,
  decodeImageToCanvas,
  encodeCanvasToBlob,
  extForFormat,
  parseOutputFormat,
  validateRasterImageFile,
  type CropAnchor,
  type CropRatioKey
} from '../utils/image-processing';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

export const imgCropTool: Tool = {
  id: 'img-crop',
  name: 'Crop to Ratio',
  accepts: ['.png', '.jpg', '.jpeg', '.webp'],
  needs: 1,
  maxFiles: 1,
  desc: 'Center-crop frames to 1:1, 16:9, 4:3, or 9:16.',
  icon: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
  optionFields: [
    {
      type: 'select',
      key: 'aspectRatio',
      label: 'Aspect ratio',
      defaultValue: '1:1',
      choices: [
        { value: '1:1', label: '1:1 (Square)' },
        { value: '16:9', label: '16:9 (Widescreen)' },
        { value: '4:3', label: '4:3 (Classic)' },
        { value: '9:16', label: '9:16 (Vertical)' },
        { value: '3:2', label: '3:2 (Photo)' },
        { value: '4:5', label: '4:5 (Portrait)' }
      ]
    },
    {
      type: 'select',
      key: 'anchor',
      label: 'Crop anchor',
      defaultValue: 'center',
      choices: [
        { value: 'center', label: 'Center' },
        { value: 'top', label: 'Top' },
        { value: 'bottom', label: 'Bottom' },
        { value: 'left', label: 'Left' },
        { value: 'right', label: 'Right' }
      ]
    },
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
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    const file = files[0];
    if (!file) throw new Error('Select an image file to crop.');

    const ratio = String(options.values.aspectRatio ?? '1:1') as CropRatioKey;
    const anchor = String(options.values.anchor ?? 'center') as CropAnchor;
    const outputFormat = parseOutputFormat(options.values.outputFormat, 'png');

    const { bytes, format } = await validateRasterImageFile(file, ['png', 'jpeg', 'webp'], options.signal);
    const decoded = await decodeImageToCanvas(bytes, format, file.name, options.signal);

    const rect = computeCropRect(decoded.width, decoded.height, ratio, anchor);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = rect.sw;
    outCanvas.height = rect.sh;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) throw new Error('Canvas 2D context is unavailable.');

    if (outputFormat === 'jpeg') {
      outCtx.fillStyle = '#ffffff';
      outCtx.fillRect(0, 0, rect.sw, rect.sh);
    }
    outCtx.drawImage(decoded.canvas, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, rect.sw, rect.sh);

    const blob = await encodeCanvasToBlob(outCanvas, outputFormat, 92, options.signal);
    const outName = `${baseNameWithoutExt(file.name)}-crop-${ratio.replace(':', 'x')}.${extForFormat(outputFormat)}`;
    const summary = `Cropped to ${ratio} (${rect.sw}×${rect.sh} px, ${anchor})`;

    return {
      summary,
      previewText: summary,
      previewHtml: buildImagePreviewHtml(blob, outName, summary),
      outputs: [{ name: outName, blob }]
    };
  }
};
