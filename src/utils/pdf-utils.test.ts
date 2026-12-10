import { describe, expect, it, vi } from 'vitest';
import { PDFDocument, type PDFPage } from 'pdf-lib';
import { copyPagesSafely, FieldValidationError, loadPdfSafely, parsePageRange } from './pdf-utils';

describe('parsePageRange', () => {
  it('parses mixed single pages and ranges into 0-based indices', () => {
    expect(parsePageRange('1-3, 5, 8-9', 10)).toEqual([0, 1, 2, 4, 7, 8]);
  });

  it('returns an empty array when allowEmpty is true', () => {
    expect(parsePageRange('   ', 5, { allowEmpty: true })).toEqual([]);
  });

  it('throws FieldValidationError on empty input by default', () => {
    expect(() => parsePageRange('', 5)).toThrow(FieldValidationError);
  });

  it('throws FieldValidationError when page exceeds total pages', () => {
    expect(() => parsePageRange('1-6', 5)).toThrow(/out of bounds/i);
  });

  it('throws FieldValidationError when range is reversed', () => {
    expect(() => parsePageRange('4-2', 5)).toThrow(/reversed/i);
  });

  it('throws FieldValidationError on non-numeric tokens', () => {
    expect(() => parsePageRange('1, abc', 5)).toThrow(/invalid page number/i);
  });

  it('rejects page zero and decimal page numbers', () => {
    expect(() => parsePageRange('0', 5)).toThrow(/does not exist/i);
    expect(() => parsePageRange('1.5', 5)).toThrow(/invalid page number/i);
  });

  it('preserves the requested order and repeated pages', () => {
    expect(parsePageRange('3, 1-2, 3', 5)).toEqual([2, 0, 1, 2]);
  });
});

describe('PDF loading cancellation', () => {
  it('does not read a PDF when the signal is already aborted', async () => {
    const file = new File(['not a PDF'], 'cancelled.pdf');
    let reads = 0;
    Object.defineProperty(file, 'arrayBuffer', { value: async () => { reads++; return new ArrayBuffer(8); } });
    const controller = new AbortController();
    controller.abort();

    await expect(loadPdfSafely(file, undefined, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(reads).toBe(0);
  });

  it('rejects with AbortError if cancellation occurs during the PDF file read', async () => {
    const file = new File([''], 'cancelled.pdf');
    let resolveRead!: (value: ArrayBuffer) => void;
    let markReadStarted!: () => void;
    const readStarted = new Promise<void>(resolve => { markReadStarted = resolve; });
    Object.defineProperty(file, 'arrayBuffer', {
      value: () => {
        markReadStarted();
        return new Promise<ArrayBuffer>(resolve => { resolveRead = resolve; });
      }
    });
    const controller = new AbortController();
    const result = loadPdfSafely(file, undefined, { signal: controller.signal });
    await readStarted;
    controller.abort();
    resolveRead(new ArrayBuffer(8));

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('PDF page-copy cancellation', () => {
  it('discards copied pages if cancellation occurs while pdf-lib is copying', async () => {
    const target = await PDFDocument.create();
    const source = await PDFDocument.create();
    let finishCopy!: (pages: PDFPage[]) => void;
    let markCopyStarted!: () => void;
    const copyStarted = new Promise<void>(resolve => {
      markCopyStarted = resolve;
    });
    vi.spyOn(target, 'copyPages').mockImplementation(
      () =>
        new Promise(resolvePages => {
          finishCopy = resolvePages;
          markCopyStarted();
        })
    );
    const controller = new AbortController();
    const result = copyPagesSafely(target, source, [], 'source.pdf', controller.signal);
    await copyStarted;
    controller.abort();
    finishCopy([]);

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  });
});
