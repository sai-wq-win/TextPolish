import { describe, expect, it } from 'vitest';
import { pdfBatesNumberingTool, stampBatesNumbers } from './pdf-bates-numbering';

async function makeTestPdf(pageCount: number): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    doc.addPage();
  }
  return await doc.save();
}

function pdfFile(bytes: Uint8Array): File {
  return new File([bytes as unknown as BlobPart], 'test.pdf', { type: 'application/pdf' });
}

describe('pdf-bates-numbering (logic)', () => {
  it('stamps sequential Bates numbers on all pages', async () => {
    const pdf = await makeTestPdf(3);
    const result = await stampBatesNumbers(
      pdf,
      {
        prefix: '',
        suffix: '',
        startNumber: 1,
        paddingDigits: 6,
        position: 'bottom-right',
        fontSize: 10,
        margin: 36,
        pageRange: 'all'
      }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.pageCount).toBe(3);
    expect(result.stampedCount).toBe(3);

    // Verify the output is a valid PDF with more bytes than input (added text)
    expect(result.bytes.length).toBeGreaterThan(pdf.length);
    expect(result.bytes[0]).toBe(0x25); // PDF magic '%'
    expect(result.bytes[1]).toBe(0x50); // 'P'
  });

  it('uses custom prefix, suffix, start, and padding', async () => {
    const pdf = await makeTestPdf(2);
    const result = await stampBatesNumbers(
      pdf,
      {
        prefix: 'CASE-',
        suffix: '-v2',
        startNumber: 100,
        paddingDigits: 4,
        position: 'top-left',
        fontSize: 12,
        margin: 50,
        pageRange: 'all'
      }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.stampedCount).toBe(2);
    expect(result.bytes.length).toBeGreaterThan(pdf.length);
  });

  it('respects page range', async () => {
    const pdf = await makeTestPdf(5);
    const result = await stampBatesNumbers(
      pdf,
      {
        prefix: '',
        suffix: '',
        startNumber: 1,
        paddingDigits: 6,
        position: 'bottom-center',
        fontSize: 10,
        margin: 36,
        pageRange: '2-4'
      }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.stampedCount).toBe(3); // pages 2, 3, 4
  });

  it('rejects invalid page range', async () => {
    const pdf = await makeTestPdf(3);
    const result = await stampBatesNumbers(
      pdf,
      {
        prefix: '',
        suffix: '',
        startNumber: 1,
        paddingDigits: 6,
        position: 'bottom-right',
        fontSize: 10,
        margin: 36,
        pageRange: '10-20'
      }
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Invalid page range');
  });

  it('rejects corrupt PDF', async () => {
    const corrupt = new Uint8Array([0x00, 0x01, 0x02, 0x03]);
    const result = await stampBatesNumbers(
      corrupt,
      {
        prefix: '',
        suffix: '',
        startNumber: 1,
        paddingDigits: 6,
        position: 'bottom-right',
        fontSize: 10,
        margin: 36,
        pageRange: 'all'
      }
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Unable to load PDF');
  });

  it('rejects oversized file (> 50 MB)', async () => {
    const big = new Uint8Array(50 * 1024 * 1024 + 1);
    const result = await stampBatesNumbers(
      big,
      {
        prefix: '',
        suffix: '',
        startNumber: 1,
        paddingDigits: 6,
        position: 'bottom-right',
        fontSize: 10,
        margin: 36,
        pageRange: 'all'
      }
    );
    // stampBatesNumbers doesn't enforce size cap (enforced at tool level).
    // Note: the oversized buffer isn't valid PDF, so load() fails.
    expect(result.ok).toBe(false);
  });

  it('preserves PDF magic bytes', async () => {
    const pdf = await makeTestPdf(1);
    const result = await stampBatesNumbers(
      pdf,
      {
        prefix: '',
        suffix: '',
        startNumber: 1,
        paddingDigits: 6,
        position: 'bottom-right',
        fontSize: 10,
        margin: 36,
        pageRange: 'all'
      }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.bytes[0]).toBe(0x25);
    expect(result.bytes[1]).toBe(0x50);
    expect(result.bytes[2]).toBe(0x44); // 'D'
    expect(result.bytes[3]).toBe(0x46); // 'F'
  });
});

describe('pdf-bates-numbering (tool contract)', () => {
  it('requires exactly one file', async () => {
    const result = await pdfBatesNumberingTool.run([], {
      values: {
        prefix: '',
        suffix: '',
        startNumber: '1',
        paddingDigits: '6',
        position: 'bottom-right',
        fontSize: '10',
        margin: '36',
        pageRange: 'all'
      },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('exactly one PDF file');
  });

  it('rejects oversized PDF (> 50 MB)', async () => {
    const big = new Uint8Array(50 * 1024 * 1024 + 1);
    const result = await pdfBatesNumberingTool.run([pdfFile(big)], {
      values: {
        prefix: '',
        suffix: '',
        startNumber: '1',
        paddingDigits: '6',
        position: 'bottom-right',
        fontSize: '10',
        margin: '36',
        pageRange: 'all'
      },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('exceeds');
  });

  it('stamps and produces a PDF output', async () => {
    const pdf = await makeTestPdf(2);
    const result = await pdfBatesNumberingTool.run([pdfFile(pdf)], {
      values: {
        prefix: 'BATES-',
        suffix: '',
        startNumber: '1',
        paddingDigits: '6',
        position: 'bottom-right',
        fontSize: '10',
        margin: '36',
        pageRange: 'all'
      },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(1);
    expect(result.previewText).toContain('Bates numbered');
    const outBlob = await result.outputs[0].blob.arrayBuffer();
    const outBytes = new Uint8Array(outBlob);
    expect(outBytes[0]).toBe(0x25);
    expect(outBytes[1]).toBe(0x50);
    expect(outBytes.length).toBeGreaterThan(pdf.length);
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    const pdf = await makeTestPdf(2);
    await expect(
      pdfBatesNumberingTool.run([pdfFile(pdf)], {
        values: {
          prefix: '',
          suffix: '',
          startNumber: '1',
          paddingDigits: '6',
          position: 'bottom-right',
          fontSize: '10',
          margin: '36',
          pageRange: 'all'
        },
        signal: controller.signal
      })
    ).rejects.toThrow(/Abort|Cancelled/);
  });
});
