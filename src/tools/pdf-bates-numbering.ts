import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB cap

type BatesPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'middle-center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

interface BatesOptions {
  prefix: string;
  suffix: string;
  startNumber: number;
  paddingDigits: number;
  position: BatesPosition;
  fontSize: number;
  margin: number;
  pageRange: string; // e.g. "1-5" or "all"
}

/** Format a bates number with zero-padding. */
function formatBatesNumber(number: number, prefix: string, suffix: string, padding: number): string {
  const padded = String(number).padStart(padding, '0');
  return `${prefix}${padded}${suffix}`;
}

/** Parse a page range string like "1-3,5,7-9" into a Set of 1-based page numbers. */
function parsePageRange(range: string, totalPages: number): number[] | null {
  const trimmed = range.trim();
  if (trimmed.toLowerCase() === 'all') {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = new Set<number>();
  for (const part of trimmed.split(',')) {
    const p = part.trim();
    if (!p) continue;
    const dash = p.indexOf('-');
    if (dash === -1) {
      const n = Number(p);
      if (Number.isInteger(n) && n >= 1 && n <= totalPages) pages.add(n);
    } else {
      const start = Number(p.slice(0, dash));
      const end = Number(p.slice(dash + 1));
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > totalPages || start > end) {
        return null;
      }
      for (let n = start; n <= end; n++) pages.add(n);
    }
  }
  return Array.from(pages).sort((a, b) => a - b);
}

/**
 * Compute the (x, y) point for a bates stamp on a page.
 * PDF coordinate space: origin at bottom-left.
 */
function computePosition(
  pageWidth: number,
  pageHeight: number,
  position: BatesPosition,
  fontSize: number,
  margin: number,
  textWidth: number
): { x: number; y: number } {
  const halfText = textWidth / 2;
  const halfPageW = pageWidth / 2;
  const halfPageH = pageHeight / 2;

  switch (position) {
    case 'top-left':
      return { x: margin, y: pageHeight - margin - fontSize };
    case 'top-center':
      return { x: halfPageW - halfText, y: pageHeight - margin - fontSize };
    case 'top-right':
      return { x: pageWidth - margin - textWidth, y: pageHeight - margin - fontSize };
    case 'middle-left':
      return { x: margin, y: halfPageH - fontSize / 2 };
    case 'middle-center':
      return { x: halfPageW - halfText, y: halfPageH - fontSize / 2 };
    case 'middle-right':
      return { x: pageWidth - margin - textWidth, y: halfPageH - fontSize / 2 };
    case 'bottom-left':
      return { x: margin, y: margin };
    case 'bottom-center':
      return { x: halfPageW - halfText, y: margin };
    case 'bottom-right':
      return { x: pageWidth - margin - textWidth, y: margin };
  }
}

export async function stampBatesNumbers(
  pdfBytes: Uint8Array,
  opts: BatesOptions,
  signal?: AbortSignal
): Promise<{ ok: true; bytes: Uint8Array; pageCount: number; stampedCount: number } | { ok: false; error: string }> {
  throwIfAborted(signal);

  // Lazy-load pdf-lib so it never enters the main bundle.
  let pdfLib: typeof import('pdf-lib');
  try {
    pdfLib = await import('pdf-lib');
  } catch {
    return { ok: false, error: 'pdf-lib is not available in this environment.' };
  }
  const { PDFDocument, StandardFonts, rgb } = pdfLib;

  throwIfAborted(signal);

  type PDFDoc = Awaited<ReturnType<typeof PDFDocument.load>>;
  let doc: PDFDoc | undefined;
  try {
    doc = await PDFDocument.load(pdfBytes);
  } catch (err) {
    return {
      ok: false,
      error: `Unable to load PDF: ${err instanceof Error ? err.message : String(err)}`
    };
  }

  throwIfAborted(signal);

  const pages = doc!.getPages();
  const totalPages = pages.length;
  const pageNumbers = parsePageRange(opts.pageRange, totalPages);
  if (!pageNumbers) {
    return { ok: false, error: 'Invalid page range.' };
  }

  const font = await doc!.embedFont(StandardFonts.Helvetica);
  throwIfAborted(signal);

  let stampedCount = 0;
  let currentNumber = opts.startNumber;

  for (const pageNum of pageNumbers) {
    throwIfAborted(signal);
    const page = pages[pageNum - 1];
    const { width, height } = page.getSize();

    const bates = formatBatesNumber(currentNumber, opts.prefix, opts.suffix, opts.paddingDigits);
    const textWidth = font.widthOfTextAtSize(bates, opts.fontSize);

    const pos = computePosition(width, height, opts.position, opts.fontSize, opts.margin, textWidth);

    // Preserve existing page rotation by applying the stamp in the page's coordinate space.
    // drawText respects the page's existing transformation.
    page.drawText(bates, {
      x: pos.x,
      y: pos.y,
      size: opts.fontSize,
      font,
      color: rgb(0, 0, 0)
    });

    currentNumber++;
    stampedCount++;
  }

  throwIfAborted(signal);

  let savedBytes: Uint8Array;
  try {
    savedBytes = await doc.save();
  } catch (err) {
    return { ok: false, error: `Failed to save PDF: ${err instanceof Error ? err.message : String(err)}` };
  }

  return { ok: true, bytes: savedBytes, pageCount: totalPages, stampedCount };
}

export const pdfBatesNumberingTool: Tool = {
  id: 'pdf-bates-numbering',
  name: 'PDF Bates Numbering',
  accepts: ['.pdf'],
  needs: 1,
  maxFiles: 1,
  allowEmptyFiles: false,
  allowClear: true,
  desc: 'Stamp sequential Bates numbers on every page of a PDF with custom prefix, suffix, padding, position, and page range.',
  icon: '<path d="M2 7h20v2H2V7zm0 4h20v2H2v-2zM7 13h6v2H7z"/><path d="M2 13h6v2H2zM15 13h6v2h-6z"/>',

  optionFields: [
    {
      type: 'text',
      key: 'prefix',
      label: 'Prefix',
      defaultValue: '',
      placeholder: 'e.g. CASE-'
    },
    {
      type: 'text',
      key: 'suffix',
      label: 'Suffix',
      defaultValue: '',
      placeholder: 'e.g. -001'
    },
    {
      type: 'number',
      key: 'startNumber',
      label: 'Starting number',
      defaultValue: '1',
      placeholder: 'e.g. 1',
      min: 1
    },
    {
      type: 'number',
      key: 'paddingDigits',
      label: 'Zero-padding digits',
      defaultValue: '6',
      placeholder: 'e.g. 6',
      min: 1
    },
    {
      type: 'select',
      key: 'position',
      label: 'Position',
      defaultValue: 'bottom-right',
      choices: [
        { value: 'top-left', label: 'Top Left' },
        { value: 'top-center', label: 'Top Center' },
        { value: 'top-right', label: 'Top Right' },
        { value: 'middle-left', label: 'Middle Left' },
        { value: 'middle-center', label: 'Middle Center' },
        { value: 'middle-right', label: 'Middle Right' },
        { value: 'bottom-left', label: 'Bottom Left' },
        { value: 'bottom-center', label: 'Bottom Center' },
        { value: 'bottom-right', label: 'Bottom Right' }
      ]
    },
    {
      type: 'number',
      key: 'fontSize',
      label: 'Font size (pt)',
      defaultValue: '10',
      placeholder: 'e.g. 10',
      min: 6,
    },
    {
      type: 'number',
      key: 'margin',
      label: 'Margin (pt)',
      defaultValue: '36',
      placeholder: 'e.g. 36',
      min: 0,
    },
    {
      type: 'text',
      key: 'pageRange',
      label: 'Page range',
      defaultValue: 'all',
      placeholder: 'e.g. all or 1-5,7,9-12'
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    if (files.length !== 1) {
      return {
        summary: t('tool.pdf-bates-numbering.name'),
        previewText: t('empty.pdfBates'),
        copyableItems: [],
        outputs: []
      };
    }
    const file = files[0];
    if (file.size > MAX_FILE_SIZE) {
      return {
        summary: 'File too large',
        previewText: `PDF exceeds the 50 MB size limit (${Math.round(file.size / 1024 / 1024)} MB).`,
        copyableItems: [],
        outputs: []
      };
    }

    const buffer = await file.arrayBuffer();
    throwIfAborted(options.signal);

    const prefix = String(options.values.prefix ?? '');
    const suffix = String(options.values.suffix ?? '');
    const startNumber = Number(String(options.values.startNumber ?? '1')) || 1;
    const paddingDigits = Number(String(options.values.paddingDigits ?? '6')) || 6;
    const position = (String(options.values.position ?? 'bottom-right') as BatesPosition) || 'bottom-right';
    const fontSize = Number(String(options.values.fontSize ?? '10')) || 10;
    const margin = Number(String(options.values.margin ?? '36')) || 36;
    const pageRange = String(options.values.pageRange ?? 'all') || 'all';

    const result = await stampBatesNumbers(
      new Uint8Array(buffer),
      { prefix, suffix, startNumber, paddingDigits, position, fontSize, margin, pageRange },
      options.signal
    );
    throwIfAborted(options.signal);

    if (!result.ok) {
      return {
        summary: 'Bates numbering failed',
        previewText: result.error,
        copyableItems: [],
        outputs: []
      };
    }

    const outName = file.name.replace(/\.pdf$/i, '') + '-bates.pdf';
    return {
      summary: `Bates numbered ${result.stampedCount} of ${result.pageCount} page(s)`,
      previewText: `Bates numbered ${result.stampedCount} of ${result.pageCount} page(s) with prefix "${prefix}" and ${paddingDigits}-digit padding.`,
      copyableItems: [],
      outputs: [
        {
          name: outName,
          blob: new Blob([result.bytes as unknown as BlobPart], { type: 'application/pdf' })
        }
      ]
    };
  }
};
