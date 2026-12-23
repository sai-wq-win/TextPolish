# Origin Tool Guide

**Your work. Your control. No compromises.**

Origin organizes **68 client-side tools** across **6 studios**. Every tool is registered in `src/tools/registry.ts` and mapped 1-to-1 into the Origin dashboard (`src/ui/origin-dashboard.ts`). All processing runs locally in your browser.

---

## Finding & Opening Tools

- **Search / Command Palette:** Use the search bar on the Origin dashboard or press `Ctrl+K` (`⌘K` on macOS) to filter tools by name, studio, format, or keyword.
- **Studio filter pills:** Filter the catalogue by **Documents**, **Images**, **Writing**, **Data**, **Design**, or **Security**.
- **View toggle:** Switch between **Index** (grouped rows) and **Grid** layouts.
- **Pin Favourites:** Click the star button next to any tool (or inside its header) to pin it to the top ribbon.
- **Smart Drop:** Drop or choose a file in the hero drop card to surface compatible tools based on detected file format (with magic-byte mismatch warnings when a file's contents do not match its extension).
- **Direct deep links:** Open tools directly via `app/#tool=<tool-id>` (for example, `app/#tool=pdf-organizer`).

## Workspaces & Tool Surfaces

Tools open in one of two surfaces depending on the workflow:

1. **Dedicated Workbench (`surface: 'workbench'` — 5 tools):**
   - `pdf-organizer` — visual page grid, rotate, reorder, duplicate, delete, insert blank/PDF pages, undo/redo, export.
   - `clean-text`, `line-tools` — split input/output text workbench with live stats, undo/redo, copy, and export.
   - `csv-json`, `json-format` — split structured-data workbench with Table/Tree/Code views, live validation, undo/redo, copy, and export.
   - Each dedicated workbench shares a header with a clickable **Local** proof popover, **Related** tools switcher, **Pin Favourite**, and a post-export **Continue with…** chaining bar.
2. **Result Panel (63 tools):**
   - Opens with workspace-first onboarding when files are required, live option controls, an interactive preview workspace (**Output**, **Original**, **Compare** tabs where supported), Active File Manager, **Related** tools popover, **Pin Favourite**, and export (including **Export options** and **Add output to files** to chain outputs into another tool).

---

## The Six Studios (68 Tools)

### 1. Documents (12 tools)
`merge-pdfs` · `split-pdf` · `rotate-delete-pages` · `images-to-pdf` · `remove-pdf-metadata` · `extract-pages` · `reorder-pages` · `pdf-to-text` · `submission-pack` · `pdf-watermark` · `pdf-organizer` · `md-print`

### 2. Images (7 tools)
`photo-studio` · `img-resize` · `img-compress` · `img-convert` · `img-crop` · `img-palette` · `svg-raster`

### 3. Writing (24 tools)
`count-words` · `text-diff` · `clean-text` · `limit-checker` · `readability` · `citation-formatter` · `reference-sorter` · `ats-analyzer` · `resume-studio` · `cover-letter-studio` · `academic-formatter` · `reference-audit` · `research-audit` · `template-studio` · `latex-table-generator` · `latex-escaper` · `acronym-auditor` · `lorem-gen` · `credit-author-generator` · `author-affiliation-formatter` · `double-blind-anonymizer` · `case-convert` · `md-preview` · `line-tools`

### 4. Data (14 tools)
`bibtex-cleaner` · `bibliography-converter` · `application-tracker` · `json-format` · `csv-json` · `yaml-json` · `base64-tool` · `url-parser` · `regex-lab` · `jwt-decode` · `time-epoch` · `duplicate-citation-finder` · `title-case-brace-fixer` · `page-range-fixer`

### 5. Design (7 tools)
`color-studio` · `gradient-lab` · `qr-studio` · `shadow-lab` · `type-scale` · `unit-calc` · `code-minify`

### 6. Security (4 tools)
`redact-helper` · `pass-forge` · `hash-gen` · `uuid-gen`

---

## Themes, Languages & Offline Use

- **Themes:** Toggle **Light**, **Dark**, or **Blueprint** in the header.
- **Languages:** Switch between English (`en`), Japanese (`ja`), Korean (`ko`), Simplified Chinese (`zh-CN`), Arabic (`ar`, with full RTL layout), French (`fr`), and Spanish (`es`).
- **Offline mode:** After the Service Worker finishes installing on your first online visit, Origin continues to load and run tools offline.
- **Notes on tool behavior:**
  - `regex-lab` evaluates patterns inside an isolated Web Worker with a 2-second timeout and fails closed if Workers are unavailable.
  - `jwt-decode` decodes Base64URL token segments locally — **decoding is not signature verification**.
  - `svg-raster` parses SVG as XML via `DOMParser` and rebuilds markup against an explicit allowlist before rasterizing.
