export const ZIP_PREVIEW_LIMITS = {
  maxEntries: 1_000,
  maxTotalUncompressedBytes: 200 * 1024 * 1024,
  maxEntryUncompressedBytes: 100 * 1024 * 1024,
  maxCompressionRatio: 100
} as const;

export type ZipPreviewErrorCode =
  | 'malformed'
  | 'unsupported'
  | 'entry-count'
  | 'total-size'
  | 'entry-size'
  | 'compression-ratio'
  | 'worker';

export class ZipPreviewError extends Error {
  constructor(readonly code: ZipPreviewErrorCode) {
    super(code);
    this.name = 'ZipPreviewError';
  }
}
