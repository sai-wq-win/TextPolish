import { zipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readZipDirectory, validateZipPreviewLimits, type ZipDirectoryEntry } from './zip-directory';
import { ZipPreviewError } from './zip-limits';

function entry(
  overrides: Partial<ZipDirectoryEntry> = {}
): ZipDirectoryEntry {
  return {
    archiveIndex: 0,
    name: 'file.txt',
    compression: 8,
    flags: 0,
    compressedSize: 10,
    uncompressedSize: 100,
    localHeaderOffset: 0,
    isDirectory: false,
    ...overrides
  };
}

describe('ZIP directory safety limits', () => {
  it('reads entry sizes and order from a ZIP central directory', async () => {
    const bytes = zipSync({
      'first.txt': strToU8('first'),
      'folder/second.txt': strToU8('second')
    });

    const entries = await readZipDirectory(new Blob([bytes]));

    expect(entries.map(item => item.name)).toEqual(['first.txt', 'folder/second.txt']);
    expect(entries.map(item => item.uncompressedSize)).toEqual([5, 6]);
    expect(entries.map(item => item.localHeaderOffset)).toEqual([0, expect.any(Number)]);
  });

  it('rejects archives exceeding entry, per-file, and total declared-size limits', () => {
    const tooManyEntries = Array.from({ length: 1_001 }, (_, index) =>
      entry({ archiveIndex: index, name: `${index}.txt`, compressedSize: 1, uncompressedSize: 1 })
    );
    expect(() => validateZipPreviewLimits(tooManyEntries)).toThrowError(
      expect.objectContaining({ code: 'entry-count' })
    );

    expect(() =>
      validateZipPreviewLimits([entry({ compressedSize: 1, uncompressedSize: 100 * 1024 * 1024 + 1 })])
    ).toThrowError(expect.objectContaining({ code: 'entry-size' }));

    const megabyte = 1024 * 1024;
    expect(() =>
      validateZipPreviewLimits([
        entry({ compressedSize: megabyte, uncompressedSize: 90 * megabyte }),
        entry({
          archiveIndex: 1,
          name: 'second.txt',
          compressedSize: megabyte,
          uncompressedSize: 90 * megabyte
        }),
        entry({
          archiveIndex: 2,
          name: 'third.txt',
          compressedSize: megabyte,
          uncompressedSize: 21 * megabyte
        })
      ])
    ).toThrowError(expect.objectContaining({ code: 'total-size' }));
  });

  it('rejects high compression ratios and zero-byte compressed entries with output', () => {
    expect(() =>
      validateZipPreviewLimits([entry({ compressedSize: 1, uncompressedSize: 101 })])
    ).toThrowError(expect.objectContaining({ code: 'compression-ratio' }));

    expect(() =>
      validateZipPreviewLimits([entry({ compressedSize: 0, uncompressedSize: 1 })])
    ).toThrowError(expect.objectContaining({ code: 'compression-ratio' }));
  });

  it('rejects malformed, truncated, and unsupported ZIP directory records', async () => {
    await expect(readZipDirectory(new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04])]))).rejects.toBeInstanceOf(
      ZipPreviewError
    );

    const bytes = zipSync({ 'file.txt': strToU8('content') });
    await expect(readZipDirectory(new Blob([bytes.slice(0, 20)]))).rejects.toMatchObject({
      code: 'malformed'
    });
  });
});
