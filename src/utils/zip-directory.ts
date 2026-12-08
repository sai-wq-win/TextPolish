import { ZIP_PREVIEW_LIMITS, ZipPreviewError } from './zip-limits';

const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_FILE_HEADER = 0x04034b50;
const MAX_ZIP_COMMENT_BYTES = 65_535;
const END_OF_CENTRAL_DIRECTORY_SIZE = 22;

export interface ZipDirectoryEntry {
  archiveIndex: number;
  name: string;
  compression: number;
  flags: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  isDirectory: boolean;
}

function u16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function u32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

export function validateZipPreviewLimits(entries: ZipDirectoryEntry[]): void {
  if (entries.length > ZIP_PREVIEW_LIMITS.maxEntries) {
    throw new ZipPreviewError('entry-count');
  }

  let totalUncompressedBytes = 0;
  for (const entry of entries) {
    if (entry.uncompressedSize > ZIP_PREVIEW_LIMITS.maxEntryUncompressedBytes) {
      throw new ZipPreviewError('entry-size');
    }

    totalUncompressedBytes += entry.uncompressedSize;
    if (totalUncompressedBytes > ZIP_PREVIEW_LIMITS.maxTotalUncompressedBytes) {
      throw new ZipPreviewError('total-size');
    }

    const ratio =
      entry.compressedSize === 0
        ? entry.uncompressedSize === 0
          ? 1
          : Number.POSITIVE_INFINITY
        : entry.uncompressedSize / entry.compressedSize;
    if (ratio > ZIP_PREVIEW_LIMITS.maxCompressionRatio) {
      throw new ZipPreviewError('compression-ratio');
    }
  }
}

export async function readZipDirectory(blob: Blob): Promise<ZipDirectoryEntry[]> {
  if (blob.size < END_OF_CENTRAL_DIRECTORY_SIZE) {
    throw new ZipPreviewError('malformed');
  }

  const tailStart = Math.max(
    0,
    blob.size - END_OF_CENTRAL_DIRECTORY_SIZE - MAX_ZIP_COMMENT_BYTES
  );
  const tail = new Uint8Array(await blob.slice(tailStart).arrayBuffer());
  const tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let endOffset = -1;

  for (let offset = tail.byteLength - END_OF_CENTRAL_DIRECTORY_SIZE; offset >= 0; offset--) {
    if (
      u32(tailView, offset) === END_OF_CENTRAL_DIRECTORY &&
      offset + END_OF_CENTRAL_DIRECTORY_SIZE + u16(tailView, offset + 20) === tail.byteLength
    ) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) throw new ZipPreviewError('malformed');

  const diskNumber = u16(tailView, endOffset + 4);
  const centralDirectoryDisk = u16(tailView, endOffset + 6);
  const entriesOnDisk = u16(tailView, endOffset + 8);
  const entryCount = u16(tailView, endOffset + 10);
  const centralDirectorySize = u32(tailView, endOffset + 12);
  const centralDirectoryOffset = u32(tailView, endOffset + 16);
  const endRecordPosition = tailStart + endOffset;

  if (
    diskNumber !== 0 ||
    centralDirectoryDisk !== 0 ||
    entriesOnDisk !== entryCount ||
    entryCount === 0xffff ||
    centralDirectorySize === 0xffffffff ||
    centralDirectoryOffset === 0xffffffff
  ) {
    throw new ZipPreviewError('unsupported');
  }
  if (entryCount > ZIP_PREVIEW_LIMITS.maxEntries) {
    throw new ZipPreviewError('entry-count');
  }
  if (
    centralDirectoryOffset + centralDirectorySize > endRecordPosition ||
    centralDirectoryOffset > blob.size
  ) {
    throw new ZipPreviewError('malformed');
  }

  const entries: ZipDirectoryEntry[] = [];
  let cursor = centralDirectoryOffset;
  const centralDirectoryEnd = centralDirectoryOffset + centralDirectorySize;

  for (let archiveIndex = 0; archiveIndex < entryCount; archiveIndex++) {
    if (cursor + 46 > centralDirectoryEnd) throw new ZipPreviewError('malformed');
    const header = new Uint8Array(await blob.slice(cursor, cursor + 46).arrayBuffer());
    const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
    if (u32(view, 0) !== CENTRAL_DIRECTORY_ENTRY) throw new ZipPreviewError('malformed');

    const flags = u16(view, 8);
    const compression = u16(view, 10);
    const compressedSize = u32(view, 20);
    const uncompressedSize = u32(view, 24);
    const nameLength = u16(view, 28);
    const extraLength = u16(view, 30);
    const commentLength = u16(view, 32);
    const diskStart = u16(view, 34);
    const localHeaderOffset = u32(view, 42);
    const recordLength = 46 + nameLength + extraLength + commentLength;
    if (
      cursor + recordLength > centralDirectoryEnd ||
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff ||
      diskStart !== 0
    ) {
      throw new ZipPreviewError('unsupported');
    }
    if (localHeaderOffset + 30 > centralDirectoryOffset) {
      throw new ZipPreviewError('malformed');
    }

    const nameBytes = await blob
      .slice(cursor + 46, cursor + 46 + nameLength)
      .arrayBuffer();
    const localHeader = new Uint8Array(
      await blob.slice(localHeaderOffset, localHeaderOffset + 30).arrayBuffer()
    );
    if (localHeader.byteLength !== 30) throw new ZipPreviewError('malformed');
    const localView = new DataView(localHeader.buffer, localHeader.byteOffset, localHeader.byteLength);
    const localFlags = u16(localView, 6);
    const localCompression = u16(localView, 8);
    const localCompressedSize = u32(localView, 18);
    const localUncompressedSize = u32(localView, 22);
    const localNameLength = u16(localView, 26);
    const localExtraLength = u16(localView, 28);
    const localRecordEnd = localHeaderOffset + 30 + localNameLength + localExtraLength;
    if (
      u32(localView, 0) !== LOCAL_FILE_HEADER ||
      localFlags !== flags ||
      localCompression !== compression ||
      localNameLength !== nameLength ||
      localRecordEnd > centralDirectoryOffset ||
      localCompressedSize === 0xffffffff ||
      localUncompressedSize === 0xffffffff
    ) {
      throw new ZipPreviewError('malformed');
    }

    const localNameBytes = await blob
      .slice(localHeaderOffset + 30, localHeaderOffset + 30 + localNameLength)
      .arrayBuffer();
    const centralName = new Uint8Array(nameBytes);
    const localName = new Uint8Array(localNameBytes);
    if (
      localName.byteLength !== nameLength ||
      localName.some((byte, index) => byte !== centralName[index])
    ) {
      throw new ZipPreviewError('malformed');
    }
    if ((flags & 8) === 0) {
      if (localCompressedSize !== compressedSize || localUncompressedSize !== uncompressedSize) {
        throw new ZipPreviewError('malformed');
      }
    } else if (
      (localCompressedSize !== 0 && localCompressedSize !== compressedSize) ||
      (localUncompressedSize !== 0 && localUncompressedSize !== uncompressedSize)
    ) {
      throw new ZipPreviewError('malformed');
    }

    const name = new TextDecoder().decode(nameBytes);
    entries.push({
      archiveIndex,
      name,
      compression,
      flags,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      isDirectory: name.endsWith('/')
    });
    cursor += recordLength;
  }

  entries.sort((a, b) => a.localHeaderOffset - b.localHeaderOffset);
  if (entries.some((entry, index) => index > 0 && entry.localHeaderOffset === entries[index - 1].localHeaderOffset)) {
    throw new ZipPreviewError('malformed');
  }
  validateZipPreviewLimits(entries);
  return entries;
}
