import type { PDFArray, PDFDict, PDFDocument, PDFPage, PDFRef } from 'pdf-lib';
import { t } from '../i18n';

export class FieldValidationError extends Error {
  readonly fieldKey: string;

  constructor(fieldKey: string, message: string) {
    super(message);
    this.name = 'FieldValidationError';
    this.fieldKey = fieldKey;
  }
}

export interface StripMetadataSummary {
  xmpStreamsRemoved: number;
  pieceInfoRemoved: number;
  attachmentsRemoved: number;
  annotationMetaRemoved: number;
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new Error('Cancelled');
  }
}

export function yieldToUI(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

export async function loadPdfLib(onProgress?: (message: string) => void) {
  onProgress?.(t('engine.pdf'));
  return import('pdf-lib');
}

function asDict(doc: PDFDocument, obj: unknown): PDFDict | undefined {
  const resolved = obj && typeof obj === 'object' && 'objectNumber' in obj
    ? doc.context.lookup(obj as PDFRef)
    : obj;
  if (!resolved || typeof resolved !== 'object') return undefined;
  // Check PDFDict (which has .lookup) before PDFStream (which wraps a PDFDict in .dict).
  // Note: PDFDict itself stores a private JS Map on .dict, which must never be returned here.
  if ('lookup' in resolved && 'keys' in resolved && 'get' in resolved && 'delete' in resolved) {
    return resolved as PDFDict;
  }
  if ('dict' in resolved && (resolved as { dict?: unknown }).dict && typeof (resolved as { dict: unknown }).dict === 'object') {
    const inner = (resolved as { dict: unknown }).dict;
    if (inner && typeof inner === 'object' && 'lookup' in inner && 'keys' in inner && 'delete' in inner) {
      return inner as PDFDict;
    }
  }
  return undefined;
}

function asArray(doc: PDFDocument, obj: unknown): PDFArray | undefined {
  const resolved = obj && typeof obj === 'object' && 'objectNumber' in obj
    ? doc.context.lookup(obj as PDFRef)
    : obj;
  if (
    resolved &&
    typeof resolved === 'object' &&
    'size' in resolved &&
    'get' in resolved &&
    'remove' in resolved &&
    typeof (resolved as PDFArray).size === 'function'
  ) {
    return resolved as PDFArray;
  }
  return undefined;
}

function findDictKey(dict: PDFDict, name: string) {
  return dict.keys().find(k => k.asString() === name);
}

function deleteRefTreeObjects(doc: PDFDocument, rootObj: unknown, visited = new Set<number>()): void {
  if (!rootObj || typeof rootObj !== 'object') return;
  if ('objectNumber' in rootObj) {
    const ref = rootObj as PDFRef;
    if (visited.has(ref.objectNumber)) return;
    visited.add(ref.objectNumber);
    const resolved = doc.context.lookup(ref);
    deleteRefTreeObjects(doc, resolved, visited);
    doc.context.delete(ref);
    return;
  }
  const dict = asDict(doc, rootObj);
  if (dict) {
    for (const key of dict.keys()) {
      const k = key.asString();
      // Never walk back up page/catalog structural pointers if encountered
      if (k === '/Parent' || k === '/P') continue;
      deleteRefTreeObjects(doc, dict.get(key), visited);
    }
    return;
  }
  const arr = asArray(doc, rootObj);
  if (arr) {
    for (let i = 0; i < arr.size(); i++) {
      deleteRefTreeObjects(doc, arr.get(i), visited);
    }
  }
}

export function countEmbeddedAttachments(doc: PDFDocument): number {
  let count = 0;
  const namesKey = findDictKey(doc.catalog, '/Names');
  const namesDict = namesKey ? asDict(doc, doc.catalog.get(namesKey)) : undefined;
  const embKey = namesDict ? findDictKey(namesDict, '/EmbeddedFiles') : undefined;
  if (embKey) count += 1;

  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    const dict = asDict(doc, obj);
    if (!dict) continue;
    if (findDictKey(dict, '/AF')) count += 1;
    const subKey = findDictKey(dict, '/Subtype');
    const subVal = subKey ? dict.get(subKey) : undefined;
    if (subVal && subVal.toString() === '/FileAttachment') count += 1;
  }
  return count;
}

export function hasXmpMetadata(doc: PDFDocument): boolean {
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    const dict = asDict(doc, obj);
    if (!dict) continue;
    if (findDictKey(dict, '/Metadata')) return true;
    const typeKey = findDictKey(dict, '/Type');
    if (typeKey && dict.get(typeKey)?.toString() === '/Metadata') return true;
  }
  return false;
}

function deleteMetadataEntry(doc: PDFDocument, dict: PDFDict, deletedRefs?: Set<number>): boolean {
  const metaKey = findDictKey(dict, '/Metadata');
  if (!metaKey) return false;
  const metaRef = dict.get(metaKey);
  dict.delete(metaKey);
  if (metaRef && typeof metaRef === 'object' && 'objectNumber' in metaRef) {
    const ref = metaRef as PDFRef;
    deletedRefs?.add(ref.objectNumber);
    doc.context.delete(ref);
  }
  return true;
}

export function stripPdfMetadata(doc: PDFDocument): StripMetadataSummary {
  const summary: StripMetadataSummary = {
    xmpStreamsRemoved: 0,
    pieceInfoRemoved: 0,
    attachmentsRemoved: 0,
    annotationMetaRemoved: 0
  };
  const deletedMetaRefs = new Set<number>();

  // 1. Strip XMP /Metadata references and standalone /Type /Metadata streams,
  // plus private application /PieceInfo and /AF (Associated Files) across all objects.
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (deletedMetaRefs.has(ref.objectNumber)) continue;
    const dict = asDict(doc, obj);
    if (!dict) continue;

    if (deleteMetadataEntry(doc, dict, deletedMetaRefs)) {
      summary.xmpStreamsRemoved += 1;
    }

    const typeKey = findDictKey(dict, '/Type');
    if (typeKey && dict.get(typeKey)?.toString() === '/Metadata') {
      doc.context.delete(ref);
      deletedMetaRefs.add(ref.objectNumber);
      summary.xmpStreamsRemoved += 1;
      continue;
    }

    const pieceKey = findDictKey(dict, '/PieceInfo');
    if (pieceKey) {
      const pieceRef = dict.get(pieceKey);
      dict.delete(pieceKey);
      deleteRefTreeObjects(doc, pieceRef);
      summary.pieceInfoRemoved += 1;
    }

    const afKey = findDictKey(dict, '/AF');
    if (afKey) {
      const afRef = dict.get(afKey);
      dict.delete(afKey);
      deleteRefTreeObjects(doc, afRef);
      summary.attachmentsRemoved += 1;
    }
  }

  // 2. Strip /Names -> /EmbeddedFiles attachment trees from catalog.
  const namesKey = findDictKey(doc.catalog, '/Names');
  if (namesKey) {
    const namesVal = doc.catalog.get(namesKey);
    const namesDict = asDict(doc, namesVal);
    const embKey = namesDict ? findDictKey(namesDict, '/EmbeddedFiles') : undefined;
    if (namesDict && embKey) {
      const embRef = namesDict.get(embKey);
      namesDict.delete(embKey);
      deleteRefTreeObjects(doc, embRef);
      summary.attachmentsRemoved += 1;
      if (namesDict.keys().length === 0) {
        doc.catalog.delete(namesKey);
        if (namesVal && typeof namesVal === 'object' && 'objectNumber' in namesVal) {
          doc.context.delete(namesVal as PDFRef);
        }
      }
    }
  }

  // 3. Scrub per-page annotations: remove /FileAttachment annotations completely and
  // strip identifying author (/T), /CreationDate, and /M fields while preserving /Link URLs.
  for (const page of doc.getPages()) {
    const annotsKey = findDictKey(page.node, '/Annots');
    if (!annotsKey) continue;
    const annotsArr = asArray(doc, page.node.get(annotsKey));
    if (!annotsArr) continue;

    for (let i = annotsArr.size() - 1; i >= 0; i--) {
      const entryRef = annotsArr.get(i);
      const annotDict = asDict(doc, entryRef);
      if (!annotDict) continue;
      const subKey = findDictKey(annotDict, '/Subtype');
      const subtype = subKey ? annotDict.get(subKey)?.toString() : undefined;

      if (subtype === '/FileAttachment') {
        annotsArr.remove(i);
        deleteRefTreeObjects(doc, entryRef);
        summary.attachmentsRemoved += 1;
        continue;
      }

      if (subtype !== '/Link') {
        let strippedHere = false;
        // Preserve interactive form field names (/T on /Widget) while scrubbing markup annotation authors/timestamps/rich-text bodies.
        const propNames =
          subtype === '/Widget' ? ['/CreationDate', '/M'] : ['/T', '/CreationDate', '/M', '/RC'];
        for (const propName of propNames) {
          const propKey = findDictKey(annotDict, propName);
          if (propKey) {
            const propVal = annotDict.get(propKey);
            annotDict.delete(propKey);
            deleteRefTreeObjects(doc, propVal);
            strippedHere = true;
          }
        }
        if (strippedHere) {
          summary.annotationMetaRemoved += 1;
        }
      }
    }

    if (annotsArr.size() === 0) {
      page.node.delete(annotsKey);
    }
  }

  // 4. Clear all standard and custom Info dictionary entries and detach /Info from trailer.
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

  return summary;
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
  onProgress?: (message: string) => void,
  loadOptions?: { updateMetadata?: boolean }
): Promise<PDFDocument> {
  const { PDFDocument } = await loadPdfLib(onProgress);
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength === 0) {
    throw new Error(t('err.emptyFile', { name: file.name }));
  }
  try {
    return await PDFDocument.load(bytes, {
      ignoreEncryption: false,
      updateMetadata: loadOptions?.updateMetadata ?? false
    });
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
