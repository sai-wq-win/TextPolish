import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function createSwHelpers(basePath: string, origin = 'https://sai-wq-win.github.io') {
  const BASE = basePath.replace(/\/+$/, '/');
  const withBase = (p: string) => `${BASE}${p.replace(/^\//, '')}`;
  const META_PREFIX_LEASE = withBase('/.textpolish-lease/');
  const META_RESERVED_PREFIX = withBase('/.textpolish-');

  function buildLeaseUrl(clientId: string): URL {
    if (typeof clientId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(clientId)) {
      throw new Error('Invalid clientId for lease operation');
    }
    const expectedPath = `${META_PREFIX_LEASE}${clientId}`;
    const url = new URL(expectedPath, origin);
    if (
      url.origin !== origin ||
      url.pathname !== expectedPath ||
      !url.pathname.startsWith(META_PREFIX_LEASE)
    ) {
      throw new Error('Lease URL escaped reserved prefix');
    }
    return url;
  }

  function normalizeInScopeUrl(rawUrl: string): string | null {
    try {
      const u = new URL(rawUrl, origin);
      if (u.origin !== origin) return null;
      if (!(u.pathname === BASE || u.pathname.startsWith(BASE))) return null;
      if (u.pathname.startsWith(META_RESERVED_PREFIX)) return null;
      return `${u.origin}${u.pathname}`;
    } catch {
      return null;
    }
  }

  return { buildLeaseUrl, normalizeInScopeUrl, META_PREFIX_LEASE };
}

describe('SW lifecycle helpers & invariants', () => {
  it('constructs validated lease URLs under / and /TextPolish/ and rejects malformed IDs or out-of-scope paths', () => {
    const root = createSwHelpers('/');
    expect(root.buildLeaseUrl('client-123_abc').href).toBe(
      'https://sai-wq-win.github.io/.textpolish-lease/client-123_abc'
    );
    expect(() => root.buildLeaseUrl('../escape')).toThrow();
    expect(() => root.buildLeaseUrl('bad/slash')).toThrow();
    expect(() => root.buildLeaseUrl('')).toThrow();
    expect(() => root.buildLeaseUrl('a?b=1')).toThrow();

    const subpath = createSwHelpers('/TextPolish/');
    expect(subpath.buildLeaseUrl('win-1').href).toBe(
      'https://sai-wq-win.github.io/TextPolish/.textpolish-lease/win-1'
    );
    expect(subpath.normalizeInScopeUrl('https://sai-wq-win.github.io/TextPolish/assets/main.js')).toBe(
      'https://sai-wq-win.github.io/TextPolish/assets/main.js'
    );
    expect(subpath.normalizeInScopeUrl('https://sai-wq-win.github.io/other/main.js')).toBeNull();
    expect(subpath.normalizeInScopeUrl('https://evil.example/TextPolish/assets/main.js')).toBeNull();
    expect(subpath.normalizeInScopeUrl('https://sai-wq-win.github.io/TextPolish/.textpolish-lease/x')).toBeNull();
  });

  it('preserves read-only fetch handler, ignoreVary: true, and rollback-sw invariants', () => {
    const swText = readFileSync(path.resolve('public/sw.js'), 'utf8');
    expect(swText).toContain("const CACHE_NAME = 'textpolish-v5';");
    expect(swText).toContain('ignoreVary: true');
    expect(swText).toContain("self.addEventListener('fetch'");
    const fetchSection = swText.slice(swText.indexOf("self.addEventListener('fetch'"));
    expect(fetchSection).not.toContain('.put(');
    expect(swText).toContain("gen.status === 'activation-pending'");
    expect(swText).toContain('self.registration.installing === null && self.registration.waiting === null');

    const rollbackText = readFileSync(path.resolve('docs/rollback-sw.js'), 'utf8');
    expect(rollbackText).not.toContain('.put(');
    expect(rollbackText).not.toContain('caches.delete');
    expect(rollbackText).not.toContain('.unregister(');
  });
});
