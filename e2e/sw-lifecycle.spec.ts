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

async function detectDistBasePath(distDir: string): Promise<string> {
  const html = await readFile(path.join(distDir, 'app', 'index.html'), 'utf8');
  return html.includes('/TextPolish/assets/') ? '/TextPolish/' : '/';
}

async function seedMinimalSite(
  dir: string,
  opts: {
    cacheName: string;
    entryFile: string;
    sharedRelease: string;
    swNonce?: string;
    basePath?: string;
    extraAssets?: Record<string, string>;
  }
) {
  const basePath = opts.basePath || '/';
  const withBase = (p: string) => `${basePath}${p.replace(/^\//, '')}`;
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
        ? `<!DOCTYPE html><html><head><title>App ${opts.sharedRelease}</title></head><body><h1>App ${opts.sharedRelease}</h1><script type="module" src="${withBase(`/assets/${opts.entryFile}`)}"></script></body></html>`
        : `<!DOCTYPE html><html><head><title>${rel}</title></head><body>${rel}</body></html>`;
    await writeFile(path.join(dir, rel), html);
  }
  await writeFile(path.join(dir, 'manifest.webmanifest'), '{"name":"TextPolish"}');
  await writeFile(path.join(dir, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');

  await writeFile(
    path.join(dir, 'assets', 'shared.js'),
    `export const release = ${JSON.stringify(opts.sharedRelease)};\n`
  );
  const extraPaths: string[] = [];
  if (opts.extraAssets) {
    for (const [relPath, content] of Object.entries(opts.extraAssets)) {
      const cleanRel = relPath.replace(/^\//, '');
      await mkdir(path.join(dir, path.dirname(cleanRel)), { recursive: true });
      await writeFile(path.join(dir, cleanRel), content);
      extraPaths.push(`/${cleanRel}`);
    }
  }
  await writeFile(
    path.join(dir, 'assets', opts.entryFile),
    `
      window.__ENTRY_URL__ = import.meta.url;
      window.__LOAD_SHARED__ = () => import(${JSON.stringify(withBase('/assets/shared.js'))});
      if ('serviceWorker' in navigator) {
        const sendLease = (type) => {
          const c = navigator.serviceWorker.controller;
          if (!c) return Promise.resolve({ ok: false });
          return new Promise(resolve => {
            const ch = new MessageChannel();
            const t = setTimeout(() => resolve({ ok: false, reason: 'timeout' }), 1500);
            ch.port1.onmessage = e => { clearTimeout(t); resolve(e.data); };
            c.postMessage({ type, entryUrl: import.meta.url }, [ch.port2]);
          });
        };
        window.__PIN_LEASE__ = () => sendLease('LEASE_PIN');
        window.__RENEW_LEASE__ = () => sendLease('LEASE_RENEW');
        navigator.serviceWorker.register(${JSON.stringify(withBase('/sw.js'))}).then(() => navigator.serviceWorker.ready).then(() => sendLease('LEASE_PIN'));
        navigator.serviceWorker.addEventListener('controllerchange', () => sendLease('LEASE_PIN'));
      }
    `
  );

  await writeFile(
    path.join(dir, 'asset-manifest.json'),
    JSON.stringify({
      assets: [`/assets/${opts.entryFile}`, '/assets/shared.js', ...extraPaths]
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

      // Closing pageA and renewing on pageB verifies LEASE_RENEW acknowledgement
      await pageA.close();
      const renewRes = await pageB.evaluate(async () => {
        return await (window as unknown as { __RENEW_LEASE__: () => Promise<{ ok: boolean; physicalCache?: string }> }).__RENEW_LEASE__();
      });
      expect(renewRes.ok).toBe(true);
      expect(renewRes.physicalCache).toBeTruthy();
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

  test('rejects invalid/ambiguous/expired leases, detects base path, and preserves busy-page state on controllerchange', async ({ browser }, testInfo) => {
    const tmpSite = testInfo.outputPath('lease-validation');
    await cp(path.resolve('dist'), tmpSite, { recursive: true });
    const basePath = await detectDistBasePath(tmpSite);
    const { server, origin } = await startTempServer(tmpSite, basePath);
    const context = await browser.newContext();

    try {
      const page = await context.newPage();
      await page.goto(`${origin}${basePath}app/`);
      await expect(page.locator('[data-origin-search]')).toBeVisible();
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 15_000 }).toBe(true);

      // First installation must NOT trigger an "Update ready" toast
      const toastTextOnFirstInstall = await page.locator('#toast').textContent();
      expect(toastTextOnFirstInstall || '').not.toContain('Update available');

      // Out-of-scope, unknown, ambiguous, and expired lease rejections
      const rejections = await page.evaluate(async bp => {
        const send = (payload: Record<string, unknown>) =>
          new Promise<{ ok: boolean; reason?: string }>(resolve => {
            const ch = new MessageChannel();
            ch.port1.onmessage = e => resolve(e.data);
            navigator.serviceWorker.controller?.postMessage(payload, [ch.port2]);
          });
        const outOfScope = await send({ type: 'LEASE_PIN', entryUrl: 'https://evil.example/assets/main.js' });
        const unknown = await send({ type: 'LEASE_PIN', entryUrl: `${location.origin}${bp}assets/does-not-exist.js` });

        // Ambiguous entryUrl: two committed generations both claim the same shared entry URL, and client has no lease
        const meta = await caches.open('textpolish-meta');
        const sharedEntry = `${location.origin}${bp}assets/ambiguous-entry.js`;
        for (const id of ['textpolish-gen-ambig-1', 'textpolish-gen-ambig-2']) {
          const c = await caches.open(id);
          await c.put(sharedEntry, new Response('export {};', { headers: { 'Content-Type': 'application/javascript' } }));
          await meta.put(
            `${bp}.textpolish-gen/${id}`,
            new Response(
              JSON.stringify({
                physicalCache: id,
                logicalName: 'textpolish-ambig',
                releaseFingerprint: id,
                requiredUrls: [sharedEntry],
                entryAssets: [sharedEntry],
                status: 'committed',
                createdAt: Date.now()
              })
            )
          );
        }
        await send({ type: 'LEASE_RELEASE' });
        const ambiguous = await send({ type: 'LEASE_PIN', entryUrl: sharedEntry });

        // Expired lease (> 24h old) must not resolve ambiguous entryUrl
        const leaseKeys = (await meta.keys()).filter(k => new URL(k.url).pathname.startsWith(`${bp}.textpolish-lease/`));
        for (const lk of leaseKeys) {
          await meta.delete(lk);
        }
        // Seed a lease with an expired pinnedAt under a matching clientId by pinning a unique entry first, then backdating it
        const uniqueEntry = `${location.origin}${bp}assets/expirable-entry.js`;
        const expCache = await caches.open('textpolish-gen-exp-1');
        await expCache.put(uniqueEntry, new Response('export {};', { headers: { 'Content-Type': 'application/javascript' } }));
        await meta.put(
          `${bp}.textpolish-gen/textpolish-gen-exp-1`,
          new Response(
            JSON.stringify({
              physicalCache: 'textpolish-gen-exp-1',
              logicalName: 'textpolish-exp',
              releaseFingerprint: 'exp-1',
              requiredUrls: [uniqueEntry],
              entryAssets: [uniqueEntry, sharedEntry],
              status: 'committed',
              createdAt: Date.now()
            })
          )
        );
        const expCache2 = await caches.open('textpolish-gen-exp-1');
        await expCache2.put(sharedEntry, new Response('export {};', { headers: { 'Content-Type': 'application/javascript' } }));
        await send({ type: 'LEASE_PIN', entryUrl: uniqueEntry });
        const freshLeaseKeys = (await meta.keys()).filter(k => new URL(k.url).pathname.startsWith(`${bp}.textpolish-lease/`));
        for (const lk of freshLeaseKeys) {
          const old = await (await meta.match(lk))?.json();
          if (old) {
            old.pinnedAt = Date.now() - 25 * 60 * 60 * 1000;
            await meta.put(lk, new Response(JSON.stringify(old)));
          }
        }
        const expiredRenew = await send({ type: 'LEASE_RENEW', entryUrl: sharedEntry });

        return { outOfScope, unknown, ambiguous, expiredRenew };
      }, basePath);

      expect(rejections.outOfScope).toEqual({ ok: false, reason: 'out-of-scope' });
      expect(rejections.unknown).toEqual({ ok: false, reason: 'unknown' });
      expect(rejections.ambiguous).toEqual({ ok: false, reason: 'ambiguous' });
      expect(rejections.expiredRenew).toEqual({ ok: false, reason: 'ambiguous' });

      // Busy-page safety: stage text in a tool and ensure BOTH vite:preloadError AND real controllerchange do not reload
      await page.locator('[data-origin-search]').fill('json formatter');
      await page.getByRole('button', { name: /JSON Formatter/i }).and(page.locator('button.row')).click();
      await page.locator('#opt-textInput').fill('{"busy": true}');
      await page.evaluate(() => {
        window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
      });
      await expect(page.locator('#opt-textInput')).toHaveValue('{"busy": true}');

      // Trigger a real SW update -> skipWaiting -> activate -> controllerchange while busy
      const swPath = path.join(tmpSite, 'sw.js');
      const oldSw = await readFile(swPath, 'utf8');
      await writeFile(swPath, oldSw + '\n// busy-controllerchange-update\n');
      await page.evaluate(async () => {
        (window as unknown as { __CTRL_CHANGED__?: boolean }).__CTRL_CHANGED__ = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          (window as unknown as { __CTRL_CHANGED__?: boolean }).__CTRL_CHANGED__ = true;
        });
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      });
      await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { __CTRL_CHANGED__?: boolean }).__CTRL_CHANGED__))).toBe(true);
      await expect(page.locator('#opt-textInput')).toHaveValue('{"busy": true}');
    } finally {
      await context.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      await rm(tmpSite, { recursive: true, force: true });
    }
  });

  test('H2: pinned A client never receives Release B subresource when asset is absent from A', async ({ browser }, testInfo) => {
    const tmpSite = testInfo.outputPath('strict-isolation');
    await seedMinimalSite(tmpSite, { cacheName: 'textpolish-iso', entryFile: 'entry-a.js', sharedRelease: 'A', swNonce: '1' });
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

      // Deploy Release B which adds /assets/only-in-b.js (absent from Release A)
      await seedMinimalSite(tmpSite, {
        cacheName: 'textpolish-iso',
        entryFile: 'entry-b.js',
        sharedRelease: 'B',
        swNonce: '2',
        extraAssets: { '/assets/only-in-b.js': 'export const fromB = "SECRET_B";\n' }
      });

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
            const j = await (await meta.match(k))?.json();
            if (j?.status === 'committed') committed++;
          }
          return committed;
        })
      ).toBe(2);

      // Offline: A-pinned tab requesting /assets/only-in-b.js must NOT get Release B's cached file
      await context.setOffline(true);
      const statusForA = await pageA.evaluate(async () => {
        const res = await fetch('/assets/only-in-b.js');
        return { status: res.status, text: await res.text() };
      });
      expect(statusForA.status).toBe(503);
      expect(statusForA.text).not.toContain('SECRET_B');

      // New B tab CAN load /assets/only-in-b.js offline
      const pageB = await context.newPage();
      await pageB.goto(`${origin}/app/`);
      const textForB = await pageB.evaluate(async () => {
        const res = await fetch('/assets/only-in-b.js');
        return { status: res.status, text: await res.text() };
      });
      expect(textForB.status).toBe(200);
      expect(textForB.text).toContain('SECRET_B');
    } finally {
      await context.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      await rm(tmpSite, { recursive: true, force: true });
    }
  });

  test('H1/M2: /TextPolish/ subpath registration, lease pinning, staging cleanup, and offline reload', async ({ browser }, testInfo) => {
    const tmpSite = testInfo.outputPath('subpath-site');
    const basePath = '/TextPolish/';
    await seedMinimalSite(tmpSite, {
      cacheName: 'textpolish-sub-1',
      entryFile: 'entry-sub.js',
      sharedRelease: 'SUB-1',
      swNonce: '1',
      basePath
    });
    const { server, origin } = await startTempServer(tmpSite, basePath);
    const context = await browser.newContext();

    try {
      const page = await context.newPage();
      await page.goto(`${origin}${basePath}app/`);
      await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
      const pinRes = await page.evaluate(() =>
        (window as unknown as { __PIN_LEASE__: () => Promise<{ ok: boolean; physicalCache?: string }> }).__PIN_LEASE__()
      );
      expect(pinRes.ok).toBe(true);

      // Seed an abandoned staging cache, then deploy an update so activate cleans staging while keeping live gen
      await page.evaluate(async bp => {
        const meta = await caches.open('textpolish-meta');
        await caches.open('textpolish-gen-abandoned-staging');
        await meta.put(
          `${bp}.textpolish-gen/textpolish-gen-abandoned-staging`,
          new Response(
            JSON.stringify({
              physicalCache: 'textpolish-gen-abandoned-staging',
              logicalName: 'textpolish-sub-old',
              releaseFingerprint: 'abandoned',
              requiredUrls: [],
              entryAssets: [],
              status: 'staging',
              createdAt: Date.now()
            })
          )
        );
      }, basePath);

      await seedMinimalSite(tmpSite, {
        cacheName: 'textpolish-sub-2',
        entryFile: 'entry-sub-2.js',
        sharedRelease: 'SUB-2',
        swNonce: '2',
        basePath
      });
      await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      });
      await expect.poll(() =>
        page.evaluate(async bp => {
          const meta = await caches.open('textpolish-meta');
          const cur = await (await meta.match(`${bp}.textpolish-current`))?.json();
          return cur?.logicalName ?? null;
        }, basePath)
      ).toBe('textpolish-sub-2');

      const cacheKeysAfterActivate = await page.evaluate(() => caches.keys());
      expect(cacheKeysAfterActivate).not.toContain('textpolish-gen-abandoned-staging');
      expect(cacheKeysAfterActivate).toContain(pinRes.physicalCache);

      await context.setOffline(true);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('App SUB-2');
    } finally {
      await context.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      await rm(tmpSite, { recursive: true, force: true });
    }
  });
});
