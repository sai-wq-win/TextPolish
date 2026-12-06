import { t } from '../i18n';
import { extOf, uint8ToBlob } from '../utils/format';
import { loadPdfLib, throwIfAborted, yieldToUI } from '../utils/pdf-utils';
import type { Tool } from './types';

const PAGE_SIZES: Record<string, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792]
};

const MAX_PDF_PAGE_PT = 14400;

function detectImageType(bytes: ArrayBuffer, ext: string): 'png' | 'jpg' {
  const view = new Uint8Array(bytes.slice(0, 8));
  if (view.length >= 4 && view[0] === 0x89 && view[1] === 0x50 && view[2] === 0x4e && view[3] === 0x47) {
    return 'png';
  }
  if (view.length >= 3 && view[0] === 0xff && view[1] === 0xd8 && view[2] === 0xff) {
    return 'jpg';
  }
  return ext === '.png' ? 'png' : 'jpg';
}

export const imagesToPdfTool: Tool = {
  id: 'images-to-pdf',
  name: 'Images to PDF',
  accepts: ['.jpg', '.jpeg', '.png'],
  needs: 1,
  desc: 'Combine JPG/PNG images into one PDF',
  icon: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  allowReorder: true,
  optionFields: [
    {
      type: 'select',
      key: 'pageSize',
      label: 'Page size',
      defaultValue: 'a4',
      choices: [
        { value: 'a4', label: 'A4 (210 × 297 mm)' },
        { value: 'letter', label: 'US Letter (8.5 × 11 in)' },
        { value: 'fit', label: 'Fit to each image' }
      ]
    },
    {
      type: 'select',
      key: 'margin',
      label: 'Margin',
      defaultValue: '36',
      choices: [
        { value: '0', label: 'None (0 pt)' },
        { value: '18', label: 'Small (0.25 in)' },
        { value: '36', label: 'Medium (0.5 in)' },
        { value: '54', label: 'Large (0.75 in)' }
      ]
    }
  ],

  async run(files, options) {
    const { PDFDocument } = await loadPdfLib(options.onProgress);
    const pdf = await PDFDocument.create();

    const sizeKey = String(options.values.pageSize ?? 'a4');
    const margin = Math.max(0, Number(options.values.margin ?? 36) || 0);
    const summaryLines: string[] = [];

    for (let i = 0; i < files.length; i++) {
      throwIfAborted(options.signal);
      const file = files[i];
      options.onProgress?.(
        t('prog.addingImage', { current: i + 1, total: files.length, name: file.name })
      );

      const bytes = await file.arrayBuffer();
      if (bytes.byteLength === 0) {
        throw new Error(t('err.emptyFile', { name: file.name }));
      }
      const ext = extOf(file.name);
      const imgType = detectImageType(bytes, ext);
      let image;
      try {
        image = imgType === 'png' ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
      } catch {
        throw new Error(
          t('err.invalidImage', {
            name: file.name,
            format: ext.slice(1).toUpperCase() || imgType.toUpperCase()
          })
        );
      }

      const imgW = image.width;
      const imgH = image.height;

      if (sizeKey === 'fit') {
        const rawW = imgW + margin * 2;
        const rawH = imgH + margin * 2;
        const fitScale = Math.min(1, MAX_PDF_PAGE_PT / Math.max(rawW, rawH));
        const pageW = rawW * fitScale;
        const pageH = rawH * fitScale;
        const scaledMargin = margin * fitScale;
        const page = pdf.addPage([pageW, pageH]);
        page.drawImage(image, {
          x: scaledMargin,
          y: scaledMargin,
          width: imgW * fitScale,
          height: imgH * fitScale
        });
      } else {
        const [pageW, pageH] = PAGE_SIZES[sizeKey] ?? PAGE_SIZES.a4;
        const page = pdf.addPage([pageW, pageH]);
        const maxW = Math.max(10, pageW - margin * 2);
        const maxH = Math.max(10, pageH - margin * 2);
        const scale = Math.min(maxW / imgW, maxH / imgH);
        const drawW = imgW * scale;
        const drawH = imgH * scale;
        const x = (pageW - drawW) / 2;
        const y = (pageH - drawH) / 2;
        page.drawImage(image, { x, y, width: drawW, height: drawH });
      }

      summaryLines.push(`${i + 1}. ${file.name} (${imgW}×${imgH}px)`);
      await yieldToUI();
    }

    throwIfAborted(options.signal);
    options.onProgress?.(t('prog.savingPdf'));
    const pdfBytes = await pdf.save();

    return {
      summary: t('sum.imagesToPdf', { count: files.length }),
      previewText: [
        `Page size: ${sizeKey.toUpperCase()} · Margin: ${margin} pt`,
        `Order:`,
        ...summaryLines
      ].join('\n'),
      outputs: [
        {
          name: 'images.pdf',
          blob: uint8ToBlob(pdfBytes, 'application/pdf')
        }
      ]
    };
  }
};
