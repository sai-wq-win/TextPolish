# Contributing to Origin

**Your work. Your control. No compromises.**

Origin is a free, open-source, fully client-side document and productivity workspace built with Vite and TypeScript. (The GitHub repository retains the historical name `TextPolish`.)

## Prerequisites

- **Node.js** `>= 20.19.0`
- **npm** (bundled with Node.js)
- On Windows PowerShell, prefer `npm.cmd` and `npx.cmd`, and separate commands with `;` rather than `&&`.

## Setup

```powershell
git clone https://github.com/sai-wq-win/TextPolish.git
cd TextPolish
npm.cmd ci
```

## Development & Verification Commands

| Task | Command |
|---|---|
| Start dev server | `npm.cmd run dev` |
| TypeScript check | `npm.cmd run typecheck` |
| Unit tests (Vitest) | `npm.cmd test` |
| Root production build (`/`) | `npm.cmd run build` |
| GitHub Pages build (`/TextPolish/`) | `$env:VITE_BASE='/TextPolish/'; npm.cmd run build` |
| Playwright E2E (1 worker for low-RAM machines) | `$env:VITE_BASE='/TextPolish/'; npx.cmd playwright test --workers=1` |
| Runtime dependency audit | `npm.cmd audit --omit=dev` |

Always run the `/TextPolish/` subpath build before opening a pull request that touches routing, assets, or the Service Worker.

## Non-Negotiable Architecture & Privacy Rules

- **100% client-side:** Do not add a backend, remote API calls, analytics, telemetry, tracking, external scripts, CDNs, or remote fonts.
- **Strict CSP:** Preserve `connect-src 'none'` and all existing Content Security Policy directives in `index.html`, `app/index.html`, and static pages.
- **Dependencies:** Avoid adding runtime dependencies unless essential, permissively licensed, completely local, and thoroughly justified.
- **Service Worker:** Preserve immutable generation caches (`textpolish-gen-*`), `textpolish-meta`, `{ ignoreVary: true }`, the read-only `fetch` handler, and the Vite `closeBundle` asset manifest / cache-name stamping.
- **Storage compatibility:** Do not rename or break existing `localStorage` keys (`textpolish-theme`, `textpolish-lang`, `textpolish-favourites`, `textpolish-recent-tools`, `textpolish-custom-templates`, `textpolish-applications`, `origin-spatial-theme`) or IndexedDB `textpolish-db` v1.
- **Tool contracts:** Preserve existing tool IDs, routes, lazy loading, and `Tool.run(files, options)`.
- **Security:** Sanitize untrusted HTML with `sanitizePreviewHtml()` and untrusted SVG markup with `sanitizeSvgMarkup()` (allowlist-based XML `DOMParser` sanitization). Never use `eval`, `new Function`, or unsanitized `innerHTML`. Evaluate user-supplied regexes only inside the isolated Web Worker (`regex-lab`).

## Localization & RTL

Origin supports **seven locales**:

- `en` (English)
- `ja` (Japanese)
- `ko` (Korean)
- `zh-CN` (Simplified Chinese)
- `ar` (Arabic — RTL)
- `fr` (French)
- `es` (Spanish)

Any new or changed UI string must be added to **all seven** files in `src/i18n/` with matching placeholder variables. Verify with `npm.cmd test` (`src/i18n/i18n.test.ts`). Keep Arabic RTL layout and `dir="auto"` / `dir="ltr"` text-direction boundaries intact.

## Accessibility & Themes

- Target **WCAG 2.2 AA** contrast (at least 4.5:1 for normal text), keyboard navigation, visible focus rings, and restored focus when closing dialogs/popovers.
- Test changes across all three Origin themes: **Light**, **Dark**, and **Blueprint**.
- Respect `prefers-reduced-motion`.

## Pull Request Expectations

1. Branch from the latest `main`; do not push directly to `main`.
2. Keep PRs focused and minimal — avoid unrelated refactors or formatting churn.
3. Add or update unit and/or Playwright tests for bug fixes and new behavior.
4. **Never weaken, skip, or delete existing tests** just to make CI pass.
5. Report exact command results and honestly list anything not run.
