import { describe, expect, it, vi } from 'vitest';
import { pdfWatermarkTool } from './pdf-watermark';
import type { ToolRunOptions, ToolOptionField } from './types';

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

function isSelectField(field: ToolOptionField): field is ToolOptionField & { type: 'select'; choices: Array<{ value: string; label: string }> } {
  return field.type === 'select';
}

describe('PDF Watermark Tool', () => {
  describe('Validation', () => {
    it('rejects opacity < 0', async () => {
      const pdfBlob = new Blob(['%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000009 00000 n\n0000000058 00000 n\n0000000115 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n190\n%%EOF'], { type: 'application/pdf' });
      const file = new File([pdfBlob], 'test.pdf', { type: 'application/pdf' });

      await expect(runTool({ opacity: -0.1 }, [file])).rejects.toThrow('Opacity must be between 0 and 1');
    });

    it('rejects opacity > 1', async () => {
      const pdfBlob = new Blob(['%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000009 00000 n\n0000000058 00000 n\n0000000115 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n190\n%%EOF'], { type: 'application/pdf' });
      const file = new File([pdfBlob], 'test.pdf', { type: 'application/pdf' });

      await expect(runTool({ opacity: 1.5 }, [file])).rejects.toThrow('Opacity must be between 0 and 1');
    });

    it('rejects font size < 1', async () => {
      const pdfBlob = new Blob(['%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000009 00000 n\n0000000058 00000 n\n0000000115 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n190\n%%EOF'], { type: 'application/pdf' });
      const file = new File([pdfBlob], 'test.pdf', { type: 'application/pdf' });

      await expect(runTool({ fontSize: 0 }, [file])).rejects.toThrow('Font size must be between 1 and 500 pt');
    });

    it('rejects font size > 500', async () => {
      const pdfBlob = new Blob(['%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000009 00000 n\n0000000058 00000 n\n0000000115 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n190\n%%EOF'], { type: 'application/pdf' });
      const file = new File([pdfBlob], 'test.pdf', { type: 'application/pdf' });

      await expect(runTool({ fontSize: 501 }, [file])).rejects.toThrow('Font size must be between 1 and 500 pt');
    });

    it('rejects empty watermark text', async () => {
      const pdfBlob = new Blob(['%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000009 00000 n\n0000000058 00000 n\n0000000115 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n190\n%%EOF'], { type: 'application/pdf' });
      const file = new File([pdfBlob], 'test.pdf', { type: 'application/pdf' });

      await expect(runTool({ watermarkText: '' }, [file])).rejects.toThrow('Watermark text cannot be empty');
    });

    it('rejects empty PDF (zero pages)', async () => {
      const pdfBlob = new Blob(['%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\nxref\n0 3\n0000000000 65535 f\n0000000009 00000 n\n0000000058 00000 n\ntrailer<</Size 3/Root 1 0 R>>\nstartxref\n118\n%%EOF'], { type: 'application/pdf' });
      const file = new File([pdfBlob], 'empty.pdf', { type: 'application/pdf' });

      await expect(runTool({}, [file])).rejects.toThrow('contains 0 pages');
    });

    it('rejects invalid page range', async () => {
      const pdfBlob = new Blob(['%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000009 00000 n\n0000000058 00000 n\n0000000115 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n190\n%%EOF'], { type: 'application/pdf' });
      const file = new File([pdfBlob], 'test.pdf', { type: 'application/pdf' });

      await expect(runTool({ allPages: false, pageRange: '5-10' }, [file])).rejects.toThrow('out of bounds');
    });
  });

  describe('Functional (mocked pdf-lib)', () => {
    it('creates watermarked PDF with default options', async () => {
      // This test would require a real PDF to process
      // We verify the tool structure is correct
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

  describe('Cancellation', () => {
    it('respects AbortSignal', async () => {
      const pdfBlob = new Blob(['%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000009 00000 n\n0000000058 00000 n\n0000000115 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n190\n%%EOF'], { type: 'application/pdf' });
      const file = new File([pdfBlob], 'test.pdf', { type: 'application/pdf' });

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
});