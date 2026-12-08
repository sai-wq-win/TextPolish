import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { extractZipEntryBlob, inspectZipBlob } from './zip-preview';

function setDeclaredUncompressedSize(bytes: Uint8Array, size: number): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let endOffset = -1;
  for (let offset = bytes.byteLength - 22; offset >= 0; offset--) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) throw new Error('ZIP end record not found');
  const centralOffset = view.getUint32(endOffset + 16, true);
  view.setUint32(22, size, true);
  view.setUint32(centralOffset + 24, size, true);
}

describe('streaming ZIP preview extraction', () => {
  it('indexes only ZIP metadata and extracts one selected entry', async () => {
    const archive = new Blob([
      zipSync({
        'page-001.txt': strToU8('first page'),
        'page-002.txt': strToU8('second page')
      })
    ]);

    const entries = await inspectZipBlob(archive);
    expect(entries.map(entry => entry.name)).toEqual(['page-001.txt', 'page-002.txt']);
    expect(await (await extractZipEntryBlob(archive, 1)).text()).toBe('second page');
  });

  it('rejects actual expansion that exceeds the declared compression ratio', async () => {
    const bytes = zipSync({ 'payload.txt': new Uint8Array(8_192).fill(65) });
    setDeclaredUncompressedSize(bytes, 100);
    const archive = new Blob([bytes]);

    await expect(extractZipEntryBlob(archive, 0)).rejects.toMatchObject({
      code: 'compression-ratio'
    });
  });

  it('rejects decompressed byte counts that disagree with declared metadata', async () => {
    const bytes = zipSync({ 'payload.txt': strToU8('ordinary text with little compression') });
    setDeclaredUncompressedSize(bytes, 4);
    const archive = new Blob([bytes]);

    await expect(extractZipEntryBlob(archive, 0)).rejects.toMatchObject({
      code: 'malformed'
    });
  });
});
