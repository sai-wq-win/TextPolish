import { describe, expect, it } from 'vitest';
import { pdfComparisonTool, comparePages, textSimilarity } from './pdf-comparison';

function page(page: number, text: string): { page: number; text: string; chars: number } {
  return { page, text, chars: text.length };
}

describe('pdf-comparison logic', () => {
  it('detects unchanged pages', () => {
    const a = [page(1, 'Hello world'), page(2, 'Foo bar')];
    const b = [page(1, 'Hello world'), page(2, 'Foo bar')];
    const changes = comparePages(a, b);
    expect(changes.every(c => c.type === 'unchanged')).toBe(true);
  });

  it('detects modified pages', () => {
    const a = [page(1, 'Hello world')];
    const b = [page(1, 'Hello mars')];
    const changes = comparePages(a, b);
    expect(changes[0].type).toBe('modified');
    expect(changes[0].similarity).toBeGreaterThan(0);
    expect(changes[0].similarity).toBeLessThan(1);
  });

  it('detects added pages', () => {
    const a = [page(1, 'A')];
    const b = [page(1, 'A'), page(2, 'B')];
    const changes = comparePages(a, b);
    expect(changes.find(c => c.page === 2)!.type).toBe('added');
  });

  it('detects removed pages', () => {
    const a = [page(1, 'A'), page(2, 'B')];
    const b = [page(1, 'A')];
    const changes = comparePages(a, b);
    expect(changes.find(c => c.page === 2)!.type).toBe('removed');
  });

  it('textSimilarity is order-sensitive (abc vs cba is modified, not unchanged)', () => {
    expect(textSimilarity('abc', 'abc')).toBe(1);
    expect(textSimilarity('', '')).toBe(1);
    expect(textSimilarity('abc', '')).toBe(0);
    expect(textSimilarity('abc', 'cba')).toBeLessThan(0.98);
    expect(comparePages([page(1, 'abc')], [page(1, 'cba')])[0].type).toBe('modified');
    expect(textSimilarity('Hello world', 'Hello mars')).toBeGreaterThan(0);
    expect(textSimilarity('Hello world', 'Goodbye mars')).toBeLessThan(textSimilarity('Hello world', 'Hello mars'));
  });
});

describe('pdf-comparison tool', () => {
  it('tool.run with fewer than 2 files is graceful', async () => {
    const result = await pdfComparisonTool.run([], { values: {}, signal: undefined });
    expect(result.outputs.length).toBe(0);
  });

  it('tool.run with one file is graceful', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'a.pdf', { type: 'application/pdf' });
    const result = await pdfComparisonTool.run([file], { values: {}, signal: undefined });
    expect(result.outputs.length).toBe(0);
  });

  it('tool.run with corrupt PDFs reports error gracefully', async () => {
    const f1 = new File([new Uint8Array([1, 2, 3])], 'a.pdf', { type: 'application/pdf' });
    const f2 = new File([new Uint8Array([4, 5, 6])], 'b.pdf', { type: 'application/pdf' });
    const result = await pdfComparisonTool.run([f1, f2], { values: {}, signal: undefined });
    expect(result.summary).toBe('PDF comparison failed');
    expect(result.outputs.length).toBe(0);
  });

  it('tool.run honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    const f1 = new File([new Uint8Array([1, 2, 3])], 'a.pdf', { type: 'application/pdf' });
    const f2 = new File([new Uint8Array([4, 5, 6])], 'b.pdf', { type: 'application/pdf' });
    await expect(pdfComparisonTool.run([f1, f2], { values: {}, signal: controller.signal }))
      .rejects.toThrow(/Abort|Cancelled/);
  });
});
