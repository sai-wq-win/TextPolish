export type SniffedFileFormat = 'pdf' | 'png' | 'jpeg' | 'zip' | 'docx';

const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d];
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const ZIP_END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;
const ZIP_CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const ZIP_COMMENT_MAX_BYTES = 65_535;
const ZIP_END_OF_CENTRAL_DIRECTORY_BYTES = 22;
const MAX_DOCX_CENTRAL_DIRECTORY_BYTES = 2 * 1024 * 1024;
const MAX_DOCX_ENTRY_NAMES = 10_000;

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

function isZipSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  const marker = bytes[2] | (bytes[3] << 8);
  return marker === 0x0403 || marker === 0x0605 || marker === 0x0807;
}

async function hasDocxPackageMarkers(blob: Blob): Promise<boolean> {
  if (blob.size < ZIP_END_OF_CENTRAL_DIRECTORY_BYTES) return false;

  const tailStart = Math.max(
    0,
    blob.size - ZIP_END_OF_CENTRAL_DIRECTORY_BYTES - ZIP_COMMENT_MAX_BYTES
  );
  const tail = new Uint8Array(await blob.slice(tailStart).arrayBuffer());
  const tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let endOffset = -1;

  for (
    let offset = tail.byteLength - ZIP_END_OF_CENTRAL_DIRECTORY_BYTES;
    offset >= 0;
    offset--
  ) {
    if (
      tailView.getUint32(offset, true) === ZIP_END_OF_CENTRAL_DIRECTORY_SIGNATURE &&
      offset + ZIP_END_OF_CENTRAL_DIRECTORY_BYTES + tailView.getUint16(offset + 20, true) ===
        tail.byteLength
    ) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) return false;

  const diskNumber = tailView.getUint16(endOffset + 4, true);
  const centralDirectoryDisk = tailView.getUint16(endOffset + 6, true);
  const entriesOnDisk = tailView.getUint16(endOffset + 8, true);
  const entryCount = tailView.getUint16(endOffset + 10, true);
  const centralDirectorySize = tailView.getUint32(endOffset + 12, true);
  const centralDirectoryOffset = tailView.getUint32(endOffset + 16, true);
  const endRecordPosition = tailStart + endOffset;

  if (
    diskNumber !== 0 ||
    centralDirectoryDisk !== 0 ||
    entriesOnDisk !== entryCount ||
    entryCount === 0xffff ||
    entryCount > MAX_DOCX_ENTRY_NAMES ||
    centralDirectorySize === 0xffffffff ||
    centralDirectoryOffset === 0xffffffff ||
    centralDirectorySize > MAX_DOCX_CENTRAL_DIRECTORY_BYTES ||
    centralDirectoryOffset + centralDirectorySize > endRecordPosition
  ) {
    return false;
  }

  const directory = new Uint8Array(
    await blob
      .slice(centralDirectoryOffset, centralDirectoryOffset + centralDirectorySize)
      .arrayBuffer()
  );
  const directoryView = new DataView(directory.buffer, directory.byteOffset, directory.byteLength);
  let cursor = 0;
  let hasDocumentXml = false;
  let hasContentTypes = false;
  const decoder = new TextDecoder();

  for (let index = 0; index < entryCount; index++) {
    if (
      cursor + 46 > directory.byteLength ||
      directoryView.getUint32(cursor, true) !== ZIP_CENTRAL_DIRECTORY_SIGNATURE
    ) {
      return false;
    }

    const nameLength = directoryView.getUint16(cursor + 28, true);
    const extraLength = directoryView.getUint16(cursor + 30, true);
    const commentLength = directoryView.getUint16(cursor + 32, true);
    const recordLength = 46 + nameLength + extraLength + commentLength;
    if (cursor + recordLength > directory.byteLength) return false;

    const name = decoder.decode(directory.subarray(cursor + 46, cursor + 46 + nameLength));
    if (name === 'word/document.xml') hasDocumentXml = true;
    if (name === '[Content_Types].xml') hasContentTypes = true;
    cursor += recordLength;
  }

  return hasDocumentXml && hasContentTypes;
}

export async function sniffFileContent(blob: Blob): Promise<SniffedFileFormat | null> {
  const signature = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  if (startsWith(signature, PDF_SIGNATURE)) return 'pdf';
  if (startsWith(signature, PNG_SIGNATURE)) return 'png';
  if (signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff) {
    return 'jpeg';
  }
  if (!isZipSignature(signature)) return null;

  return (await hasDocxPackageMarkers(blob)) ? 'docx' : 'zip';
}
