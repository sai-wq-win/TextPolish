# TextPolish — Design Handoff Contract

This document tells you everything you can safely style and everything JavaScript depends on.
You can change the entire look and feel of TextPolish by editing **only**:
- `src/styles/tokens.css`
- `src/styles/fonts.css` (plus `.woff2` files in `public/fonts/`)
- `src/styles/themes/*.css` (`light.css`, `dark.css`, `paper.css`, `midnight.css`, `high-contrast.css`)

Avoid editing `src/styles/layout.css` unless you need a structural grid tweak, and **never** rename protected `id` or `data-*` attributes in HTML.

---

## 1. CSS Variables You May Change

Defined in `src/styles/tokens.css` and overridden per theme in `src/styles/themes/*.css`:

### Colors
- `--bg` — Page background color.
- `--surface` — Card, sidebar, panel, and dialog background.
- `--surface-subtle` — Recessed input, chip, and preview background.
- `--border` — Standard 1px hairline border.
- `--border-strong` — Hover or emphasized border.
- `--text` — Primary body and heading text color.
- `--muted` — Secondary text, captions, and hints.
- `--accent` — Primary brand accent (links, active states, primary buttons).
- `--accent-hover` — Primary button hover fill.
- `--accent-soft` — Soft tinted background for active nav items, selected rows, and badges.
- `--on-accent` — Text color placed on top of `--accent`.
- `--danger` — Error text and destructive action accent.
- `--danger-soft` — Soft red background for error alerts.
- `--success` — Success/offline-ready badge text.
- `--success-soft` — Soft green background for success badges.
- `--toast-bg` — Toast notification background.
- `--toast-text` — Toast notification text.

### Typography
- `--font-body` — Body font stack (defaults to system fonts).
- `--font-heading` — Heading font stack (defaults to system fonts).
- `--font-mono` — Monospace stack for previews and code snippets.
- `--text-xs` (`0.75rem`), `--text-sm` (`0.875rem`), `--text-base` (`1rem`), `--text-lg` (`1.125rem`), `--text-xl` (`1.5rem`), `--text-2xl` (`2rem`).
- `--leading-tight` (`1.2`), `--leading-normal` (`1.55`).

### Spacing Scale
- `--space-1` (`4px`), `--space-2` (`8px`), `--space-3` (`12px`), `--space-4` (`16px`), `--space-5` (`20px`), `--space-6` (`24px`), `--space-8` (`32px`), `--space-12` (`48px`).

### Radii, Shadows & Motion
- `--radius-sm` (`8px`), `--radius-md` (`12px`), `--radius-lg` (`16px`), `--radius-pill` (`999px`).
- `--shadow-sm` — Subtle elevation for cards.
- `--shadow-md` — Elevation for slide-in panel, command palette, and modals.
- `--duration-fast` (`120ms`), `--duration-normal` (`160ms`).
- `--ease-standard` (`ease`).

---

## 2. Component CSS Class Names

### Global & Marketing / Info Pages
- `.skip-link` — Keyboard "Skip to main content" link.
- `.site-header`, `.site-nav`, `.site-main`, `.site-footer` — Page shell landmarks.
- `.hero`, `.hero-actions` — Landing page hero section and primary/secondary button row.
- `.section`, `.section-title`, `.section-sub` — Content sections on landing and info pages.
- `.steps-grid`, `.step-card` — 3-step "How it works" cards.
- `.audience-group`, `.tool-link-grid`, `.tool-link-card` — Landing page tools grouped by audience.
- `.proof-box` — "Proof of privacy" verification instructions container.
- `.faq-list`, `.faq-item` — Native `<details>` / `<summary>` FAQ accordion.
- `.prose` — Readable text container for Privacy, Terms, About, Contact, and Changelog pages.
- `.changelog-list`, `.changelog-entry` — Version entries on `changelog.html`.

### Workspace (`/app/`)
- `.shell`, `.sidebar`, `.wrap`, `.topbar`, `.main`, `.tabbar` — Desktop sidebar + mobile bottom tab bar layout.
- `.wordmark`, `.logo`, `.nav-item`, `.side-footer` — Sidebar navigation and footer.
- `.search-trigger`, `.kbd`, `.badge`, `.badge-success`, `.icon-btn` — Top bar controls.
- `.cards`, `.card`, `.card-head`, `.card-tag`, `.card-note`, `.card-actions` — Workspace dashboard cards.
- `.onboarding-banner` — Dismissible 3-step first-run guide.
- `.dropzone`, `.drop-icon`, `.drop-hint` — Drag-and-drop file input area.
- `.filter-chips`, `.chip` — File type filter chips.
- `.file-list`, `.file-row`, `.file-check`, `.file-badge`, `.file-info`, `.file-name`, `.file-meta`, `.file-remove` — Uploaded file rows.
- `.tools-grid`, `.tool-btn`, `.tool-icon`, `.tool-name`, `.tool-desc` — Quick tool buttons.
- `.recent-list`, `.recent-item`, `.recent-text`, `.recent-time` — Recent work items.
- `.field`, `.field-error`, `.check-field`, `.input`, `.textarea`, `.progress`, `.goal-stats`, `.countdown` — Form inputs and Goals progress bar.
- `.setting-row`, `.setting-label`, `.setting-sub`, `.segmented` — Settings controls.
- `.btn`, `.btn-primary`, `.btn-secondary`, `.btn-danger` — Buttons.
- `.panel-backdrop`, `.panel`, `.panel-head`, `.panel-body`, `.panel-foot`, `.preview-box`, `.panel-error`, `.reorder-list`, `.reorder-item`, `.reorder-btn` — Slide-in Result Panel.
- `.palette-backdrop`, `.palette`, `.palette-input`, `.palette-list`, `.palette-item` — Command Palette (`Ctrl+K`).
- `.dialog-backdrop`, `.dialog` — Keyboard shortcuts help dialog (`?`).
- `.toast` — Floating status message.

---

## 3. Protected `id` and `data-*` Attributes (DO NOT REMOVE OR RENAME)

JavaScript queries these exact hooks. Changing them will break functionality and tests:

### Protected `id` values
- Workspace shell & views: `main`, `view-title`, `view-sub`, `cards`, `settings-card`, `toast`, `kbd-hint`, `search-trigger`, `theme-toggle`, `install-btn`, `shortcuts-trigger`
- Onboarding & dialogs: `onboarding-banner`, `onboarding-dismiss`, `shortcuts-backdrop`, `shortcuts-dialog`, `shortcuts-close`
- Files & dropzone: `dropzone`, `file-input`, `filter-chips`, `file-list`, `selected-count`, `clear-selection`, `remove-selected`
- Tools & recent: `tools-grid`, `tools-hint`, `tools-note`, `recent-list`, `clear-recent`
- Goals: `goal-words`, `goal-deadline`, `goal-bar`, `goal-progress`, `goal-current`, `goal-pct`, `goal-countdown`
- Settings: `theme-opts`, `offline-row`, `offline-sub`, `offline-badge`
- Result panel: `panel-backdrop`, `panel`, `panel-title`, `panel-close`, `panel-summary`, `panel-error`, `panel-options-wrap`, `panel-options-body`, `panel-preview`, `export-btn`, `report-problem-btn`
- Command palette: `palette-backdrop`, `palette`, `palette-input`, `palette-list`
- Landing & Changelog: `landing-tools-root`, `changelog-root`

### Protected `data-*` attributes
- `html[data-theme]` — Driven by `theme-toggle.ts` (`light`, `dark`, `paper`, `midnight`, `high-contrast`).
- `main[data-view]` — Controls active workspace view (`home`, `files`, `tools`, `recent`, `settings`).
- `[data-view]` — Navigation buttons in `.sidebar` and `.tabbar`.
- `[data-pref]` — Theme selector buttons (`system`, `light`, `dark`, `paper`, `midnight`, `high-contrast`).
- `[data-filter]` — File filter chips (`all`, `pdf`, `text`, `word`, `image`, `bib`).
- `[data-file-id]` — File list rows and checkboxes for focus-preserving updates.
- `[data-field-key]`, `[data-error-for]` — Dynamic tool option inputs and inline validation alerts.

---

## 4. Non-Negotiable Rules for Designers

1. **No external network assets:** Never add Google Fonts, CDN stylesheets, remote images, or icon kits. The CSP enforces `connect-src 'none'` and `font-src 'self'`.
2. **Self-hosted fonts only:** Place `.woff2` font files in `public/fonts/` and declare `@font-face` rules inside `src/styles/fonts.css`, then update `--font-body` and `--font-heading` in `src/styles/tokens.css`.
3. **No inline styles in HTML:** Put all visual styling in CSS files so CSP stays strict.
4. **Accessibility:** Maintain at least **WCAG AA** contrast (`4.5:1` for normal text, `3:1` for large text and UI borders) across all 5 themes, and keep interactive touch targets at least **44px × 44px**.
5. **Reduced motion:** Respect `@media (prefers-reduced-motion: reduce)` for any transitions or animations.
