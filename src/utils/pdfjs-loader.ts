import { t } from '../i18n';

let pdfjsReady = false;

/**
 * Supplies pdf.js with its binary CMaps from a lazily imported in-memory module instead of
 * fetching them (CSP forbids fetch). Ensures predefined CJK CMaps work fully offline.
 */
export class BundledCMapReaderFactory {
  constructor(_params?: { baseUrl?: string | null; isCompressed?: boolean }) {}
  async fetch({ name }: { name: string }): Promise<{ cMapData: Uint8Array; isCompressed: boolean }> {
    const all = (await import('virtual:pdfjs-cmaps')).default;
    const b64 = all[name];
    if (!b64) throw new Error(`Unknown CMap: ${name}`);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { cMapData: bytes, isCompressed: true };
  }
}

export async function loadPdfJs(onProgress?: (message: string) => void) {
  onProgress?.(t('engine.pdfText'));
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjsReady) {
    const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
    pdfjsReady = true;
  }
  return pdfjs;
}

export function classifyPdfJsError(err: unknown, fileName: string): Error {
  if (err instanceof Error && err.message === 'EMPTY_PDF') {
    return new Error(t('err.emptyFile', { name: fileName }));
  }
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  if (name === 'PasswordException' || msg.includes('password') || msg.includes('encrypt')) {
    return new Error(t('err.pdfEncrypted', { name: fileName }));
  }
  return new Error(t('err.pdfInvalid', { name: fileName }));
}
