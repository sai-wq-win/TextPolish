import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

const VIRTUAL_ID = 'virtual:pdfjs-cmaps';
const RESOLVED_ID = '\0' + VIRTUAL_ID;

/**
 * Exposes pdf.js's binary CMaps as an in-memory module so PDF → text can decode CJK PDFs that use
 * predefined character maps (non-embedded Chinese/Japanese/Korean fonts) WITHOUT any network
 * request. This keeps `connect-src 'none'` intact. The module is only imported on demand.
 */
export function pdfjsCmaps(): Plugin {
  return {
    name: 'textpolish-pdfjs-cmaps',
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : null;
    },
    load(id) {
      if (id !== RESOLVED_ID) return null;
      const dir = path.resolve('node_modules/pdfjs-dist/cmaps');
      const entries: Record<string, string> = {};
      for (const file of fs.readdirSync(dir).sort()) {
        if (!file.endsWith('.bcmap')) continue;
        entries[file.slice(0, -'.bcmap'.length)] = fs.readFileSync(path.join(dir, file)).toString('base64');
      }
      return `export default ${JSON.stringify(entries)};`;
    }
  };
}
