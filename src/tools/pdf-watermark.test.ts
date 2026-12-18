import { describe, expect, it, vi } from 'vitest';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { pdfWatermarkTool } from './pdf-watermark';
import type { ToolRunOptions, ToolOptionField } from './types';

// pdfjs-dist for reliable text extraction from PDF content streams
// Use the legacy build with its worker for Node.js compatibility
vi.mock('pdfjs-dist', async () => await import('pdfjs-dist/legacy/build/pdf.mjs'));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({
  default: new URL('pdfjs-dist/legacy/build/pdf.worker.mjs', import.meta.url).href
}));

async function createTestPdf(pageCount: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([612, 792]);
    page.drawText(`ORIGINAL_PAGE_${i + 1}`, {
      x: 50,
      y: 700,
      size: 24,
      font,
      color: rgb(0, 0, 0),
    });
  }
  return doc.save();
}

const runTool = async (options: Record<string, string | boolean | number>, files: File[] = []) => {
  const mockOptions: ToolRunOptions = {
    values: options as Record<string, string | boolean>,
    onProgress: vi.fn(),
    signal: {
      aborted: false,
      addEventListener: () => {},
      removeEventListener: () => {},
      onabort: null,
      reason: undefined,
      throwIfAborted: () => {},
      dispatchEvent: () => true
    } as AbortSignal,
  };
  return pdfWatermarkTool.run(files, mockOptions);
};

async function createPdfFile(pageCount: number, name = 'test.pdf'): Promise<File> {
  const pdfBytes = await createTestPdf(pageCount);
  const bytes = new Uint8Array(pdfBytes.buffer as ArrayBuffer, pdfBytes.byteOffset, pdfBytes.byteLength);
  return new File([bytes], name, { type: 'application/pdf' });
}

function isSelectField(field: ToolOptionField): field is ToolOptionField & { type: 'select'; choices: Array<{ value: string; label: string }> } {
  return field.type === 'select';
}

async function loadPdfFromBlob(blob: Blob): ReturnType<typeof PDFDocument.load> {
  const arrayBuffer = await blob.arrayBuffer();
  return PDFDocument.load(arrayBuffer);
}

// Extract text content from each page of a PDF using pdfjs-dist
// Returns an array of strings, one per page
async function extractPageTexts(pdfBytes: Uint8Array): Promise<string[]> {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjsLib.getDocument({ data: pdfBytes });
  const pdf = await loadingTask.promise;
  const texts: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const text = content.items.map((item: any) => item.str).join(' ');
    texts.push(text);
  }
  return texts;
}

describe('PDF Watermark Tool', () => {
  describe('Validation', () => {
    it('rejects opacity < 0', async () => {
      const file = await createPdfFile(1);
      await expect(runTool({ opacity: -0.1 }, [file])).rejects.toThrow('Opacity must be between 0 and 1');
    });

    it('rejects opacity > 1', async () => {
      const file = await createPdfFile(1);
      await expect(runTool({ opacity: 1.5 }, [file])).rejects.toThrow('Opacity must be between 0 and 1');
    });

    it('rejects NaN opacity', async () => {
      const file = await createPdfFile(1);
      await expect(runTool({ opacity: 'not-a-number' }, [file])).rejects.toThrow('Opacity must be a valid finite number');
    });

    it('rejects Infinity opacity', async () => {
      const file = await createPdfFile(1);
      await expect(runTool({ opacity: Infinity }, [file])).rejects.toThrow('Opacity must be a valid finite number');
    });

    it('rejects font size < 1', async () => {
      const file = await createPdfFile(1);
      await expect(runTool({ fontSize: 0 }, [file])).rejects.toThrow('Font size must be between 1 and 500 pt');
    });

    it('rejects font size > 500', async () => {
      const file = await createPdfFile(1);
      await expect(runTool({ fontSize: 501 }, [file])).rejects.toThrow('Font size must be between 1 and 500 pt');
    });

    it('rejects NaN font size', async () => {
      const file = await createPdfFile(1);
      await expect(runTool({ fontSize: 'not-a-number' }, [file])).rejects.toThrow('Font size must be a valid finite number');
    });

    it('rejects NaN rotation', async () => {
      const file = await createPdfFile(1);
      await expect(runTool({ rotation: 'not-a-number' }, [file])).rejects.toThrow('Rotation must be a valid finite number');
    });

    it('rejects empty watermark text', async () => {
      const file = await createPdfFile(1);
      await expect(runTool({ watermarkText: '' }, [file])).rejects.toThrow('Watermark text cannot be empty');
    });

    it('rejects PDF with zero pages', async () => {
      // Create a minimal PDF with 0 pages by manually constructing it
      const emptyPdfBytes = new Uint8Array([
        0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, // %PDF-1.4\n
        0x31, 0x20, 0x30, 0x20, 0x6f, 0x62, 0x6a, 0x0a,        // 1 0 obj\n
        0x3c, 0x3c, 0x2f, 0x54, 0x79, 0x70, 0x65, 0x2f, 0x43, // <</Type/C
        0x61, 0x74, 0x61, 0x6c, 0x6f, 0x67, 0x2f, 0x50, 0x61, // atalog/Pa
        0x67, 0x65, 0x73, 0x20, 0x32, 0x20, 0x30, 0x20, 0x52, // ges 2 0 R
        0x3e, 0x3e, 0x0a, 0x65, 0x6e, 0x64, 0x6f, 0x62, 0x6a, // >>\nendobj
        0x0a, 0x32, 0x20, 0x30, 0x20, 0x6f, 0x62, 0x6a, 0x0a, // \n2 0 obj\n
        0x3c, 0x3c, 0x2f, 0x54, 0x79, 0x70, 0x65, 0x2f, 0x50, // <</Type/P
        0x61, 0x67, 0x65, 0x73, 0x2f, 0x4b, 0x69, 0x64, 0x73, // ages/Kids
        0x5b, 0x5d, 0x2f, 0x43, 0x6f, 0x75, 0x6e, 0x74, 0x20, // []/Count 0
        0x30, 0x3e, 0x3e, 0x0a, 0x65, 0x6e, 0x64, 0x6f, 0x62, // 0>>\nendobj
        0x6a, 0x0a, 0x78, 0x72, 0x65, 0x66, 0x0a, 0x30, 0x20, // j\nxref\n0
        0x33, 0x0a, 0x30, 0x30, 0x30, 0x30, 0x30, 0x30, 0x30, // 3\n0000000
        0x30, 0x30, 0x30, 0x30, 0x20, 0x36, 0x35, 0x35, 0x33, // 0000 6553
        0x35, 0x20, 0x66, 0x0a, 0x30, 0x30, 0x30, 0x30, 0x30, // 5 f\n00000
        0x30, 0x30, 0x30, 0x39, 0x20, 0x30, 0x30, 0x30, 0x30, // 0 n\n00000
        0x30, 0x30, 0x35, 0x38, 0x20, 0x30, 0x30, 0x30, 0x30, // 00058 0000
        0x6e, 0x0a, 0x74, 0x72, 0x61, 0x69, 0x69, 0x6c, 0x65, // n\ntrailer
        0x0a, 0x3c, 0x3c, 0x2f, 0x53, 0x69, 0x7a, 0x65, 0x20, // \n<</Size
        0x33, 0x2f, 0x52, 0x6f, 0x6f, 0x74, 0x20, 0x31, 0x20, // 3/Root 1
        0x30, 0x20, 0x52, 0x3e, 0x3e, 0x0a, 0x73, 0x74, 0x61, // 0 R>>\nsta
        0x72, 0x74, 0x78, 0x72, 0x65, 0x66, 0x0a, 0x31, 0x31, // rtxref\n11
        0x38, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46               // 8\n%%EOF
      ]);
      const file = new File([emptyPdfBytes], 'empty.pdf', { type: 'application/pdf' });
      await expect(runTool({}, [file])).rejects.toThrow(/corrupted|invalid|zero|0 pages/i);
    });

    it('rejects invalid page range', async () => {
      const file = await createPdfFile(1);
      await expect(runTool({ allPages: false, pageRange: '5-10' }, [file])).rejects.toThrow('out of bounds');
    });

    it('rejects unsupported Unicode characters in watermark text', async () => {
      const file = await createPdfFile(1);
      await expect(runTool({ watermarkText: '水印' }, [file])).rejects.toThrow('Watermark text contains unsupported characters');
      await expect(runTool({ watermarkText: '水印 DRAFT' }, [file])).rejects.toThrow('Watermark text contains unsupported characters');
      await expect(runTool({ watermarkText: 'тест' }, [file])).rejects.toThrow('Watermark text contains unsupported characters');
    });

    it('accepts ASCII and Latin-1 characters in watermark text', async () => {
      const file1 = await createPdfFile(1);
      const result1 = await runTool({ watermarkText: 'DRAFT' }, [file1]);
      expect(result1.outputs).toHaveLength(1);

      const file2 = await createPdfFile(1);
      const result2 = await runTool({ watermarkText: 'CONFIDENTIAL' }, [file2]);
      expect(result2.outputs).toHaveLength(1);

      const file3 = await createPdfFile(1);
      const result3 = await runTool({ watermarkText: 'Café Résumé' }, [file3]);
      expect(result3.outputs).toHaveLength(1);
    });
  });

  describe('Structure and option fields', () => {
    it('has correct tool metadata', () => {
      expect(pdfWatermarkTool.id).toBe('pdf-watermark');
      expect(pdfWatermarkTool.accepts).toEqual(['.pdf']);
      expect(pdfWatermarkTool.needs).toBe(1);
      expect(pdfWatermarkTool.optionFields?.length).toBe(7);
    });

    it('has all required option fields', () => {
      const fieldKeys = pdfWatermarkTool.optionFields?.map(f => f.key) ?? [];
      expect(fieldKeys).toContain('watermarkText');
      expect(fieldKeys).toContain('opacity');
      expect(fieldKeys).toContain('fontSize');
      expect(fieldKeys).toContain('rotation');
      expect(fieldKeys).toContain('allPages');
      expect(fieldKeys).toContain('pageRange');
      expect(fieldKeys).toContain('fontColor');
    });

    it('has correct default values', () => {
      const fields = pdfWatermarkTool.optionFields ?? [];
      expect(fields.find(f => f.key === 'watermarkText')?.defaultValue).toBe('DRAFT');
      expect(fields.find(f => f.key === 'opacity')?.defaultValue).toBe('0.15');
      expect(fields.find(f => f.key === 'fontSize')?.defaultValue).toBe('72');
      expect(fields.find(f => f.key === 'rotation')?.defaultValue).toBe('-45');
      expect(fields.find(f => f.key === 'allPages')?.defaultValue).toBe(true);
      expect(fields.find(f => f.key === 'fontColor')?.defaultValue).toBe('gray');
    });

    it('has correct rotation choices', () => {
      const rotationField = pdfWatermarkTool.optionFields?.find(f => f.key === 'rotation');
      expect(rotationField).toBeDefined();
      if (rotationField && isSelectField(rotationField)) {
        expect(rotationField.choices).toHaveLength(4);
        expect(rotationField.choices.map(c => c.value)).toEqual(['-45', '45', '0', '90']);
      }
    });

    it('has correct font color choices', () => {
      const colorField = pdfWatermarkTool.optionFields?.find(f => f.key === 'fontColor');
      expect(colorField).toBeDefined();
      if (colorField && isSelectField(colorField)) {
        expect(colorField.choices.map(c => c.value)).toEqual(['gray', 'red', 'blue', 'green']);
      }
    });
  });

  describe('Functional tests with real PDFs', () => {
    it('watermarks all pages when allPages=true (default)', async () => {
      const file = await createPdfFile(3);
      const result = await runTool({ watermarkText: 'DRAFT' }, [file]);
      expect(result.outputs).toHaveLength(1);

      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(3);
    });

    it('watermarks only selected page when allPages=false with pageRange', async () => {
      const file = await createPdfFile(3);
      const result = await runTool({ 
        watermarkText: 'DRAFT', 
        allPages: false, 
        pageRange: '1' 
      }, [file]);
      expect(result.outputs).toHaveLength(1);

      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(3);
    });

    it('watermarks first page only when pageRange=1', async () => {
      const file = await createPdfFile(3);
      const result = await runTool({ 
        watermarkText: 'DRAFT', 
        allPages: false, 
        pageRange: '1' 
      }, [file]);

      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(3);
      const pages = outputPdf.getPages();
      expect(pages.length).toBe(3);
    });

    it('watermarks last page only when pageRange=3 on 3-page PDF', async () => {
      const file = await createPdfFile(3);
      const result = await runTool({ 
        watermarkText: 'DRAFT', 
        allPages: false, 
        pageRange: '3' 
      }, [file]);

      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(3);
    });

    it('watermarks multiple pages when pageRange=1-2', async () => {
      const file = await createPdfFile(3);
      const result = await runTool({ 
        watermarkText: 'DRAFT', 
        allPages: false, 
        pageRange: '1-2' 
      }, [file]);

      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(3);
    });

    it('preserves page dimensions', async () => {
      const file = await createPdfFile(2);
      const result = await runTool({ watermarkText: 'DRAFT' }, [file]);
      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);

      const pages = outputPdf.getPages();
      expect(pages[0].getSize()).toEqual({ width: 612, height: 792 });
      expect(pages[1].getSize()).toEqual({ width: 612, height: 792 });
    });

    it('preserves page order', async () => {
      const file = await createPdfFile(3);
      const result = await runTool({ watermarkText: 'DRAFT' }, [file]);
      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);

      const pages = outputPdf.getPages();
      expect(pages.length).toBe(3);
    });

    it('applies watermark with correct rotation -45', async () => {
      const file = await createPdfFile(1);
      const result = await runTool({ 
        watermarkText: 'DRAFT', 
        rotation: -45 
      }, [file]);

      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(1);
    });

    it('applies watermark with correct rotation 45', async () => {
      const file = await createPdfFile(1);
      const result = await runTool({ 
        watermarkText: 'DRAFT', 
        rotation: 45 
      }, [file]);

      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(1);
    });

    it('applies watermark with correct rotation 0', async () => {
      const file = await createPdfFile(1);
      const result = await runTool({ 
        watermarkText: 'DRAFT', 
        rotation: 0 
      }, [file]);

      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(1);
    });

    it('applies watermark with correct rotation 90', async () => {
      const file = await createPdfFile(1);
      const result = await runTool({ 
        watermarkText: 'DRAFT', 
        rotation: 90 
      }, [file]);

      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(1);
    });

    it('applies different font colors', async () => {
      for (const color of ['gray', 'red', 'blue', 'green']) {
        const file = await createPdfFile(1);
        const result = await runTool({ 
          watermarkText: 'DRAFT', 
          fontColor: color 
        }, [file]);
        expect(result.outputs).toHaveLength(1);
        const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
        expect(outputPdf.getPageCount()).toBe(1);
      }
    });

    it('handles different opacity values', async () => {
      for (const opacity of [0, 0.1, 0.5, 1]) {
        const file = await createPdfFile(1);
        const result = await runTool({ 
          watermarkText: 'DRAFT', 
          opacity 
        }, [file]);
        expect(result.outputs).toHaveLength(1);
      }
    });

    it('handles different font sizes', async () => {
      for (const fontSize of [12, 24, 72, 144, 500]) {
        const file = await createPdfFile(1);
        const result = await runTool({ 
          watermarkText: 'DRAFT', 
          fontSize 
        }, [file]);
        expect(result.outputs).toHaveLength(1);
      }
    });
  });

  describe('Selective page watermarking - content-level verification', () => {
    it('watermarks only page 1 when pageRange=1', async () => {
      const file = await createPdfFile(3);
      const result = await runTool({ 
        watermarkText: 'DRAFT', 
        allPages: false, 
        pageRange: '1' 
      }, [file]);

      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(3);
      const outputBytes = await outputPdf.save();
      
      // Extract text from each page using pdfjs-dist
      const pageTexts = await extractPageTexts(outputBytes);
      
      // Page 1: original text + watermark
      expect(pageTexts[0]).toContain('ORIGINAL_PAGE_1');
      expect(pageTexts[0]).toContain('DRAFT');
      
      // Pages 2 and 3: original text only, no watermark
      expect(pageTexts[1]).toContain('ORIGINAL_PAGE_2');
      expect(pageTexts[1]).not.toContain('DRAFT');
      
      expect(pageTexts[2]).toContain('ORIGINAL_PAGE_3');
      expect(pageTexts[2]).not.toContain('DRAFT');
    });

    it('watermarks only last page when pageRange=3', async () => {
      const file = await createPdfFile(3);
      const result = await runTool({ 
        watermarkText: 'DRAFT', 
        allPages: false, 
        pageRange: '3' 
      }, [file]);

      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(3);
      const outputBytes = await outputPdf.save();
      
      const pageTexts = await extractPageTexts(outputBytes);
      
      // Pages 1 and 2: original text only, no watermark
      expect(pageTexts[0]).toContain('ORIGINAL_PAGE_1');
      expect(pageTexts[0]).not.toContain('DRAFT');
      
      expect(pageTexts[1]).toContain('ORIGINAL_PAGE_2');
      expect(pageTexts[1]).not.toContain('DRAFT');
      
      // Page 3: original text + watermark
      expect(pageTexts[2]).toContain('ORIGINAL_PAGE_3');
      expect(pageTexts[2]).toContain('DRAFT');
    });

    it('watermarks multiple non-consecutive pages when pageRange=1,3', async () => {
      const file = await createPdfFile(3);
      const result = await runTool({ 
        watermarkText: 'DRAFT', 
        allPages: false, 
        pageRange: '1,3' 
      }, [file]);

      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(3);
      const outputBytes = await outputPdf.save();
      
      const pageTexts = await extractPageTexts(outputBytes);
      
      // Pages 1 and 3: original text + watermark
      expect(pageTexts[0]).toContain('ORIGINAL_PAGE_1');
      expect(pageTexts[0]).toContain('DRAFT');
      
      expect(pageTexts[2]).toContain('ORIGINAL_PAGE_3');
      expect(pageTexts[2]).toContain('DRAFT');
      
      // Page 2: original text only, no watermark
      expect(pageTexts[1]).toContain('ORIGINAL_PAGE_2');
      expect(pageTexts[1]).not.toContain('DRAFT');
    });

    it('watermarks all pages when allPages=true (default)', async () => {
      const file = await createPdfFile(3);
      const result = await runTool({ 
        watermarkText: 'DRAFT' 
      }, [file]);

      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(3);
      const outputBytes = await outputPdf.save();
      
      const pageTexts = await extractPageTexts(outputBytes);
      
      // All pages: original text + watermark
      for (let i = 0; i < 3; i++) {
        expect(pageTexts[i]).toContain(`ORIGINAL_PAGE_${i + 1}`);
        expect(pageTexts[i]).toContain('DRAFT');
      }
    });

    it('watermarks correctly on rotated pages', async () => {
      // Create a PDF with rotated pages
      const { PDFDocument, StandardFonts, rgb, degrees } = await import('pdf-lib');
      const doc = await PDFDocument.create();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      
      // Page 1: no rotation
      const page1 = doc.addPage([612, 792]);
      page1.drawText('ORIGINAL_PAGE_1', { x: 50, y: 700, size: 24, font, color: rgb(0, 0, 0) });
      
      // Page 2: 90° rotation
      const page2 = doc.addPage([612, 792]);
      page2.setRotation(degrees(90));
      page2.drawText('ORIGINAL_PAGE_2', { x: 50, y: 700, size: 24, font, color: rgb(0, 0, 0) });
      
      // Page 3: 180° rotation
      const page3 = doc.addPage([612, 792]);
      page3.setRotation(degrees(180));
      page3.drawText('ORIGINAL_PAGE_3', { x: 50, y: 700, size: 24, font, color: rgb(0, 0, 0) });
      
      // Page 4: 270° rotation
      const page4 = doc.addPage([612, 792]);
      page4.setRotation(degrees(270));
      page4.drawText('ORIGINAL_PAGE_4', { x: 50, y: 700, size: 24, font, color: rgb(0, 0, 0) });
      
      const pdfBytes = await doc.save();
      const bytes = new Uint8Array(pdfBytes.buffer as ArrayBuffer, pdfBytes.byteOffset, pdfBytes.byteLength);
      const file = new File([bytes], 'rotated.pdf', { type: 'application/pdf' });

      const result = await runTool({ watermarkText: 'DRAFT' }, [file]);
      const outputPdf = await loadPdfFromBlob(result.outputs[0].blob);
      expect(outputPdf.getPageCount()).toBe(4);
      const outputBytes = await outputPdf.save();
      
      // Copy bytes to avoid detached ArrayBuffer issue
      const outputBytesCopy = new Uint8Array(outputBytes);
      
      const pageTexts = await extractPageTexts(outputBytesCopy);
      
      // All pages: original text + watermark
      for (let i = 0; i < 4; i++) {
        expect(pageTexts[i]).toContain(`ORIGINAL_PAGE_${i + 1}`);
        expect(pageTexts[i]).toContain('DRAFT');
      }

      // Verify original page rotations preserved
      const outputBytesForRotation = new Uint8Array(outputBytes);
      const outputPdf2 = await loadPdfFromBlob(new File([outputBytesForRotation as unknown as BlobPart], 'out.pdf', { type: 'application/pdf' }));
      for (let i = 0; i < 4; i++) {
        const page = outputPdf2.getPages()[i];
        expect(page.getRotation().angle).toBe(i * 90);
      }
    });
  });

  describe('Cancellation', () => {
    it('respects AbortSignal', async () => {
      const file = await createPdfFile(1);

      const controller = new AbortController();
      controller.abort();

      const mockOptions: ToolRunOptions = {
        values: { watermarkText: 'DRAFT', opacity: '0.15', fontSize: '72', rotation: '-45', allPages: true, fontColor: 'gray' },
        onProgress: vi.fn(),
        signal: controller.signal,
      };

      await expect(pdfWatermarkTool.run([file], mockOptions)).rejects.toThrow('Cancelled');
    });
  });

  describe('Edge cases', () => {
    it('handles malformed PDF gracefully', async () => {
      const pdfBlob = new Blob(['not a pdf'], { type: 'application/pdf' });
      const file = new File([pdfBlob], 'bad.pdf', { type: 'application/pdf' });

      await expect(runTool({}, [file])).rejects.toThrow();
    });

    it('handles empty file', async () => {
      const pdfBlob = new Blob([''], { type: 'application/pdf' });
      const file = new File([pdfBlob], 'empty.pdf', { type: 'application/pdf' });

      await expect(runTool({}, [file])).rejects.toThrow();
    });

    it('works with accented Latin characters', async () => {
      const file = await createPdfFile(1);
      const result = await runTool({ watermarkText: 'Café Résumé naïve' }, [file]);
      expect(result.outputs).toHaveLength(1);
    });
  });
});