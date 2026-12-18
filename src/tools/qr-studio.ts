import { buildImagePreviewHtml } from '../utils/image-processing';
import { throwIfAborted } from '../utils/pdf-utils';
import { encodeQrMatrix, renderQrSvg, type QrEccLevel } from '../utils/qr-encoder';
import { parseCssHexColor, toHex } from './color-studio';
import type { Tool } from './types';

export const qrStudioTool: Tool = {
  id: 'qr-studio',
  name: 'QR Code',
  accepts: ['.txt'],
  needs: 0,
  allowEmptyFiles: true,
  desc: 'Make a scannable SVG QR code in any colors.',
  icon: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="3" height="3"/><rect x="18" y="18" width="3" height="3"/>',
  optionFields: [
    {
      type: 'textarea',
      key: 'textInput',
      label: 'URL or text',
      defaultValue: 'https://sai-wq-win.github.io/TextPolish/',
      placeholder: 'Enter URL or text...'
    },
    {
      type: 'select',
      key: 'ecc',
      label: 'Error correction',
      defaultValue: 'M',
      choices: [
        { value: 'L', label: 'L (7%)' },
        { value: 'M', label: 'M (15%)' },
        { value: 'Q', label: 'Q (25%)' },
        { value: 'H', label: 'H (30%)' }
      ]
    },
    { type: 'text', key: 'fgColor', label: 'Foreground color', defaultValue: '#0F172A' },
    { type: 'text', key: 'bgColor', label: 'Background color', defaultValue: '#FFFFFF' }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    let text = String(options.values.textInput ?? '').trim();
    if (!text && files[0]) {
      if (files[0].size === 0) throw new Error(`"${files[0].name}" is empty (0 bytes).`);
      text = (await files[0].text()).trim();
    }
    throwIfAborted(options.signal);
    if (!text) throw new Error('Enter text or a URL to encode as a QR code.');

    const rawEcc = String(options.values.ecc ?? 'M').toUpperCase();
    const ecc: QrEccLevel = rawEcc === 'L' || rawEcc === 'Q' || rawEcc === 'H' ? rawEcc : 'M';
    const fgColor = toHex(parseCssHexColor(String(options.values.fgColor ?? '#0F172A'), 'fgColor'));
    const bgColor = toHex(parseCssHexColor(String(options.values.bgColor ?? '#FFFFFF'), 'bgColor'));

    const qr = encodeQrMatrix(text, ecc);
    const svg = renderQrSvg(qr, { fgColor, bgColor, margin: 4, sizePx: 280 });
    const summary = `QR Code v${qr.version} (${qr.size}×${qr.size} modules, ECC ${qr.ecc})`;

    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    return {
      summary,
      previewText: `${summary}\n\n${svg}`,
      previewHtml: buildImagePreviewHtml(svgBlob, 'qr-code.svg', summary),
      copyableItems: [svg],
      outputs: [{ name: 'qr-code.svg', blob: svgBlob }]
    };
  }
};
