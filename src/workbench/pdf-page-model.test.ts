import { describe, expect, it, vi } from 'vitest';
import { pathToFileURL } from 'node:url';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';

vi.mock('pdfjs-dist', async () => await import('pdfjs-dist/legacy/build/pdf.mjs'));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({
  default: pathToFileURL(process.cwd() + '/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs').href
}));

import { pdfOrganizerTool } from '../tools/pdf-organizer';
import {
  A4_SIZE_PT,
  OrganizerHistory,
  createInitialOrganizerState,
  deleteSelectedPages,
  duplicateSelectedPages,
  effectiveRotation,
  exportOrganizedPdf,
  insertBlankPageAfter,
  insertDocPagesAfter,
  loadPdfDocumentIntoModel,
  movePageByStep,
  reorderPageByIndex,
  rotateSelectedPages,
  type OrganizerSourceDoc
} from './pdf-page-model';

async function makePdfFile(
  name: string,
  specs: Array<{ w: number; h: number; rot?: number; label?: string }>
): Promise<File> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const s of specs) {
    const p = doc.addPage([s.w, s.h]);
    if (s.rot) p.setRotation(degrees(s.rot));
    if (s.label) p.drawText(s.label, { x: 24, y: s.h - 40, size: 16, font });
  }
  const bytes = new Uint8Array(await doc.save());
  return new File([bytes], name, { type: 'application/pdf' });
}

describe('PDF Page Organizer — model, undo/redo, and export', () => {
  it('supports rotate, delete (blocking delete-all), duplicate, reorder, and insert blank/doc pages', async () => {
    const fileA = await makePdfFile('a.pdf', [
      { w: 300, h: 400, rot: 90, label: 'A1' },
      { w: 612, h: 792, rot: 0, label: 'A2' }
    ]);
    const fileB = await makePdfFile('b.pdf', [{ w: 500, h: 500, rot: 180, label: 'B1' }]);

    const loadedA = await loadPdfDocumentIntoModel(fileA, 'doc-a');
    const loadedB = await loadPdfDocumentIntoModel(fileB, 'doc-b');
    const docs = new Map<string, OrganizerSourceDoc>([
      ['doc-a', loadedA.sourceDoc],
      ['doc-b', loadedB.sourceDoc]
    ]);

    let state = createInitialOrganizerState(loadedA.pages);
    expect(state.pages).toHaveLength(2);
    expect(effectiveRotation(state.pages[0])).toBe(90);

    // Rotate page 1 by +90 -> effective 180
    state = rotateSelectedPages(state, new Set([state.pages[0].id]), 90)!;
    expect(effectiveRotation(state.pages[0])).toBe(180);

    // Cannot delete all pages
    const blocked = deleteSelectedPages(state, new Set(state.pages.map(p => p.id)));
    expect(blocked.blockedDeleteAll).toBe(true);
    expect(blocked.next).toBeNull();

    // Duplicate page 2
    const dup = duplicateSelectedPages(state, new Set([state.pages[1].id]));
    expect(dup.newIds).toHaveLength(1);
    state = dup.next!;
    expect(state.pages).toHaveLength(3);

    // Insert blank page after index 0 (inherits 300x400 size)
    const blankRes = insertBlankPageAfter(state, 0);
    state = blankRes.next!;
    expect(state.pages[1].isBlank).toBe(true);
    expect(state.pages[1].widthPt).toBe(300);
    expect(state.pages[1].heightPt).toBe(400);

    // Insert doc B page at end
    const insDoc = insertDocPagesAfter(state, loadedB.pages, state.pages.length - 1);
    state = insDoc.next!;
    expect(state.pages).toHaveLength(5);

    // Reorder & move
    state = reorderPageByIndex(state, 4, 0)!;
    expect(state.pages[0].docId).toBe('doc-b');
    state = movePageByStep(state, state.pages[0].id, 1)!;
    expect(state.pages[1].docId).toBe('doc-b');

    // Delete one duplicate
    const delOne = deleteSelectedPages(state, new Set([dup.newIds[0]]));
    state = delOne.next!;
    expect(state.pages).toHaveLength(4);

    // Export and verify via pdf-lib AND pdfjs-dist
    const exported = await exportOrganizedPdf(state.pages, docs);
    expect(exported.verified).toBe(true);
    expect(exported.pageCount).toBe(4);

    const outDoc = await PDFDocument.load(exported.bytes);
    expect(outDoc.getPageCount()).toBe(4);
    expect(outDoc.getPage(0).getRotation().angle).toBe(180); // A1 (90 + 90)
    expect(outDoc.getPage(1).getRotation().angle).toBe(180); // B1 (180)
    expect(outDoc.getPage(1).getSize()).toEqual({ width: 500, height: 500 });
    expect(outDoc.getPage(2).getSize()).toEqual({ width: 300, height: 400 }); // Blank inherited A1
  });

  it('uses A4 fallback for blank page when no neighbor exists and enforces 100-step bounded undo/redo', () => {
    const initial = createInitialOrganizerState([]);
    const blankEmpty = insertBlankPageAfter(initial, -1);
    expect(blankEmpty.next?.pages[0].widthPt).toBe(A4_SIZE_PT[0]);
    expect(blankEmpty.next?.pages[0].heightPt).toBe(A4_SIZE_PT[1]);

    const history = new OrganizerHistory(blankEmpty.next!, 100);
    for (let i = 0; i < 120; i++) {
      history.push(rotateSelectedPages(history.current, new Set([history.current.pages[0].id]), 90)!);
    }
    let undoCount = 0;
    while (history.canUndo) {
      history.undo();
      undoCount++;
    }
    expect(undoCount).toBe(100);

    // Branching clears redo stack
    expect(history.canRedo).toBe(true);
    history.push(rotateSelectedPages(history.current, new Set([history.current.pages[0].id]), 90)!);
    expect(history.canRedo).toBe(false);
  });

  it('rejects empty, corrupt, and encrypted PDFs and respects AbortSignal', async () => {
    const empty = new File([], 'empty.pdf', { type: 'application/pdf' });
    await expect(loadPdfDocumentIntoModel(empty, 'e')).rejects.toThrow(/empty/i);

    const corrupt = new File([new TextEncoder().encode('%PDF-1.4\ngarbage')], 'bad.pdf', { type: 'application/pdf' });
    await expect(loadPdfDocumentIntoModel(corrupt, 'b')).rejects.toThrow(/valid PDF|invalid/i);

    const encBytes = new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Encrypt 2 0 R>>endobj\ntrailer<</Root 1 0 R>>');
    const encrypted = new File([encBytes], 'locked.pdf', { type: 'application/pdf' });
    await expect(loadPdfDocumentIntoModel(encrypted, 'enc')).rejects.toThrow(/encrypted|valid PDF/i);

    const controller = new AbortController();
    controller.abort();
    const valid = await makePdfFile('ok.pdf', [{ w: 200, h: 200 }]);
    await expect(loadPdfDocumentIntoModel(valid, 'ok', controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
      message: 'Cancelled'
    });
  });

  it('supports Tool.run(files, options) headless fallback and abort contract', async () => {
    const file = await makePdfFile('headless.pdf', [
      { w: 300, h: 400, rot: 0, label: 'P1' },
      { w: 300, h: 400, rot: 90, label: 'P2' },
      { w: 300, h: 400, rot: 0, label: 'P3' }
    ]);
    const res = await pdfOrganizerTool.run([file], {
      values: { rotation: '90', deletePages: '2' }
    });
    expect(res.outputs[0].name).toBe('organized.pdf');
    const outDoc = await PDFDocument.load(await res.outputs[0].blob.arrayBuffer());
    expect(outDoc.getPageCount()).toBe(2);
    expect(outDoc.getPage(0).getRotation().angle).toBe(90);
    expect(outDoc.getPage(1).getRotation().angle).toBe(90);

    const aborted = new AbortController();
    aborted.abort();
    await expect(pdfOrganizerTool.run([], { values: {}, signal: aborted.signal })).rejects.toMatchObject({
      name: 'AbortError',
      message: 'Cancelled'
    });
  });
});
