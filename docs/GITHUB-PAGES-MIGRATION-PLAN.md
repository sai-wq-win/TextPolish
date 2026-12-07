# GitHub Pages & Repository Migration Plan (`TextPolish` → `OriginLocal3`)

This document outlines the separate, coordinated steps required when renaming the GitHub repository from `sai-wq-win/TextPolish` to `sai-wq-win/OriginLocal3` and updating the live GitHub Pages deployment path from `/TextPolish/` to `/OriginLocal3/`.

**Current state (on `feat/originlocal3-rebrand`):**
- Product UI, titles, metadata, icon, manifest, all 7 locales, and `README.md` use **OriginLocal3**.
- Repository links (`https://github.com/sai-wq-win/TextPolish`) and GitHub Pages subpath (`/TextPolish/`) are intentionally preserved so existing bookmarks, canonical URLs, and installed PWAs do not break before the repository itself is renamed.

---

## Step-by-Step Migration Checklist (Execute Only When Ready to Rename Repo)

### 1. Rename the GitHub Repository
In GitHub Repository Settings → General → Repository name:
- Rename `sai-wq-win/TextPolish` to `sai-wq-win/OriginLocal3`.
- GitHub automatically creates HTTP 301 redirects for Git remotes and `github.com/sai-wq-win/TextPolish` URLs (until another repo uses that name), and GitHub Pages updates `actions/configure-pages` `base_path` to `/OriginLocal3/` and `base_url` to `https://sai-wq-win.github.io/OriginLocal3`.

### 2. Update Repository & Canonical URLs in Codebase
Update references from `sai-wq-win/TextPolish` and `https://sai-wq-win.github.io/TextPolish` to `sai-wq-win/OriginLocal3` and `https://sai-wq-win.github.io/OriginLocal3`:

1. **HTML canonical links & GitHub links:**
   - `index.html` (`<link rel="canonical">`, footer GitHub link)
   - `app/index.html` (`#report-problem-btn` issues URL)
   - `about.html`, `changelog.html`, `contact.html`, `privacy.html`, `terms.html`
2. **Tool page generator & config:**
   - `scripts/build-tool-pages.ts` (`SITE_ORIGIN` fallback and footer GitHub link)
   - `src/config/support.ts` (`GITHUB_REPO_URL`, `GITHUB_ISSUES_URL`)
   - Re-run `npm run build:pages` to regenerate `tools/*/index.html`, `public/sitemap.xml`, and `public/robots.txt`.
3. **Build & test configuration comments/tests:**
   - `vite.config.ts` comment (`normalizeBase` example)
   - `playwright.config.ts` comment (`VITE_BASE=/OriginLocal3/`)
   - `e2e/workspace.spec.ts` footer GitHub link assertion (`href="https://github.com/sai-wq-win/OriginLocal3"`)
4. **Documentation:**
   - `README.md` links & deployment note
   - `package.json` `"name": "originlocal3"` (if desired; update `package-lock.json` via `npm install`)

### 3. Compatibility & Data Continuity Notes
- **GitHub Pages workflow (`.github/workflows/deploy.yml`):** Already dynamic! `actions/configure-pages@v6` supplies `steps.pages.outputs.base_path` and `base_url` automatically, so no hardcoded `/TextPolish/` exists in the workflow YAML.
- **Service Worker (`public/sw.js`):** Already derives `BASE` dynamically from `self.registration.scope`, so `/OriginLocal3/sw.js` will cache under `/OriginLocal3/` cleanly.
- **User local data (`localStorage` & `IndexedDB`):** Because both paths share the `https://sai-wq-win.github.io` origin, existing `textpolish-*` localStorage keys and `textpolish-db` IndexedDB stores remain accessible across `/TextPolish/` and `/OriginLocal3/` if preserved. Do **not** rename those keys unless an explicit migration shim copies old keys first.

### 4. Verification After Renaming
```bash
npm run test
npx tsc --noEmit
VITE_BASE=/OriginLocal3/ SITE_ORIGIN=https://sai-wq-win.github.io/OriginLocal3 npm run build
VITE_BASE=/OriginLocal3/ npx playwright test
```
