import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFDict, PDFName, PDFString } from 'pdf-lib';
import { inspectPdfMetadata, loadPdfSafely, sanitizePdfMetadata } from './pdf-utils';

const N = (s: string) => PDFName.of(s);
const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');

/** Builds a PDF carrying private data in every place the sanitiser is supposed to reach. */
async function buildLeakyPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('LEAK-TITLE');
  doc.setAuthor('LEAK-AUTHOR');
  doc.setProducer('LEAK-PRODUCER');
  const page = doc.addPage([300, 300]);
  page.drawText('Visible body text');
  const ctx = doc.context;

  const info = ctx.lookup(ctx.trailerInfo.Info!) as PDFDict;
  info.set(N('CustomLeak'), PDFString.of('LEAK-CUSTOM-INFO'));

  const xmp = (marker: string) =>
    ctx.register(ctx.stream(`<x:xmpmeta>${marker}</x:xmpmeta>`, { Type: 'Metadata', Subtype: 'XML' }));
  doc.catalog.set(N('Metadata'), xmp('LEAK-XMP-CATALOG'));
  page.node.set(N('Metadata'), xmp('LEAK-XMP-PAGE'));

  doc.catalog.set(N('PieceInfo'), ctx.obj({ App: { Private: PDFString.of('LEAK-PIECEINFO-CATALOG') } }));
  page.node.set(N('PieceInfo'), ctx.obj({ App: { Private: PDFString.of('LEAK-PIECEINFO-PAGE') } }));

  // Uncompressed embedded file so the payload is greppable in the output bytes.
  const payload = ctx.register(ctx.stream('LEAK-ATTACHMENT-PAYLOAD', { Type: 'EmbeddedFile' }));
  const filespec = ctx.register(ctx.obj({ Type: 'Filespec', F: PDFString.of('secret.txt'), EF: { F: payload } }));
  doc.catalog.set(N('Names'), ctx.obj({ EmbeddedFiles: { Names: [PDFString.of('secret.txt'), filespec] } }));
  doc.catalog.set(N('AF'), ctx.obj([filespec]));

  const attachAnnot = ctx.register(
    ctx.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [0, 0, 10, 10], FS: filespec, T: PDFString.of('LEAK-ATT-ANNOT') })
  );
  const note = ctx.register(
    ctx.obj({
      Type: 'Annot', Subtype: 'Text', Rect: [10, 10, 30, 30],
      T: PDFString.of('LEAK-ANNOT-AUTHOR'), Subj: PDFString.of('LEAK-ANNOT-SUBJ'),
      M: PDFString.of('D:20200101000000Z'), Contents: PDFString.of('comment body')
    })
  );
  const widget = ctx.register(
    ctx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Tx', T: PDFString.of('field_name'), Rect: [40, 40, 90, 60] })
  );
  page.node.set(N('Annots'), ctx.obj([attachAnnot, note, widget]));

  const form = ctx.register(
    ctx.stream('q Q', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 10, 10], Metadata: xmp('LEAK-XMP-XOBJECT') })
  );
  page.node.set(N('Resources'), ctx.obj({ XObject: { Fm1: form } }));

  // Object that nothing references, as left behind by deleted content in incremental updates.
  ctx.register(ctx.stream('LEAK-ORPHAN-OBJECT', {}));

  return doc.save({ useObjectStreams: false });
}

async function sanitized() {
  const original = await buildLeakyPdf();
  const doc = await PDFDocument.load(original, { updateMetadata: false });
  const report = await sanitizePdfMetadata(doc);
  const out = await doc.save({ useObjectStreams: false });
  return { original, out, report };
}

describe('sanitizePdfMetadata', () => {
  it('fixture really contains the private data (guards against a vacuous test)', async () => {
    const original = text(await buildLeakyPdf());
    for (const marker of [
      'LEAK-XMP-CATALOG', 'LEAK-XMP-PAGE', 'LEAK-XMP-XOBJECT', 'LEAK-PIECEINFO-CATALOG', 'LEAK-PIECEINFO-PAGE',
      'LEAK-ATTACHMENT-PAYLOAD', 'LEAK-ANNOT-AUTHOR', 'LEAK-ANNOT-SUBJ', 'LEAK-CUSTOM-INFO', 'LEAK-ORPHAN-OBJECT'
    ]) {
      expect(original, marker).toContain(marker);
    }
  });

  it('removes XMP, PieceInfo, attachments, annotation identity fields and orphans from the saved bytes', async () => {
    const { out } = await sanitized();
    const result = text(out);
    for (const marker of [
      'LEAK-XMP-CATALOG', 'LEAK-XMP-PAGE', 'LEAK-XMP-XOBJECT', 'LEAK-PIECEINFO-CATALOG', 'LEAK-PIECEINFO-PAGE',
      'LEAK-ATTACHMENT-PAYLOAD', 'LEAK-ATT-ANNOT', 'LEAK-ANNOT-AUTHOR', 'LEAK-ANNOT-SUBJ', 'LEAK-CUSTOM-INFO',
      'LEAK-ORPHAN-OBJECT', 'secret.txt'
    ]) {
      expect(result, marker).not.toContain(marker);
    }
    expect(result).not.toMatch(/\/Info\b/);
    expect(result).not.toMatch(/\/ID\s*\[/);
    expect(result).not.toContain('/EmbeddedFiles');
  });

  it('removes Info entries (also hex-encoded ones) so the title and author are gone on reload', async () => {
    const { out } = await sanitized();
    const reloaded = await PDFDocument.load(out, { updateMetadata: false });
    expect(reloaded.getTitle()).toBeUndefined();
    expect(reloaded.getAuthor()).toBeUndefined();
    expect(reloaded.getProducer()).toBeUndefined();
  });

  it('keeps the document valid: page count, page text and comment text survive; form field names are not deleted', async () => {
    const { out, report } = await sanitized();
    const result = text(out);
    const reloaded = await PDFDocument.load(out, { updateMetadata: false });
    expect(reloaded.getPageCount()).toBe(1);
    expect(reloaded.getPage(0).node.has(N('Contents'))).toBe(true);
    expect(result).toContain('comment body');
    expect(result).toContain('field_name');
    expect(report.annotationsWithTextKept).toBe(1);
    expect(report.fileAttachmentAnnotationsRemoved).toBe(1);
    expect(report.embeddedFilesRemoved).toBe(1);
    expect(report.unreferencedObjectsDropped).toBeGreaterThan(0);
  });

  it('is idempotent', async () => {
    const { out } = await sanitized();
    const again = await PDFDocument.load(out, { updateMetadata: false });
    const report = await sanitizePdfMetadata(again);
    expect(report.xmpStreamsRemoved + report.pieceInfoRemoved + report.embeddedFilesRemoved).toBe(0);
    expect(report.unreferencedObjectsDropped).toBe(0);
  });
});

describe('inspectPdfMetadata / loadPdfSafely', () => {
  it('reports the real Producer instead of pdf-lib overwriting it on load (preview regression)', async () => {
    const original = await buildLeakyPdf();
    const file = new File([original.slice().buffer as ArrayBuffer], 'leaky.pdf', { type: 'application/pdf' });
    const doc = await loadPdfSafely(file, undefined, { updateMetadata: false });
    const found = await inspectPdfMetadata(doc);
    const producer = found.info.find(e => e.key === 'Producer');
    expect(producer?.value).toBe('LEAK-PRODUCER');
    expect(found.info.find(e => e.key === 'CustomLeak')?.value).toBe('LEAK-CUSTOM-INFO');
    expect(found.embeddedFiles).toBe(1);
    expect(found.fileAttachmentAnnotations).toBe(1);
    expect(found.xmpStreams).toBeGreaterThanOrEqual(3);

    const overwritten = await loadPdfSafely(file, undefined, { updateMetadata: true });
    expect(overwritten.getProducer()).not.toBe('LEAK-PRODUCER');
  });

  it('strips old Info author and "deleted" embedded attachment from a real incremental-update PDF byte stream', async () => {
    const rev1Objs = [
      '1 0 obj\n<< /Type /Catalog /Pages 3 0 R /Names 4 0 R >>\nendobj\n',
      '2 0 obj\n<< /Author (OLD-REV1-AUTHOR) /Producer (REV1-PRODUCER) >>\nendobj\n',
      '3 0 obj\n<< /Type /Pages /Kids [5 0 R] /Count 1 >>\nendobj\n',
      '4 0 obj\n<< /EmbeddedFiles 6 0 R >>\nendobj\n',
      '5 0 obj\n<< /Type /Page /Parent 3 0 R /MediaBox [0 0 200 200] >>\nendobj\n',
      '6 0 obj\n<< /Names [(old-rev1-secret.txt) 7 0 R] >>\nendobj\n',
      '7 0 obj\n<< /Type /Filespec /F (old-rev1-secret.txt) /EF << /F 8 0 R >> >>\nendobj\n',
      '8 0 obj\n<< /Type /EmbeddedFile /Length 26 >>\nstream\nLEAK-REV1-ATTACHMENT-BYTES\nendstream\nendobj\n'
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (const o of rev1Objs) {
      offsets.push(Buffer.byteLength(pdf, 'latin1'));
      pdf += o;
    }
    const xref1 = Buffer.byteLength(pdf, 'latin1');
    pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
    for (let i = 1; i < offsets.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 2 0 R >>\nstartxref\n${xref1}\n%%EOF\n`;

    // Revision 2 incremental update supersedes Catalog (without /Names) and Info (/Author), orphaning objects 4,6,7,8.
    const obj1Rev2Off = Buffer.byteLength(pdf, 'latin1');
    pdf += '1 0 obj\n<< /Type /Catalog /Pages 3 0 R >>\nendobj\n';
    const obj2Rev2Off = Buffer.byteLength(pdf, 'latin1');
    pdf += '2 0 obj\n<< /Author (NEW-REV2-AUTHOR) >>\nendobj\n';
    const xref2 = Buffer.byteLength(pdf, 'latin1');
    pdf += `xref\n1 2\n${String(obj1Rev2Off).padStart(10, '0')} 00000 n \n${String(obj2Rev2Off).padStart(10, '0')} 00000 n \n`;
    pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 2 0 R /Prev ${xref1} >>\nstartxref\n${xref2}\n%%EOF\n`;

    const file = new File([Buffer.from(pdf, 'latin1')], 'incremental.pdf', { type: 'application/pdf' });
    const doc = await loadPdfSafely(file, undefined, { updateMetadata: false });
    const report = await sanitizePdfMetadata(doc);
    const cleaned = text(await doc.save({ useObjectStreams: false }));

    expect(cleaned).not.toContain('OLD-REV1-AUTHOR');
    expect(cleaned).not.toContain('NEW-REV2-AUTHOR');
    expect(cleaned).not.toContain('old-rev1-secret.txt');
    expect(cleaned).not.toContain('LEAK-REV1-ATTACHMENT-BYTES');
    expect(report.unreferencedObjectsDropped).toBeGreaterThanOrEqual(4);
    const reloaded = await PDFDocument.load(Buffer.from(cleaned, 'latin1'), { updateMetadata: false });
    expect(reloaded.getPageCount()).toBe(1);
  });
});
