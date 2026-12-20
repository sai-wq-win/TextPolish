import { throwIfAborted } from '../utils/pdf-utils';

export const MAX_HISTORY_STEPS = 100;
export const MAX_ORGANIZER_PAGES = 500;
export const A4_SIZE_PT: readonly [number, number] = [595.28, 841.89];

export interface OrganizerPage {
  readonly id: string;
  readonly docId: string;
  readonly docName: string;
  /** 0-based index into source PDF; -1 for blank pages. */
  readonly sourcePageIndex: number;
  /** Existing /Rotate angle from source PDF (0, 90, 180, 270). */
  readonly baseRotation: number;
  /** User-applied extra rotation (0, 90, 180, 270). */
  readonly extraRotation: number;
  readonly isBlank: boolean;
  readonly widthPt: number;
  readonly heightPt: number;
}

export interface OrganizerSourceDoc {
  readonly id: string;
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly pageCount: number;
}

export interface OrganizerState {
  readonly pages: readonly OrganizerPage[];
  readonly changeCount: number;
}

let nextPageUid = 1;
export function createPageUid(): string {
  return `pg-${nextPageUid++}`;
}

export function normalizeRotation(deg: number): number {
  const mod = ((Math.round(deg) % 360) + 360) % 360;
  return mod;
}

export function effectiveRotation(page: Pick<OrganizerPage, 'baseRotation' | 'extraRotation'>): number {
  return normalizeRotation(page.baseRotation + page.extraRotation);
}

export function createInitialOrganizerState(pages: OrganizerPage[]): OrganizerState {
  return {
    pages: [...pages],
    changeCount: 0
  };
}

export class OrganizerHistory {
  private past: OrganizerState[] = [];
  private future: OrganizerState[] = [];
  private present: OrganizerState;
  private readonly maxSteps: number;

  constructor(initial: OrganizerState, maxSteps = MAX_HISTORY_STEPS) {
    this.present = initial;
    this.maxSteps = Math.max(1, maxSteps);
  }

  get current(): OrganizerState {
    return this.present;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  push(next: OrganizerState): OrganizerState {
    this.past.push(this.present);
    if (this.past.length > this.maxSteps) {
      this.past.shift();
    }
    this.present = next;
    this.future = [];
    return this.present;
  }

  undo(): OrganizerState | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push(this.present);
    this.present = prev;
    return this.present;
  }

  redo(): OrganizerState | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(this.present);
    this.present = next;
    return this.present;
  }

  reset(initial: OrganizerState): void {
    this.past = [];
    this.future = [];
    this.present = initial;
  }
}

export function rotateSelectedPages(
  state: OrganizerState,
  selectedIds: ReadonlySet<string>,
  deltaDeg: number
): OrganizerState | null {
  if (selectedIds.size === 0 || state.pages.length === 0) return null;
  let changed = false;
  const pages = state.pages.map(p => {
    if (!selectedIds.has(p.id)) return p;
    changed = true;
    return {
      ...p,
      extraRotation: normalizeRotation(p.extraRotation + deltaDeg)
    };
  });
  if (!changed) return null;
  return { pages, changeCount: state.changeCount + 1 };
}

export function deleteSelectedPages(
  state: OrganizerState,
  selectedIds: ReadonlySet<string>
): { next: OrganizerState | null; blockedDeleteAll: boolean } {
  if (selectedIds.size === 0) return { next: null, blockedDeleteAll: false };
  const remaining = state.pages.filter(p => !selectedIds.has(p.id));
  if (remaining.length === 0) {
    return { next: null, blockedDeleteAll: true };
  }
  if (remaining.length === state.pages.length) {
    return { next: null, blockedDeleteAll: false };
  }
  return {
    next: { pages: remaining, changeCount: state.changeCount + 1 },
    blockedDeleteAll: false
  };
}

export function duplicateSelectedPages(
  state: OrganizerState,
  selectedIds: ReadonlySet<string>,
  maxPages = MAX_ORGANIZER_PAGES
): { next: OrganizerState | null; newIds: string[]; hitPageLimit: boolean } {
  if (selectedIds.size === 0) return { next: null, newIds: [], hitPageLimit: false };
  const nextPages: OrganizerPage[] = [];
  const newIds: string[] = [];
  let added = 0;

  for (const page of state.pages) {
    nextPages.push(page);
    if (selectedIds.has(page.id)) {
      if (state.pages.length + added + 1 > maxPages) {
        return { next: null, newIds: [], hitPageLimit: true };
      }
      const copyId = createPageUid();
      newIds.push(copyId);
      nextPages.push({ ...page, id: copyId });
      added++;
    }
  }
  if (added === 0) return { next: null, newIds: [], hitPageLimit: false };
  return {
    next: { pages: nextPages, changeCount: state.changeCount + 1 },
    newIds,
    hitPageLimit: false
  };
}

export function reorderPageByIndex(
  state: OrganizerState,
  fromIndex: number,
  toIndex: number
): OrganizerState | null {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= state.pages.length ||
    toIndex >= state.pages.length ||
    fromIndex === toIndex
  ) {
    return null;
  }
  const pages = [...state.pages];
  const [moved] = pages.splice(fromIndex, 1);
  pages.splice(toIndex, 0, moved);
  return { pages, changeCount: state.changeCount + 1 };
}

export function movePageByStep(
  state: OrganizerState,
  pageId: string,
  delta: -1 | 1
): OrganizerState | null {
  const idx = state.pages.findIndex(p => p.id === pageId);
  if (idx === -1) return null;
  return reorderPageByIndex(state, idx, idx + delta);
}

export function insertBlankPageAfter(
  state: OrganizerState,
  afterIndex: number,
  maxPages = MAX_ORGANIZER_PAGES
): { next: OrganizerState | null; newPage: OrganizerPage | null; hitPageLimit: boolean } {
  if (state.pages.length + 1 > maxPages) {
    return { next: null, newPage: null, hitPageLimit: true };
  }
  const clampedIdx = Math.max(-1, Math.min(state.pages.length - 1, afterIndex));
  const refPage = clampedIdx >= 0 ? state.pages[clampedIdx] : state.pages[0];
  const widthPt = refPage ? refPage.widthPt : A4_SIZE_PT[0];
  const heightPt = refPage ? refPage.heightPt : A4_SIZE_PT[1];

  const blank: OrganizerPage = {
    id: createPageUid(),
    docId: '__blank__',
    docName: 'Blank',
    sourcePageIndex: -1,
    baseRotation: 0,
    extraRotation: 0,
    isBlank: true,
    widthPt,
    heightPt
  };

  const pages = [...state.pages];
  pages.splice(clampedIdx + 1, 0, blank);
  return {
    next: { pages, changeCount: state.changeCount + 1 },
    newPage: blank,
    hitPageLimit: false
  };
}

export function insertDocPagesAfter(
  state: OrganizerState,
  incomingPages: OrganizerPage[],
  afterIndex: number,
  maxPages = MAX_ORGANIZER_PAGES
): { next: OrganizerState | null; hitPageLimit: boolean } {
  if (incomingPages.length === 0) return { next: null, hitPageLimit: false };
  if (state.pages.length + incomingPages.length > maxPages) {
    return { next: null, hitPageLimit: true };
  }
  const clampedIdx = Math.max(-1, Math.min(state.pages.length - 1, afterIndex));
  const pages = [...state.pages];
  pages.splice(clampedIdx + 1, 0, ...incomingPages);
  return {
    next: { pages, changeCount: state.changeCount + 1 },
    hitPageLimit: false
  };
}

export async function loadPdfDocumentIntoModel(
  file: File,
  docId: string,
  signal?: AbortSignal
): Promise<{ sourceDoc: OrganizerSourceDoc; pages: OrganizerPage[] }> {
  throwIfAborted(signal);
  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty (0 bytes).`);
  }
  const { loadPdfSafely } = await import('../utils/pdf-utils');
  const doc = await loadPdfSafely(file, undefined, { signal, updateMetadata: false });
  throwIfAborted(signal);

  const pageCount = doc.getPageCount();
  if (pageCount === 0) {
    throw new Error(`"${file.name}" has no pages.`);
  }
  if (pageCount > MAX_ORGANIZER_PAGES) {
    throw new Error(`"${file.name}" has ${pageCount} pages, exceeding the ${MAX_ORGANIZER_PAGES}-page limit.`);
  }

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  throwIfAborted(signal);

  const pages: OrganizerPage[] = [];
  for (let i = 0; i < pageCount; i++) {
    const p = doc.getPage(i);
    const { width, height } = p.getSize();
    const baseRot = normalizeRotation(p.getRotation().angle);
    pages.push({
      id: createPageUid(),
      docId,
      docName: file.name,
      sourcePageIndex: i,
      baseRotation: baseRot,
      extraRotation: 0,
      isBlank: false,
      widthPt: width,
      heightPt: height
    });
  }

  return {
    sourceDoc: { id: docId, name: file.name, bytes: rawBytes, pageCount },
    pages
  };
}

export interface ExportOrganizedPdfResult {
  blob: Blob;
  bytes: Uint8Array;
  pageCount: number;
  verified: boolean;
}

export async function verifyPdfPageCountWithPdfJs(
  bytes: Uint8Array,
  expectedPageCount: number,
  signal?: AbortSignal
): Promise<boolean> {
  throwIfAborted(signal);
  const { loadPdfJs, BundledCMapReaderFactory } = await import('../utils/pdfjs-loader');
  const pdfjs = await loadPdfJs();
  throwIfAborted(signal);

  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    CMapReaderFactory: BundledCMapReaderFactory as never,
    cMapPacked: true,
    useWorkerFetch: false,
    isEvalSupported: false
  });
  const doc = await task.promise;
  try {
    throwIfAborted(signal);
    return doc.numPages === expectedPageCount;
  } finally {
    await doc.destroy();
  }
}

export async function exportOrganizedPdf(
  pages: readonly OrganizerPage[],
  docs: ReadonlyMap<string, OrganizerSourceDoc>,
  signal?: AbortSignal
): Promise<ExportOrganizedPdfResult> {
  throwIfAborted(signal);
  if (pages.length === 0) {
    throw new Error('Cannot export an empty PDF.');
  }

  const { PDFDocument, degrees } = await import('pdf-lib');
  throwIfAborted(signal);

  const loadedDocs = new Map<string, Awaited<ReturnType<typeof PDFDocument.load>>>();
  for (const page of pages) {
    if (page.isBlank || loadedDocs.has(page.docId)) continue;
    const src = docs.get(page.docId);
    if (!src) throw new Error(`Missing source document "${page.docName}".`);
    const loaded = await PDFDocument.load(src.bytes, { ignoreEncryption: false, updateMetadata: false });
    throwIfAborted(signal);
    loadedDocs.set(page.docId, loaded);
  }

  const outDoc = await PDFDocument.create();
  for (const page of pages) {
    throwIfAborted(signal);
    if (page.isBlank) {
      const blankPage = outDoc.addPage([page.widthPt, page.heightPt]);
      if (page.extraRotation !== 0) {
        blankPage.setRotation(degrees(normalizeRotation(page.extraRotation)));
      }
      continue;
    }
    const srcDoc = loadedDocs.get(page.docId)!;
    const [copied] = await outDoc.copyPages(srcDoc, [page.sourcePageIndex]);
    const finalAngle = effectiveRotation(page);
    copied.setRotation(degrees(finalAngle));
    outDoc.addPage(copied);
  }

  const outBytes = new Uint8Array(await outDoc.save());
  throwIfAborted(signal);

  const verified = await verifyPdfPageCountWithPdfJs(outBytes, pages.length, signal);
  if (!verified) {
    throw new Error(`Exported PDF verification failed: expected ${pages.length} pages.`);
  }

  const blob = new Blob([outBytes], { type: 'application/pdf' });
  return {
    blob,
    bytes: outBytes,
    pageCount: pages.length,
    verified
  };
}
