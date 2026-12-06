import { unzipSync } from 'fflate';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { FieldValidationError } from '../utils/pdf-utils';
import { bibtexCleanerTool } from './bibtex-cleaner';
import { countWordsTool } from './count-words';
import { extractPagesTool } from './extract-pages';
import { imagesToPdfTool } from './images-to-pdf';
import { limitCheckerTool } from './limit-checker';
import { mergePdfsTool } from './merge-pdfs';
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
    doc.setTitle('Secret Draft');
    doc.setAuthor('Jane Researcher');
    const xmpStream = PDFRawStream.of(doc.context.obj({ Type: 'Metadata', Subtype: 'XML' }), new Uint8Array([60, 120, 62]));
    const xmpRef = doc.context.register(xmpStream);
    doc.catalog.set(PDFName.of('Metadata'), xmpRef);
  }
  const bytes = await doc.save();
  return new File([bytes.slice().buffer], name, { type: 'application/pdf' });
}

async function makeZeroPagePdfFile(name: string): Promise<File> {
  // Minimal valid PDF 1.4 with /Count 0 pages (pdf-lib's save() auto-adds a blank page when 0 pages exist).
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

describe('tool audit regression tests', () => {
  it('strips both PDF Info dictionary and XMP Metadata stream, avoiding ZIP name collisions', async () => {
    const pdfA = await makePdfFile('paper.pdf', 1, true);
    const pdfB = await makePdfFile('paper.pdf', 2, true);

    const result = await removePdfMetadataTool.run([pdfA, pdfB], { values: {} });
    expect(result.previewText).toContain('XMP stream: present (removed)');
    expect(result.outputs[0].name).toBe('cleaned-pdfs.zip');

    const zipBytes = new Uint8Array(await result.outputs[0].blob.arrayBuffer());
    const entries = unzipSync(zipBytes);
    expect(Object.keys(entries)).toEqual(['paper-clean.pdf', 'paper-clean-2.pdf']);

    const cleanedDoc = await PDFDocument.load(entries['paper-clean.pdf']);
    expect(cleanedDoc.getAuthor() ?? '').toBe('');
    expect(cleanedDoc.getTitle() ?? '').toBe('');
    expect(cleanedDoc.catalog.has(PDFName.of('Metadata'))).toBe(false);
  });

  it('rejects 0-page PDFs cleanly across page manipulation tools', async () => {
    const emptyPdf = await makeZeroPagePdfFile('empty.pdf');

    await expect(extractPagesTool.run([emptyPdf], { values: { pageRange: '1' } })).rejects.toThrow(/0 pages/i);
    await expect(splitPdfTool.run([emptyPdf], { values: {} })).rejects.toThrow(/0 pages/i);
    await expect(rotateDeletePagesTool.run([emptyPdf], { values: { rotation: '90', deleteRange: '' } })).rejects.toThrow(/0 pages/i);
    await expect(reorderPagesTool.run([emptyPdf], { values: { orderRange: '1', allowSubset: false } })).rejects.toThrow(/0 pages/i);
  });

  it('rejects malformed or 0-byte PDFs safely', async () => {
    const bad = new File([new Uint8Array([1, 2, 3])], 'broken.pdf', { type: 'application/pdf' });
    const zero = new File([], 'zero.pdf', { type: 'application/pdf' });

    await expect(mergePdfsTool.run([bad, zero], { values: {} })).rejects.toThrow(/corrupted or is not a valid PDF/i);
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
    expect(res.summary).toContain('Sorted 2 references');
    expect(res.summary).toContain('1 near-duplicate pair');
    const outText = await res.outputs[0].blob.text();
    expect(outText).not.toContain('@article');
  });

  it('deduplicates non-Latin BibTeX titles cleanly in bibtex-cleaner', async () => {
    const bib = new File(
      [
        `@article{k2, author={A}, title={日本語のタイトル}, year={2023}}
         @article{k1, author={B}, title={日本語のタイトル}, year={2024}}`
      ],
      'cjk.bib',
      { type: 'text/plain' }
    );
    const res = await bibtexCleanerTool.run([bib], { values: {} });
    expect(res.summary).toContain('1 duplicate removed');
  });

  it('uses safe Markdown fences when diffing Markdown files containing triple backticks', async () => {
    const f1 = new File(['Intro\n```js\nconsole.log(1)\n```'], 'a.md', { type: 'text/markdown' });
    const f2 = new File(['Intro\n```js\nconsole.log(2)\n```'], 'b.md', { type: 'text/markdown' });
    const res = await textDiffTool.run([f1, f2], { values: {} });
    const md = await res.outputs[0].blob.text();
    expect(md).toContain('````diff');
  });

  it('validates positive integer limits and redaction toggles', async () => {
    const txt = new File(['Some sample text.'], 'note.txt', { type: 'text/plain' });
    await expect(countWordsTool.run([txt], { values: { wordLimit: '-5' } })).rejects.toThrow(FieldValidationError);
    await expect(limitCheckerTool.run([txt], { values: { limitType: 'words', limitValue: '10.5' } })).rejects.toThrow(FieldValidationError);
    await expect(redactHelperTool.run([txt], { values: { emails: false, phones: false, ids: false } })).rejects.toThrow(/at least one/i);
  });

  it('packages mixed text and PDF files into submission-pack.zip', async () => {
    const txt = new File(['  Hello   world  '], 'notes.txt', { type: 'text/plain' });
    const pdf = await makePdfFile('paper.pdf', 1, true);
    const res = await submissionPackTool.run([txt, pdf], {
      values: { cleanText: true, mergePdfs: true, stripMetadata: true }
    });
    const zipEntries = unzipSync(new Uint8Array(await res.outputs[0].blob.arrayBuffer()));
    expect(Object.keys(zipEntries)).toContain('notes-cleaned.txt');
    expect(Object.keys(zipEntries)).toContain('paper-clean.pdf');
    expect(Object.keys(zipEntries)).toContain('manifest.txt');
  });
});
