import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

const DEFAULT_CHUNK_MB = 1;
const DEFAULT_MAX_DIFFS = 256;

export interface ByteDiff {
  offset: number;
  a: number;
  b: number;
}

export interface BinaryCompareResult {
  identical: boolean;
  sizeA: number;
  sizeB: number;
  sizeDelta: number;
  firstDiffOffset: number | null;
  totalMismatches: number;
  diffs: ByteDiff[];
  capped: boolean;
}

function formatHex(byte: number): string {
  return byte.toString(16).toUpperCase().padStart(2, '0');
}

function formatAscii(byte: number): string {
  const ch = String.fromCharCode(byte);
  return byte >= 0x20 && byte <= 0x7e ? ch : '·';
}

/**
 * Compare two binary blobs byte-for-byte using chunked Blob.slice() reads so
 * multi-gigabyte files never need to be fully resident in memory.
 * Honours AbortSignal on every chunk iteration.
 */
export async function compareBinaryBlobs(
  a: Blob,
  b: Blob,
  signal?: AbortSignal,
  chunkSize: number = DEFAULT_CHUNK_MB * 1024 * 1024,
  maxDiffs: number = DEFAULT_MAX_DIFFS
): Promise<BinaryCompareResult> {
  throwIfAborted(signal);
  const sizeA = a.size;
  const sizeB = b.size;
  const sizeDelta = sizeA - sizeB;
  const compareLength = Math.min(sizeA, sizeB);

  const diffs: ByteDiff[] = [];
  let firstDiffOffset: number | null = null;
  let totalMismatches = 0;
  let capped = false;

  const chunkCount = Math.ceil(compareLength / chunkSize);
  for (let chunk = 0; chunk < chunkCount; chunk++) {
    throwIfAborted(signal);
    const start = chunk * chunkSize;
    const end = Math.min(start + chunkSize, compareLength);
    const [bufA, bufB] = await Promise.all([
      a.slice(start, end).arrayBuffer(),
      b.slice(start, end).arrayBuffer()
    ]);
    throwIfAborted(signal);
    const ua = new Uint8Array(bufA);
    const ub = new Uint8Array(bufB);
    for (let j = 0; j < ua.length; j++) {
      const offset = start + j;
      if (ua[j] !== ub[j]) {
        totalMismatches++;
        if (firstDiffOffset === null) firstDiffOffset = offset;
        if (diffs.length < maxDiffs) {
          diffs.push({ offset, a: ua[j], b: ub[j] });
        } else {
          capped = true;
        }
      }
    }
    throwIfAborted(signal);
  }

  // Extra bytes in the larger file count as mismatches (no counterpart to match).
  const extraBytes = Math.abs(sizeDelta);
  totalMismatches += extraBytes;
  if (firstDiffOffset === null && extraBytes > 0) {
    firstDiffOffset = compareLength;
  }

  return {
    identical: totalMismatches === 0,
    sizeA,
    sizeB,
    sizeDelta,
    firstDiffOffset,
    totalMismatches,
    diffs,
    capped
  };
}

function buildDiffTable(diffs: ByteDiff[]): string {
  if (diffs.length === 0) return '';
  const lines: string[] = ['Offset   File A   File B', '-------- -------- --------'];
  for (const d of diffs) {
    lines.push(
      `${d.offset.toString(16).toUpperCase().padStart(8, '0')}  ${formatHex(d.a)} '${formatAscii(d.a)}'   ${formatHex(d.b)} '${formatAscii(d.b)}'`
    );
  }
  return lines.join('\n');
}

export const binaryCompareTool: Tool = {
  id: 'binary-compare',
  name: 'Binary File Comparator',
  accepts: ['*'],
  needs: 2,
  maxFiles: 2,
  allowEmptyFiles: false,
  allowClear: true,
  desc: 'Compare two binary files byte-for-byte using chunked reads, reporting size delta, first differing offset, and a capped hex/ASCII mismatch table.',
  icon: '<path d="M8 10h.01M12 10h.01M16 10h.01M9 16H5l-7-7h14l-7 7Z"/><path d="M12 13l2 2 4-4"/>',

  optionFields: [
    {
      type: 'number',
      key: 'chunkSize',
      label: 'Chunk size (MB)',
      defaultValue: '1',
      placeholder: 'e.g. 1',
      min: 1
    },
    {
      type: 'number',
      key: 'maxDiffs',
      label: 'Max differences to display',
      defaultValue: '256',
      placeholder: 'e.g. 256',
      min: 1
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    if (files.length !== 2) {
      return {
        summary: 'Binary comparison failed',
        previewText: t('empty.binaryCompare'),
        copyableItems: [],
        outputs: []
      };
    }
    const chunkSizeMB = Number(String(options.values.chunkSize ?? '1')) || 1;
    const maxDiffs = Number(String(options.values.maxDiffs ?? '256')) || 256;
    const chunkSize = Math.max(1, chunkSizeMB) * 1024 * 1024;

    const result = await compareBinaryBlobs(files[0], files[1], options.signal, chunkSize, maxDiffs);
    throwIfAborted(options.signal);

    const sizeDeltaStr = result.sizeDelta >= 0 ? `+${result.sizeDelta}` : String(result.sizeDelta);
    const lines: string[] = [];
    lines.push(result.identical ? 'Files are identical (byte-for-byte match).' : 'Files differ.');
    lines.push(`File A size: ${result.sizeA} bytes`);
    lines.push(`File B size: ${result.sizeB} bytes`);
    lines.push(`Size delta: ${sizeDeltaStr} bytes`);
    if (result.firstDiffOffset !== null) {
      lines.push(
        `First differing byte offset: ${result.firstDiffOffset} (0x${result.firstDiffOffset.toString(16).toUpperCase()})`
      );
    }
    lines.push(`Total mismatched bytes: ${result.totalMismatches}`);
    if (result.capped) {
      lines.push(`Display capped at ${maxDiffs} differences (${result.totalMismatches} total mismatches).`);
    }
    const table = buildDiffTable(result.diffs);
    if (table) {
      lines.push('', table);
    }
    const previewText = lines.join('\n');

    const report = [
      'Binary File Comparison Report (local-only)',
      `File A: ${files[0].name} (${result.sizeA} bytes)`,
      `File B: ${files[1].name} (${result.sizeB} bytes)`,
      `Size delta: ${sizeDeltaStr} bytes`,
      `Result: ${result.identical ? 'IDENTICAL' : 'DIFFERENT'}`,
      result.firstDiffOffset !== null
        ? `First differing byte offset: ${result.firstDiffOffset}`
        : 'No differing bytes.',
      `Total mismatched bytes: ${result.totalMismatches}`,
      '',
      'Mismatch table (offset, File A hex/ASCII, File B hex/ASCII):',
      'Offset   File A   File B',
      '-------- -------- --------',
      ...result.diffs.map(
        d =>
          `${d.offset.toString(16).toUpperCase().padStart(8, '0')}  ${formatHex(d.a)} '${formatAscii(d.a)}'   ${formatHex(d.b)} '${formatAscii(d.b)}'`
      ),
      '',
      result.capped
        ? `Note: display capped at ${maxDiffs} differences; ${result.totalMismatches} total mismatches.`
        : '',
      'All processing performed locally in-browser; no data uploaded.'
    ]
      .filter(Boolean)
      .join('\n');

    return {
      summary: result.identical ? 'Files identical' : 'Files differ',
      previewText,
      copyableItems: [previewText],
      outputs: [
        {
          name: 'binary-comparison-report.txt',
          blob: new Blob([report], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
