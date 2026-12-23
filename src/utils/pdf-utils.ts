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

/** Explicit classification for expected user-input failures (not runtime bugs). */
export class UserInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserInputError';
  }
}

/** True for cancellation, field validation, and explicitly typed user-input errors. */
export function isExpectedToolError(err: unknown): boolean {
  if (err instanceof FieldValidationError || err instanceof UserInputError) return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
}

export function createAbortError(): Error {
  const error = new Error('Cancelled');
  error.name = 'AbortError';
  return error;
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw createAbortError();
}

export function yieldToUI(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

export async function loadPdfLib(onProgress?: (message: string) => void, signal?: AbortSignal) {
  throwIfAborted(signal);
  onProgress?.(t('engine.pdf'));
  const pdfLib = await import('pdf-lib');
  throwIfAborted(signal);
  return pdfLib;
}

export interface PdfMetadataFindings {
  /** Info dictionary entries (standard and custom) as decoded text. */
  info: Array<{ key: string; value: string }>;
  xmpStreams: number;
  pieceInfo: number;
  embeddedFiles: number;
  fileAttachmentAnnotations: number;
  annotationAuthorFields: number;
  annotationsWithText: number;
}

export interface PdfSanitizeReport {
  infoEntriesRemoved: number;
  xmpStreamsRemoved: number;
  pieceInfoRemoved: number;
  embeddedFilesRemoved: number;
  fileAttachmentAnnotationsRemoved: number;
  annotationAuthorFieldsRemoved: number;
  /** Number of annotations that had at least one identity field removed. */
  annotationsScrubbed: number;
  /** Annotations (comments, notes, highlights) whose visible text was deliberately left in place. */
  annotationsWithTextKept: number;
  unreferencedObjectsDropped: number;
  documentIdRemoved: boolean;
}

type PdfLib = typeof import('pdf-lib');

const KEYS_REMOVED_EVERYWHERE = ['/Metadata', '/PieceInfo', '/AF', '/LastModified'];
// /RC is the rich-text twin of /Contents and can carry author names; viewers fall back to /Contents.
const ANNOT_IDENTITY_KEYS = ['/T', '/Subj', '/M', '/CreationDate', '/RC'];

function name(lib: PdfLib, value: string) {
  return lib.PDFName.of(value.replace(/^\//, ''));
}

function decodeInfoValue(lib: PdfLib, value: unknown): string {
  if (value instanceof lib.PDFString || value instanceof lib.PDFHexString) {
    try {
      return value.decodeText();
    } catch {
      return value.asString();
    }
  }
  return value === undefined || value === null ? '' : String(value);
}

function annotationsOf(lib: PdfLib, doc: PDFDocument, page: PDFPage): Array<{ ref?: PDFRef; dict: PDFDict }> {
  const raw = page.node.lookupMaybe(name(lib, 'Annots'), lib.PDFArray);
  if (!raw) return [];
  const out: Array<{ ref?: PDFRef; dict: PDFDict }> = [];
  for (let i = 0; i < raw.size(); i++) {
    const entry = raw.get(i);
    const dict = doc.context.lookupMaybe(entry, lib.PDFDict);
    if (dict) out.push({ ref: entry instanceof lib.PDFRef ? entry : undefined, dict });
  }
  return out;
}

function embeddedFilesNode(lib: PdfLib, doc: PDFDocument): PDFDict | undefined {
  const names = doc.catalog.lookupMaybe(name(lib, 'Names'), lib.PDFDict);
  return names?.lookupMaybe(name(lib, 'EmbeddedFiles'), lib.PDFDict);
}

function countNameTreeLeaves(lib: PdfLib, node: PDFDict | undefined, depth = 0): number {
  if (!node || depth > 32) return 0;
  const leaf = node.lookupMaybe(name(lib, 'Names'), lib.PDFArray);
  if (leaf) return Math.floor(leaf.size() / 2);
  const kids = node.lookupMaybe(name(lib, 'Kids'), lib.PDFArray);
  if (!kids) return 0;
  let total = 0;
  for (let i = 0; i < kids.size(); i++) {
    total += countNameTreeLeaves(lib, kids.lookupMaybe(i, lib.PDFDict), depth + 1);
  }
  return total;
}

/**
 * Read-only inspection of everything the sanitiser targets. Load the document with
 * `updateMetadata: false` first, otherwise pdf-lib overwrites Creator/Producer/ModDate on load
 * and the report would describe pdf-lib's values instead of the file's.
 */
export async function inspectPdfMetadata(doc: PDFDocument): Promise<PdfMetadataFindings> {
  const lib = await import('pdf-lib');
  const findings: PdfMetadataFindings = {
    info: [],
    xmpStreams: 0,
    pieceInfo: 0,
    embeddedFiles: 0,
    fileAttachmentAnnotations: 0,
    annotationAuthorFields: 0,
    annotationsWithText: 0
  };

  const infoRef = doc.context.trailerInfo.Info;
  const info = infoRef === undefined ? undefined : doc.context.lookupMaybe(infoRef, lib.PDFDict);
  if (info) {
    for (const [key, value] of info.entries()) {
      findings.info.push({ key: key.asString().replace(/^\//, ''), value: decodeInfoValue(lib, doc.context.lookup(value)) });
    }
  }

  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    const dict = obj instanceof lib.PDFStream ? obj.dict : obj instanceof lib.PDFDict ? obj : undefined;
    if (!dict) continue;
    if (dict.has(name(lib, 'Metadata'))) findings.xmpStreams++;
    if (dict.has(name(lib, 'PieceInfo'))) findings.pieceInfo++;
  }
  findings.embeddedFiles = countNameTreeLeaves(lib, embeddedFilesNode(lib, doc));

  for (const page of doc.getPages()) {
    for (const { dict } of annotationsOf(lib, doc, page)) {
      const subtype = dict.lookupMaybe(name(lib, 'Subtype'), lib.PDFName)?.asString();
      if (subtype === '/FileAttachment') findings.fileAttachmentAnnotations++;
      if (subtype !== '/Widget' && ANNOT_IDENTITY_KEYS.some(k => dict.has(name(lib, k)))) {
        findings.annotationAuthorFields++;
      }
      if (subtype !== '/Link' && subtype !== '/Widget' && dict.has(name(lib, 'Contents'))) {
        findings.annotationsWithText++;
      }
    }
  }
  return findings;
}

/**
 * Remove document-level and object-level metadata that pdf-lib can reach, then drop every object
 * that is no longer reachable from the catalog so removed data is not written back by save().
 *
 * What this does NOT do (and the UI must say so): it does not touch page content, visible text,
 * images, form-field values, comment text, fonts, or anything inside encrypted documents.
 */
export async function sanitizePdfMetadata(doc: PDFDocument): Promise<PdfSanitizeReport> {
  const lib = await import('pdf-lib');
  const ctx = doc.context;
  const report: PdfSanitizeReport = {
    infoEntriesRemoved: 0,
    xmpStreamsRemoved: 0,
    pieceInfoRemoved: 0,
    embeddedFilesRemoved: 0,
    fileAttachmentAnnotationsRemoved: 0,
    annotationAuthorFieldsRemoved: 0,
    annotationsScrubbed: 0,
    annotationsWithTextKept: 0,
    unreferencedObjectsDropped: 0,
    documentIdRemoved: false
  };

  // 1. Embedded files: remove the name tree entry and the associated-files arrays.
  const namesDict = doc.catalog.lookupMaybe(name(lib, 'Names'), lib.PDFDict);
  if (namesDict?.has(name(lib, 'EmbeddedFiles'))) {
    report.embeddedFilesRemoved = countNameTreeLeaves(lib, embeddedFilesNode(lib, doc));
    namesDict.delete(name(lib, 'EmbeddedFiles'));
    // An empty /Names dictionary is pointless; other name trees (e.g. /Dests) are left untouched.
    if (namesDict.keys().length === 0) doc.catalog.delete(name(lib, 'Names'));
  }
  doc.catalog.delete(name(lib, 'Collection'));

  // 2. File-attachment annotations are removed; other annotations lose identity fields only.
  for (const page of doc.getPages()) {
    const annots = page.node.lookupMaybe(name(lib, 'Annots'), lib.PDFArray);
    if (!annots) continue;
    for (let i = annots.size() - 1; i >= 0; i--) {
      const dict = ctx.lookupMaybe(annots.get(i), lib.PDFDict);
      if (!dict) continue;
      const subtype = dict.lookupMaybe(name(lib, 'Subtype'), lib.PDFName)?.asString();
      if (subtype === '/FileAttachment') {
        annots.remove(i);
        report.fileAttachmentAnnotationsRemoved++;
        continue;
      }
      // /T on a Widget is the form field's name, not an author: deleting it would break forms.
      if (subtype !== '/Widget') {
        let touched = false;
        for (const key of ANNOT_IDENTITY_KEYS) {
          if (dict.has(name(lib, key))) {
            dict.delete(name(lib, key));
            report.annotationAuthorFieldsRemoved++;
            touched = true;
          }
        }
        if (touched) report.annotationsScrubbed++;
        if (subtype !== '/Link' && dict.has(name(lib, 'Contents'))) {
          report.annotationsWithTextKept++;
        }
      }
    }
  }

  // 3. Strip XMP, PieceInfo, associated files and modification dates from every dictionary,
  //    including streams (fonts, images, form XObjects) and the catalog itself.
  const holders: PDFDict[] = [doc.catalog];
  for (const [, obj] of ctx.enumerateIndirectObjects()) {
    if (obj instanceof lib.PDFStream) holders.push(obj.dict);
    else if (obj instanceof lib.PDFDict) holders.push(obj);
  }
  const seen = new Set<PDFDict>();
  for (const dict of holders) {
    if (seen.has(dict)) continue;
    seen.add(dict);
    for (const key of KEYS_REMOVED_EVERYWHERE) {
      const k = name(lib, key);
      if (!dict.has(k)) continue;
      dict.delete(k);
      if (key === '/Metadata') report.xmpStreamsRemoved++;
      else if (key === '/PieceInfo') report.pieceInfoRemoved++;
    }
  }

  // 4. Info dictionary (standard and custom keys) and the trailer file identifier.
  const infoRef = ctx.trailerInfo.Info;
  if (infoRef !== undefined) {
    const info = ctx.lookupMaybe(infoRef, lib.PDFDict);
    if (info) {
      report.infoEntriesRemoved = info.keys().length;
      for (const key of info.keys()) info.delete(key);
    }
    delete ctx.trailerInfo.Info;
  }
  if (ctx.trailerInfo.ID !== undefined) {
    delete ctx.trailerInfo.ID;
    report.documentIdRemoved = true;
  }

  // 5. Garbage-collect. pdf-lib writes every indirect object it parsed, including objects that
  //    were orphaned by earlier incremental updates, so removing a reference is not enough.
  const rootRef = ctx.trailerInfo.Root;
  if (rootRef instanceof lib.PDFRef) {
    const reachable = new Set<string>();
    const stack: unknown[] = [rootRef];
    while (stack.length) {
      const node = stack.pop();
      if (node instanceof lib.PDFRef) {
        const tag = node.tag;
        if (reachable.has(tag)) continue;
        reachable.add(tag);
        stack.push(ctx.lookup(node));
      } else if (node instanceof lib.PDFStream) {
        stack.push(node.dict);
      } else if (node instanceof lib.PDFDict) {
        for (const value of node.values()) stack.push(value);
      } else if (node instanceof lib.PDFArray) {
        for (let i = 0; i < node.size(); i++) stack.push(node.get(i));
      }
    }
    for (const [ref] of ctx.enumerateIndirectObjects()) {
      if (!reachable.has(ref.tag)) {
        ctx.delete(ref);
        report.unreferencedObjectsDropped++;
      }
    }
  }

  return report;
}

/** Back-compat wrapper used by Submission pack. */
export async function stripPdfMetadata(doc: PDFDocument): Promise<PdfSanitizeReport> {
  return sanitizePdfMetadata(doc);
}

export async function copyPagesSafely(
  target: PDFDocument,
  source: PDFDocument,
  indices: number[],
  fileName: string,
  signal?: AbortSignal
): Promise<PDFPage[]> {
  throwIfAborted(signal);
  try {
    const pages = await target.copyPages(source, indices);
    throwIfAborted(signal);
    return pages;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new Error(t('err.pdfCopyPages', { name: fileName }));
  }
}

export async function loadPdfSafely(
  file: File,
  onProgress?: (message: string) => void,
  loadOptions?: { updateMetadata?: boolean; signal?: AbortSignal }
): Promise<PDFDocument> {
  throwIfAborted(loadOptions?.signal);
  const { PDFDocument } = await loadPdfLib(onProgress, loadOptions?.signal);
  throwIfAborted(loadOptions?.signal);
  const bytes = await file.arrayBuffer();
  throwIfAborted(loadOptions?.signal);
  if (bytes.byteLength === 0) {
    throw new Error(t('err.emptyFile', { name: file.name }));
  }
  try {
    const doc = await PDFDocument.load(bytes, {
      ignoreEncryption: false,
      updateMetadata: loadOptions?.updateMetadata ?? false
    });
    throwIfAborted(loadOptions?.signal);
    // pdf-lib accepts some junk (e.g. a bare "%PDF-1.4" header) and only fails later with a raw
    // TypeError. Touch the page tree here so those files get the normal "invalid PDF" message.
    doc.getPageCount();
    return doc;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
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
