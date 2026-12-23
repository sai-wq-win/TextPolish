# Privacy Policy — Origin

**Your work. Your control. No compromises.**

*Last updated: December 2026*

This document describes factually how **Origin** (hosted at `https://sai-wq-win.github.io/TextPolish/`, repository `https://github.com/sai-wq-win/TextPolish`) handles files, browser storage, offline caching, and network requests.

## 1. Local Document Processing

- **No Origin processing backend:** Origin does not operate an application server, account system, or cloud file-processing API.
- **Browser-local execution:** When you select, drop, or paste a file or text into a tool, processing runs locally inside your browser using JavaScript, Web Workers, Canvas, and bundled client-side libraries (such as `pdf-lib`, `pdfjs-dist`, `mammoth`, `citeproc`, and `fflate`).
- **Content Security Policy (CSP):** Application pages declare a strict CSP including `connect-src 'none'`, `object-src 'none'`, `frame-src 'none'`, `form-action 'none'`, and `font-src 'self'`. All fonts (`Geist`, `Geist Mono`, `Newsreader`) and assets are self-hosted with the app.
- **No analytics or telemetry:** Origin does not include analytics scripts, advertising trackers, crash-reporting beacons, or third-party telemetry.

## 2. Browser Storage (Stays on Your Device)

To remember your preferences and optional local workspace data, Origin stores the following keys in your browser's own storage:

- **`localStorage`:**
  - `textpolish-theme` — legacy theme preference
  - `origin-spatial-theme` — Origin theme (`light`, `dark`, or `blueprint`)
  - `textpolish-lang` — selected interface language (`en`, `ja`, `ko`, `zh-CN`, `ar`, `fr`, `es`)
  - `textpolish-favourites` — pinned tool IDs
  - `textpolish-recent-tools` — recently opened tool IDs (can be cleared with **Clear** in the Recent ribbon)
  - `textpolish-custom-templates` — custom document templates you save
  - `textpolish-applications` — entries you save inside the Application Tracker tool
- **IndexedDB:**
  - `textpolish-db` (version 1) — stores recent tool activity records (tool ID, display name, file names, and timestamp — not file contents).

You can inspect or delete this data at any time through your browser's site-data settings.

## 3. Service Worker & Offline Caching

Origin registers a Service Worker scoped to its deployment path (`/TextPolish/` on GitHub Pages) so the app can continue working offline after your first visit.

- Cached app assets are stored locally in your browser's Cache API using immutable generation caches (`textpolish-gen-*`) and metadata (`textpolish-meta`).
- The Service Worker caches static application files listed in its generated asset manifest. It does **not** write your uploaded documents or exported results into the Cache API, and its `fetch` handler does not call `cache.put`.

## 4. Hosting Infrastructure (GitHub Pages)

Origin's static HTML, JavaScript, CSS, and font files are hosted by **GitHub Pages**.

- While Origin itself does not upload your files or run tracking scripts, **hosting infrastructure** (GitHub Pages and standard internet routing) may process standard HTTP request metadata (such as IP address, user-agent, timestamp, and requested asset URL) and maintain operational/security logs according to GitHub's own policies.
- Links you intentionally click (such as GitHub repository or issue-tracker links) navigate away from Origin to external sites governed by those sites' privacy policies.

## 5. Limitations

Origin aims to minimize exposure by processing documents locally rather than uploading them to a server, but no software can guarantee absolute privacy or security. Local security also depends on your device, operating system, browser extensions, and how you store exported files. Origin does not hold formal third-party legal certifications or compliance attestations.
