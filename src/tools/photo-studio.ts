import {
  applyPhotoAdjustmentsToRgba,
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

export const photoStudioTool: Tool = {
  id: 'photo-studio',
  name: 'Adjust Photo',
  accepts: ['.png', '.jpg', '.jpeg', '.webp'],
  needs: 1,
  maxFiles: 1,
  desc: 'Adjust exposure, contrast, saturation, and orientation.',
  icon: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  optionFields: [
    { type: 'number', key: 'brightness', label: 'Brightness (-100 to 100)', defaultValue: '0' },
    { type: 'number', key: 'contrast', label: 'Contrast (-100 to 100)', defaultValue: '0' },
    { type: 'number', key: 'saturation', label: 'Saturation (-100 to 100)', defaultValue: '0' },
    {
      type: 'select',
      key: 'rotation',
      label: 'Rotate',
      defaultValue: '0',
      choices: [
        { value: '0', label: '0°' },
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
    if (!file) throw new Error('Select an image file to adjust.');

    const brightness = parseFiniteInRange(options.values.brightness, 'brightness', 'Brightness', -100, 100, 0);
    const contrast = parseFiniteInRange(options.values.contrast, 'contrast', 'Contrast', -100, 100, 0);
    const saturation = parseFiniteInRange(options.values.saturation, 'saturation', 'Saturation', -100, 100, 0);
    const rotation = Number(options.values.rotation ?? 0) || 0;
    const flip = String(options.values.flip ?? 'none');
    const outputFormat = parseOutputFormat(options.values.outputFormat, 'png');

    const { bytes, format } = await validateRasterImageFile(file, ['png', 'jpeg', 'webp'], options.signal);
    const decoded = await decodeImageToCanvas(bytes, format, file.name, options.signal);

    if (brightness !== 0 || contrast !== 0 || saturation !== 0) {
      const imgData = decoded.ctx.getImageData(0, 0, decoded.width, decoded.height);
      applyPhotoAdjustmentsToRgba(imgData.data, { brightness, contrast, saturation });
      decoded.ctx.putImageData(imgData, 0, 0);
    }

    const quarterTurn = rotation === 90 || rotation === 270;
    const outW = quarterTurn ? decoded.height : decoded.width;
    const outH = quarterTurn ? decoded.width : decoded.height;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) throw new Error('Canvas 2D context is unavailable.');

    if (outputFormat === 'jpeg') {
      outCtx.fillStyle = '#ffffff';
      outCtx.fillRect(0, 0, outW, outH);
    }

    outCtx.translate(outW / 2, outH / 2);
    if (rotation !== 0) outCtx.rotate((rotation * Math.PI) / 180);
    const scaleX = flip === 'horizontal' ? -1 : 1;
    const scaleY = flip === 'vertical' ? -1 : 1;
    if (scaleX !== 1 || scaleY !== 1) outCtx.scale(scaleX, scaleY);
    outCtx.drawImage(decoded.canvas, -decoded.width / 2, -decoded.height / 2);

    const blob = await encodeCanvasToBlob(outCanvas, outputFormat, 92, options.signal);
    const outName = `${baseNameWithoutExt(file.name)}-adjusted.${extForFormat(outputFormat)}`;
    const summary = `Adjusted ${file.name} (${outW}×${outH} px, ${outputFormat.toUpperCase()})`;

    return {
      summary,
      previewText: `${summary}\nBrightness: ${brightness}, Contrast: ${contrast}, Saturation: ${saturation}, Rotation: ${rotation}°, Flip: ${flip}`,
      previewHtml: buildImagePreviewHtml(blob, outName, summary),
      outputs: [{ name: outName, blob }]
    };
  }
};
