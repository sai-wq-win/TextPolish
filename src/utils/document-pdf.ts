import type { PDFFont } from 'pdf-lib';
import { loadPdfLib } from './pdf-utils';

export type PdfBlock =
  | { kind: 'title'; text: string }
  | { kind: 'subtitle'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'subheading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'bullet'; text: string }
  | { kind: 'divider' }
  | { kind: 'spacer'; pt?: number }
  | { kind: 'pageBreak' };

export interface PdfRenderOptions {
  pageSize?: 'letter' | 'a4';
  fontFamily?: 'sans' | 'serif';
  margins?: { top: number; right: number; bottom: number; left: number };
  baseFontSize?: number;
  lineHeightMultiplier?: number;
  headerText?: string;
  footerText?: string;
  showPageNumbers?: boolean;
  onProgress?: (message: string) => void;
}

export interface PdfRenderOutput {
  bytes: Uint8Array;
  pageCount: number;
  hadUnsupportedUnicode: boolean;
}

const CHAR_FALLBACKS: Record<string, string> = {
  '\u2013': '-',
  '\u2014': '--',
  '\u2018': "'",
  '\u2019': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u2026': '...',
  '\u2022': '-',
  '\u00B7': '-',
  '\u2192': '->',
  '\u2190': '<-',
  '\u2265': '>=',
  '\u2264': '<=',
  '\u00A0': ' ',
  '\u200B': ''
};

export function sanitizeForWinAnsi(
  input: string,
  font: PDFFont
): { text: string; replaced: boolean } {
  let replaced = false;
  let normalized = '';
  for (const ch of input) {
    normalized += CHAR_FALLBACKS[ch] ?? ch;
  }
  let safe = '';
  for (const ch of normalized) {
    try {
      font.encodeText(ch);
      safe += ch;
    } catch {
      safe += '?';
      replaced = true;
    }
  }
  return { text: safe, replaced };
}

function wrapLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const result: string[] = [];
  const paragraphs = text.replace(/\r\n?/g, '\n').split('\n');

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      result.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) result.push(current);
        if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
          current = word;
        } else {
          let slice = '';
          for (const ch of word) {
            if (font.widthOfTextAtSize(slice + ch, fontSize) <= maxWidth) {
              slice += ch;
            } else {
              if (slice) result.push(slice);
              slice = ch;
            }
          }
          current = slice;
        }
      }
    }
    if (current) result.push(current);
  }
  return result;
}

export async function renderStructuredPdf(
  blocks: PdfBlock[],
  opts: PdfRenderOptions = {}
): Promise<PdfRenderOutput> {
  const { PDFDocument, StandardFonts, rgb } = await loadPdfLib(opts.onProgress);
  const doc = await PDFDocument.create();

  const width = opts.pageSize === 'a4' ? 595.28 : 612;
  const height = opts.pageSize === 'a4' ? 841.89 : 792;
  const margins = opts.margins ?? { top: 54, right: 54, bottom: 54, left: 54 };
  const baseSize = opts.baseFontSize ?? 10.5;
  const lineMult = opts.lineHeightMultiplier ?? 1.42;

  const isSerif = opts.fontFamily === 'serif';
  const bodyFont = await doc.embedFont(
    isSerif ? StandardFonts.TimesRoman : StandardFonts.Helvetica
  );
  const boldFont = await doc.embedFont(
    isSerif ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold
  );

  const ink = rgb(0.11, 0.11, 0.11);
  const muted = rgb(0.38, 0.38, 0.38);
  const ruleColor = rgb(0.82, 0.82, 0.80);

  let hadUnsupportedUnicode = false;
  let page = doc.addPage([width, height]);
  let cursorY = height - margins.top;
  const maxWidth = Math.max(120, width - margins.left - margins.right);

  const ensureRoom = (neededHeight: number) => {
    if (cursorY - neededHeight < margins.bottom) {
      page = doc.addPage([width, height]);
      cursorY = height - margins.top;
    }
  };

  for (const block of blocks) {
    if (block.kind === 'pageBreak') {
      page = doc.addPage([width, height]);
      cursorY = height - margins.top;
      continue;
    }
    if (block.kind === 'spacer') {
      cursorY -= block.pt ?? 8;
      continue;
    }
    if (block.kind === 'divider') {
      ensureRoom(12);
      page.drawLine({
        start: { x: margins.left, y: cursorY },
        end: { x: width - margins.right, y: cursorY },
        thickness: 0.75,
        color: ruleColor
      });
      cursorY -= 12;
      continue;
    }

    let font = bodyFont;
    let size = baseSize;
    let color = ink;
    let indent = 0;
    let spaceBefore = 0;
    let spaceAfter = 6;
    let prefix = '';

    if (block.kind === 'title') {
      font = boldFont;
      size = Math.max(16, baseSize + 7);
      spaceAfter = 4;
    } else if (block.kind === 'subtitle') {
      size = Math.max(9.5, baseSize - 0.5);
      color = muted;
      spaceAfter = 10;
    } else if (block.kind === 'heading') {
      font = boldFont;
      size = baseSize + 2;
      spaceBefore = 8;
      spaceAfter = 4;
    } else if (block.kind === 'subheading') {
      font = boldFont;
      size = baseSize + 0.5;
      spaceBefore = 5;
      spaceAfter = 2;
    } else if (block.kind === 'bullet') {
      indent = 12;
      prefix = '- ';
      spaceAfter = 3;
    }

    cursorY -= spaceBefore;
    const sanitized = sanitizeForWinAnsi(prefix + block.text, font);
    if (sanitized.replaced) hadUnsupportedUnicode = true;

    const lines = wrapLines(sanitized.text, font, size, maxWidth - indent);
    const step = size * lineMult;

    for (const line of lines) {
      ensureRoom(step + 2);
      if (line) {
        page.drawText(line, {
          x: margins.left + indent,
          y: cursorY - size,
          size,
          font,
          color
        });
      }
      cursorY -= step;
    }

    if (block.kind === 'heading') {
      ensureRoom(6);
      page.drawLine({
        start: { x: margins.left, y: cursorY - 1 },
        end: { x: width - margins.right, y: cursorY - 1 },
        thickness: 0.6,
        color: ruleColor
      });
      cursorY -= 5;
    }

    cursorY -= spaceAfter;
  }

  const allPages = doc.getPages();
  const total = allPages.length;
  allPages.forEach((pg, index) => {
    if (opts.headerText) {
      const h = sanitizeForWinAnsi(opts.headerText, bodyFont);
      if (h.replaced) hadUnsupportedUnicode = true;
      pg.drawText(h.text, {
        x: margins.left,
        y: height - Math.max(20, margins.top * 0.55),
        size: 8.5,
        font: bodyFont,
        color: muted
      });
    }

    if (opts.footerText || opts.showPageNumbers) {
      const parts: string[] = [];
      if (opts.footerText) parts.push(opts.footerText);
      if (opts.showPageNumbers) parts.push(`Page ${index + 1} of ${total}`);
      const f = sanitizeForWinAnsi(parts.join('  |  '), bodyFont);
      if (f.replaced) hadUnsupportedUnicode = true;
      const textWidth = bodyFont.widthOfTextAtSize(f.text, 8.5);
      pg.drawText(f.text, {
        x: Math.max(margins.left, width - margins.right - textWidth),
        y: Math.max(18, margins.bottom * 0.45),
        size: 8.5,
        font: bodyFont,
        color: muted
      });
    }
  });

  const bytes = await doc.save();
  return { bytes, pageCount: total, hadUnsupportedUnicode };
}
