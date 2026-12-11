import { strFromU8, unzipSync } from 'fflate';
import mammoth from 'mammoth';
import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString } from 'pdf-lib';
import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../i18n';
import { FieldValidationError, parsePageRange } from '../utils/pdf-utils';
import { createSimpleDocxBlob, createStructuredDocxBlob } from '../utils/docx-writer';
import { bibtexCleanerTool } from './bibtex-cleaner';
import { citationFormatterTool } from './citation-formatter';
import { cleanTextTool } from './clean-text';
import { countWordsTool } from './count-words';
import { extractPagesTool } from './extract-pages';
import { imagesToPdfTool } from './images-to-pdf';
import { limitCheckerTool } from './limit-checker';
import { mergePdfsTool } from './merge-pdfs';
import { readabilityTool } from './readability';
import { redactHelperTool } from './redact-helper';
import { referenceSorterTool } from './reference-sorter';
import { removePdfMetadataTool } from './remove-pdf-metadata';
import { reorderPagesTool } from './reorder-pages';
import { rotateDeletePagesTool } from './rotate-delete-pages';
import { splitPdfTool } from './split-pdf';
import { submissionPackTool } from './submission-pack';
import { textDiffTool } from './text-diff';

// Minimal valid 1x1 transparent PNG
const TINY_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
  0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82
]);

async function makePdfFile(name: string, pageCount: number, withMeta = false): Promise<File> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    doc.addPage([200, 300]);
  }
  if (withMeta) {
    doc.setTitle('Secret Draft Title');
    doc.setAuthor('Jane Researcher');
    doc.setSubject('Confidential Review');
    doc.setKeywords(['private', 'draft']);
    doc.setCreator('Microsoft Word');
    doc.setProducer('Acrobat Distiller');
    const infoDict = doc.context.lookup(doc.context.trailerInfo.Info);
    if (infoDict instanceof PDFDict) {
      infoDict.set(PDFName.of('Company'), PDFString.of('Secret University Lab'));
    }
    const xmpXml = '<x:xmpmeta><dc:creator>Jane Researcher</dc:creator></x:xmpmeta>';
    const xmpStream = PDFRawStream.of(
      doc.context.obj({ Type: 'Metadata', Subtype: 'XML' }),
      new TextEncoder().encode(xmpXml)
    );
    const xmpRef = doc.context.register(xmpStream);
    doc.catalog.set(PDFName.of('Metadata'), xmpRef);

    // Add catalog PieceInfo, Form XObject XMP stream, attachment, and comment annotation author
    doc.catalog.set(
      PDFName.of('PieceInfo'),
      doc.context.obj({ Word: doc.context.obj({ Private: PDFString.of('WordMacSecretUser') }) })
    );
    const xobjMeta = PDFRawStream.of(
      doc.context.obj({ Type: 'Metadata', Subtype: 'XML' }),
      new TextEncoder().encode('<x:xmpmeta>IllustratorSecretByAlice</x:xmpmeta>')
    );
    const xobjMetaRef = doc.context.register(xobjMeta);
    const formXObj = doc.context.formXObject([], { Metadata: xobjMetaRef });
    const formRef = doc.context.register(formXObj);
    const page0 = doc.getPage(0);
    const resDict = page0.node.Resources();
    if (resDict) {
      resDict.set(PDFName.of('XObject'), doc.context.obj({ Fig1: formRef }));
    }
    await doc.attach(new TextEncoder().encode('Secret attachment body'), 'alice-private-attachment.txt');
    const textAnnotRef = doc.context.register(
      doc.context.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Rect: [10, 10, 30, 30],
        Contents: PDFString.of('Check section 2'),
        T: PDFString.of('Alice ReviewerName'),
        RC: PDFString.of('<?xml version="1.0"?><body><p>Note by AuthorBob</p></body>'),
        CreationDate: PDFString.of('D:20250101120000Z'),
        M: PDFString.of('D:20250102120000Z')
      })
    );
    const widgetAnnotRef = doc.context.register(
      doc.context.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        FT: PDFName.of('Tx'),
        T: PDFString.of('form_field_email'),
        Rect: [15, 40, 90, 60]
      })
    );
    const linkAnnotRef = doc.context.register(
      doc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [40, 40, 100, 60],
        A: doc.context.obj({ Type: 'Action', S: 'URI', URI: PDFString.of('https://example.org') })
      })
    );
    page0.node.set(PDFName.of('Annots'), doc.context.obj([textAnnotRef, widgetAnnotRef, linkAnnotRef]));
  }
  const bytes = await doc.save({ useObjectStreams: false });
  return new File([bytes.slice().buffer], name, { type: 'application/pdf' });
}

async function makeZeroPagePdfFile(name: string): Promise<File> {
  const rawPdf = [
    '%PDF-1.4',
    '1 0 obj',
    '<< /Type /Catalog /Pages 2 0 R >>',
    'endobj',
    '2 0 obj',
    '<< /Type /Pages /Kids [] /Count 0 >>',
    'endobj',
    'xref',
    '0 3',
    '0000000000 65535 f ',
    '0000000009 00000 n ',
    '0000000058 00000 n ',
    'trailer',
    '<< /Size 3 /Root 1 0 R >>',
    'startxref',
    '108',
    '%%EOF',
    ''
  ].join('\n');
  return new File([rawPdf], name, { type: 'application/pdf' });
}

afterEach(() => {
  setLocale('en');
});

describe('tool audit regression tests', () => {
  it('strips Info dictionary (incl. custom keys), timestamps, XMP streams, PieceInfo, attachments, and annotation /RC while preserving /Link & /Widget /T', async () => {
    const pdfA = await makePdfFile('paper.pdf', 1, true);
    const pdfB = await makePdfFile('paper.pdf', 2, true);

    const result = await removePdfMetadataTool.run([pdfA, pdfB], { values: {} });
    expect(result.previewText).toContain('Producer: Acrobat Distiller');
    expect(result.previewText).toMatch(/XMP streams:\s+[2-9]\d* \(removed\)/);
    expect(result.previewText).toContain('Private PieceInfo: 1 (removed)');
    expect(result.previewText).toContain('Attachments:');
    expect(result.previewText).toContain('Annot author/date: 1 (stripped)');
    expect(result.outputs[0].name).toBe('cleaned-pdfs.zip');

    const zipBytes = new Uint8Array(await result.outputs[0].blob.arrayBuffer());
    const entries = unzipSync(zipBytes);
    expect(Object.keys(entries)).toEqual(['paper-clean.pdf', 'paper-clean-2.pdf']);

    const cleanedBytes = entries['paper-clean.pdf'];
    const cleanedDoc = await PDFDocument.load(cleanedBytes, { updateMetadata: false });
    // Assert trailer Info and XMP stream are absent BEFORE calling getters (pdf-lib's getInfoDict lazily registers an empty Info dict).
    expect(cleanedDoc.context.trailerInfo.Info).toBeUndefined();
    expect(cleanedDoc.catalog.has(PDFName.of('Metadata'))).toBe(false);
    expect(cleanedDoc.catalog.has(PDFName.of('PieceInfo'))).toBe(false);
    expect(cleanedDoc.catalog.has(PDFName.of('Names'))).toBe(false);
    expect(cleanedDoc.getAuthor()).toBeUndefined();
    expect(cleanedDoc.getTitle()).toBeUndefined();
    expect(cleanedDoc.getSubject()).toBeUndefined();
    expect(cleanedDoc.getKeywords()).toBeUndefined();
    expect(cleanedDoc.getCreator()).toBeUndefined();
    expect(cleanedDoc.getProducer()).toBeUndefined();
    expect(cleanedDoc.getCreationDate()).toBeUndefined();
    expect(cleanedDoc.getModificationDate()).toBeUndefined();

    // Link URL and Widget /T stay intact while comment author/dates/RC are stripped
    const serializedObjects = cleanedDoc.context
      .enumerateIndirectObjects()
      .map(([ref, obj]) => `${ref}: ${obj.toString()}`)
      .join('\n');
    expect(serializedObjects).toContain('https://example.org');
    expect(serializedObjects).toContain('form_field_email');
    expect(serializedObjects).not.toContain('Alice ReviewerName');
    expect(serializedObjects).not.toContain('AuthorBob');
    expect(serializedObjects).not.toContain('D:20250101');
    expect(serializedObjects).not.toContain('alice-private-attachment');
    expect(serializedObjects).not.toContain('WordMacSecretUser');

    const rawText = new TextDecoder('latin1').decode(cleanedBytes);
    expect(rawText).not.toContain('AuthorBob');
    expect(rawText).not.toContain('Jane Researcher');
    expect(rawText).not.toContain('Secret Draft Title');
    expect(rawText).not.toContain('Secret University Lab');
    expect(rawText).not.toContain('Company');
    expect(rawText).not.toContain('x:xmpmeta');
    expect(rawText).not.toContain('IllustratorSecretByAlice');
    expect(rawText).not.toContain('alice-private-attachment');
    expect(rawText).not.toContain('WordMacSecretUser');
    expect(rawText).not.toContain('Alice ReviewerName');
  });

  it('rejects 0-page PDFs cleanly across page manipulation tools and zero-page merges', async () => {
    const emptyPdf = await makeZeroPagePdfFile('empty.pdf');
    const emptyPdf2 = await makeZeroPagePdfFile('empty2.pdf');

    await expect(extractPagesTool.run([emptyPdf], { values: { pageRange: '1' } })).rejects.toThrow(/0 pages/i);
    await expect(splitPdfTool.run([emptyPdf], { values: {} })).rejects.toThrow(/0 pages/i);
    await expect(mergePdfsTool.run([emptyPdf, emptyPdf2], { values: {} })).rejects.toThrow(/0 pages/i);
    await expect(rotateDeletePagesTool.run([emptyPdf], { values: { rotation: '90', deleteRange: '' } })).rejects.toThrow(/0 pages/i);
    await expect(reorderPagesTool.run([emptyPdf], { values: { orderRange: '1', allowSubset: false } })).rejects.toThrow(/0 pages/i);
  });

  it('rejects malformed, 0-byte, and oversized page-count PDFs safely', async () => {
    const bad = new File([new Uint8Array([1, 2, 3])], 'broken.pdf', { type: 'application/pdf' });
    const zero = new File([], 'zero.pdf', { type: 'application/pdf' });

    await expect(mergePdfsTool.run([bad, zero], { values: {} })).rejects.toThrow(/corrupted or is not a valid PDF/i);
    await expect(mergePdfsTool.run([zero, bad], { values: {} })).rejects.toThrow(/empty \(0 bytes\)/i);

    const bigPdf = await makePdfFile('huge-501.pdf', 501);
    await expect(splitPdfTool.run([bigPdf], { values: {} })).rejects.toThrow(/500/);
  });

  it('executes merge, extract, split, rotate-delete, and reorder PDF tools accurately', async () => {
    const pdf1 = await makePdfFile('one.pdf', 1);
    const pdf2 = await makePdfFile('two.pdf', 3);

    const mergedRes = await mergePdfsTool.run([pdf1, pdf2], { values: {} });
    const mergedDoc = await PDFDocument.load(await mergedRes.outputs[0].blob.arrayBuffer(), {
      updateMetadata: false
    });
    expect(mergedDoc.getPageCount()).toBe(4);

    const extractedRes = await extractPagesTool.run([pdf2], { values: { pageRange: '3, 1' } });
    const extractedDoc = await PDFDocument.load(await extractedRes.outputs[0].blob.arrayBuffer());
    expect(extractedDoc.getPageCount()).toBe(2);

    const splitRes = await splitPdfTool.run([pdf2], { values: {} });
    const splitEntries = unzipSync(new Uint8Array(await splitRes.outputs[0].blob.arrayBuffer()));
    expect(Object.keys(splitEntries)).toEqual(['two-page-1.pdf', 'two-page-2.pdf', 'two-page-3.pdf']);

    const rotRes = await rotateDeletePagesTool.run([pdf2], {
      values: { rotation: '90', deleteRange: '2' }
    });
    const rotDoc = await PDFDocument.load(await rotRes.outputs[0].blob.arrayBuffer());
    expect(rotDoc.getPageCount()).toBe(2);
    expect(rotDoc.getPage(0).getRotation().angle).toBe(90);

    const reorderedRes = await reorderPagesTool.run([pdf2], {
      values: { orderRange: '3, 1, 2', allowSubset: false }
    });
    const reorderedDoc = await PDFDocument.load(await reorderedRes.outputs[0].blob.arrayBuffer());
    expect(reorderedDoc.getPageCount()).toBe(3);
  });

  it('embeds images using magic-byte detection even if extension is mislabelled', async () => {
    const mislabelledPng = new File([TINY_PNG], 'scan.jpg', { type: 'image/jpeg' });
    const res = await imagesToPdfTool.run([mislabelledPng], {
      values: { pageSize: 'fit', margin: '10' }
    });
    expect(res.outputs[0].name).toBe('images.pdf');
    const doc = await PDFDocument.load(await res.outputs[0].blob.arrayBuffer());
    expect(doc.getPageCount()).toBe(1);
  });

  it('runs count-words, clean-text, limit-checker, readability, text-diff, and citation-formatter DOCX output', async () => {
    const md = new File(['# Intro\n\n\u201CHello\u201D   world.\n\n# Methods\n\nSimple clear prose.'], 'draft.md', {
      type: 'text/markdown'
    });

    const wcRes = await countWordsTool.run([md], { values: { wordLimit: '100' } });
    expect(wcRes.previewText).toContain('# Intro: 2 words');
    expect(wcRes.previewText).toContain('# Methods: 3 words');

    const cleanRes = await cleanTextTool.run([md], { values: { format: 'txt' } });
    expect(await cleanRes.outputs[0].blob.text()).toContain('"Hello" world.');

    const limitRes = await limitCheckerTool.run([md], {
      values: { limitType: 'words', limitValue: '10' }
    });
    expect(limitRes.summary).toContain('UNDER limit');

    const readRes = await readabilityTool.run([md], { values: {} });
    expect(readRes.summary).toContain('English only');

    const pdfSample = await makePdfFile('pages.pdf', 3);
    const pdfLimitRes = await limitCheckerTool.run([pdfSample], {
      values: { limitType: 'pages', limitValue: '2' }
    });
    expect(pdfLimitRes.summary).toContain('OVER limit by 1');

    const bib = new File(
      ['@article{smith2024, author={Smith, Jane}, title={Local Tools}, journal={Privacy}, year={2024}}'],
      'refs.bib',
      { type: 'text/plain' }
    );
    const citRes = await citationFormatterTool.run([bib], {
      values: { style: 'apa', format: 'docx', pastedRefs: '' }
    });
    expect(citRes.outputs[0].name).toBe('references-apa.docx');
    const extractedDocx = await mammoth.extractRawText({
      buffer: Buffer.from(await citRes.outputs[0].blob.arrayBuffer())
    });
    expect(extractedDocx.value).toContain('Smith');
    expect(extractedDocx.value).toContain('Local Tools');
  });

  it('handles .bib files and Unicode near-duplicates in reference-sorter', async () => {
    const bib = new File(
      [
        `@article{b1, author={Tanaka, Ken}, title={日本語の学術研究手法に関する比較分析}, year={2024}}
         @article{a1, author={Tanaka, Ken}, title={日本語の学術研究手法に関する比較分析（改訂版）}, year={2024}}
         @article{b1dup, author={Tanaka, Ken}, title={日本語の学術研究手法に関する比較分析}, year={2024}}`
      ],
      'refs.bib',
      { type: 'text/plain' }
    );

    const res = await referenceSorterTool.run([bib], {
      values: { removeExactDuplicates: true, format: 'txt' }
    });
    expect(res.summary).toContain('Sorted 2 reference');
    expect(res.summary).toContain('1 near-duplicate pair');
    const outText = await res.outputs[0].blob.text();
    expect(outText).not.toContain('@article');
  });

  it('deduplicates non-Latin BibTeX titles cleanly in bibtex-cleaner', async () => {
    const bib = new File(
      [
        `@article{k2, author={Tanaka, A}, title={日本語のタイトル}, year={2023}}
         @article{k1, author={Tanaka, A.}, title={日本語のタイトル！}, year={2023}}
         @article{k3, author={Suzuki, B}, title={日本語のタイトル}, year={2024}}`
      ],
      'cjk.bib',
      { type: 'text/plain' }
    );
    const res = await bibtexCleanerTool.run([bib], { values: {} });
    expect(res.summary).toContain('1 duplicates removed');
    // A different author/year with the same title is a different paper and must be kept.
    expect(await res.outputs[0].blob.text()).toContain('@article{k3');
  });

  it('uses safe Markdown fences when diffing Markdown files containing triple backticks', async () => {
    const f1 = new File(['Intro\n```js\nconsole.log(1)\n```'], 'a.md', { type: 'text/markdown' });
    const f2 = new File(['Intro\n```js\nconsole.log(2)\n```'], 'b.md', { type: 'text/markdown' });
    const res = await textDiffTool.run([f1, f2], { values: {} });
    const md = await res.outputs[0].blob.text();
    expect(md).toContain('````diff');
  });

  it('validates positive integer limits and redaction toggles and localises validation errors', async () => {
    const txt = new File(['Some sample text.'], 'note.txt', { type: 'text/plain' });
    await expect(countWordsTool.run([txt], { values: { wordLimit: '-5' } })).rejects.toThrow(FieldValidationError);
    await expect(limitCheckerTool.run([txt], { values: { limitType: 'words', limitValue: '10.5' } })).rejects.toThrow(FieldValidationError);
    await expect(redactHelperTool.run([txt], { values: { emails: false, phones: false, ids: false } })).rejects.toThrow(/at least one/i);

    setLocale('ja');
    expect(() => parsePageRange('', 5)).toThrow(/ページ範囲を入力/);
    setLocale('ar');
    expect(() => parsePageRange('', 5)).toThrow(/يرجى إدخال نطاق صفحات/);
  });

  it('packages mixed text and PDF files into submission-pack.zip with stripped PDF metadata', async () => {
    const txt = new File(['  Hello   world  '], 'notes.txt', { type: 'text/plain' });
    const pdf = await makePdfFile('paper.pdf', 1, true);
    const res = await submissionPackTool.run([txt, pdf], {
      values: { cleanText: true, mergePdfs: true, stripMetadata: true }
    });
    const zipEntries = unzipSync(new Uint8Array(await res.outputs[0].blob.arrayBuffer()));
    expect(Object.keys(zipEntries)).toContain('notes-cleaned.txt');
    expect(Object.keys(zipEntries)).toContain('paper-clean.pdf');
    expect(Object.keys(zipEntries)).toContain('manifest.txt');

    const cleanedDoc = await PDFDocument.load(zipEntries['paper-clean.pdf'], { updateMetadata: false });
    expect(cleanedDoc.context.trailerInfo.Info).toBeUndefined();
    expect(cleanedDoc.catalog.has(PDFName.of('Metadata'))).toBe(false);
  });

  it('disambiguates colliding BibTeX keys across distinct entries, strips invalid DOCX XML control chars, and localizes countWords limit summary', async () => {
    const bib = new File(
      [
        `@article{dup2024, author={A}, title={First Paper}, year={2024}}
         @article{dup2024, author={B}, title={Second Distinct Paper}, year={2025}}`
      ],
      'dupkeys.bib'
    );
    const cleaned = await bibtexCleanerTool.run([bib], { values: {} });
    const outBib = await cleaned.outputs[0].blob.text();
    expect(outBib).toContain('@article{dup2024,');
    expect(outBib).toContain('@article{dup2024-2,');

    const dirtyCslBib = new File(
      ['@article{ctrl2024, author={Lee, Min}, title={Safe\u0000Title}, journal={Privacy}, year={2024}}'],
      'ctrl.bib'
    );
    const docxOut = await citationFormatterTool.run([dirtyCslBib], {
      values: { style: 'apa', format: 'docx', pastedRefs: '' }
    });
    const parsedDocx = await mammoth.extractRawText({
      buffer: Buffer.from(await docxOut.outputs[0].blob.arrayBuffer())
    });
    expect(parsedDocx.value).toContain('SafeTitle');
    expect(parsedDocx.value).not.toContain('\u0000');

    setLocale('ja');
    const wcJa = await countWordsTool.run([new File(['one two'], 'w.txt')], { values: { wordLimit: '1' } });
    expect(wcJa.summary).toContain('上限を');
    expect(wcJa.summary).not.toContain('Over limit by');
  });

  it('normalizes DOI prefixes in reference-sorter and sorts NFKC-equivalent Unicode consistently', async () => {
    const bib = new File(
      [
        '@article{d1, author={Lee, B}, title={Study One}, doi={https://doi.org/10.1000/one}, year={2024}}\n' +
        '@article{d2, author={Adams, A}, title={ﬁrst Study}, doi={doi:10.1000/two}, year={2023}}'
      ],
      'refs.bib'
    );
    const res = await referenceSorterTool.run([bib], { values: { removeExactDuplicates: true, format: 'txt' } });
    const out = await res.outputs[0].blob.text();
    expect(out).not.toContain('https://doi.org/https://doi.org/');
    expect(out).not.toContain('https://doi.org/doi:');
    expect(out).toContain('https://doi.org/10.1000/one');
    expect(out).toContain('https://doi.org/10.1000/two');
    expect(out.indexOf('Adams, A')).toBeLessThan(out.indexOf('Lee, B'));
  });

  it('localizes preview headings and labels across tools when locale is non-English', async () => {
    setLocale('ja');
    const txt = new File(['  Hello   world.  '], 'note.txt', { type: 'text/plain' });
    const pdf = await makePdfFile('sample.pdf', 2, true);
    const png = new File([TINY_PNG], 'dot.png', { type: 'image/png' });
    const bib = new File(['@article{a, author={Smith, A}, title={Paper}, year={2024}}'], 'refs.bib');

    const wc = await countWordsTool.run([txt], { values: {} });
    expect(wc.previewText).not.toContain('OriginLocal3 — Word Count Report');
    expect(wc.previewText).not.toContain('Per-file breakdown:');

    const cl = await cleanTextTool.run([txt], { values: { format: 'txt' } });
    expect(cl.previewText).not.toContain('=== BEFORE (excerpt) ===');

    const td = await textDiffTool.run([txt, txt], { values: {} });
    expect(td.previewText).not.toContain('(Files are identical.)');

    const lc = await limitCheckerTool.run([txt], { values: { limitType: 'words', limitValue: '100' } });
    expect(lc.previewText).not.toContain('OriginLocal3 — Limit Check Report');

    const rb = await readabilityTool.run([txt], { values: {} });
    expect(rb.previewText).not.toContain('OriginLocal3 — Readability Report');

    const rd = await redactHelperTool.run([new File(['test@example.com'], 'r.txt')], {
      values: { emails: true, phones: true, ids: true }
    });
    expect(rd.previewText).not.toContain('Emails masked:');

    const meta = await removePdfMetadataTool.run([pdf], { values: {} });
    expect(meta.previewText).not.toContain('NOT removed: names,');
    expect(meta.previewText).not.toContain('XMP streams:');

    const img = await imagesToPdfTool.run([png], { values: { pageSize: 'a4', margin: '36' } });
    expect(img.previewText).not.toContain('Page size:');

    const bc = await bibtexCleanerTool.run([bib], { values: {} });
    expect(bc.previewText).not.toContain('Entries found:');

    const rs = await referenceSorterTool.run([bib], { values: { removeExactDuplicates: true, format: 'txt' } });
    expect(rs.previewText).not.toContain('Total references:');

    const sp = await splitPdfTool.run([pdf], { values: {} });
    expect(sp.previewText).not.toContain('Archive:');
  });

  it('writes the package relationships content type into generated DOCX archives', async () => {
    const structured = await createStructuredDocxBlob({
      blocks: [
        { kind: 'title', text: 'Resume' },
        { kind: 'paragraph', text: 'Body & <content>' }
      ]
    });
    const simple = await createSimpleDocxBlob('References', ['Smith, J. (2024). Local Tools.']);

    for (const blob of [structured, simple]) {
      const entries = unzipSync(new Uint8Array(await blob.arrayBuffer()));
      const contentTypes = strFromU8(entries['[Content_Types].xml']);
      expect(contentTypes).toContain(
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      );
      expect(contentTypes).not.toContain(
        'application/vnd.openxmlformats-officedocument.relationships+xml'
      );
    }
  });

  it('emitAssetManifest writes manifest and stamps sw.js inside custom Vite build.outDir', async () => {
    const os = await import('node:os');
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { emitAssetManifest } = await import('../../vite.config');

    const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-outdir-'));
    try {
      fs.mkdirSync(path.join(tmpOut, 'assets'), { recursive: true });
      fs.writeFileSync(path.join(tmpOut, 'assets', 'app-123.js'), 'console.log(1);');
      fs.writeFileSync(path.join(tmpOut, 'sw.js'), "const CACHE_NAME = 'textpolish-v5';");

      const plugin = emitAssetManifest();
      const resolvedHook = (plugin as { configResolved?: (c: unknown) => void }).configResolved;
      const closeHook = (plugin as { closeBundle?: () => void }).closeBundle;
      expect(typeof resolvedHook).toBe('function');
      expect(typeof closeHook).toBe('function');

      resolvedHook!({ root: process.cwd(), build: { outDir: tmpOut } });
      closeHook!();

      expect(fs.existsSync(path.join(tmpOut, 'asset-manifest.json'))).toBe(true);
      const manifest = JSON.parse(fs.readFileSync(path.join(tmpOut, 'asset-manifest.json'), 'utf8'));
      expect(manifest.assets).toContain('/assets/app-123.js');
      const swText = fs.readFileSync(path.join(tmpOut, 'sw.js'), 'utf8');
      expect(swText).toMatch(/const CACHE_NAME = 'textpolish-[0-9a-f]{12}';/);
    } finally {
      fs.rmSync(tmpOut, { recursive: true, force: true });
    }
  });
});
