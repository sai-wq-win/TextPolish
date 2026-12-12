# Origin Redesign — Implementation Map

- **Branch:** `fix/originlocal3-bug-fix-sprint` at HEAD c04325d (main c6a7f69 is an ancestor)
- **Source of truth:** `design-reference/Origin-Final.html` (887,301 bytes / 3,618 lines) — NOT modified
- **Status:** Implemented and verified locally (typecheck, tests, build). Not committed/pushed/deployed.

---

## 1. Constraints (non-negotiable)

| # | Constraint | Implementation |
| --- | --- | --- |
| C1 | Exactly **6 studios** — no 7th studio | `documents`, `images`, `writing`, `data`, `design`, `security` |
| C2 | Exactly **3 Origin themes** — Light, Dark, Blueprint | `data-theme` = `light`/`dark`/`blueprint`, key `origin-spatial-theme` (legacy themes preserved separately) |
| C3 | All **26 existing tools** preserved and mapped by purpose | 7 mapped demo entries + 19 supplementary = 26 real tools |
| C4 | **38 Origin catalogue entries**: 7 wired to real tools, 31 WIP | See §4 |
| C5 | **19 supplementary existing tools** integrated (no demo equivalent) | See §4.3 |
| C6 | **57 total catalogue entries** (38 Origin + 19 supplementary) | `ORIGIN_CATALOGUE` in `src/ui/origin-dashboard.ts` |
| C7 | Visual fidelity to `Origin-Final.html` | Tokens/theme/layout CSS ported; Origin surface mounted at top of workspace `#main` (`#origin-root`), legacy workspace/panel retained below for compatibility |
| C8 | **No fake implementations** — WIP cards are disabled placeholders only | Disabled buttons with translated WIP label + note; no run/file handling |

> **WIP-count reconciliation:** An earlier instruction mentioned "12" WIP entries. That does not reconcile arithmetically: 38 demo entries − 7 mapped to real tools = **31** remaining demo entries, which are shown as WIP. The implemented catalogue is therefore 26 real (7 mapped + 19 supplementary) + 31 WIP = 57 entries. No demo entry is dropped and none is faked.

> **Studio/theme reconciliation:** This document previously listed superseded studio slugs (`career`, `academic`, `research`, `business`) and a `paper` theme. The reference (`Origin-Final.html`) defines 6 studios (Documents, Images, Writing, Data, Design, Security) and 3 themes (Light, Dark, Blueprint); the implementation follows the reference.

---

## 2. Studio Definitions (6 studios)

| # | Studio slug | Studio name key | Description key |
| --- | --- | --- | --- |
| 1 | `documents` | `origin.studio.documents.name` | `origin.studio.documents.tagline` |
| 2 | `images` | `origin.studio.images.name` | `origin.studio.images.tagline` |
| 3 | `writing` | `origin.studio.writing.name` | `origin.studio.writing.tagline` |
| 4 | `data` | `origin.studio.data.name` | `origin.studio.data.tagline` |
| 5 | `design` | `origin.studio.design.name` | `origin.studio.design.tagline` |
| 6 | `security` | `origin.studio.security.name` | `origin.studio.security.tagline` |

All names/taglines translated in all 7 locales.

---

## 3. Theme Definitions (3 themes)

| # | Theme slug | Theme name key |
| --- | --- | --- |
| 1 | `light` | `theme.light` |
| 2 | `dark` | `theme.dark` |
| 3 | `blueprint` | `origin.theme.blueprint` |

Existing `theme.system`, `theme.paper`, `theme.midnight`, `theme.highContrast` remain available in the legacy settings UI but are not part of the 3 Origin themes.

Origin themes are scoped to `data-origin-theme` (values `light|dark|blueprint`) on `<html>`/`#origin-root` and persisted under `origin-spatial-theme`. They never read or write the legacy `data-theme` attribute or `textpolish-theme` preference (first-run fallback only maps the legacy resolved theme once). Legacy theme changes likewise never touch the Origin preference.

---

## 4. 57-Entry Catalogue (`ORIGIN_CATALOGUE`)

### 4.1 Mapped demo entries (7) — wired to real tools

| Origin slug | Existing tool slug | Studio |
| --- | --- | --- |
| `pdf-merge` | `merge-pdfs` | documents |
| `pdf-split` | `split-pdf` | documents |
| `pdf-rotate` | `rotate-delete-pages` | documents |
| `img-to-pdf` | `images-to-pdf` | documents |
| `pdf-meta` | `remove-pdf-metadata` | documents |
| `word-counter` | `count-words` | writing |
| `text-diff` | `text-diff` | writing |

Display names/descriptions come from the real tools' localized keys (`tool.<id>.name` / `tool.<id>.desc`).

### 4.2 WIP demo entries (31) — non-functional, no fake functionality

Documents: `pdf-watermark`, `md-print` (2) · Images: `photo-studio`, `img-resize`, `img-compress`, `img-convert`, `img-crop`, `img-palette`, `svg-raster` (7) · Writing: `case-convert`, `md-preview`, `line-tools`, `lorem-gen` (4) · Data: `json-format`, `csv-json`, `yaml-json`, `base64-tool`, `url-parser`, `regex-lab`, `jwt-decode`, `time-epoch` (8) · Design: `color-studio`, `gradient-lab`, `qr-studio`, `shadow-lab`, `type-scale`, `unit-calc`, `code-minify` (7) · Security: `pass-forge`, `hash-gen`, `uuid-gen` (3).

Names/descriptions keyed `origin.tool.<slug>.name` / `origin.tool.<slug>.desc`, translated in all 7 locales; shared labels `origin.wip.label` / `origin.wip.note`.

**Presentation:** WIP entries are NOT shown in the main six-studio catalogue. They render only inside a separate **Work in Progress** section below the main catalogue, collapsed/hidden by default (`state.wipOpen = false`, `aria-expanded` toggle, keys `origin.wip.sectionTitle` / `origin.wip.show` / `origin.wip.hide` / `origin.wip.sectionAria` / `origin.wip.countLabel`). The main catalogue, its search filter, and its visible count include functional tools only (26). All 31 WIP entries remain in `ORIGIN_CATALOGUE` data and stay disabled/non-functional when expanded. Note: Images and Design have no functional tools in the existing catalogue, so their main-catalogue studio headings render without entries (no tools invented); their demo entries appear only in Work in Progress.

### 4.3 Supplementary existing tools (19) — no demo catalogue equivalent

Documents: `extract-pages`, `reorder-pages`, `pdf-to-text`, `submission-pack` · Writing: `clean-text`, `limit-checker`, `readability`, `citation-formatter`, `reference-sorter`, `ats-analyzer`, `resume-studio`, `cover-letter-studio`, `academic-formatter`, `reference-audit`, `research-audit`, `template-studio` · Data: `bibtex-cleaner`, `application-tracker` · Security: `redact-helper`.

(Images and Design have no supplementary tools because no existing tool serves those purposes; their demo entries remain WIP.)

---

## 5. Files

| File | Role |
| --- | --- |
| `src/ui/origin-dashboard.ts` | Origin surface: header/theme switch, hero drop + specimen, search, recent, Index/Deck catalogue (57 entries), footer, studio-sheet skeleton; `initOriginDashboard` with `onLaunchTool` / `onFileSelected` callbacks |
| `src/styles/origin-tokens.css` | Origin tokens (`--paper`, `--sheet`, `--ink`, `--blue`, `--pink`, …) |
| `src/styles/themes/origin-light.css` / `origin-dark.css` / `origin-blueprint.css` | 3 Origin themes |
| `src/styles/origin-layout.css` | Layout scoped under `.origin-app`, incl. WIP disabled styling, RTL logical properties, CJK wrapping, responsive breakpoints; full-viewport shell rules and Origin-sheet restyling of the result panel |
| `src/i18n/en.ts` (+ 6 locale files) | Origin UI keys, studio keys, WIP keys, `origin.tool.<slug>.*` keys, shell-toggle keys — 100% parity across 7 locales |
| `app/index.html` | `#origin-root` mount point as a direct child of `<body>` (before `.shell-frame`); classic topbar carries the `#origin-shell-toggle` return button; title `Workspace — Origin` |
| `src/main.ts` | Imports Origin CSS; mounts dashboard with `disableGlobalShortcuts: true`; shell-mode state (`origin-shell-mode` storage; Origin default) hidden/inert classic chrome handling; `setView()` to non-home views forces the classic shell; seeds dropped file into workspace entries and runs real tools via the existing result panel (`runToolById`) |
| `e2e/origin-shell.spec.ts` | Full-viewport Origin default, shell toggle both ways, theme decoupling, real panel launch from Origin. Legacy specs opt into the classic shell via `localStorage['origin-shell-mode']='legacy'` init script |

Launching a catalogue tool from Origin goes through the existing panel/jobs (no parallel fake pipeline). Tools that need files not yet added show the existing "add a file" state in the legacy workbench.

**Shell integration:** Origin is the default full-viewport surface (`body.origin-shell-active`: `#origin-root` is `position:fixed; inset:0; z-index:300` with its own scroll container; `.shell-frame`/`.tabbar` are `display:none` and `inert`). The classic workspace remains fully in the DOM and reachable via the Origin header toggle (`origin.shell.toLegacy`), the classic topbar toggle (`origin.shell.toOrigin`), and automatically whenever a non-home view is opened (deep links included). Focus moves to the Origin search (or back to the classic toggle) on toggle, and any focus inside the now-hidden surface is blurred. The skip link targets `#origin-root` in Origin mode and `#main` in classic mode (both `tabindex="-1"`). In Origin mode the existing result panel (unchanged `PanelController`: real execution, options, live preview, copy/export/stage, focus trap, z-index 410) is restyled as a full-viewport Origin sheet using Origin tokens.

**Branding:** user-facing product name is **Origin** everywhere (workspace, landing/static pages, PWA manifest, generated tool pages, templates, tool metadata, all 7 locales, README). Preserved technical identifiers: repository/Pages URLs (`github.com/sai-wq-win/TextPolish`, `/TextPolish/`), storage keys (`textpolish-*`), package name, service-worker cache prefix, and historical mentions in `docs/` trackers.

---

## 6. Verification (2026-12-11)

- `npm.cmd run typecheck` — PASSED
- `npm.cmd run test` — 241/241 PASSED (28 files). Under the previous default worker pool (3 workers + main on 4 cores) two 5s-limit tests intermittently timed out (`emitAssetManifest`, `split: header-only`); root cause was CPU contention on first lazy `pdf-lib` import, not assertions. Fixed by capping `maxWorkers: 2` in `vitest.config.ts` (timeouts unchanged); full suite then passed 241/241 in 58s.
- `npm.cmd run build` — PASSED (26 tool pages via `build:pages`, `tsc --noEmit`, `vite build`; only pre-existing chunk-size warnings)
- `npm.cmd run test:e2e` — 49/49 PASSED (17 files, 5.3m) on a clean rerun, including new `e2e/origin-shell.spec.ts` (full-viewport default, both-way toggle with focus assertions, theme decoupling, panel launch from Origin).
- Final browser QA harness (Chromium, production preview) — 51/51 checks PASSED: 3 Origin themes (distinct `--paper`), all 7 locales incl. Arabic RTL, desktop/tablet/mobile with zero horizontal overflow, WIP collapsed+31 disabled, count-words preview/copy-select/download/Escape-close, clean-text stage-to-workspace, and all 26 functional tools launching the real panel (23 via Origin rows, 3 two-file tools via the classic grid — same `PanelController`).
- Catalogue audit script: 57 entries = 26 unique real tool IDs (exactly the registered tools) + 31 WIP slugs, 0 missing/extra.
- i18n parity: `src/i18n/i18n.test.ts` PASSED for all 7 locales (non-empty, placeholder alignment).

No commits/push/PR/merge/deploy performed.
