const CACHE_NAME = 'textpolish-v5';
// Derive the deployment base from the registration scope so the same worker
// works both at / and at a GitHub Pages subpath such as /TextPolish/.
const BASE = new URL(self.registration.scope).pathname.replace(/\/+$/, '/');
const withBase = path => `${BASE}${path.replace(/^\//, '')}`;
const APP_SHELL = [
  '/',
  '/index.html',
  '/app/',
  '/app/index.html',
  '/privacy.html',
  '/terms.html',
  '/about.html',
  '/changelog.html',
  '/contact.html',
  '/manifest.webmanifest',
  '/icon.svg'
].map(withBase);

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(APP_SHELL);

      try {
        const res = await fetch(withBase('/asset-manifest.json'), { cache: 'no-cache' });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.assets) && data.assets.length > 0) {
            await cache.addAll(data.assets.map(asset => withBase(asset)));
          }
        }
      } catch {
        // Fallback: runtime cache-first handler will cache assets as requested
      }

      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      );
      await self.clients.claim();

      const clients = await self.clients.matchAll({ type: 'window' });
      for (const client of clients) {
        client.postMessage({ type: 'OFFLINE_READY' });
      }
    })()
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request, { ignoreVary: true });
      if (cached) return cached;

      try {
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.ok) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch {
        if (request.mode === 'navigate') {
          if (url.pathname.startsWith(withBase('/app'))) {
            const appFallback = await cache.match(withBase('/app/index.html'), { ignoreVary: true });
            if (appFallback) return appFallback;
          }
          const homeFallback = await cache.match(withBase('/index.html'), { ignoreVary: true });
          if (homeFallback) return homeFallback;
        }
        return new Response('Offline — this page is not cached yet.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })()
  );
});
