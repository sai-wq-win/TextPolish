import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

type ImageFormat = 'jpeg' | 'png' | 'gif' | 'webp' | 'bmp' | 'svg' | 'unknown';

interface ExifIfd {
  entries: Record<number, string>;
  nextOffset: number;
}

function readUint16(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  if (littleEndian) return bytes[offset] | (bytes[offset + 1] << 8);
  return (bytes[offset] << 8) | bytes[offset + 1];
}
function readUint32(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  if (littleEndian) return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24);
  return (bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
}
function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  return new TextDecoder('ascii', { fatal: false }).decode(bytes.slice(offset, offset + length)).replace(/\0+$/, '');
}

const EXIF_TAGS: Record<number, string> = {
  0x010F: 'Make', 0x0110: 'Model', 0x0132: 'DateTime', 0x0131: 'Software',
  0x829A: 'ExposureTime', 0x829D: 'FNumber', 0x8827: 'ISOSpeedRatings',
  0x9201: 'ShutterSpeedValue', 0x9209: 'Flash', 0xA002: 'FocalLength',
  0xA432: 'ExposureBiasValue'
};

function parseExifIfd(bytes: Uint8Array, offset: number, littleEndian: boolean): ExifIfd {
  const entries: Record<number, string> = {};
  const count = readUint16(bytes, offset, littleEndian);
  let pos = offset + 2;
  for (let i = 0; i < count; i++) {
    const tag = readUint16(bytes, pos, littleEndian);
    const type = readUint16(bytes, pos + 2, littleEndian);
    const numValues = readUint32(bytes, pos + 4, littleEndian);
    const valueOffset = readUint32(bytes, pos + 8, littleEndian);
    const typeSizes: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 };
    const size = typeSizes[type] ?? 1;
    const value = size * numValues <= 4 ? readAscii(bytes, pos + 8, size * numValues) : readAscii(bytes, valueOffset, size * numValues);
    entries[tag] = EXIF_TAGS[tag] ? `${EXIF_TAGS[tag]}: ${value}` : `tag ${tag}: ${value}`;
    pos += 12;
  }
  const nextOffset = readUint32(bytes, pos, littleEndian);
  return { entries, nextOffset };
}

function parseExif(data: Uint8Array): Record<string, string> {
  const findings: Record<string, string> = {};
  const exifSig = new TextEncoder().encode('Exif\0\0');
  for (let i = 0; i < data.length - exifSig.length; i++) {
    let match = true;
    for (let j = 0; j < exifSig.length; j++) {
      if (data[i + j] !== exifSig[j]) { match = false; break; }
    }
    if (!match) continue;
    let ti = i + exifSig.length;
    const endian = data[ti] === 0x49 ? true : data[ti] === 0x4D ? false : null;
    if (endian === null) continue;
    if (readUint16(data, ti + 2, endian) !== 0x002A) continue;
    const firstIfdOffset = readUint32(data, ti + 4, endian);
    const ifd = parseExifIfd(data, ti + firstIfdOffset, endian);
    for (const label of Object.values(ifd.entries)) {
      findings[label] = label;
    }
    break;
  }
  return findings;
}

export function detectFormat(data: Uint8Array): ImageFormat {
  if (data.length >= 4 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) return 'png';
  if (data.length >= 2 && data[0] === 0xff && data[1] === 0xd8) return 'jpeg';
  if (data.length >= 3 && data[0] === 0x47 && data[1] === 0x49 && data[2] === 0x46) return 'gif';
  if (data.length >= 12 && data[0] === 0x52 && data[1] === 0x49 && data[2] === 0x46 && data[3] === 0x46 &&
      data[8] === 0x57 && data[9] === 0x45 && data[10] === 0x42 && data[11] === 0x50) return 'webp';
  if (data.length >= 2 && data[0] === 0x42 && data[1] === 0x4d) return 'bmp';
  if (data.length >= 4 && new TextDecoder().decode(data.slice(0, 4)).toLowerCase().startsWith('<svg')) return 'svg';
  return 'unknown';
}

export function parseDimensions(data: Uint8Array, format: ImageFormat): { width: number; height: number } | null {
  try {
    if (format === 'png' && data.length >= 24) {
      return { width: readUint32(data, 16, false), height: readUint32(data, 20, false) };
    }
    if (format === 'gif' && data.length >= 10) {
      return { width: readUint16(data, 6, true), height: readUint16(data, 8, true) };
    }
    if (format === 'jpeg') {
      for (let i = 4; i < data.length - 4; i++) {
        if (data[i] === 0xff && (data[i + 1] & 0xf0) === 0xc0) {
          return { width: readUint16(data, i + 5, false), height: readUint16(data, i + 7, false) };
        }
      }
    }
    if (format === 'bmp' && data.length >= 26) {
      return { width: readUint32(data, 18, true), height: Math.abs(readUint32(data, 22, true)) };
    }
  } catch { return null; }
  return null;
}

export function stripExifFromJpeg(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < data.length - 1) {
    if (data[i] === 0xff && data[i + 1] === 0xe1) {
      const len = readUint16(data, i + 2, false);
      const segmentStart = i + 4;
      const segmentEnd = i + 2 + len;
      const exifSig = new TextEncoder().encode('Exif\0\0');
      let hasExif = true;
      for (let j = 0; j < exifSig.length && segmentStart + j < segmentEnd; j++) {
        if (data[segmentStart + j] !== exifSig[j]) { hasExif = false; break; }
      }
      if (!hasExif) {
        out.push(0xff, 0xe1);
        for (let j = 0; j < len; j++) out.push(data[i + 2 + j]);
      }
      i = segmentEnd;
    } else {
      out.push(data[i]);
      i++;
    }
  }
  if (data.length > 0) out.push(data[data.length - 1]);
  return new Uint8Array(out);
}

export function inspectImage(data: Uint8Array): {
  ok: true;
  format: ImageFormat;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  exif: Record<string, string>;
} {
  const format = detectFormat(data);
  const dims = parseDimensions(data, format);
  const exif = parseExif(data);
  return {
    ok: true,
    format,
    width: dims?.width ?? null,
    height: dims?.height ?? null,
    sizeBytes: data.byteLength,
    exif
  };
}

export const imageMetadataInspectorTool: Tool = {
  id: 'image-metadata-inspector',
  name: 'Image Metadata Inspector',
  accepts: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'],
  needs: 0,
  maxFiles: 1,
  desc: 'Inspect image dimensions, format, EXIF, and color info; strip metadata locally.',
  icon: '<path d="M14.5 2h-13C.6 2 0 2.6 0 4.2v13.6C0 19.4.6 20 1.4 20h13.2c.8 0 1.4-.6 1.4-1.4V4.2c0-.8-.6-1.4-1.4-1.4z"/><path d="M18 14H4v-2h14v2zM18 8H4V6h14v2zM18 20H4v-2h14v2z"/>',

  optionFields: [
    {
      type: 'checkbox',
      key: 'strip',
      label: 'Strip metadata on export',
      defaultValue: false
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    if (files.length === 0) {
      return {
        summary: t('tool.image-metadata-inspector.name'),
        previewText: t('empty.imageMetadata'),
        copyableItems: [],
        outputs: []
      };
    }
    const file = files[0];
    const arrayBuffer = await file.arrayBuffer();
    throwIfAborted(options.signal);
    let outData: Uint8Array = new Uint8Array(arrayBuffer);
    throwIfAborted(options.signal);
    const result = inspectImage(outData);
    throwIfAborted(options.signal);

    const lines: string[] = [];
    lines.push(`File: ${file.name}`);
    lines.push(`Format: ${result.format.toUpperCase()}`);
    lines.push(`Size: ${result.sizeBytes} bytes`);
    if (result.width !== null) lines.push(`Dimensions: ${result.width} × ${result.height}`);
    lines.push('');
    lines.push('EXIF / camera data:');
    if (Object.keys(result.exif).length === 0) lines.push('(none found)');
    else for (const v of Object.values(result.exif)) lines.push(`- ${v}`);

    const report = lines.join('\n');
    const preview = report.length > 4000 ? `${report.slice(0, 4000)}\n…` : report;

    const strip = Boolean(options.values.strip);
    if (strip && result.format === 'jpeg') {
      outData = stripExifFromJpeg(outData);
    }

    const payload = strip ? new Uint8Array(outData) : new TextEncoder().encode(report);
    return {
      summary: `Inspected ${result.format.toUpperCase()} ${result.width ?? '?'}×${result.height ?? '?'}.`,
      previewText: preview,
      copyableItems: [report],
      outputs: [
        {
          name: strip ? `${file.name.replace(/\.[^/.]+$/, '')}-stripped.${result.format}` : `image-info.txt`,
          blob: new Blob([payload], {
            type: strip
              ? (result.format === 'svg' ? 'image/svg+xml' : `image/${result.format}`)
              : 'text/plain;charset=utf-8'
          })
        }
      ]
    };
  }
};
