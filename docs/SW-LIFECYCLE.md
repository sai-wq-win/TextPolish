# Service-Worker Update Lifecycle (Phase 1)

## Immutable Physical Generation Caches

- `CACHE_NAME` in `public/sw.js` (stamped by `vite.config.ts` `emitAssetManifest`) acts as the **logical release identity**.
- Each distinct installed build is stored in its own immutable physical Cache Storage bucket (`textpolish-gen-<logicalName>-<nonce>`), keyed by a `releaseFingerprint` (SHA-256 over `CACHE_NAME`, `asset-manifest.json`, and fetched asset/shell bytes).
- Existing physical caches are never mutated or overwritten during `install`, even when two releases share an identical `CACHE_NAME`.

## Activation Transaction & Recovery

1. **Install (`staging` -> `verified`):** Downloads and verifies `APP_SHELL` and all `asset-manifest.json` assets into a new physical cache. Never modifies `/.textpolish-current`.
2. **Activate (`activation-pending` -> `/.textpolish-current` -> `committed`):** Re-verifies completeness, marks the record `activation-pending`, publishes `/.textpolish-current` as the **sole authoritative commit record**, and updates the generation record to `committed`.
3. **Recovery:** A generation with `status: 'activation-pending'` is authorized for serving or leasing **only** if `/.textpolish-current` explicitly names that exact `physicalCache` and its contents pass completeness verification. Interrupted activations prior to `/.textpolish-current` publication leave the previous committed generation authoritative.

## Client Leases & Read-Only Fetch

- Pages identify their booted entry script via `import.meta.url` and request `LEASE_PIN` / `LEASE_RENEW` over `MessageChannel`.
- `buildLeaseRequest(clientId)` validates `clientId` (`^[A-Za-z0-9_-]{1,128}$`) and constructs a same-origin, base-scoped `Request` under `/.textpolish-lease/`.
- `fetch` is strictly read-only (zero `cache.put` calls) and preserves `{ ignoreVary: true }`. It searches the requesting client's pinned generation first, then `/.textpolish-current`, then other retained authoritative generations, then the network.

## Retention, Storage-vs-Safety Trade-Off & Phase 2

- `textpolish-meta` is never a generation-pruning candidate.
- Under the rule **uncertainty means delete nothing**:
  - The current committed generation is retained.
  - The newest committed previous generation is retained.
  - Up to `MAX_PINNED` (4) additional older generations are retained for identified live clients.
  - Unverified or ambiguous generations are retained whenever live clients are unidentified or no complete previous generation exists.
  - Abandoned `status: 'staging'` caches are removed only during `activate` when `/.textpolish-current` is valid and `self.registration.installing === null && self.registration.waiting === null`.
- **Storage-vs-safety trade-off:** Because uncertainty prevents deletion, unverified caches may accumulate if installations fail repeatedly or unidentified clients remain open. A future **Phase 2** can provide an explicitly user-initiated, online-only storage repair operation to safely reclaim unreferenced caches.
