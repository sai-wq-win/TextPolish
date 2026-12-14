const CACHE_NAME = 'textpolish-v5';
// Derive the deployment base from the registration scope so the same worker
// works both at / and at a GitHub Pages subpath such as /TextPolish/.
const BASE = new URL(self.registration.scope).pathname.replace(/\/+$/, '/');
const withBase = path => `${BASE}${path.replace(/^\//, '')}`;

const META_CACHE = 'textpolish-meta';
const MAX_PINNED = 4;
const LEASE_TTL_MS = 24 * 60 * 60 * 1000;

const META_RESERVED_PREFIX = withBase('/.textpolish-');
const META_PREFIX_LEASE = withBase('/.textpolish-lease/');
const META_PREFIX_GEN = withBase('/.textpolish-gen/');
const META_CURRENT_PATH = withBase('/.textpolish-current');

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

let ownPhysicalCache = null;

function randomHex(byteLen) {
  const bytes = new Uint8Array(byteLen);
  self.crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function isInScopePathname(pathname) {
  return pathname === BASE || pathname.startsWith(BASE);
}

function normalizeInScopeUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return null;
  try {
    const u = new URL(rawUrl, self.location.origin);
    if (u.origin !== self.location.origin) return null;
    if (!isInScopePathname(u.pathname)) return null;
    if (u.pathname.startsWith(META_RESERVED_PREFIX)) return null;
    return `${u.origin}${u.pathname}`;
  } catch {
    return null;
  }
}

function buildLeaseRequest(clientId) {
  if (typeof clientId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(clientId)) {
    throw new Error('Invalid clientId for lease operation');
  }
  const expectedPath = `${META_PREFIX_LEASE}${clientId}`;
  const url = new URL(expectedPath, self.location.origin);
  if (
    url.origin !== self.location.origin ||
    url.pathname !== expectedPath ||
    !url.pathname.startsWith(META_PREFIX_LEASE)
  ) {
    throw new Error('Lease URL escaped reserved prefix');
  }
  return new Request(url.href);
}

function buildGenRecordRequest(physicalCache) {
  if (typeof physicalCache !== 'string' || !/^[A-Za-z0-9_.-]{1,180}$/.test(physicalCache)) {
    throw new Error('Invalid physicalCache identifier');
  }
  const expectedPath = `${META_PREFIX_GEN}${physicalCache}`;
  const url = new URL(expectedPath, self.location.origin);
  if (
    url.origin !== self.location.origin ||
    url.pathname !== expectedPath ||
    !url.pathname.startsWith(META_PREFIX_GEN)
  ) {
    throw new Error('Generation record URL escaped reserved prefix');
  }
  return new Request(url.href);
}

function buildCurrentPointerRequest() {
  const url = new URL(META_CURRENT_PATH, self.location.origin);
  if (url.origin !== self.location.origin || url.pathname !== META_CURRENT_PATH) {
    throw new Error('Invalid current pointer URL');
  }
  return new Request(url.href);
}

async function readMetaJson(metaCache, req) {
  const res = await metaCache.match(req, { ignoreVary: true });
  if (!res) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function writeMetaJson(metaCache, req, data) {
  await metaCache.put(
    req,
    new Response(JSON.stringify(data), {
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    })
  );
}

async function listMetaRecords(metaCache, prefix) {
  const keys = await metaCache.keys();
  const out = [];
  for (const req of keys) {
    const pathname = new URL(req.url).pathname;
    if (!pathname.startsWith(prefix)) continue;
    const data = await readMetaJson(metaCache, req);
    if (data && typeof data === 'object') {
      out.push({ req, pathname, data });
    }
  }
  return out;
}

async function verifyGenerationCompleteness(physicalCache, genRecord) {
  if (!physicalCache || !(await caches.has(physicalCache))) return false;
  const required = Array.isArray(genRecord?.requiredUrls) ? genRecord.requiredUrls : APP_SHELL;
  if (required.length === 0) return false;
  const cache = await caches.open(physicalCache);
  for (const url of required) {
    const match = await cache.match(url, { ignoreVary: true });
    if (!match || !match.ok) return false;
  }
  return true;
}

async function isGenerationAuthoritative(gen, currentPointer, metaCache) {
  if (!gen || typeof gen.physicalCache !== 'string') return false;
  if (!(await caches.has(gen.physicalCache))) return false;
  if (gen.status === 'committed') return true;
  if (
    gen.status === 'activation-pending' &&
    currentPointer &&
    currentPointer.physicalCache === gen.physicalCache
  ) {
    const complete = await verifyGenerationCompleteness(gen.physicalCache, gen);
    if (complete) {
      gen.status = 'committed';
      gen.committedAt = gen.committedAt || Date.now();
      await writeMetaJson(metaCache, buildGenRecordRequest(gen.physicalCache), gen);
      return true;
    }
  }
  return false;
}

async function readCurrentGeneration(metaCache) {
  const currentPointer = await readMetaJson(metaCache, buildCurrentPointerRequest());
  if (!currentPointer || typeof currentPointer.physicalCache !== 'string') {
    return { currentPointer: null, currentGen: null };
  }
  const gen = await readMetaJson(metaCache, buildGenRecordRequest(currentPointer.physicalCache));
  if (!gen) return { currentPointer, currentGen: null };
  const ok = await isGenerationAuthoritative(gen, currentPointer, metaCache);
  return { currentPointer, currentGen: ok ? gen : null };
}

async function computeReleaseFingerprint(manifestText, fetchedPairs) {
  const parts = [`logical:${CACHE_NAME}`, `manifest:${manifestText}`];
  const sorted = [...fetchedPairs].sort((a, b) => a.url.localeCompare(b.url));
  for (const item of sorted) {
    const digestBuf = await self.crypto.subtle.digest('SHA-256', item.bytes);
    const hex = Array.from(new Uint8Array(digestBuf), b => b.toString(16).padStart(2, '0')).join('');
    parts.push(`${item.url}=${hex}`);
  }
  const fullBuf = await self.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(parts.join('\n'))
  );
  return Array.from(new Uint8Array(fullBuf), b => b.toString(16).padStart(2, '0')).join('');
}

async function validateClientLease(metaCache, clientId, currentPointer) {
  if (!clientId) return null;
  let leaseReq;
  try {
    leaseReq = buildLeaseRequest(clientId);
  } catch {
    return null;
  }
  const lease = await readMetaJson(metaCache, leaseReq);
  if (!lease || typeof lease !== 'object') return null;
  if (typeof lease.pinnedAt !== 'number' || lease.pinnedAt + LEASE_TTL_MS < Date.now()) {
    return null;
  }
  const normEntry = normalizeInScopeUrl(lease.entryUrl);
  if (!normEntry) return null;
  if (typeof lease.physicalCache !== 'string') return null;

  const gen = await readMetaJson(metaCache, buildGenRecordRequest(lease.physicalCache));
  if (!gen) return null;
  const auth = await isGenerationAuthoritative(gen, currentPointer, metaCache);
  if (!auth) return null;
  if (!Array.isArray(gen.entryAssets) || !gen.entryAssets.includes(normEntry)) {
    return null;
  }
  return { lease, leaseReq, gen };
}

async function resolveEntryUrlToGeneration(metaCache, entryUrl, clientId, currentPointer) {
  const normEntry = normalizeInScopeUrl(entryUrl);
  if (!normEntry) return { ok: false, reason: 'out-of-scope' };

  const allGens = await listMetaRecords(metaCache, META_PREFIX_GEN);
  const matching = [];
  for (const rec of allGens) {
    const gen = rec.data;
    if (!(await isGenerationAuthoritative(gen, currentPointer, metaCache))) continue;
    if (!Array.isArray(gen.entryAssets) || !gen.entryAssets.includes(normEntry)) continue;
    const cache = await caches.open(gen.physicalCache);
    const hit = await cache.match(normEntry, { ignoreVary: true });
    if (hit && hit.ok) {
      matching.push(gen);
    }
  }

  if (matching.length === 0) {
    return { ok: false, reason: 'unknown' };
  }
  if (matching.length === 1) {
    return { ok: true, gen: matching[0], entryUrl: normEntry };
  }

  // Ambiguous (same entry URL in >1 complete generation): only allow if client already holds a valid lease to one of them
  const existing = await validateClientLease(metaCache, clientId, currentPointer);
  if (existing && matching.some(g => g.physicalCache === existing.gen.physicalCache)) {
    return { ok: true, gen: existing.gen, entryUrl: normEntry };
  }
  return { ok: false, reason: 'ambiguous' };
}

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const manifestUrl = withBase('/asset-manifest.json');
      const manifestRes = await fetch(manifestUrl, { cache: 'no-cache' });
      if (!manifestRes.ok) {
        throw new Error(`Failed to fetch asset-manifest.json: ${manifestRes.status}`);
      }
      const manifestText = await manifestRes.text();
      const manifestData = JSON.parse(manifestText);
      const manifestAssets = Array.isArray(manifestData.assets)
        ? manifestData.assets.map(asset => withBase(asset))
        : [];
      if (manifestAssets.length === 0) {
        throw new Error('asset-manifest.json contains no assets');
      }

      const requiredSet = new Set([...APP_SHELL, ...manifestAssets]);
      const requiredUrls = Array.from(requiredSet);
      const entryAssets = manifestAssets
        .filter(u => /\/assets\/.*\.m?js$/i.test(u))
        .map(u => normalizeInScopeUrl(u))
        .filter(Boolean);

      const fetchedEntries = [];
      for (const reqPath of requiredUrls) {
        const res = await fetch(reqPath, { cache: 'no-cache' });
        if (!res.ok) {
          throw new Error(`Failed to precache ${reqPath}: ${res.status}`);
        }
        const buf = await res.arrayBuffer();
        fetchedEntries.push({
          url: new URL(reqPath, self.location.origin).href,
          bytes: buf,
          status: res.status,
          statusText: res.statusText,
          headers: Array.from(res.headers.entries())
        });
      }

      const releaseFingerprint = await computeReleaseFingerprint(manifestText, fetchedEntries);
      const metaCache = await caches.open(META_CACHE);
      const { currentPointer } = await readCurrentGeneration(metaCache);
      const existingRecords = await listMetaRecords(metaCache, META_PREFIX_GEN);

      // Fast path: reuse an already authoritative generation with the exact same fingerprint
      for (const rec of existingRecords) {
        const gen = rec.data;
        if (gen.releaseFingerprint !== releaseFingerprint) continue;
        if (!(await isGenerationAuthoritative(gen, currentPointer, metaCache))) continue;
        if (await verifyGenerationCompleteness(gen.physicalCache, gen)) {
          ownPhysicalCache = gen.physicalCache;
          await self.skipWaiting();
          return;
        }
      }

      // Fresh immutable physical cache for this release
      const physicalCache = `textpolish-gen-${CACHE_NAME}-${randomHex(6)}`;
      const stagingRecord = {
        physicalCache,
        logicalName: CACHE_NAME,
        releaseFingerprint,
        requiredUrls: fetchedEntries.map(e => e.url),
        entryAssets,
        status: 'staging',
        createdAt: Date.now()
      };
      await writeMetaJson(metaCache, buildGenRecordRequest(physicalCache), stagingRecord);

      const targetCache = await caches.open(physicalCache);
      for (const entry of fetchedEntries) {
        await targetCache.put(
          entry.url,
          new Response(entry.bytes, {
            status: entry.status,
            statusText: entry.statusText,
            headers: entry.headers
          })
        );
      }

      const complete = await verifyGenerationCompleteness(physicalCache, stagingRecord);
      if (!complete) {
        throw new Error('Staged generation failed completeness verification');
      }

      stagingRecord.status = 'verified';
      await writeMetaJson(metaCache, buildGenRecordRequest(physicalCache), stagingRecord);
      ownPhysicalCache = physicalCache;

      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const metaCache = await caches.open(META_CACHE);
      const allGens = await listMetaRecords(metaCache, META_PREFIX_GEN);

      // Recover ownPhysicalCache if SW restarted between install and activate
      if (!ownPhysicalCache) {
        const candidates = allGens
          .map(r => r.data)
          .filter(
            g =>
              g.logicalName === CACHE_NAME &&
              (g.status === 'verified' || g.status === 'activation-pending' || g.status === 'committed')
          )
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        if (candidates.length > 0) {
          ownPhysicalCache = candidates[0].physicalCache;
        }
      }

      if (!ownPhysicalCache) {
        throw new Error('No installed generation found to activate');
      }

      const ownRecord = await readMetaJson(metaCache, buildGenRecordRequest(ownPhysicalCache));
      if (!ownRecord || !(await verifyGenerationCompleteness(ownPhysicalCache, ownRecord))) {
        throw new Error('Installed generation failed activation verification');
      }

      // Authoritative commit transaction: activation-pending -> /.textpolish-current -> committed
      if (ownRecord.status !== 'committed') {
        ownRecord.status = 'activation-pending';
        await writeMetaJson(metaCache, buildGenRecordRequest(ownPhysicalCache), ownRecord);

        await writeMetaJson(metaCache, buildCurrentPointerRequest(), {
          physicalCache: ownPhysicalCache,
          logicalName: ownRecord.logicalName,
          releaseFingerprint: ownRecord.releaseFingerprint,
          committedAt: Date.now()
        });

        ownRecord.status = 'committed';
        ownRecord.committedAt = ownRecord.committedAt || Date.now();
        await writeMetaJson(metaCache, buildGenRecordRequest(ownPhysicalCache), ownRecord);
      }

      // Housekeeping: clean closed/expired leases and safely prune only when certainty holds
      const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const liveClientIds = new Set(windowClients.map(c => c.id));
      const { currentPointer, currentGen } = await readCurrentGeneration(metaCache);
      const currentOk = Boolean(currentGen);

      const leaseRecords = await listMetaRecords(metaCache, META_PREFIX_LEASE);
      const validLeasedClientIds = new Set();
      const pinnedGenerations = [];

      for (const rec of leaseRecords) {
        const clientId = rec.pathname.slice(META_PREFIX_LEASE.length);
        if (!liveClientIds.has(clientId)) {
          await metaCache.delete(rec.req);
          continue;
        }
        const validated = await validateClientLease(metaCache, clientId, currentPointer);
        if (!validated) {
          await metaCache.delete(rec.req);
          continue;
        }
        validLeasedClientIds.add(clientId);
        if (!pinnedGenerations.includes(validated.gen.physicalCache)) {
          pinnedGenerations.push(validated.gen.physicalCache);
        }
      }

      const allClientsIdentified = windowClients.every(c => validLeasedClientIds.has(c.id));
      const refreshedGens = await listMetaRecords(metaCache, META_PREFIX_GEN);

      // Provably abandoned staging cleanup: only when current is valid AND no install/waiting worker exists
      const noInstallInProgress =
        self.registration.installing === null && self.registration.waiting === null;

      if (currentOk && noInstallInProgress) {
        for (const rec of refreshedGens) {
          const g = rec.data;
          if (
            g.status === 'staging' &&
            g.physicalCache !== ownPhysicalCache &&
            !pinnedGenerations.includes(g.physicalCache)
          ) {
            await caches.delete(g.physicalCache);
            await metaCache.delete(rec.req);
          }
        }
      }

      // Safe generation retention: uncertainty means delete nothing
      const committedGens = refreshedGens
        .map(r => r.data)
        .filter(g => g.status === 'committed')
        .sort((a, b) => (b.committedAt || b.createdAt || 0) - (a.committedAt || a.createdAt || 0));

      const newestPrevCommitted = committedGens.find(g => g.physicalCache !== currentGen?.physicalCache);

      if (currentOk && allClientsIdentified && newestPrevCommitted) {
        const retained = new Set([currentGen.physicalCache, newestPrevCommitted.physicalCache]);
        for (const pinned of pinnedGenerations.slice(0, MAX_PINNED)) {
          retained.add(pinned);
        }
        for (const g of committedGens) {
          if (!retained.has(g.physicalCache)) {
            await caches.delete(g.physicalCache);
            await metaCache.delete(buildGenRecordRequest(g.physicalCache));
          }
        }
      }

      await self.clients.claim();

      const activeClients = await self.clients.matchAll({ type: 'window' });
      for (const client of activeClients) {
        client.postMessage({
          type: 'OFFLINE_READY',
          physicalCache: ownPhysicalCache,
          logicalName: CACHE_NAME
        });
      }
    })()
  );
});

self.addEventListener('message', event => {
  const data = event.data;
  if (!data || typeof data.type !== 'string') return;
  const replyPort = event.ports && event.ports[0];

  const respond = payload => {
    try {
      if (replyPort) replyPort.postMessage(payload);
    } catch {
      // Ignore closed MessagePort
    }
  };

  if (data.type === 'LEASE_PIN' || data.type === 'LEASE_RENEW') {
    event.waitUntil(
      (async () => {
        const clientId = event.source && 'id' in event.source ? event.source.id : null;
        if (!clientId) {
          respond({ ok: false, reason: 'no-client' });
          return;
        }
        const metaCache = await caches.open(META_CACHE);
        const { currentPointer } = await readCurrentGeneration(metaCache);
        const resolved = await resolveEntryUrlToGeneration(
          metaCache,
          data.entryUrl,
          clientId,
          currentPointer
        );
        if (!resolved.ok) {
          respond({ ok: false, reason: resolved.reason });
          return;
        }
        const leaseReq = buildLeaseRequest(clientId);
        await writeMetaJson(metaCache, leaseReq, {
          clientId,
          entryUrl: resolved.entryUrl,
          physicalCache: resolved.gen.physicalCache,
          logicalName: resolved.gen.logicalName,
          releaseFingerprint: resolved.gen.releaseFingerprint,
          pinnedAt: Date.now()
        });
        respond({ ok: true, physicalCache: resolved.gen.physicalCache });
      })()
    );
    return;
  }

  if (data.type === 'LEASE_RELEASE') {
    event.waitUntil(
      (async () => {
        const clientId = event.source && 'id' in event.source ? event.source.id : null;
        if (!clientId) {
          respond({ ok: false, reason: 'no-client' });
          return;
        }
        try {
          const metaCache = await caches.open(META_CACHE);
          await metaCache.delete(buildLeaseRequest(clientId));
          respond({ ok: true });
        } catch {
          respond({ ok: false, reason: 'invalid-client' });
        }
      })()
    );
  }
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!isInScopePathname(url.pathname)) return;
  if (url.pathname.startsWith(META_RESERVED_PREFIX)) return;

  event.respondWith(
    (async () => {
      const metaCache = await caches.open(META_CACHE);
      const { currentPointer, currentGen } = await readCurrentGeneration(metaCache);
      const searchOrder = [];

      if (request.mode !== 'navigate') {
        // Subresources: strict generation isolation — never mix releases.
        // Pinned clients search ONLY their leased generation; unpinned clients search ONLY currentGen.
        const validated = event.clientId
          ? await validateClientLease(metaCache, event.clientId, currentPointer)
          : null;
        if (validated) {
          searchOrder.push(validated.gen.physicalCache);
        } else if (currentGen) {
          searchOrder.push(currentGen.physicalCache);
        }
      } else {
        // Navigations: use current committed generation first, then retained authoritative generations.
        if (currentGen) {
          searchOrder.push(currentGen.physicalCache);
        }
        const allGens = await listMetaRecords(metaCache, META_PREFIX_GEN);
        const otherGens = [];
        for (const rec of allGens) {
          if (searchOrder.includes(rec.data.physicalCache)) continue;
          if (await isGenerationAuthoritative(rec.data, currentPointer, metaCache)) {
            otherGens.push(rec.data);
          }
        }
        otherGens.sort((a, b) => (b.committedAt || b.createdAt || 0) - (a.committedAt || a.createdAt || 0));
        for (const g of otherGens) {
          searchOrder.push(g.physicalCache);
        }
      }

      // Read-only Cache API lookup preserving ignoreVary: true
      for (const cacheName of searchOrder) {
        if (!(await caches.has(cacheName))) continue;
        const cache = await caches.open(cacheName);
        const cached = await cache.match(request, { ignoreVary: true });
        if (cached) return cached;
      }

      try {
        // Read-only fetch handler invariant: never cache.put from fetch events
        return await fetch(request);
      } catch {
        if (request.mode === 'navigate') {
          const fallbackPath = url.pathname.startsWith(withBase('/app'))
            ? withBase('/app/index.html')
            : withBase('/index.html');
          for (const cacheName of searchOrder) {
            if (!(await caches.has(cacheName))) continue;
            const cache = await caches.open(cacheName);
            const fallback = await cache.match(fallbackPath, { ignoreVary: true });
            if (fallback) return fallback;
          }
        }
        return new Response('Offline — this page is not cached yet.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })()
  );
});
