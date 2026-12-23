import { t } from '../i18n';
import { uint8ToBlob } from '../utils/format';
import { loadPdfLib, loadPdfSafely, throwIfAborted, UserInputError, yieldToUI } from '../utils/pdf-utils';
import type { Tool } from './types';

/** Check if a string contains only WinAnsi-encodable characters (ASCII + Latin-1 supplement) */
function isWinAnsiEncodable(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.codePointAt(i);
    if (code === undefined || code > 0x00FF) {
      return false;
    }
  }
  return true;
}

/** Validate a numeric value is finite and within bounds */
function validateFiniteNumber(value: unknown, fieldName: 'Opacity' | 'FontSize' | 'Rotation', min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    const key = `err.watermark${fieldName}NonFinite` as const;
    throw new UserInputError(t(key));
  }
  if (num < min || num > max) {
    const key = `err.watermark${fieldName}Range` as const;
    throw new UserInputError(t(key));
  }
  return num;
}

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
      throw new UserInputError(t('err.watermarkNoText'));
    }

    // Validate watermark text is WinAnsi encodable (HelveticaBold limitation)
    if (!isWinAnsiEncodable(watermarkText)) {
      throw new UserInputError(t('err.watermarkUnsupportedChars'));
    }

    // Validate numeric options with finite checks
    const opacity = validateFiniteNumber(options.values.opacity ?? 0.15, 'Opacity', 0, 1);
    const fontSize = validateFiniteNumber(options.values.fontSize ?? 72, 'FontSize', 1, 500);
    const rotation = validateFiniteNumber(options.values.rotation ?? -45, 'Rotation', -360, 360);

    // Default allPages to true when undefined; explicit false = use pageRange
    const allPages = options.values.allPages !== false;
    const pageRange = String(options.values.pageRange ?? '').trim();
    const fontColor = String(options.values.fontColor ?? 'gray');

    const { PDFDocument, StandardFonts, rgb, degrees } = await loadPdfLib(options.onProgress, options.signal);

    const file = files[0];
    const src = await loadPdfSafely(file, options.onProgress, { signal: options.signal, updateMetadata: false });
    const pageCount = src.getPageCount();

    if (pageCount === 0) {
      throw new UserInputError(t('err.pdfZeroPages', { name: file.name }));
    }

    // Determine which pages to watermark (0-based indices)
    let watermarkPageIndices: number[] = [];
    if (allPages || !pageRange) {
      watermarkPageIndices = src.getPageIndices();
    } else {
      const { parsePageRange } = await import('../utils/pdf-utils');
      watermarkPageIndices = parsePageRange(pageRange, pageCount, { fieldKey: 'pageRange' });
    }
    const watermarkPageSet = new Set(watermarkPageIndices);

    const watermarked = await PDFDocument.create();
    const font = await watermarked.embedFont(StandardFonts.HelveticaBold);

    // Parse color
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

    // Copy ALL pages from source, preserving order
    const allPageIndices = src.getPageIndices();
    const copiedPages = await watermarked.copyPages(src, allPageIndices);

    for (let i = 0; i < copiedPages.length; i++) {
      throwIfAborted(options.signal);
      const page = copiedPages[i];

      // Draw watermark only on selected pages
      if (watermarkPageSet.has(i)) {
        const { width, height } = page.getSize();

        // Get the page's existing rotation (0, 90, 180, 270) - clockwise degrees
        const rotationAngle = page.getRotation().angle;

        // The visual center of the page in the unrotated coordinate system
        // is always the MediaBox center (width/2, height/2) regardless of /Rotate
        const centerX = width / 2;
        const centerY = height / 2;

        // Total rotation in the page's coordinate system (counter-clockwise radians):
        // User's desired rotation (counter-clockwise, relative to visible page)
        // plus the page's clockwise rotation (converted to counter-clockwise).
        // Page /Rotate is clockwise; drawText uses counter-clockwise.
        // Viewer sees: drawAngle - pageRotationClockwise = desiredRotation
        // So: drawAngle = desiredRotation + pageRotationClockwise
        const totalRotationDeg = rotation + rotationAngle;
        const theta = (totalRotationDeg * Math.PI) / 180;

        // Calculate text dimensions
        const textWidth = font.widthOfTextAtSize(watermarkText, fontSize);
        const textHeight = font.heightAtSize(fontSize);

        // Text's visual center relative to baseline-left origin (x, y):
        // dx = textWidth / 2
        // dy = (ascent - descent) / 2
        // For standard PDF fonts (Helvetica), ascent ≈ 0.718 * height, descent ≈ 0.282 * height
        // So dy = (ascent - descent) / 2 ≈ 0.218 * textHeight
        // Standard PDF fonts (Helvetica, Times, Courier) don't expose ascent/descent methods
        // For Helvetica: ascent ≈ 0.718, descent ≈ 0.282 (relative to height=1)
        // dy = (ascent - descent) / 2 ≈ 0.218 * textHeight
        const textCenterY = textHeight * 0.218;

        // Calculate the origin (x, y) such that after rotation by theta around (x, y),
        // the text's visual center ends up at (centerX, centerY).
        // Before rotation, text center is at (x + textCenterX, y + textCenterY).
        // After rotation by theta around (x, y):
        //   centerX = x + textCenterX * cos(theta) - textCenterY * sin(theta)
        //   centerY = y + textCenterX * sin(theta) + textCenterY * cos(theta)
        // Solving for x, y:
        const cosTheta = Math.cos(theta);
        const sinTheta = Math.sin(theta);
        const x = centerX - (textWidth / 2) * cosTheta + textCenterY * sinTheta;
        const y = centerY - (textWidth / 2) * sinTheta - textCenterY * cosTheta;

        // Draw watermark text centered with rotation
        page.drawText(watermarkText, {
          x,
          y,
          size: fontSize,
          font,
          color,
          opacity,
          rotate: degrees(totalRotationDeg),
        });
      }

      watermarked.addPage(page);

      if (i % 5 === 0) {
        await yieldToUI();
      }
    }

    throwIfAborted(options.signal);
    options.onProgress?.(t('prog.savingPdf'));
    const pdfBytes = await watermarked.save();
    throwIfAborted(options.signal);

    const watermarkedPageCount = watermarkPageIndices.length;
    return {
      summary: t('sum.watermarkDone', { pages: watermarkedPageCount, text: watermarkText }),
      previewText: [
        t('prev.watermarkReady', { pages: pageCount }), // Show total page count
        t('prev.watermarkText', { text: watermarkText }),
        t('prev.watermarkOpacity', { opacity: Math.round(opacity * 100) }),
        t('prev.watermarkRotation', { rotation }),
        t('prev.watermarkPagesWatermarked', { count: watermarkedPageCount }),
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