import { Unzip, UnzipInflate, UnzipPassThrough } from 'fflate';
import { readZipDirectory, type ZipDirectoryEntry } from '../utils/zip-directory';
import { ZIP_PREVIEW_LIMITS, ZipPreviewError } from '../utils/zip-limits';

function assertSupportedEntries(entries: ZipDirectoryEntry[]): void {
  for (const entry of entries) {
    if ((entry.flags & 1) !== 0 || (entry.compression !== 0 && entry.compression !== 8)) {
      throw new ZipPreviewError('unsupported');
    }
  }
}

export async function inspectZipBlob(blob: Blob): Promise<ZipDirectoryEntry[]> {
  const entries = await readZipDirectory(blob);
  assertSupportedEntries(entries);
  return entries;
}

export async function extractZipEntryBlob(blob: Blob, archiveIndex: number): Promise<Blob> {
  const entries = await inspectZipBlob(blob);
  const targetIndex = entries.findIndex(entry => entry.archiveIndex === archiveIndex);
  if (targetIndex < 0) throw new ZipPreviewError('malformed');

  let localEntryIndex = 0;
  let completedEntries = 0;
  let totalActualBytes = 0;
  let inputComplete = false;
  let failure: ZipPreviewError | null = null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let resolveResult: ((value: Blob) => void) | null = null;
  let rejectResult: ((reason: Error) => void) | null = null;
  let selectedBlob: Blob | null = null;

  const result = new Promise<Blob>((resolve, reject) => {
    resolveResult = resolve;
    rejectResult = reject;
  });

  const reject = (error: ZipPreviewError): void => {
    if (failure) return;
    failure = error;
    rejectResult?.(error);
    void reader?.cancel();
  };

  const finish = (): void => {
    if (failure || !inputComplete || completedEntries !== entries.length) return;
    if (localEntryIndex !== entries.length || !selectedBlob) {
      reject(new ZipPreviewError('malformed'));
      return;
    }
    resolveResult?.(selectedBlob);
  };

  const unzip = new Unzip(file => {
    const index = localEntryIndex++;
    const expected = entries[index];
    if (
      !expected ||
      expected.compression !== file.compression ||
      (file.size !== undefined && file.size !== expected.compressedSize) ||
      (file.originalSize !== undefined && file.originalSize !== expected.uncompressedSize)
    ) {
      reject(new ZipPreviewError('malformed'));
      return;
    }

    let actualEntryBytes = 0;
    const currentEntryChunks: BlobPart[] = [];
    file.ondata = (error, data, final) => {
      if (error) {
        reject(new ZipPreviewError('malformed'));
        return;
      }

      if (data?.byteLength) {
        actualEntryBytes += data.byteLength;
        totalActualBytes += data.byteLength;
        if (actualEntryBytes > ZIP_PREVIEW_LIMITS.maxEntryUncompressedBytes) {
          reject(new ZipPreviewError('entry-size'));
          return;
        }
        if (totalActualBytes > ZIP_PREVIEW_LIMITS.maxTotalUncompressedBytes) {
          reject(new ZipPreviewError('total-size'));
          return;
        }

        const ratio =
          expected.compressedSize === 0
            ? Number.POSITIVE_INFINITY
            : actualEntryBytes / expected.compressedSize;
        if (ratio > ZIP_PREVIEW_LIMITS.maxCompressionRatio) {
          reject(new ZipPreviewError('compression-ratio'));
          return;
        }

        if (index === targetIndex) currentEntryChunks.push(data);
      }

      if (final) {
        if (actualEntryBytes !== expected.uncompressedSize) {
          reject(new ZipPreviewError('malformed'));
          return;
        }
        if (index === targetIndex) selectedBlob = new Blob(currentEntryChunks);
        completedEntries++;
        finish();
      }
    };

    file.start();
  });
  unzip.register(UnzipPassThrough);
  unzip.register(UnzipInflate);

  try {
    reader = blob.stream().getReader();
    while (!failure) {
      const { done, value } = await reader.read();
      if (done) {
        unzip.push(new Uint8Array(), true);
        inputComplete = true;
        finish();
        break;
      }
      unzip.push(value);
    }
  } catch {
    reject(new ZipPreviewError('malformed'));
  } finally {
    reader?.releaseLock();
  }

  return result;
}
