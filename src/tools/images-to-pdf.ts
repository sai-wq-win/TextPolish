import { extOf } from '../utils/format';
import { loadPdfLib, yieldToUI } from '../utils/pdf-utils';
import type { Tool } from './types';

const PAGE_SIZES: Record<string, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792]
};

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
      const file = files[i];
      options.onProgress?.(`Adding image ${i + 1} of ${files.length}: ${file.name}…`);

      const bytes = await file.arrayBuffer();
      const ext = extOf(file.name);
      let image;
      try {
        image = ext === '.png' ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
      } catch {
        throw new Error(
          `"${file.name}" could not be read as a valid ${ext.slice(1).toUpperCase()} image. It may be corrupted or saved in another format.`
        );
      }

      const imgW = image.width;
      const imgH = image.height;

      if (sizeKey === 'fit') {
        const page = pdf.addPage([imgW + margin * 2, imgH + margin * 2]);
        page.drawImage(image, { x: margin, y: margin, width: imgW, height: imgH });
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

    options.onProgress?.('Saving PDF…');
    const pdfBytes = await pdf.save();

    return {
      summary: `Combined ${files.length} image${files.length === 1 ? '' : 's'} into 1 PDF.`,
      previewText: [
        `Page size: ${sizeKey.toUpperCase()} · Margin: ${margin} pt`,
        `Order:`,
        ...summaryLines
      ].join('\n'),
      outputs: [
        {
          name: 'images.pdf',
          blob: new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' })
        }
      ]
    };
  }
};
