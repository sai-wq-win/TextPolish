import type { PDFDict, PDFDocument, PDFPage, PDFRef } from 'pdf-lib';
import { t } from '../i18n';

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
  onProgress?.(t('engine.pdf'));
  return import('pdf-lib');
}

export function hasXmpMetadata(doc: PDFDocument): boolean {
  if (doc.catalog.keys().some(k => k.asString() === '/Metadata')) return true;
  return doc.getPages().some(page => page.node.keys().some(k => k.asString() === '/Metadata'));
}

function deleteMetadataEntry(doc: PDFDocument, dict: PDFDict): void {
  const metaKey = dict.keys().find(k => k.asString() === '/Metadata');
  if (!metaKey) return;
  const metaRef = dict.get(metaKey);
  dict.delete(metaKey);
  if (metaRef && typeof metaRef === 'object' && 'objectNumber' in metaRef) {
    doc.context.delete(metaRef as PDFRef);
  }
}

export function stripPdfMetadata(doc: PDFDocument): void {
  // Remove XMP metadata streams from catalog and pages without adding a static pdf-lib runtime import.
  deleteMetadataEntry(doc, doc.catalog);
  for (const page of doc.getPages()) {
    deleteMetadataEntry(doc, page.node);
  }

  // Clear all standard and custom Info dictionary entries and detach /Info from trailer.
  const infoRef = doc.context.trailerInfo.Info;
  if (infoRef !== undefined) {
    const existingInfo = doc.context.lookup(infoRef);
    if (
      existingInfo &&
      typeof existingInfo === 'object' &&
      'keys' in existingInfo &&
      'delete' in existingInfo
    ) {
      const infoDict = existingInfo as PDFDict;
      for (const key of infoDict.keys()) {
        infoDict.delete(key);
      }
    }
    delete doc.context.trailerInfo.Info;
    if (infoRef && typeof infoRef === 'object' && 'objectNumber' in infoRef) {
      doc.context.delete(infoRef as PDFRef);
    }
  }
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
    throw new Error(t('err.pdfCopyPages', { name: fileName }));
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
      throw new Error(t('err.pdfEncrypted', { name: file.name }));
    }
    throw new Error(t('err.pdfInvalid', { name: file.name }));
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
    throw new FieldValidationError(fieldKey, t('val.pageRangeEmpty'));
  }

  const pages: number[] = [];
  const parts = cleaned.split(',');

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) continue;

    if (part.includes('-')) {
      const bounds = part.split('-').map(s => s.trim());
      if (bounds.length !== 2 || !/^\d+$/.test(bounds[0]) || !/^\d+$/.test(bounds[1])) {
        throw new FieldValidationError(fieldKey, t('val.pageRangeInvalid', { part }));
      }
      const start = Number(bounds[0]);
      const end = Number(bounds[1]);
      if (start < 1 || end < 1 || start > maxPages || end > maxPages) {
        throw new FieldValidationError(
          fieldKey,
          t('val.pageRangeOutOfBounds', { part, maxPages })
        );
      }
      if (start > end) {
        throw new FieldValidationError(fieldKey, t('val.pageRangeReversed', { part }));
      }
      for (let p = start; p <= end; p++) {
        pages.push(p - 1);
      }
    } else {
      if (!/^\d+$/.test(part)) {
        throw new FieldValidationError(fieldKey, t('val.pageNumberInvalid', { part }));
      }
      const pageNum = Number(part);
      if (pageNum < 1 || pageNum > maxPages) {
        throw new FieldValidationError(
          fieldKey,
          t('val.pageNumberMissing', { page: pageNum, maxPages })
        );
      }
      pages.push(pageNum - 1);
    }
  }

  if (!pages.length && !allowEmpty) {
    throw new FieldValidationError(fieldKey, t('val.pageRangeNone'));
  }

  return pages;
}
