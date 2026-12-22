import { t } from '../i18n';
import { sniffFileContent, type SniffedFileFormat } from './file-sniff';
import { throwIfAborted } from './pdf-utils';

export type FileCategory = 'pdf' | 'text' | 'word' | 'image' | 'bib' | 'other';

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function extOf(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot > 0 ? filename.slice(dot).toLowerCase() : '';
}

const EXTENSION_FORMATS: Partial<Record<string, SniffedFileFormat>> = {
  '.pdf': 'pdf',
  '.png': 'png',
  '.jpg': 'jpeg',
  '.jpeg': 'jpeg',
  '.zip': 'zip',
  '.docx': 'docx'
};

export interface FileFormatInspection {
  expected: SniffedFileFormat | null;
  detected: SniffedFileFormat | null;
  mismatch: boolean;
}

export async function inspectFileFormat(file: File): Promise<FileFormatInspection> {
  const expected = EXTENSION_FORMATS[extOf(file.name)] ?? null;
  const detected = await sniffFileContent(file);
  return {
    expected,
    detected,
    mismatch: detected !== null && detected !== expected
  };
}

export function categoryOf(filename: string): FileCategory {
  const ext = extOf(filename);
  if (ext === '.pdf') return 'pdf';
  if (ext === '.txt' || ext === '.md') return 'text';
  if (ext === '.docx') return 'word';
  if (ext === '.jpg' || ext === '.jpeg' || ext === '.png' || ext === '.webp' || ext === '.gif' || ext === '.bmp' || ext === '.svg') return 'image';
  if (ext === '.bib') return 'bib';
  return 'other';
}

export function escapeHtml(input: string): string {
  return input.replace(/[&<>"']/g, ch => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return ch;
    }
  });
}

export function relativeTime(timestamp: number): string {
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function countWordsInString(text: string): number {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return 0;

  // Count CJK characters individually (standard academic convention for Han/Kana),
  // and count whitespace-delimited non-CJK tokens containing at least one letter or digit.
  const cjkMatches = cleaned.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  const withoutCjk = cleaned.replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu, ' ').trim();
  if (!withoutCjk) return cjkCount;

  const nonCjkTokens = withoutCjk
    .split(/\s+/)
    .filter(token => /[\p{L}\p{N}]/u.test(token));
  return cjkCount + nonCjkTokens.length;
}

export function countSentencesInString(text: string): number {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return 0;
  const matcher = /[^.!?。！？؟]+[.!?。！？؟]+/g;
  const sentenceMatches = trimmed.match(matcher);
  if (!sentenceMatches) return 1;
  const consumed = sentenceMatches.join('').length;
  const trailing = trimmed.slice(consumed).trim();
  const hasTrailingSentence = /[\p{L}\p{N}]/u.test(trailing);
  return sentenceMatches.length + (hasTrailingSentence ? 1 : 0);
}

export function cleanPlainText(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\u200B/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\u00A0/g, ' ')
    .split('\n')
    .map(line => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeDoi(raw: string | undefined): string {
  return (raw ?? '')
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '');
}

export async function readTextBlob(file: Blob, signal?: AbortSignal): Promise<string> {
  throwIfAborted(signal);
  // Browsers decode Blob.text() as UTF-8 unconditionally. Files written by Windows tools
  // (Notepad, Excel CSV export) are often UTF-16 with a BOM, which would otherwise turn into
  // silent mojibake full of NULs and replacement characters.
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  throwIfAborted(signal);
  if (head[0] === 0xff && head[1] === 0xfe) {
    const bytes = await file.arrayBuffer();
    throwIfAborted(signal);
    return new TextDecoder('utf-16le').decode(bytes);
  }
  if (head[0] === 0xfe && head[1] === 0xff) {
    const bytes = await file.arrayBuffer();
    throwIfAborted(signal);
    return new TextDecoder('utf-16be').decode(bytes);
  }
  const text = await file.text();
  throwIfAborted(signal);
  return text;
}

const PLAIN_TEXT_EXTS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.bib',
  '.ris',
  '.json',
  '.csv',
  '.tsv',
  '.yaml',
  '.yml',
  '.env',
  '.tex',
  '.css',
  '.html',
  '.htm',
  '.svg',
  '.xml',
  '.log'
]);

export async function readTextFromFile(
  file: File,
  onProgress?: (message: string) => void,
  signal?: AbortSignal
): Promise<string> {
  throwIfAborted(signal);
  const ext = extOf(file.name).toLowerCase();
  if (PLAIN_TEXT_EXTS.has(ext)) {
    const raw = await readTextBlob(file, signal);
    return raw.replace(/^\uFEFF/, '');
  }
  if (ext === '.docx') {
    onProgress?.(t('engine.word'));
    const mammoth = await import('mammoth');
    throwIfAborted(signal);
    try {
      const arrayBuffer = await file.arrayBuffer();
      throwIfAborted(signal);
      if (arrayBuffer.byteLength === 0) {
        throw new Error('Empty file');
      }
      const mammothInput =
        typeof Buffer !== 'undefined'
          ? ({ arrayBuffer, buffer: Buffer.from(arrayBuffer) } as unknown as { arrayBuffer: ArrayBuffer })
          : { arrayBuffer };
      const result = await mammoth.extractRawText(mammothInput);
      throwIfAborted(signal);
      return result.value.replace(/^\uFEFF/, '');
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error;
      throw new Error(t('err.docxRead', { name: file.name }));
    }
  }
  throw new Error(t('err.unsupportedText', { name: file.name }));
}

export function sanitizeZipEntryName(rawName: string): string {
  const normalized = rawName.replace(/[\u0000-\u001F\\]+/g, '/').split('/').pop() ?? 'file';
  const safe = normalized.replace(/^\.+/, '').trim();
  return safe || 'file';
}

export function uniqueZipName(entries: Record<string, Uint8Array>, desired: string): string {
  const safeDesired = sanitizeZipEntryName(desired);
  if (!(safeDesired in entries)) return safeDesired;
  const dot = safeDesired.lastIndexOf('.');
  const stem = dot > 0 ? safeDesired.slice(0, dot) : safeDesired;
  const ext = dot > 0 ? safeDesired.slice(dot) : '';
  let n = 2;
  while (`${stem}-${n}${ext}` in entries) n++;
  return `${stem}-${n}${ext}`;
}

export function uint8ToBlob(bytes: Uint8Array, type: string): Blob {
  if (
    typeof ArrayBuffer !== 'undefined' &&
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return new Blob([bytes.buffer], { type });
  }
  return new Blob([bytes.slice().buffer], { type });
}

export function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
