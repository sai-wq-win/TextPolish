import { t } from '../i18n';
import { uint8ToBlob } from '../utils/format';
import { loadPdfLib, loadPdfSafely, throwIfAborted, yieldToUI } from '../utils/pdf-utils';
import type { Tool } from './types';

export const pdfWatermarkTool: Tool = {
  id: 'pdf-watermark',
  name: 'Watermark PDF',
  accepts: ['.pdf'],
  needs: 1,
  allowClear: true,
  desc: 'Stamp translucent diagonal text across pages.',
  icon: '<path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.3" transform="rotate(-45, 12, 12)">DRAFT</text>',
  optionFields: [
    {
      type: 'text',
      key: 'watermarkText',
      label: 'Watermark text',
      defaultValue: 'DRAFT',
      placeholder: 'CONFIDENTIAL, DRAFT, etc.'
    },
    {
      type: 'number',
      key: 'opacity',
      label: 'Opacity (0–1)',
      defaultValue: '0.15',
      placeholder: '0.15',
      min: 0
    },
    {
      type: 'number',
      key: 'fontSize',
      label: 'Font size (pt)',
      defaultValue: '72',
      placeholder: '72',
      min: 1
    },
    {
      type: 'select',
      key: 'rotation',
      label: 'Rotation',
      defaultValue: '-45',
      choices: [
        { value: '-45', label: 'Diagonal up-left to down-right (-45°)' },
        { value: '45', label: 'Diagonal down-left to up-right (45°)' },
        { value: '0', label: 'Horizontal (0°)' },
        { value: '90', label: 'Vertical (90°)' }
      ]
    },
    {
      type: 'checkbox',
      key: 'allPages',
      label: 'Apply to all pages',
      defaultValue: true
    },
    {
      type: 'text',
      key: 'pageRange',
      label: 'Page range (optional, e.g. 1-3, 5)',
      defaultValue: '',
      placeholder: 'Leave blank for all pages'
    },
    {
      type: 'select',
      key: 'fontColor',
      label: 'Font color',
      defaultValue: 'gray',
      choices: [
        { value: 'gray', label: 'Gray' },
        { value: 'red', label: 'Red' },
        { value: 'blue', label: 'Blue' },
        { value: 'green', label: 'Green' }
      ]
    }
  ],

  async run(files, options) {
    const watermarkTextRaw = options.values.watermarkText;
    const watermarkText = watermarkTextRaw !== undefined && watermarkTextRaw !== null
      ? String(watermarkTextRaw).trim()
      : 'DRAFT';

    // Only validate emptiness if user explicitly provided a value (even empty string)
    if (watermarkTextRaw !== undefined && watermarkTextRaw !== null && watermarkText === '') {
      throw new Error(t('err.watermarkNoText'));
    }

    const opacity = Number(options.values.opacity ?? 0.15);
    const fontSize = Number(options.values.fontSize ?? 72);
    const rotation = Number(options.values.rotation ?? -45);
    const allPages = Boolean(options.values.allPages);
    const pageRange = String(options.values.pageRange ?? '').trim();
    const fontColor = String(options.values.fontColor ?? 'gray');

    if (opacity < 0 || opacity > 1) {
      throw new Error(t('err.watermarkOpacityRange'));
    }
    if (fontSize < 1 || fontSize > 500) {
      throw new Error(t('err.watermarkFontSizeRange'));
    }

    const { PDFDocument, StandardFonts, rgb, degrees } = await loadPdfLib(options.onProgress, options.signal);

    const file = files[0];
    const src = await loadPdfSafely(file, options.onProgress, { signal: options.signal, updateMetadata: false });
    const pageCount = src.getPageCount();

    if (pageCount === 0) {
      throw new Error(t('err.pdfZeroPages', { name: file.name }));
    }

    // Determine which pages to watermark
    let pageIndices: number[] = [];
    if (allPages || !pageRange) {
      pageIndices = src.getPageIndices();
    } else {
      const { parsePageRange } = await import('../utils/pdf-utils');
      pageIndices = parsePageRange(pageRange, pageCount, { fieldKey: 'pageRange' });
    }

    const watermarked = await PDFDocument.create();
    const font = await watermarked.embedFont(StandardFonts.HelveticaBold);

    // Parse color - rgb() returns pdf-lib's RGB type which is compatible with drawText
    let color: ReturnType<typeof rgb>;
    switch (fontColor) {
      case 'red':
        color = rgb(1, 0, 0);
        break;
      case 'blue':
        color = rgb(0, 0, 1);
        break;
      case 'green':
        color = rgb(0, 0.6, 0);
        break;
      case 'gray':
      default:
        color = rgb(0.5, 0.5, 0.5);
        break;
    }

    // Process pages in batches to avoid blocking
    const copiedPages = await watermarked.copyPages(src, pageIndices);
    for (let i = 0; i < copiedPages.length; i++) {
      throwIfAborted(options.signal);
      const page = copiedPages[i];
      const { width, height } = page.getSize();

      // Calculate position for diagonal watermark (center of page)
      const textWidth = font.widthOfTextAtSize(watermarkText, fontSize);
      const textHeight = font.heightAtSize(fontSize);
      const x = width / 2 - textWidth / 2;
      const y = height / 2 - textHeight / 2;

      // Draw watermark text centered with rotation
      page.drawText(watermarkText, {
        x,
        y,
        size: fontSize,
        font,
        color,
        opacity,
        rotate: degrees(rotation),
      });

      watermarked.addPage(page);

      if (i % 5 === 0) {
        await yieldToUI();
      }
    }

    throwIfAborted(options.signal);
    options.onProgress?.(t('prog.savingPdf'));
    const pdfBytes = await watermarked.save();
    throwIfAborted(options.signal);

    const watermarkedPageCount = pageIndices.length;
    return {
      summary: t('sum.watermarkDone', { pages: watermarkedPageCount, text: watermarkText }),
      previewText: [
        t('prev.watermarkReady', { pages: watermarkedPageCount }),
        t('prev.watermarkText', { text: watermarkText }),
        t('prev.watermarkOpacity', { opacity: Math.round(opacity * 100) }),
        t('prev.watermarkRotation', { rotation }),
      ].join('\n'),
      outputs: [
        {
          name: 'watermarked.pdf',
          blob: uint8ToBlob(pdfBytes, 'application/pdf')
        }
      ]
    };
  }
};