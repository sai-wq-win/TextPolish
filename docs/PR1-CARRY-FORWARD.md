# PR #1 carry-forward notes

Source: [PR #1 — Improve documentation, onboarding, privacy and project quality](https://github.com/sai-wq-win/TextPolish/pull/1)

Reviewed against the current OriginLocal3 `main` after the reliability sprint merge (`57ce738eba80ce5100537c4319d95fcc05eb9312`). PR #1 is an old, unmerged TextPolish-era change. Do not merge its branch wholesale or restore its old README/onboarding implementation.

## Preserve and adapt

These contributions are useful and were not present as standalone files on current `main` at review time:

1. `.github/ISSUE_TEMPLATE/bug_report.yml`
   - Ask for browser/version, affected tool, reproducible steps, expected/actual behavior.
   - Explicitly forbid private documents, student records, research data, credentials, and secrets.
   - Encourage synthetic examples and sanitized console details.
2. `.github/ISSUE_TEMPLATE/feature_request.yml`
   - Ask what problem is being solved, desired behavior, workflow, and whether browser-only processing is feasible.
   - Align requests with local-first privacy, accessibility, and lightweight design.
3. `.github/ISSUE_TEMPLATE/config.yml`
   - Link to privacy and contribution guidance; avoid dead or placeholder support channels.
4. `CONTRIBUTING.md`
   - Node.js >=20.19; real test/build commands; report only checks actually run.
   - Preserve client-side document processing, CSP, no analytics/CDNs/runtime network dependencies, GitHub Pages `/TextPolish/` base, tool IDs/routes/DOM contracts, accessibility, and honest limitations.
   - Use synthetic fixtures; never commit secrets or user documents.
5. `PRIVACY.md`
   - Explain temporary page memory, localStorage, IndexedDB recent metadata, Cache Storage, offline behavior, browser/device risks, and ordinary GitHub Pages hosting request metadata.
   - State accurately that local processing does not mean the hosting provider receives no ordinary request metadata.
   - Explain how to inspect network behavior and CSP; avoid absolute claims such as “zero bytes uploaded” unless narrowly qualified and technically verified.
6. `docs/TOOL-GUIDE.md`
   - Keep the tool-by-tool structure: accepted inputs, actual behavior, limitations, and manual verification warnings.
   - Rebuild for all 26 current tools and verify every row against the current registry/implementation. Do not reuse the old 18-tool inventory as current truth.
7. `e2e/onboarding-accessibility.spec.ts`
   - Preserve test ideas for first-run guide visibility/dismissal persistence, mobile navigation and horizontal overflow, and privacy-page clarity.
   - Re-author selectors and assertions for the current drop-first dashboard; old PR selectors and UI copy are stale.
8. Privacy page improvements
   - Current `privacy.html` already has OriginLocal3 branding and local-storage explanations. Audit its wording against actual storage, service worker, CSP, and hosting behavior before changing it.
   - Retain the honest distinction between local document processing and ordinary static-hosting request metadata.

## Superseded material — do not restore

- PR #1 README describes TextPolish and 18 tools; current README is OriginLocal3 with 26 tools and six workspaces.
- Old `app/index.html` onboarding banner predates the drop-first dashboard. Port only the explanatory intent if it improves the current flow; do not restore its markup wholesale.
- Old `src/styles/layout.css` onboarding selectors target the superseded banner.
- Old contact-page email replacement is no longer the right source of truth without checking the current contact page and GitHub issue settings.
- Old static generated tool-page footer changes must be re-evaluated against the current tool-page generator and base-path handling.

## Porting acceptance criteria

- Update every product name, count, workspace, route, and link for OriginLocal3.
- Preserve six canonical workspace IDs, 26 tool IDs/routes, seven locales, five themes + System, storage keys/schemas, CSP, service-worker behavior, and `/TextPolish/` deployment base.
- Keep all feedback guidance privacy-safe; never request confidential sample files.
- Verify links work at both root and `/TextPolish/` paths.
- Run typecheck, full Vitest, root and subpath builds, and relevant Playwright tests.
- Do not claim tests passed unless they were actually run.

## Next engineering priority

Resume the broad reliability audit from current `main`. The existing `docs/CORE-RELIABILITY-GAP-TRACKER.md` records cooperative cancellation (CR-005) as an open risk: registry-level cancellation fences results but cannot interrupt every synchronous analysis/library call. Audit all 26 registered tools and shared helpers for cancellation checkpoints, stale-result suppression, resource cleanup, data integrity, and file-boundary safety. Expand beyond cancellation where evidence identifies higher-severity defects. Fix reproducible high-impact defects with regression tests; avoid cosmetic scope expansion.

This file is a preservation note, not an assertion that the old PR's code is compatible or ready to merge.
