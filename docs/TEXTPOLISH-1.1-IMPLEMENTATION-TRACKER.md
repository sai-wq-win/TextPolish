# TextPolish 1.1 — Implementation Tracker

- **Branch:** `feat/textpolish-1.1-major-delivery` (branched from `origin/main` at `e43ef769fe41e2e495faee59ac1b01d72a616638`)
- **Last updated:** 2026-12-07
- **Allowed statuses:** `NOT STARTED` | `IN PROGRESS` | `IMPLEMENTED` | `TESTED` | `VERIFIED` | `DEFERRED`

## Status Summary

| Status | Count |
| --- | ---: |
| `VERIFIED` | 23 |
| `TESTED` | 0 |
| `IMPLEMENTED` | 0 |
| `IN PROGRESS` | 0 |
| `NOT STARTED` | 0 |
| `DEFERRED` | 0 |
| **Total tracked items** | **23** |

> Baseline note: All 18 existing TextPolish 1.0 tools, strict CSP (`connect-src 'none'`), self-hosted fonts (`Newsreader`, `Geist`, `Geist Mono`), 5 themes, 7 locales (`en`, `ja`, `ko`, `zh-CN`, `ar` RTL, `fr`, `es`), service worker (`ignoreVary: true`), asset manifest generation, and `/TextPolish/` subpath support are live on baseline `e43ef76` (`15` Vitest files / `140` unit tests passing, `tsc --noEmit` clean).

---

## Chunk 1 — Production Hardening, Accessibility, Security & Performance Audit

| ID | Feature / Audit Item | Status | Target Files | Unit Tests | E2E / Browser Verification | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| C1-01 | Production hardening, subpath routing, cold-import test reliability & bundle/security/privacy audit | `VERIFIED` | `src/utils/format.test.ts`, `src/main.ts`, `src/privacy-csp.test.ts`, `docs/TEXTPOLISH-1.1-IMPLEMENTATION-TRACKER.md` | 15 files / 148 tests passing (`vitest run`) | Chromium 17/17, Firefox 17/17, WebKit 17/17 on `/` & `/TextPolish/` | `npm audit`: 0 prod vulnerabilities (3 dev-only `vitest` transitive). Reset rejected `dbPromise` on IndexedDB open error; added `{ timeout: 15_000 }` on cold `mammoth` DOCX test. |
| C1-02 | Accessibility audit & remediation (keyboard focus, command palette focus ring, `404.html` skip link, reduced-motion scroll, touch targets >=44px on coarse pointer, `.tool-fmt`/`.fav-btn` separation) | `VERIFIED` | `src/styles/layout.css`, `src/main.ts`, `404.html`, `app/index.html` | `src/privacy-csp.test.ts` skip-link/landmark/h1 checks | `e2e/chunk1-accessibility.spec.ts` passing on Chromium, Firefox, WebKit (desktop, 768px tablet, 390px mobile, `ar` RTL, 5 themes, reduced-motion) | Restored `:focus-visible` inset ring on `.palette-input`; added skip-link + `#main-content` to `404.html`; fixed WebKit click focus restoration on `#shortcuts-trigger`; added `40px` trailing padding on `.tool-btn-top` + 44px `@media (pointer: coarse)` touch targets. |
| C1-03 | Panel ARIA live status & focus management verification | `VERIFIED` | `src/ui/panel.ts`, `src/main.ts`, `app/index.html` | Covered in `src/privacy-csp.test.ts` | `e2e/chunk1-accessibility.spec.ts` + `e2e/workspace.spec.ts` passing across all 3 engines | Verified `aria-live="polite"` (`#panel-summary`, `#tools-note`, `#toast`, `#workflow-bar`), `role="alert"` (`#panel-error`), `trapModalFocus`, and WebKit Escape focus restore. |
| C1-04 | Chunk 1 performance & dependency audit documentation | `VERIFIED` | `docs/TEXTPOLISH-1.1-IMPLEMENTATION-TRACKER.md` | — | Vite production build size benchmark (`/` & `/TextPolish/`) | Baseline bundle findings: `app-*.js` is `96.32 kB` (`32.36 kB` gzip); Rollup merges shared i18n dicts into `theme-toggle-*.js` (`278.29 kB` / `91.63 kB` gzip); lazy `pdf.worker.min.mjs` is `1,375.84 kB` and `vendor-pdfjs-cmaps` is `1,557.34 kB`. Main-thread hotspots (`pdf-lib`, PNG decode, `fflate`) scheduled for Chunk 6 optimization. |

---

## Chunk 2 — Unified Workspace Experience & Hallmark Design Refinements

| ID | Feature / Audit Item | Status | Target Files | Unit Tests | E2E / Browser Verification | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| C2-01 | Expand audience filters (`Academic`, `Researchers`, `Scholars`, `Writers`, `Career and Job Seekers`, `Data Analysts`, `Business and Professionals`) | `VERIFIED` | `src/tools/metadata.ts`, `src/landing.ts`, `src/main.ts`, `src/i18n/*.ts` | `src/tools/discovery.test.ts`, `src/i18n/i18n.test.ts` | `e2e/chunk2-discovery.spec.ts` on Chromium, Firefox, WebKit (`/` & `/TextPolish/`) | Added `career`, `analysts`, and `business` across all 7 locales and mapped matching tools cleanly. |
| C2-02 | Expand task categories (`Career & Applications`, `Academic Formatting`, `Templates & Blueprints` alongside existing categories) | `VERIFIED` | `src/tools/categories.ts`, `src/landing.ts`, `src/main.ts`, `src/i18n/*.ts` | `src/tools/discovery.test.ts` | `e2e/chunk2-discovery.spec.ts`, `e2e/workspace.spec.ts` | Preserved all 5 core category IDs and 18 existing tool mappings; unpopulated 1.1 categories remain hidden until Chunks 3–5 populate them. |
| C2-03 | Hallmark editorial refinements across workspace cards, controls, empty states, and responsive breakpoints | `VERIFIED` | `src/styles/layout.css`, `src/main.ts`, `src/landing.ts` | `src/privacy-csp.test.ts` | `e2e/chunk2-discovery.spec.ts`, `e2e/chunk1-accessibility.spec.ts` (390px LTR/RTL, 768px, desktop) | Added audience description strip, calm hairline workbench divider, empty-filter reset panel, and 44px coarse-pointer touch targets for `.workbench-search`. |
| C2-04 | Unified discovery search/filtering consistency between landing & `/app/` workspace + static tool page generation | `VERIFIED` | `src/main.ts`, `src/landing.ts`, `scripts/build-tool-pages.ts` | `src/tools/discovery.test.ts` | `e2e/chunk2-discovery.spec.ts` (live typing preserves focus & resets cleanly) | Built persistent `#workbench-controls` + `#workbench-results` containers so typing/IME composition in `#workbench-search` never loses focus. |

---

## Chunk 3 — Career Studio Suite

| ID | Feature / Audit Item | Status | Target Files | Unit Tests | E2E / Browser Verification | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| C3-01 | ATS Resume Analyzer (transparent rule-based section, keyword coverage, quantify/action-verb, formatting/extractability audit — zero fabricated predictions) | `VERIFIED` | `src/tools/ats-analyzer.ts`, `src/tools/pdf-to-text.ts`, `src/tools/career-studio.test.ts` | `src/tools/career-studio.test.ts` | `e2e/chunk3-career-studio.spec.ts` on Chromium, Firefox, WebKit (`/` & `/TextPolish/`) | Shares `extractPdfTextPages` with `pdf-to-text` for offline CMap-bundled PDF parsing; transparent rule checklist + optional JD keyword match %. |
| C3-02 | Resume / CV Studio (structured sections, chronological & academic CV modes, live preview, PDF & DOCX export) | `VERIFIED` | `src/tools/resume-studio.ts`, `src/utils/document-pdf.ts`, `src/utils/docx-writer.ts` | `src/tools/career-studio.test.ts` | `e2e/chunk3-career-studio.spec.ts` (PDF parsed & validated via `pdf-lib`) | Single-column US Letter & A4 PDF/DOCX/MD exports with `sanitizeForWinAnsi` guard and HTML-escaped sheet preview. |
| C3-03 | Cover Letter Studio (structured role/company/tone builder + preview & TXT/DOCX/PDF export) | `VERIFIED` | `src/tools/cover-letter-studio.ts`, `src/utils/document-pdf.ts`, `src/utils/docx-writer.ts` | `src/tools/career-studio.test.ts` | `e2e/chunk3-career-studio.spec.ts` on all 3 engines (`/` & `/TextPolish/`) | Supports Concise, Academic, and Executive tones with `FieldValidationError` checks and PDF/DOCX/TXT export. |
| C3-04 | Application Toolkit & local Job Application Tracker (localStorage persisted pipeline, CSV/JSON/MD export & import) | `VERIFIED` | `src/tools/application-tracker.ts`, `app/index.html`, `src/main.ts`, `src/workflows/workflows.ts` | `src/tools/career-studio.test.ts` | `e2e/chunk3-career-studio.spec.ts` (persistence across reload + CSV injection protection) | Neutralizes CSV formula prefixes (`=`, `+`, `-`, `@`), parses JSON/CSV safely, adds `#workflow=career-application`. |

---

## Chunk 4 — Academic Formatting Studio & Research Document Utilities

| ID | Feature / Audit Item | Status | Target Files | Unit Tests | E2E / Browser Verification | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| C4-01 | Academic Formatting Studio (thesis/dissertation/article styles, configurable margins, page numbering, TOC generation, PDF & DOCX output) | `VERIFIED` | `src/tools/academic-formatter.ts`, `src/utils/document-pdf.ts`, `src/utils/docx-writer.ts` | `src/tools/academic-studio.test.ts` | `e2e/chunk4-academic-studio.spec.ts` on Chromium, Firefox, WebKit (`/` & `/TextPolish/`) | Compiles `#`/`##`/`###` outline into numbered TOC + paginated PDF (`thesis-binding` 1.5 in left, `standard`, `wide`) or DOCX. |
| C4-02 | Citation & Reference Manager enhancements (cross-check manuscript citations vs `.bib`/references, DOI cleanup & validation, extended exports) | `VERIFIED` | `src/tools/reference-audit.ts`, `src/tools/citation-formatter.ts`, `src/tools/academic-studio.test.ts` | `src/tools/academic-studio.test.ts` | `e2e/chunk4-academic-studio.spec.ts` (`/` & `/TextPolish/`) | Cross-checks `@key` & `\cite{key}` against `.bib`, validates normalized DOI syntax (`10.xxxx/...`), adds CSL-JSON export to `citation-formatter`. |
| C4-03 | Research Document Utilities (abstract compliance / IMRaD structure / table-figure caption numbering audit) | `VERIFIED` | `src/tools/research-audit.ts`, `src/tools/academic-studio.test.ts` | `src/tools/academic-studio.test.ts` | `e2e/chunk4-academic-studio.spec.ts` (`/` & `/TextPolish/`) | Checks configurable abstract limits, 6 IMRaD sections, Table/Figure numbering continuity, and heading depth jumps. |
| C4-04 | Academic guided workflows integration (`#workflow=...` & workspace launch) | `VERIFIED` | `src/workflows/workflows.ts`, `src/tools/registry.ts`, `src/tools/categories.ts`, `src/tools/metadata.ts`, `src/i18n/*.ts` | `src/tools/discovery.test.ts`, `src/i18n/i18n.test.ts` | `e2e/chunk4-academic-studio.spec.ts` (`#workflow=academic-manuscript-prep`) | Populated `academic-formatting` category & 25 generated tool guide pages across all 7 locales. |

---

## Chunk 5 — Reusable Structured Template Engine

| ID | Feature / Audit Item | Status | Target Files | Unit Tests | E2E / Browser Verification | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| C5-01 | Versioned Template Schema, categories, attribution/license metadata & strict JSON validator | `VERIFIED` | `src/templates/schema.ts`, `src/templates/template-engine.test.ts` | `src/templates/template-engine.test.ts` | `e2e/chunk5-templates.spec.ts` | Semver validation, unsafe `__proto__`/`constructor` rejection, single-pass `{{var}}` substitution. |
| C5-02 | Built-in Template Catalog across audiences (Academic paper/thesis, Peer review, Career plan, Data analysis, Executive brief) | `VERIFIED` | `src/templates/builtin.ts`, `src/tools/template-studio.ts` | `src/templates/template-engine.test.ts` | `e2e/chunk5-templates.spec.ts` | 5 built-in blueprints (`imrad-manuscript`, `peer-review-rebuttal`, `career-impact-brief`, `data-analysis-memo`, `executive-decision-brief`) with attribution & license. |
| C5-03 | Interactive Template Studio UI in workspace (live preview, editable schema variables, local save, JSON import/export, MD/DOCX/PDF export) | `VERIFIED` | `src/tools/template-studio.ts`, `src/tools/registry.ts`, `src/tools/categories.ts`, `src/tools/metadata.ts`, `src/i18n/*.ts` | `src/templates/template-engine.test.ts`, `src/tools/discovery.test.ts`, `src/i18n/i18n.test.ts` | `e2e/chunk5-templates.spec.ts` on Chromium, Firefox, WebKit (`/` & `/TextPolish/`) | Custom JSON blueprints persist across reload via `localStorage` (+ restricted-context memory fallback); 26 static tool pages built cleanly. |

---

## Chunk 6 — Full 7-Language Parity, Web Workers, Bundle Optimization & Final Regression

| ID | Feature / Audit Item | Status | Target Files | Unit Tests | E2E / Browser Verification | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| C6-01 | Complete 7-language (`en`, `ja`, `ko`, `zh-CN`, `ar`, `fr`, `es`) translation parity, locale number/date formatting & RTL polish | `VERIFIED` | `src/i18n/index.ts`, `src/i18n/i18n.test.ts`, `src/main.ts`, `src/tools/count-words.ts`, `src/tools/limit-checker.ts`, `src/tools/readability.ts`, `docs/I18N-AUDIT-REPORT.md` | `src/i18n/i18n.test.ts` (`11` tests: 100% parity, anti-fallback check on all 26 tools, `Intl` number/date formatting) | `e2e/chunk6-final-qa.spec.ts` + `e2e/workspace.spec.ts` (all 7 languages + 390px `ar` RTL on 1.1 studios) | Native proofreading pass recommendation documented in `docs/I18N-AUDIT-REPORT.md`. |
| C6-02 | Web Worker offloading (`worker-src 'self'`) for heavy ZIP & Myers line-diff workloads with cancellable AbortSignal & fallback | `VERIFIED` | `src/workers/processing.worker.ts`, `src/workers/worker-client.ts`, `src/utils/line-diff.ts`, `src/tools/split-pdf.ts`, `src/tools/submission-pack.ts`, `src/tools/remove-pdf-metadata.ts`, `src/tools/text-diff.ts` | `src/workers/worker-client.test.ts` (`3` tests incl. `AbortSignal` cancellation) | `e2e/chunk6-final-qa.spec.ts` (Split PDF ZIP + 300-line Text Diff under `worker-src 'self'`) | Emits `dist/assets/processing.worker-*.js` (`10.45 kB`), cached offline via `asset-manifest.json` + `sw.js`. |
| C6-03 | Bundle chunking, dynamic import hygiene & service-worker cache benchmarking | `VERIFIED` | `vite.config.ts`, `public/sw.js`, `docs/TEXTPOLISH-1.1-IMPLEMENTATION-TRACKER.md` | `src/tools/tools-audit.test.ts` | Root `/` & `/TextPolish/` production builds | Explicit `i18n-locales` split shrank `theme-toggle-*.js` from `303.22 kB` (`98.76 kB` gzip) down to `2.10 kB` (`1.00 kB` gzip); `i18n-locales` (`301.72 kB`) caches once across all pages. |
| C6-04 | Full cross-browser regression verification (`chromium`, `firefox`, `webkit` on `/` and `/TextPolish/`, 390px mobile, `ar` RTL, zero console/network errors) | `VERIFIED` | `e2e/*.spec.ts`, `docs/TEXTPOLISH-1.1-IMPLEMENTATION-TRACKER.md` | `20` files / `167` tests passing (`vitest run`) + `tsc --noEmit` clean | Chromium `26/26`, Firefox `26/26`, WebKit `26/26` on both `/` and `/TextPolish/` (`156` total E2E runs passed) | Verified offline service worker, CJK CMaps, metadata removal, CSP `connect-src 'none'`, 26 tool pages, Career/Academic/Template suites. |
| REBRAND-01 | Product-wide brand migration from TextPolish to **OriginLocal3** (`public/icon.svg`, wordmarks, HTML, manifest, 7 locales, 26 static tool pages, `README.md`, `docs/GITHUB-PAGES-MIGRATION-PLAN.md`) | `VERIFIED` | `index.html`, `app/index.html`, `public/icon.svg`, `public/manifest.webmanifest`, `src/i18n/*.ts`, `scripts/build-tool-pages.ts`, `README.md`, `docs/GITHUB-PAGES-MIGRATION-PLAN.md` | `20` files / `167` tests passing (`vitest run`) + `tsc --noEmit` clean | Chromium `26/26` (`/` & `/TextPolish/`), Firefox `26/26` (`/TextPolish/`), WebKit `26/26` (`/TextPolish/`) | Preserved `/TextPolish/` GitHub Pages subpath, `textpolish-*` storage keys, `textpolish-db` IndexedDB, and `textpolish-` SW cache prefix. |
