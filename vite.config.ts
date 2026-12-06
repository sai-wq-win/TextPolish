import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// GitHub Pages project sites are served from a subpath such as /TextPolish/.
// Local development, preview and CI keep the root base unless VITE_BASE is set.
function normalizeBase(raw?: string): string {
  const trimmed = (raw || '/').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withLead = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLead.endsWith('/') ? withLead : `${withLead}/`;
}

const base = normalizeBase(process.env.VITE_BASE);

function rewriteRootLinks(): Plugin {
  return {
    name: 'textpolish-base-links',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        if (base === '/') return html;
        return html.replace(/\b(href|src)="(\/[^"]*)"/g, (match, attr, value) => {
          if (value.startsWith('//') || value === base || value.startsWith(base)) return match;
          return `${attr}="${base}${value.slice(1)}"`;
        });
      }
    }
  };
}

function collectHtmlInputs(): Record<string, string> {
  const inputs: Record<string, string> = {
    main: path.resolve(__dirname, 'index.html'),
    app: path.resolve(__dirname, 'app/index.html'),
    privacy: path.resolve(__dirname, 'privacy.html'),
    terms: path.resolve(__dirname, 'terms.html'),
    about: path.resolve(__dirname, 'about.html'),
    changelog: path.resolve(__dirname, 'changelog.html'),
    contact: path.resolve(__dirname, 'contact.html'),
    notfound: path.resolve(__dirname, '404.html')
  };

  const toolsDir = path.resolve(__dirname, 'tools');
  if (fs.existsSync(toolsDir)) {
    for (const entry of fs.readdirSync(toolsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const htmlPath = path.join(toolsDir, entry.name, 'index.html');
      if (fs.existsSync(htmlPath)) {
        inputs[`tool-${entry.name}`] = htmlPath;
      }
    }
  }

  return inputs;
}

function emitAssetManifest(): Plugin {
  return {
    name: 'textpolish-asset-manifest',
    apply: 'build',
    // Runs after Vite has written dist/, so the list only contains files that really exist.
    closeBundle() {
      const dist = path.resolve('dist');
      const found: string[] = [];
      const walk = (dir: string) => {
        for (const name of fs.readdirSync(dir)) {
          const full = path.join(dir, name);
          if (fs.statSync(full).isDirectory()) walk(full);
          else {
            const rel = '/' + path.relative(dist, full).split(path.sep).join('/');
            if (rel.startsWith('/assets/') || /\/index\.html$/.test(rel) && rel.startsWith('/tools/')) found.push(rel);
          }
        }
      };
      walk(dist);
      // Tool pages are cached under their folder URL, e.g. /tools/split-pdf/
      const assets = found.map(f => (f.startsWith('/tools/') ? f.replace(/index\.html$/, '') : f));
      fs.writeFileSync(path.join(dist, 'asset-manifest.json'), JSON.stringify({ assets }, null, 2));
    }
  };
}

export default defineConfig({
  base,
  plugins: [rewriteRootLinks(), emitAssetManifest()],
  build: {
    assetsInlineLimit: 0,
    target: 'es2022',
    rollupOptions: {
      input: collectHtmlInputs(),
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/pdf-lib')) return 'vendor-pdf-lib';
          if (id.includes('node_modules/mammoth')) return 'vendor-mammoth';
          if (id.includes('node_modules/fflate')) return 'vendor-fflate';
          if (id.includes('node_modules/pdfjs-dist')) return 'vendor-pdfjs';
          if (id.includes('node_modules/citeproc')) return 'vendor-citeproc';
          if (id.includes('/src/tools/csl/')) return 'vendor-csl-styles';
          return undefined;
        }
      }
    }
  }
});
