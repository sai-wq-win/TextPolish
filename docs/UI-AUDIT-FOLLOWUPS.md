# UI Audit Follow-Ups (Section 8 — Audit Only)

The items below were observed during the adjacent UI audit around Defects A–D and are intentionally recorded here rather than fixed in `fix/origin-ui-defects`.

## 1. Footer "Image tools" tag search yields empty active results
- **Severity:** Medium
- **Affected page / component:** Origin footer quick-filter tags (`[data-origin-footer-tag="image"]`)
- **Relevant files:** `src/ui/origin-dashboard.ts`
- **Reproduction steps:**
  1. Open `app/` in Origin mode.
  2. Scroll to the footer and click **Image tools**.
- **Expected behavior:** Either only show footer quick-filter tags that match at least one active working tool, or surface matching WIP entries / a clear coming-later explanation when filtering by `image`.
- **Actual behavior:** The search input is populated with `image`, `renderGroups()` filters `e.kind === 'tool'`, and the user sees `"No tool matches 'image'"`.

## 2. `closeTool()` restores a hardcoded English `document.title`
- **Severity:** Low
- **Affected page / component:** Origin studio sheet / document title
- **Relevant files:** `src/ui/origin-dashboard.ts`
- **Reproduction steps:**
  1. Switch Origin to a non-English locale (e.g. `fr` or `ar`).
  2. Open and close the internal Origin studio sheet.
- **Expected behavior:** `document.title` restores the localized page title.
- **Actual behavior:** `closeTool()` sets `document.title = 'Origin: private file tools'` in English.

## 3. Returning focus to the launching Origin tool row when `#panel` closes
- **Severity:** Low
- **Affected page / component:** `#panel` close / Escape workflow from Origin tool list
- **Relevant files:** `src/main.ts`, `src/ui/panel.ts`, `src/ui/origin-dashboard.ts`
- **Reproduction steps:**
  1. Stage a compatible file in Origin and launch a tool from `[data-origin-studio-list]` via keyboard (`Enter`).
  2. Press `Escape` or click `#panel-close`.
- **Expected behavior:** Keyboard focus returns to the launching button in `[data-origin-studio-list]` or `[data-origin-drop-in]`.
- **Actual behavior:** `#panel` closes without explicitly restoring focus to the Origin trigger element.
