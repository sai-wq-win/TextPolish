import { describe, expect, it } from 'vitest';
import { binaryCompareTool, compareBinaryBlobs } from './binary-compare';

function file(name: string, bytes: number[]): File {
  return new File([new Uint8Array(bytes)], name, { type: 'application/octet-stream' });
}

const runOpts = (values: Record<string, string | boolean> = {}) => ({
  values,
  signal: undefined as unknown as AbortSignal
});

describe('binary-compare (logic)', () => {
  it('reports identical files', async () => {
    const bytes = [1, 2, 3, 4, 5];
    const r = await compareBinaryBlobs(file('a.bin', bytes), file('b.bin', bytes));
    expect(r.identical).toBe(true);
    expect(r.totalMismatches).toBe(0);
    expect(r.firstDiffOffset).toBeNull();
    expect(r.diffs).toHaveLength(0);
  });

  it('detects single-byte difference with exact offset', async () => {
    const a = [0, 1, 2, 99, 4];
    const b = [0, 1, 2, 3, 4];
    const r = await compareBinaryBlobs(file('a.bin', a), file('b.bin', b));
    expect(r.identical).toBe(false);
    expect(r.firstDiffOffset).toBe(3);
    expect(r.totalMismatches).toBe(1);
    expect(r.diffs).toHaveLength(1);
    expect(r.diffs[0].offset).toBe(3);
    expect(r.diffs[0].a).toBe(99);
    expect(r.diffs[0].b).toBe(3);
  });

  it('reports size delta for different file sizes', async () => {
    const a = [1, 2, 3];
    const b = [1, 2, 3, 4, 5];
    const r = await compareBinaryBlobs(file('a.bin', a), file('b.bin', b));
    expect(r.identical).toBe(false);
    expect(r.sizeDelta).toBe(-2);
    expect(r.firstDiffOffset).toBe(3);
    expect(r.totalMismatches).toBe(2); // two extra bytes in B
  });

  it('compares across multiple chunks (>2 chunks)', async () => {
    const chunk = 1024 * 1024;
    const a = new Uint8Array(chunk * 3);
    const b = new Uint8Array(chunk * 3);
    a.fill(0);
    b.fill(0);
    b[chunk * 2 + 5] = 42; // difference inside the third chunk
    const r = await compareBinaryBlobs(
      new File([a], 'a.bin', { type: 'application/octet-stream' }),
      new File([b], 'b.bin', { type: 'application/octet-stream' }),
      undefined,
      chunk
    );
    expect(r.identical).toBe(false);
    expect(r.firstDiffOffset).toBe(chunk * 2 + 5);
    expect(r.totalMismatches).toBe(1);
  });

  it('handles empty files', async () => {
    const r = await compareBinaryBlobs(
      new File([], 'a.bin', { type: 'application/octet-stream' }),
      new File([], 'b.bin', { type: 'application/octet-stream' })
    );
    expect(r.identical).toBe(true);
    expect(r.sizeA).toBe(0);
    expect(r.sizeB).toBe(0);
    expect(r.firstDiffOffset).toBeNull();
  });

  it('caps displayed differences but counts all mismatches', async () => {
    const a = new Uint8Array(1000);
    const b = new Uint8Array(1000);
    for (let i = 0; i < 1000; i++) b[i] = (a[i] + 1) & 0xff; // every byte differs
    const r = await compareBinaryBlobs(
      new File([a], 'a.bin', { type: 'application/octet-stream' }),
      new File([b], 'b.bin', { type: 'application/octet-stream' }),
      undefined,
      1024 * 1024,
      10 // max display diffs
    );
    expect(r.totalMismatches).toBe(1000);
    expect(r.diffs).toHaveLength(10);
    expect(r.capped).toBe(true);
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      binaryCompareTool.run([file('a.bin', [1]), file('b.bin', [2])], { values: {}, signal: controller.signal })
    ).rejects.toThrow(/Abort|Cancelled/);
  });
});

describe('binary-compare (tool contract)', () => {
  it('requires exactly two files', async () => {
    const result = await binaryCompareTool.run([file('a.bin', [1])], runOpts({}));
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('exactly two files');
  });

  it('produces a report output for identical files', async () => {
    const bytes = [72, 101, 108, 108, 111];
    const result = await binaryCompareTool.run(
      [file('a.bin', bytes), file('b.bin', bytes)],
      runOpts({})
    );
    expect(result.outputs).toHaveLength(1);
    expect(result.previewText).toContain('identical');
    expect(result.copyableItems).toHaveLength(1);
  });

  it('reports differing files with mismatch table', async () => {
    const result = await binaryCompareTool.run(
      [file('a.bin', [0, 1, 2, 99]), file('b.bin', [0, 1, 2, 3])],
      runOpts({})
    );
    expect(result.outputs).toHaveLength(1);
    expect(result.previewText).toContain('differ');
    expect(result.previewText).toContain('First differing byte offset: 3');
  });
});
