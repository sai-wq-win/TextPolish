# TextPolish 2.0 — Plan & Tracker

- **Product name:** TextPolish (the roadmap draft calls it "OriginLocal3" — decide which name is final, see Open Decisions)
- **Baseline:** v2.0.0 · 26 tools · 6 workspaces · 7 locales · 5 themes · PWA/offline · Live Preview
- **Baseline health (checked 2026-12-07):** `tsc --noEmit` clean · 21 test files / 171 Vitest tests passing
- **Goal:** import common files, inspect them, work on them, compare at readable quality, export — all local, nothing uploaded.
- **Statuses:** `NOT STARTED` | `IN PROGRESS` | `IMPLEMENTED` | `LOCALLY TESTED` | `CI VERIFIED` | `MERGED` | `DEFERRED`

> Put this file in `docs/` next to `TEXTPOLISH-1.1-IMPLEMENTATION-TRACKER.md`. Update the status column as you go.

---

## 0. RESUME HERE

**Next action:** start `B1-01` (reproduce the compare-pane zoom bug in the browser, see Phase 1).
**Rule:** one phase at a time. Don't start a phase until the previous phase's exit check passes.
**Session routine:** `npm ci` → `npx tsc --noEmit` → `npx vitest run` → work → run both again → update statuses below.

---

## 1. Status board

| Phase | Theme | Status | Exit check |
|---|---|---|---|
| 0 | Quick safety wins | LOCALLY TESTED | ZIP limits + sniffing + HTML audit merged, tests pass |
| 1 | Stabilization (Bug 1 first) | NOT STARTED | Crisp 200%/300% zoom verified in 3 browsers; all 26 tools smoke-tested |
| 1B | Navigation, My Toolbox & community links | NOT STARTED | Sidebar + toolbox focus mode + GitHub-only community block verified in 3 browsers, LTR and RTL |
| 2 | Universal file infrastructure | NOT STARTED | Every tool reads input via one shared file layer |
| 3 | Document workspace / library | NOT STARTED | Reopen a document and a previous session after browser restart |
| 4 | Advanced operations | NOT STARTED | Compare two files, run a batch, one editor shipped |
| 5 | Maturity | NOT STARTED | Perf, security, a11y, i18n, docs, release QA signed off |

---

## 2. Phase 0 — Quick safety wins (small, do before anything big)

| ID | Task | Where | Done when | Status |
|---|---|---|---|---|
| P0-01 | Limit ZIP preview: max entries, max total unzipped bytes, max per-entry bytes; move unzip off the main thread | `src/preview/zip-inspector.ts`, `src/workers/` | Test with a crafted high-ratio zip: rejected with a clear message, UI stays responsive | LOCALLY TESTED |
| P0-02 | Add content sniffing (magic bytes) beside extension checks | new `src/utils/file-sniff.ts`, `format.ts` (`extOf`, `categoryOf`) | PDF/PNG/JPG/ZIP/DOCX detected by bytes; renamed/mismatched files produce a warning | LOCALLY TESTED |
| P0-03 | Audit every place that sets `innerHTML` from `previewHtml` | `src/preview/viewers.ts`, each tool's `previewHtml` | Each tool escapes user content; add a test with `<script>`/`<img onerror>` input | LOCALLY TESTED |

---

## 3. Phase 1 — Stabilization

### Bug 1 — Comparison zoom is blurry / ineffective (P0 priority)

**Current understanding (from reading code; not yet reproduced in a browser):**
- `renderPage()` in `src/preview/pdf-renderer.ts` already re-renders from the pdf.js document on each zoom change, so it is *not* stretching an old bitmap in JavaScript.
- Likely culprit: `.pdf-page-canvas { max-width: 100%; height: auto }` in `src/styles/layout.css` conflicts with the inline pixel width/height set by `renderPage`. In narrow compare panes the width is clamped but the height is not → squeezed bitmap, and zoom beyond pane width has no visible effect.
- Other limits: zoom range 40–240% in 20% steps; fit-to-width clamped to 35–250%; device pixel ratio capped at 2; no canvas-size guard; compare only syncs page number.

| ID | Task | Done when | Status |
|---|---|---|---|
| B1-01 | Reproduce in browser (compare tab, 100% / 200%); screenshot before/after; record canvas `width` vs `clientWidth` | Cause confirmed or corrected in this doc | NOT STARTED |
| B1-02 | Fix CSS/inline-size conflict; allow horizontal/vertical scroll inside the pane | Canvas pixel size = CSS size × DPR at every zoom | NOT STARTED |
| B1-03 | New zoom model: presets (fit width, fit page, 100, 125, 150, 200, 300) + custom % | 300% reachable and crisp | NOT STARTED |
| B1-04 | Canvas guard: cap total pixels per browser, fall back gracefully (tile or lower DPR) with a notice | No blank canvas on large pages at 300% (incl. Safari/iOS) | NOT STARTED |
| B1-05 | Render without blank flash (draw offscreen, then swap); debounce rapid zoom clicks | No flicker, no frozen UI | NOT STARTED |
| B1-06 | Compare: independent zoom per pane + a "link zoom" toggle (also page, rotation) | Both modes work; state shown clearly | NOT STARTED |
| B1-07 | Tests: Playwright asserting canvas pixel width ≈ CSS width × DPR at 200%/300%; compare pane layout at 390 / 768 / desktop | Passing on Chromium, Firefox, WebKit | NOT STARTED |

**Acceptance:** ordinary PDF text readable at 200%; crisp at 300% within source limits; zooming never permanently degrades the preview; tested on a large multi-page PDF.

### Other Phase 1 items

| ID | Task | Status |
|---|---|---|
| S1-01 | Audit Live Preview lifecycle: object URLs, pdf.js `destroy()`, abort on tab/tool switch, memory after 20 open/close cycles | NOT STARTED |
| S1-02 | Smoke-test all 26 tools with real files (extend `e2e/smoke.spec.ts`) | NOT STARTED |
| S1-03 | Automate service-worker cache version (`textpolish-v5` is bumped by hand) | NOT STARTED |

---

## 4. Phase 2 — Universal file infrastructure

**Key design decision:** replace "each tool takes `File[]` and checks extensions" with a shared layer.
Current seam: `Tool { accepts, needs, maxFiles, run(files: File[]) }` in `src/tools/types.ts`, `toolEnabled()` in `registry.ts`.

| ID | Task | Notes | Status |
|---|---|---|---|
| F2-01 | `FileRecord` type: id, name, blob, sniffed type, size, metadata (pages, dimensions, encoding), capabilities (previewable / editable / downloadable) | Built on P0-02 sniffing | NOT STARTED |
| F2-02 | Format registry: for each format → importer, previewer, which tools accept it, export targets, **fidelity level** | Start with formats already working: PDF, TXT, MD, DOCX, JPG/PNG, BIB, ZIP | NOT STARTED |
| F2-03 | Import hub: drag/drop, picker, multiple files, paste text; folder import where browsers allow | Reuse `src/ui/dropzone.ts` limits (50 MB warn / 200 MB refuse) | NOT STARTED |
| F2-04 | Tools consume `FileRecord` via an adapter (migrate tools in batches, keep tests green) | Migrate low-risk text tools first, PDF tools last | NOT STARTED |
| F2-05 | Export hub: format choice, filename, quality/page-size options, ZIP for multiple outputs | Every conversion shows a fidelity warning (e.g. DOCX→PDF is not faithful) | NOT STARTED |
| F2-06 | Worker pool for heavy jobs (pdf-lib merge/split/rotate, image decode) | Today only zip and diff run in a worker | NOT STARTED |
| F2-07 | Add formats in waves: wave 1 CSV/JSON/HTML; wave 2 ODT/RTF/EPUB-class text formats; wave 3 spreadsheets/presentations. **Legacy DOC/XLS/PPT: decide if worth it** (no good lightweight browser parsers) | Only list a format as supported once import + preview + tests exist | NOT STARTED |

**Exit check:** a file added once is recognized, previewed, offered to the right tools, and exported through one shared path.

---

## 5. Phase 3 — Document workspace / local library

Today: IndexedDB DB `textpolish-db` v1, single store `recent` (last 10 runs; names and dates only, never content). Favourites/recent tools live in localStorage.

| ID | Task | Status |
|---|---|---|
| W3-01 | IndexedDB v2 schema: `documents` (metadata), `blobs` (content), `sessions`, with migration from v1 | NOT STARTED |
| W3-02 | Library UI: recent, pinned, favourites, folders/collections, rename, duplicate | NOT STARTED |
| W3-03 | Search across local documents (metadata first, full text later) | NOT STARTED |
| W3-04 | Session recovery: reopen last tool + files + options after reload/crash | NOT STARTED |
| W3-05 | File System Access API (optional, where supported) with graceful fallback | NOT STARTED |
| W3-06 | Storage panel: what's stored, size, quota warning, "clear everything" — update privacy page + all 7 locales | NOT STARTED |
| W3-07 | Version history (save / compare / restore) | NOT STARTED |

**Must stay true:** the privacy page says exactly what is stored; clearing browser data behavior is explained in the UI.

---

## 6. Phase 4 — Advanced operations

Order inside the phase: compare → editors → batch → OCR.

| ID | Task | Depends on | Status |
|---|---|---|---|
| A4-01 | Universal compare of two independently chosen files (PDF, text/MD, DOCX text, JSON, images); modes: side-by-side, inline diff, change summary | F2, B1 | NOT STARTED |
| A4-02 | Editors, in this order: Markdown/text → rich text → PDF annotations. (JSON/CSV editors only if scope decision allows) | F2, W3 | NOT STARTED |
| A4-03 | Batch queue: select many files, run one tool, pause/resume/cancel, per-file success/failure report, ZIP output | F2-06 | NOT STARTED |
| A4-04 | OCR (optional, offline): bundle engine + language data; label OCR text clearly vs. extracted text. Needs CSP change (`'wasm-unsafe-eval'`) and a bundle-size budget | F2-06 | NOT STARTED |
| A4-05 | Table extraction from PDFs (best effort, flagged as approximate) | A4-04 optional | NOT STARTED |

---

## 7. Phase 5 — Maturity

| ID | Task | Status |
|---|---|---|
| M5-01 | Performance: virtualized lists, lazy loading, large-file stress tests, cancellation everywhere | NOT STARTED |
| M5-02 | Security: SVG sanitization, sandboxed HTML preview, malformed-file corpus (extend `pdf-robustness.test.ts`), dependency audit, reproducible build notes | NOT STARTED |
| M5-03 | Studios: Research (reference manager, citation validation, literature matrix) and Career (resume versions, comparison, tracker) on the shared file layer | NOT STARTED |
| M5-04 | Accessibility: keyboard-first workflows, focus states, screen-reader pass on compare + library | NOT STARTED |
| M5-05 | i18n: new strings in all 7 locales (incl. Arabic RTL); locale-aware dates/numbers | NOT STARTED |
| M5-06 | Docs: privacy page, README, changelog, release QA checklist | NOT STARTED |

---

## 7a. Phase 1B — Navigation, My Toolbox & Community (after Phase 1, before Phase 2)

Independent of the file-infrastructure work. Builds on what exists: tool favourites and recent tools in localStorage (`src/utils/storage.ts`), `fav-btn` in the UI, the command palette (`src/ui/palette.ts`), `src/config/support.ts`.

| ID | Task | Done when | Status |
|---|---|---|---|
| N1-01 | Sidebar shell: expanded / icon-rail / mobile drawer; choice remembered; shortcut (e.g. `[`) | `<nav>` landmark, toggle with `aria-expanded` + `aria-controls`, focus returns to toggle, mirrors in Arabic RTL | NOT STARTED |
| N1-02 | Sidebar order: Search (⌘K) → Recent → My Toolbox → category groups (collapsible) → Community | Current tool highlighted; works at 390 / 768 / desktop | NOT STARTED |
| N1-03 | Community block with ONE link to the GitHub repo; on GitHub: bug + suggestion issue templates, Discussions, `FUNDING.yml` (Sponsor button), `CONTRIBUTING.md` | Single URL lives in `support.ts`; link uses `rel="noopener noreferrer"`; CSP unchanged; no network request made by the app | NOT STARTED |
| N1-04 | **My Toolbox (focus mode):** the existing star = "in my toolbox". Toggle between "All tools" and "My tools"; in My tools only starred tools show in the workspace and sidebar | Persists across reload; hidden tools still reachable via ⌘K search and direct URL (with a banner "Not in your toolbox: add it?"); friendly empty state; `aria-live` announcement on change | NOT STARTED |
| N1-05 | Named toolsets (e.g. "Thesis week", "Job applications") + starter presets (Student, Researcher, Teacher, Job seeker); export/import a toolset as a small JSON file | Switching toolset is one click; import validates the file; nothing leaves the device | NOT STARTED |
| N1-06 | Quiet mode: hide sidebar and chrome, show only the active tool | Toggle + shortcut; state remembered | NOT STARTED |
| N1-07 | First-run question "What are you here for?" picks a starter toolbox (skippable) | Skipping leaves "All tools" | NOT STARTED |
| N1-08 | Optional, local-only: "You haven't used these tools in 30 days: hide them?" suggestion | Opt-in; uses local recents only | NOT STARTED |
| N1-09 | Tests: e2e for toolbox persistence, sidebar keyboard use, RTL, mobile drawer; unit tests for toolset import/export | Passing on Chromium, Firefox, WebKit | NOT STARTED |

---

## 7b. Positioning & originality (reference: jellykit.site)

Jellykit is a broad catalogue (~548 tools) with a universal drop box, recents, favourites and ⌘K search. "Local, no-upload tools" is a crowded space, so privacy alone is not a differentiator.

**Borrow only generic interaction patterns:** drop box, recents, favourites, command palette, file-type detection by content.
**Do not copy:** code, copy text, tool descriptions, layout, visual identity, or the "one tool per unit" pattern. Rewrite every description in your own words.
**Scope guard:** a new tool must serve students, teachers, researchers (or career/application work).

**Original directions to build toward:**

| ID | Idea | Builds on |
|---|---|---|
| O-01 | Requirement profiles: check a document against a target (journal, thesis rules, application portal) and fix what can be fixed in one pass | limit-checker, academic-formatter, remove-pdf-metadata, submission-pack |
| O-02 | Blind-review preparation: strip author metadata, find names/affiliations to redact, before/after report | redact-helper, remove-pdf-metadata |
| O-03 | Change receipts: local report of exactly what an operation changed (metadata removed, pages altered, hashes) | worker hashing, file layer (Phase 2) |
| O-04 | Provable privacy: in-app panel showing zero outbound requests, backed by the CSP | privacy-csp tests |
| O-05 | Citation pipeline: BibTeX clean, reference audit, citation format as one flow | bibtex-cleaner, reference-audit, citation-formatter |
| O-06 | Images for forms: resize/compress a photo or signature to an exact pixel size and file size in KB for application portals | image-utils, images-to-pdf |

---

## 7c. Proposed tool list — decisions

| Proposed | Decision |
|---|---|
| PDF: merge, split, extract, delete, reorder, rotate, images to PDF | Already built |
| PDF: header/footer, add date, sign/watermark | Keep (`pdf-lib` handles these) |
| PDF: unlock / add password | **Undecided (D6):** `pdf-lib` cannot encrypt; unlocking needs the known password |
| PDF: redact | Keep only as true redaction (remove text underneath; likely rasterize pages); a black box is not redaction |
| PDF: compress | Keep with honest limits (mostly image downsampling) |
| PDF Converter | Define formats first, otherwise drop |
| Images: compress, convert, crop, rotate, metadata view/remove, watermark add | New group; build around O-06 |
| Images: Enhance | Define or drop |
| Images: Watermark remove | Drop (unreliable, copyright risk) |
| CSV: analyzer, cleaner, splitter, sort/filter, converter | **Scope decision (D2/D7):** defer, or one combined "Table tools" |
| Length/weight/temperature/speed/area/volume/bytes converters | Merge into ONE Unit Converter |
| Loan + EMI calculators | Same tool; lowest fit; defer |
| Scientific + percentage calculator | Optional small "Student calculators" group |

---

## 8. Dependencies at a glance

```
P0 (sniffing, zip limits) ─┐
B1 (zoom fix) ─────────────┼─► Phase 1 done ─► F2 (file layer) ─► W3 (library) ─► A4 (compare/edit/batch/OCR) ─► M5
Worker pool (F2-06) ───────┴──────────────────────────────────────────────────────► A4-03, A4-04
```

---

## 9. Open decisions (answer before the phase that needs them)

| # | Decision | Needed by |
|---|---|---|
| D1 | Final product name: TextPolish or OriginLocal3? (affects docs, manifest, SW, repo, strings) | Before Phase 5 release; ideally now |
| D2 | **Scope check:** the roadmap adds JSON/CSV/XML/YAML/TOML editors and batch JSON validation. This pulls toward data/analyst tooling, which conflicts with the earlier decision to focus on students, teachers and researchers and drop data-studio features. Keep, trim, or drop? | Before F2-07 and A4-02 |
| D3 | Support legacy DOC/XLS/PPT, or only modern formats? | Before F2-07 |
| D4 | Is OCR worth the bundle size and CSP change? | Before A4-04 |
| D5 | Library storage: IndexedDB only, or also File System Access API? | Before W3-01 |
| D6 | PDF password add/unlock: add an encryption-capable library, or skip? | Before building those tools |
| D7 | Are image, CSV and calculator groups in scope for a students/teachers/researchers product? (see 7c) | Before adding any new tool group |
| D8 | Is the star the single concept for "favourite" and "in my toolbox"? (recommended: yes) | Before N1-04 |

---

## 10. Risks to watch

- Regressions while migrating 26 tools to the shared file layer → migrate in small batches with tests green each time.
- Promising conversions that lose formatting → every export shows its fidelity level.
- Memory/crashes on large files → workers first, then features.
- Privacy promise: no network requests (`connect-src 'none'`), never silently store document content.
- Scope creep into a full office suite → editors limited to the order in A4-02.

---

## 11. Session log (add a line each time you work)

| Date | What was done | Next step |
|---|---|---|
| 2026-12-07 | Repo audited against roadmap; this plan created | B1-01 |
| 2026-12-07 | Added Phase 1B (sidebar, My Toolbox, GitHub-only community), originality notes (Jellykit reference), tool-list decisions | B1-01 |
