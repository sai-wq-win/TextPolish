import { PDFName, type PDFDocument, type PDFPage } from 'pdf-lib';

export class FieldValidationError extends Error {
  readonly fieldKey: string;

  constructor(fieldKey: string, message: string) {
    super(message);
    this.name = 'FieldValidationError';
    this.fieldKey = fieldKey;
  }
}

export function yieldToUI(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

export async function loadPdfLib(onProgress?: (message: string) => void) {
  onProgress?.('Loading PDF engine…');
  return import('pdf-lib');
}

export function hasXmpMetadata(doc: PDFDocument): boolean {
  return doc.catalog.has(PDFName.of('Metadata'));
}

export function stripPdfMetadata(doc: PDFDocument): void {
  doc.setTitle('');
  doc.setAuthor('');
  doc.setSubject('');
  doc.setKeywords([]);
  doc.setCreator('');
  doc.setProducer('');
  doc.setCreationDate(new Date(0));
  doc.setModificationDate(new Date(0));
  doc.catalog.delete(PDFName.of('Metadata'));
}

export async function copyPagesSafely(
  target: PDFDocument,
  source: PDFDocument,
  indices: number[],
  fileName: string
): Promise<PDFPage[]> {
  try {
    return await target.copyPages(source, indices);
  } catch {
    throw new Error(`Could not copy pages from "${fileName}". The PDF structure may be damaged.`);
  }
}

export async function loadPdfSafely(
  file: File,
  onProgress?: (message: string) => void
): Promise<PDFDocument> {
  const { PDFDocument } = await loadPdfLib(onProgress);
  try {
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength === 0) {
      throw new Error('Empty PDF');
    }
    return await PDFDocument.load(bytes, { ignoreEncryption: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('encrypt') || msg.includes('password')) {
      throw new Error(`"${file.name}" is password-protected. Please unlock it first.`);
    }
    throw new Error(`"${file.name}" appears to be corrupted or is not a valid PDF.`);
  }
}

export function parsePageRange(
  input: string,
  maxPages: number,
  options: { allowEmpty?: boolean; fieldKey?: string } = {}
): number[] {
  const { allowEmpty = false, fieldKey = 'pageRange' } = options;
  const cleaned = input.trim();

  if (!cleaned) {
    if (allowEmpty) return [];
    throw new FieldValidationError(
      fieldKey,
      'Please enter a page range (for example: 1-3, 5).'
    );
  }

  const pages: number[] = [];
  const parts = cleaned.split(',');

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) continue;

    if (part.includes('-')) {
      const bounds = part.split('-').map(s => s.trim());
      if (bounds.length !== 2 || !/^\d+$/.test(bounds[0]) || !/^\d+$/.test(bounds[1])) {
        throw new FieldValidationError(
          fieldKey,
          `Invalid range "${part}". Use numbers like "1-3".`
        );
      }
      const start = Number(bounds[0]);
      const end = Number(bounds[1]);
      if (start < 1 || end < 1 || start > maxPages || end > maxPages) {
        throw new FieldValidationError(
          fieldKey,
          `Range "${part}" is out of bounds. This PDF has ${maxPages} page${maxPages === 1 ? '' : 's'}.`
        );
      }
      if (start > end) {
        throw new FieldValidationError(
          fieldKey,
          `Range "${part}" is reversed. Start page must be less than or equal to end page.`
        );
      }
      for (let p = start; p <= end; p++) {
        pages.push(p - 1);
      }
    } else {
      if (!/^\d+$/.test(part)) {
        throw new FieldValidationError(fieldKey, `Invalid page number "${part}".`);
      }
      const pageNum = Number(part);
      if (pageNum < 1 || pageNum > maxPages) {
        throw new FieldValidationError(
          fieldKey,
          `Page ${pageNum} does not exist. This PDF has ${maxPages} page${maxPages === 1 ? '' : 's'}.`
        );
      }
      pages.push(pageNum - 1);
    }
  }

  if (!pages.length && !allowEmpty) {
    throw new FieldValidationError(fieldKey, 'No valid pages were found in that range.');
  }

  return pages;
}
