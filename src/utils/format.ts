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

export function categoryOf(filename: string): FileCategory {
  const ext = extOf(filename);
  if (ext === '.pdf') return 'pdf';
  if (ext === '.txt' || ext === '.md') return 'text';
  if (ext === '.docx') return 'word';
  if (ext === '.jpg' || ext === '.jpeg' || ext === '.png') return 'image';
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
  const sentenceMatches = trimmed.match(/[^.!?。！？؟]+[.!?。！？؟]+/g);
  return sentenceMatches ? sentenceMatches.length : 1;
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

export async function readTextFromFile(
  file: File,
  onProgress?: (message: string) => void
): Promise<string> {
  const ext = extOf(file.name);
  if (ext === '.txt' || ext === '.md' || ext === '.bib') {
    const raw = await file.text();
    return raw.replace(/^\uFEFF/, '');
  }
  if (ext === '.docx') {
    onProgress?.('Loading Word engine…');
    const mammoth = await import('mammoth');
    try {
      const arrayBuffer = await file.arrayBuffer();
      if (arrayBuffer.byteLength === 0) {
        throw new Error('Empty file');
      }
      const result = await mammoth.extractRawText({ arrayBuffer });
      return result.value.replace(/^\uFEFF/, '');
    } catch {
      throw new Error(`Could not read "${file.name}". It may be corrupted or not a valid .docx file.`);
    }
  }
  throw new Error(`Unsupported text file format: ${file.name}`);
}

export function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
