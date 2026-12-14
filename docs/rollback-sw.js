// Non-destructive rollback service worker (reference only; not shipped or referenced by build).
// Invariant I4: Deletes no caches, writes no caches, and never self-unregisters.
const BASE = new URL(self.registration.scope).pathname.replace(/\/+$/, '/');
const withBase = path => `${BASE}${path.replace(/^\//, '')}`;

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(BASE)) return;
  if (url.pathname.startsWith(withBase('/.textpolish-'))) return;

  event.respondWith(
    (async () => {
      try {
        return await fetch(request);
      } catch {
        const cacheNames = await caches.keys();
        for (const name of cacheNames) {
          if (name === 'textpolish-meta') continue;
          const cache = await caches.open(name);
          const cached = await cache.match(request, { ignoreVary: true });
          if (cached) return cached;
        }
        return new Response('Offline — cached fallback unavailable.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })()
  );
});
