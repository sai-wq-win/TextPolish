import { createReadStream } from 'node:fs';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

async function startTempServer(
  rootDir: string,
  basePath = '/',
  interceptor?: (pathname: string, res: http.ServerResponse) => boolean
): Promise<{ server: http.Server; origin: string }> {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    let pathname = decodeURIComponent(reqUrl.pathname);
    if (basePath !== '/') {
      if (!pathname.startsWith(basePath)) {
        res.statusCode = 404;
        res.end('Not under base');
        return;
      }
      pathname = '/' + pathname.slice(basePath.length);
    }
    if (interceptor && interceptor(pathname, res)) return;
    if (pathname.endsWith('/')) pathname += 'index.html';
    const filePath = path.join(rootDir, pathname.replace(/^\//, ''));
    const ext = path.extname(filePath);
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    const stream = createReadStream(filePath);
    stream.on('error', () => {
      res.statusCode = 404;
      res.end('Not found');
    });
    stream.pipe(res);
  });

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind server');
  return { server, origin: `http://127.0.0.1:${addr.port}` };
}

async function seedMinimalSite(dir: string, opts: { cacheName: string; entryFile: string; sharedRelease: string; swNonce?: string }) {
  const appShellPages = [
    'index.html',
    'app/index.html',
    'privacy.html',
    'terms.html',
    'about.html',
    'changelog.html',
    'contact.html'
  ];
  await mkdir(path.join(dir, 'app'), { recursive: true });
  await mkdir(path.join(dir, 'assets'), { recursive: true });

  for (const rel of appShellPages) {
    const html =
      rel === 'app/index.html'
        ? `<!DOCTYPE html><html><head><title>App ${opts.sharedRelease}</title></head><body><h1>App ${opts.sharedRelease}</h1><script type="module" src="/assets/${opts.entryFile}"></script></body></html>`
        : `<!DOCTYPE html><html><head><title>${rel}</title></head><body>${rel}</body></html>`;
    await writeFile(path.join(dir, rel), html);
  }
  await writeFile(path.join(dir, 'manifest.webmanifest'), '{"name":"TextPolish"}');
  await writeFile(path.join(dir, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');

  await writeFile(
    path.join(dir, 'assets', 'shared.js'),
    `export const release = ${JSON.stringify(opts.sharedRelease)};\n`
  );
  await writeFile(
    path.join(dir, 'assets', opts.entryFile),
    `
      window.__ENTRY_URL__ = import.meta.url;
      window.__LOAD_SHARED__ = () => import('/assets/shared.js');
      if ('serviceWorker' in navigator) {
        const pin = () => {
          const c = navigator.serviceWorker.controller;
          if (!c) return Promise.resolve({ ok: false });
          return new Promise(resolve => {
            const ch = new MessageChannel();
            const t = setTimeout(() => resolve({ ok: false, reason: 'timeout' }), 1500);
            ch.port1.onmessage = e => { clearTimeout(t); resolve(e.data); };
            c.postMessage({ type: 'LEASE_PIN', entryUrl: import.meta.url }, [ch.port2]);
          });
        };
        window.__PIN_LEASE__ = pin;
        navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(pin);
        navigator.serviceWorker.addEventListener('controllerchange', pin);
      }
    `
  );

  await writeFile(
    path.join(dir, 'asset-manifest.json'),
    JSON.stringify({
      assets: [`/assets/${opts.entryFile}`, '/assets/shared.js']
    })
  );

  const rawSw = await readFile(path.resolve('public/sw.js'), 'utf8');
  const stampedSw =
    rawSw.replace(/const CACHE_NAME = '[^']+';/, `const CACHE_NAME = '${opts.cacheName}';`) +
    (opts.swNonce ? `\n// build-nonce: ${opts.swNonce}\n` : '');
  await writeFile(path.join(dir, 'sw.js'), stampedSw);
}

test.describe('Phase 1 Service-Worker Lifecycle', () => {
  test('A -> B same-URL /assets/shared.js collision with identical CACHE_NAME serves A to A tab and B to B tab', async ({ browser }, testInfo) => {
    const tmpSite = testInfo.outputPath('collision-site');
    await seedMinimalSite(tmpSite, { cacheName: 'textpolish-same', entryFile: 'entry-a.js', sharedRelease: 'A', swNonce: '1' });
    const { server, origin } = await startTempServer(tmpSite);
    const context = await browser.newContext();

    try {
      const pageA = await context.newPage();
      await pageA.goto(`${origin}/app/`);
      await expect.poll(() => pageA.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
      await expect.poll(async () => {
        const res = await pageA.evaluate(() => (window as unknown as { __PIN_LEASE__: () => Promise<{ ok: boolean }> }).__PIN_LEASE__());
        return res.ok;
      }).toBe(true);

      // Deploy B with the SAME CACHE_NAME and SAME /assets/shared.js URL
      await seedMinimalSite(tmpSite, { cacheName: 'textpolish-same', entryFile: 'entry-b.js', sharedRelease: 'B', swNonce: '2' });

      await pageA.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      });

      await expect.poll(() =>
        pageA.evaluate(async () => {
          const meta = await caches.open('textpolish-meta');
          const keys = await meta.keys();
          let committed = 0;
          for (const k of keys) {
            if (!new URL(k.url).pathname.startsWith('/.textpolish-gen/')) continue;
            const r = await meta.match(k);
            const j = await r?.json();
            if (j?.status === 'committed') committed++;
          }
          return committed;
        })
      ).toBe(2);

      // Old tab A must still receive release "A" from /assets/shared.js
      const modA = await pageA.evaluate(async () => {
        const m = await (window as unknown as { __LOAD_SHARED__: () => Promise<{ release: string }> }).__LOAD_SHARED__();
        return m.release;
      });
      expect(modA).toBe('A');

      // New tab B receives release "B" from /assets/shared.js
      const pageB = await context.newPage();
      await pageB.goto(`${origin}/app/`);
      const modB = await pageB.evaluate(async () => {
        const m = await (window as unknown as { __LOAD_SHARED__: () => Promise<{ release: string }> }).__LOAD_SHARED__();
        return m.release;
      });
      expect(modB).toBe('B');

      // Closing pageA cleans up pageA's lease on next housekeeping/activate
      await pageA.close();
      await pageB.evaluate(async () => {
        const c = navigator.serviceWorker.controller;
        if (!c) return;
        const ch = new MessageChannel();
        c.postMessage({ type: 'LEASE_RENEW', entryUrl: (window as unknown as { __ENTRY_URL__: string }).__ENTRY_URL__ }, [ch.port2]);
      });
    } finally {
      await context.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      await rm(tmpSite, { recursive: true, force: true });
    }
  });

  test('failed same-name install retains active generation offline; complete fast-path reuses physical cache', async ({ browser }, testInfo) => {
    const tmpSite = testInfo.outputPath('failed-install-site');
    await seedMinimalSite(tmpSite, { cacheName: 'textpolish-same', entryFile: 'entry-a.js', sharedRelease: 'A', swNonce: '1' });
    let failManifest = false;
    const { server, origin } = await startTempServer(tmpSite, '/', (pathname, res) => {
      if (failManifest && pathname === '/asset-manifest.json') {
        res.statusCode = 500;
        res.end('Simulated manifest outage');
        return true;
      }
      return false;
    });
    const context = await browser.newContext();

    try {
      const page = await context.newPage();
      await page.goto(`${origin}/app/`);
      await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

      const initialCaches = await page.evaluate(() => caches.keys());
      const initialGenCache = initialCaches.find(k => k.startsWith('textpolish-gen-'));
      expect(initialGenCache).toBeTruthy();

      // Same-name fast-path re-install with identical fingerprint reuses the same physical cache
      const rawSw = await readFile(path.join(tmpSite, 'sw.js'), 'utf8');
      await writeFile(path.join(tmpSite, 'sw.js'), rawSw + '\n// noop whitespace\n');
      await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      });
      const cachesAfterFastPath = await page.evaluate(() => caches.keys());
      expect(cachesAfterFastPath).toContain(initialGenCache);

      // Failed install (broken manifest) must NOT destroy the existing physical cache
      failManifest = true;
      await writeFile(path.join(tmpSite, 'sw.js'), rawSw + '\n// broken update\n');
      await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update().catch(() => {});
      });

      await context.setOffline(true);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('App A');
    } finally {
      await context.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      await rm(tmpSite, { recursive: true, force: true });
    }
  });

  test('activation crash-recovery handles interrupted activation before and after /.textpolish-current', async ({ browser }, testInfo) => {
    const tmpSite = testInfo.outputPath('crash-recovery');
    await seedMinimalSite(tmpSite, { cacheName: 'textpolish-a', entryFile: 'entry-a.js', sharedRelease: 'A' });
    const { server, origin } = await startTempServer(tmpSite);
    const context = await browser.newContext();

    try {
      const page = await context.newPage();
      await page.goto(`${origin}/app/`);
      await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

      // 1. Simulate interrupted activation BEFORE /.textpolish-current: pending gen must NOT be served
      await page.evaluate(async () => {
        const meta = await caches.open('textpolish-meta');
        const pendingCacheName = 'textpolish-gen-pending-1';
        const c = await caches.open(pendingCacheName);
        await c.put('/assets/shared.js', new Response('export const release = "PENDING_BAD";', { headers: { 'Content-Type': 'application/javascript' } }));
        await meta.put(
          '/.textpolish-gen/' + pendingCacheName,
          new Response(JSON.stringify({
            physicalCache: pendingCacheName,
            logicalName: 'textpolish-pending',
            releaseFingerprint: 'fp-pending',
            requiredUrls: [location.origin + '/assets/shared.js'],
            entryAssets: [],
            status: 'activation-pending',
            createdAt: Date.now() + 10_000
          }))
        );
      });

      await context.setOffline(true);
      const beforeRes = await page.evaluate(async () => {
        const r = await fetch('/assets/shared.js');
        return await r.text();
      });
      expect(beforeRes).toContain('"A"');

      // 2. Simulate crash AFTER /.textpolish-current was updated to a verified activation-pending gen
      await page.evaluate(async () => {
        const meta = await caches.open('textpolish-meta');
        const targetCache = 'textpolish-gen-committed-via-pointer';
        const c = await caches.open(targetCache);
        const appShell = ['/', '/index.html', '/app/', '/app/index.html', '/privacy.html', '/terms.html', '/about.html', '/changelog.html', '/contact.html', '/manifest.webmanifest', '/icon.svg'];
        for (const p of appShell) {
          await c.put(p, new Response('ok', { headers: { 'Content-Type': 'text/html' } }));
        }
        await c.put('/assets/shared.js', new Response('export const release = "RECOVERED_B";', { headers: { 'Content-Type': 'application/javascript' } }));
        const reqUrls = [...appShell, '/assets/shared.js'].map(p => location.origin + p);
        await meta.put(
          '/.textpolish-gen/' + targetCache,
          new Response(JSON.stringify({
            physicalCache: targetCache,
            logicalName: 'textpolish-b',
            releaseFingerprint: 'fp-b',
            requiredUrls: reqUrls,
            entryAssets: [],
            status: 'activation-pending',
            createdAt: Date.now()
          }))
        );
        await meta.put(
          '/.textpolish-current',
          new Response(JSON.stringify({
            physicalCache: targetCache,
            logicalName: 'textpolish-b',
            releaseFingerprint: 'fp-b',
            committedAt: Date.now()
          }))
        );
      });

      // Fetching /assets/shared.js from an unpinned context (after clearing this tab's lease)
      // must serve the pointer-authorized generation and complete transition to 'committed'
      const recovered = await page.evaluate(async () => {
        const c = navigator.serviceWorker.controller;
        if (c) {
          await new Promise<void>(resolve => {
            const ch = new MessageChannel();
            ch.port1.onmessage = () => resolve();
            c.postMessage({ type: 'LEASE_RELEASE' }, [ch.port2]);
          });
        }
        const r = await fetch('/assets/shared.js');
        const text = await r.text();
        const meta = await caches.open('textpolish-meta');
        const rec = await (await meta.match('/.textpolish-gen/textpolish-gen-committed-via-pointer'))?.json();
        const unrelated = await (await meta.match('/.textpolish-gen/textpolish-gen-pending-1'))?.json();
        return { text, status: rec?.status, unrelatedStatus: unrelated?.status };
      });
      expect(recovered.text).toContain('"RECOVERED_B"');
      expect(recovered.status).toBe('committed');
      expect(recovered.unrelatedStatus).toBe('activation-pending');
    } finally {
      await context.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      await rm(tmpSite, { recursive: true, force: true });
    }
  });

  test('rejects invalid clientIds/out-of-scope entryUrls and preserves busy-page state on controllerchange', async ({ browser }, testInfo) => {
    const tmpSite = testInfo.outputPath('lease-validation');
    await cp(path.resolve('dist'), tmpSite, { recursive: true });
    // Ensure root base in copied dist if built with /TextPolish/ or /
    const { server, origin } = await startTempServer(tmpSite);
    const context = await browser.newContext();

    try {
      const page = await context.newPage();
      await page.goto(`${origin}/app/`);
      await expect(page.locator('[data-origin-search]')).toBeVisible();
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 15_000 }).toBe(true);

      // Out-of-scope and unknown entryUrl rejections
      const rejections = await page.evaluate(async () => {
        const send = (payload: Record<string, unknown>) =>
          new Promise<{ ok: boolean; reason?: string }>(resolve => {
            const ch = new MessageChannel();
            ch.port1.onmessage = e => resolve(e.data);
            navigator.serviceWorker.controller?.postMessage(payload, [ch.port2]);
          });
        const outOfScope = await send({ type: 'LEASE_PIN', entryUrl: 'https://evil.example/assets/main.js' });
        const unknown = await send({ type: 'LEASE_PIN', entryUrl: `${location.origin}/assets/does-not-exist.js` });
        return { outOfScope, unknown };
      });
      expect(rejections.outOfScope).toEqual({ ok: false, reason: 'out-of-scope' });
      expect(rejections.unknown).toEqual({ ok: false, reason: 'unknown' });

      // Busy-page safety: stage text in a tool and ensure controllerchange/vite:preloadError does not reload
      await page.locator('[data-origin-search]').fill('json formatter');
      await page.getByRole('button', { name: /JSON Formatter/i }).and(page.locator('button.row')).click();
      await page.locator('#opt-textInput').fill('{"busy": true}');
      await page.evaluate(() => {
        window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
      });
      await expect(page.locator('#opt-textInput')).toHaveValue('{"busy": true}');
    } finally {
      await context.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      await rm(tmpSite, { recursive: true, force: true });
    }
  });
});
