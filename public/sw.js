const CACHE_NAME = 'textpolish-v2';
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
];

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(APP_SHELL);

      try {
        const res = await fetch('/asset-manifest.json');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.assets) && data.assets.length > 0) {
            await cache.addAll(data.assets);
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
          if (url.pathname.startsWith('/app')) {
            const appFallback = await cache.match('/app/index.html');
            if (appFallback) return appFallback;
          }
          const homeFallback = await cache.match('/index.html');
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
