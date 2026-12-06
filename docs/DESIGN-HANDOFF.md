# TextPolish — Design System & Handoff Contract

TextPolish follows an **Editorial Atelier** visual identity paired with a **Studio Desk** workspace layout.
All styling lives in:
- `src/styles/tokens.css` — typography, spacing, disciplined radii, motion curves, and default semantic tokens
- `src/styles/fonts.css` + `src/assets/fonts/*.woff2` — self-hosted SIL OFL 1.1 fonts (`Newsreader`, `IBM Plex Sans`, `IBM Plex Mono`)
- `src/styles/themes/*.css` — 5 curated themes (`light.css`, `dark.css`, `paper.css`, `midnight.css`, `high-contrast.css`)
- `src/styles/layout.css` — editorial landing/guide pages, studio workspace grid, drawers, and responsive breakpoints

---

## 1. Typography & Font Assets (Self-Hosted, OFL-1.1)

- `--font-heading`: `"Newsreader"` (variable Latin normal + italic, SIL OFL 1.1)
- `--font-body`: `"IBM Plex Sans"` (400/500/600 Latin, SIL OFL 1.1)
- `--font-mono`: `"IBM Plex Mono"` (400/500 Latin, SIL OFL 1.1)

Fonts live under `src/assets/fonts/` so Vite emits hashed `.woff2` files into `dist/assets/` (automatically pre-cached offline by `asset-manifest.json` + `public/sw.js` and allowed by `font-src 'self'`).

---

## 2. Five Curated Themes

| Theme | Mood | Accent | Surface |
|---|---|---|---|
| `light` | Archival Alabaster | `#b83714` (Oxidized Vermilion) | `#ffffff` on `#f6f4ee` |
| `paper` | Manuscript Folio | `#1b5e38` (Botanical Forest) | `#faf7ef` on `#eee8da` |
| `dark` | Graphite Studio | `#e58555` (Copper Amber) | `#181a1d` on `#111214` |
| `midnight` | Observatory Ink | `#73a6ff` (Ice Cobalt) | `#0e1525` on `#070b14` |
| `high-contrast` | Accessibility Edition | `#ffd60a` (High-Vis Gold) | `#0a0a0a` on `#000000` |

---

## 3. Protected `id` and `data-*` Attributes (DO NOT REMOVE OR RENAME)

### Protected `id` values
- Workspace shell & views: `main`, `view-title`, `view-sub`, `cards`, `settings-card`, `toast`, `kbd-hint`, `search-trigger`, `theme-toggle`, `install-btn`, `shortcuts-trigger`, `nav-files-count`, `nav-tools-count`
- Onboarding & dialogs: `onboarding-banner`, `onboarding-dismiss`, `shortcuts-backdrop`, `shortcuts-dialog`, `shortcuts-close`
- Files & dropzone: `dropzone`, `file-input`, `choose-files-btn`, `filter-chips`, `file-list`, `selected-count`, `clear-selection`, `remove-selected`
- Tools & recent: `tools-grid`, `tools-hint`, `tools-note`, `recent-list`, `clear-recent`
- Goals: `goal-words`, `goal-deadline`, `goal-bar`, `goal-progress`, `goal-current`, `goal-pct`, `goal-countdown`
- Settings: `theme-opts`, `offline-row`, `offline-sub`, `offline-badge`
- Result panel: `panel-backdrop`, `panel`, `panel-title`, `panel-close`, `panel-summary`, `panel-error`, `panel-options-wrap`, `panel-options-body`, `panel-preview`, `export-btn`, `report-problem-btn`
- Command palette: `palette-backdrop`, `palette`, `palette-input`, `palette-list`
- Landing & Changelog: `landing-tools-root`, `changelog-root`

### Protected `data-*` attributes
- `html[data-theme]` — Driven by `theme-toggle.ts` (`light`, `dark`, `paper`, `midnight`, `high-contrast`).
- `main[data-view]` — Controls active workspace view (`home`, `files`, `tools`, `recent`, `settings`).
- `[data-view]`, `[data-pref]`, `[data-filter]`, `[data-file-id]`, `[data-tool-id]`, `[data-field-key]`, `[data-error-for]`.

---

## 4. Non-Negotiable Constraints

1. **Zero external network assets:** CSP enforces `connect-src 'none'` and `font-src 'self'`.
2. **WCAG AA contrast:** >= 4.5:1 for text across all 5 themes, >= 44px × 44px touch targets, and modal focus trapping (`focus-trap.ts`).
3. **Reduced motion:** `@media (prefers-reduced-motion: reduce)` suppresses animations and transitions.
