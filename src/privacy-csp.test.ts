import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const HTML = ['index.html', 'app/index.html', 'privacy.html', 'terms.html', 'about.html', 'changelog.html', 'contact.html', '404.html'];
const cspOf = (html: string) => html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)?.[1] ?? '';

describe('privacy guarantees that must not regress', () => {
  for (const file of HTML) {
    it(`${file} ships the strict CSP (no network, no inline script, no objects)`, () => {
      const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
      const csp = cspOf(html);
      expect(csp, 'CSP meta tag missing').not.toBe('');
      expect(csp).toContain("connect-src 'none'");
      expect(csp).toContain("script-src 'self'");
      expect(csp).not.toMatch(/unsafe-eval|unsafe-inline.*script-src|script-src[^;]*unsafe-inline/);
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("form-action 'none'");
    });

    it(`${file} includes a skip link, main landmark, and h1 heading`, () => {
      const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
      expect(html).toMatch(/class="skip-link"\s+href="#(main|main-content)"/);
      expect(html).toMatch(/<main[^>]+id="(main|main-content)"/);
      expect(html).toMatch(/<h1[\s>]/);
    });

    it(`${file} loads no third-party scripts, styles or images`, () => {
      const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
      const external = [...html.matchAll(/<(?:script|link|img|iframe)\b[^>]*\b(?:src|href)="(https?:)?\/\/[^"]+"/g)]
        .map(m => m[0])
        .filter(tag => !/rel="(canonical|alternate)"/.test(tag));
      expect(external).toEqual([]);
    });
  }

  it('tool-page generator uses the same CSP as the app shell', () => {
    const gen = fs.readFileSync(path.join(ROOT, 'scripts/build-tool-pages.ts'), 'utf8');
    const genCsp = gen.match(/const CSP =\s*\n?\s*"([^"]+)"/)?.[1];
    expect(genCsp).toBe(cspOf(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')));
  });

  it('source never calls fetch/XHR/WebSocket/sendBeacon (all processing is local)', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) walk(full);
        else if (/\.ts$/.test(name) && !/\.test\.ts$/.test(name) && !/\.d\.ts$/.test(name)) {
          const src = fs.readFileSync(full, 'utf8');
          if (/(?<!async )\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|EventSource)\s*\(/.test(src.replace(/\/\/.*$/gm, ''))) offenders.push(full);
        }
      }
    };
    walk(path.join(ROOT, 'src'));
    expect(offenders).toEqual([]);
  });
});
