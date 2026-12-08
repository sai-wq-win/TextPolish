import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  computeLineDiffOffThread,
  extractZipPreviewEntry,
  inspectZipPreviewEntries,
  zipEntriesOffThread
} from './worker-client';

describe('Web Worker offloading client & fallback pipeline', () => {
  it('compresses multiple entries into a valid ZIP via zipEntriesOffThread', async () => {
    const zipped = await zipEntriesOffThread({
      'alpha.txt': strToU8('Hello OriginLocal3'),
      'beta.md': strToU8('# Title\nBody')
    });
    const unpacked = unzipSync(zipped);
    expect(Object.keys(unpacked).sort()).toEqual(['alpha.txt', 'beta.md']);
    expect(strFromU8(unpacked['alpha.txt'])).toBe('Hello OriginLocal3');
  });

  it('computes accurate multi-hundred-line diffs via computeLineDiffOffThread', async () => {
    const a = Array.from({ length: 240 }, (_, i) => `Line ${i}`);
    const b = [...a];
    b[120] = 'Line 120 revised';
    b.splice(200, 0, 'Inserted benchmark line');

    const diff = await computeLineDiffOffThread(a, b);
    expect(diff.some(d => d.kind === 'del' && d.text === 'Line 120')).toBe(true);
    expect(diff.some(d => d.kind === 'add' && d.text === 'Line 120 revised')).toBe(true);
    expect(diff.some(d => d.kind === 'add' && d.text === 'Inserted benchmark line')).toBe(true);
  });

  it('cancels promptly when passed an aborted AbortSignal', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      zipEntriesOffThread({ 'a.txt': strToU8('x') }, { signal: controller.signal })
    ).rejects.toThrow(/Cancelled/i);

    await expect(
      computeLineDiffOffThread(['a'], ['b'], controller.signal)
    ).rejects.toThrow(/Cancelled/i);
  });

  it('does not fall back to main-thread ZIP inspection or extraction when workers are unavailable', async () => {
    const blob = new Blob([zipSync({ 'file.txt': strToU8('content') })]);
    await expect(inspectZipPreviewEntries(blob)).rejects.toMatchObject({ code: 'worker' });
    await expect(extractZipPreviewEntry(blob, 0)).rejects.toMatchObject({ code: 'worker' });
  });
});
