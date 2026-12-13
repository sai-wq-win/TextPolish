# Origin / TextPolish — Complete Toolbox Master Audit & Development Roadmap

**Audited branch:** `origin/main` at `aa6578e` (`Add LaTeX and manuscript research utilities (#27)`)  
**Baseline test status on `origin/main`:** Vitest `32` files / `453` tests passing.  
**Scope:** Audit and roadmap only. No production tool implementations, registry entries, CSP, or workflows were modified.

---

## 1. Executive Summary & Exact Counts

| Metric | Count | Evidence |
| --- | ---: | --- |
| Registered tools in `src/tools/registry.ts` | **30** | `toolDefinitions` (also 30 in `TOOL_METADATA`, `TOOL_FORMATS_BY_ID`, `src/preview/adapters.ts`, `public/sitemap.xml`) |
| Fully implemented, integrated, and tested tools | **25** | Registered, in `ORIGIN_CATALOGUE` (`REAL`), preview adapter, unit/audit/E2E tests |
| Implemented & tested, requiring enhancement | **1** | `readability` (English-only; decimal/abbreviation sentence-splitting limitation in `CORE-RELIABILITY-GAP-TRACKER.md`) |
| Implemented & unit-tested, missing Origin dashboard integration | **4** | `bibliography-converter`, `latex-table-generator`, `latex-escaper`, `acronym-auditor` (absent from `ORIGIN_CATALOGUE` in `src/ui/origin-dashboard.ts`) |
| WIP / unavailable placeholder tools in `ORIGIN_CATALOGUE` | **31** | `2` Documents + `7` Images + `4` Writing + `8` Data + `7` Design + `3` Security (disabled buttons, zero implementation) |
| Genuinely new tools remaining (from 31 WIP backlog) | **31** | Zero overlap with existing 30 tools; note `md-preview` + `md-print` share Markdown parsing |

---

## 2. Current 30 Registered Tools Audit

| # | Tool ID | Category | Origin `REAL` | Status | Notes / Improvement Needed |
| --- | --- | --- | --- | --- | --- |
| 1 | `count-words` | Writing | Yes | Fully implemented & tested | — |
| 2 | `clean-text` | Writing | Yes | Fully implemented & tested | — |
| 3 | `readability` | Writing | Yes | Implemented (enhancement needed) | English-only; treats `3.14` / `Dr.` as sentence ends |
| 4 | `text-diff` | Writing | Yes | Fully implemented & tested | — |
| 5 | `redact-helper` | Utilities / Security | Yes | Fully implemented & tested | Pattern-based text masking (not secure PDF redaction) |
| 6 | `merge-pdfs` | Documents & PDFs | Yes | Fully implemented & tested | — |
| 7 | `extract-pages` | Documents & PDFs | Yes | Fully implemented & tested | — |
| 8 | `split-pdf` | Documents & PDFs | Yes | Fully implemented & tested | — |
| 9 | `rotate-delete-pages` | Documents & PDFs | Yes | Fully implemented & tested | Intentionally preserves metadata; warns user |
| 10 | `reorder-pages` | Documents & PDFs | Yes | Fully implemented & tested | Intentionally preserves metadata; warns user |
| 11 | `images-to-pdf` | Utilities / Documents | Yes | Fully implemented & tested | — |
| 12 | `pdf-to-text` | Documents & PDFs | Yes | Fully implemented & tested | Embedded text only (no OCR) |
| 13 | `remove-pdf-metadata` | Academic Submission | Yes | Fully implemented & tested | Structural metadata removal |
| 14 | `limit-checker` | Academic Submission | Yes | Fully implemented & tested | — |
| 15 | `submission-pack` | Academic Submission | Yes | Fully implemented & tested | — |
| 16 | `bibtex-cleaner` | Research & Citations | Yes | Fully implemented & tested | Enhanced in Batch 1 (`f03ff16`) |
| 17 | `bibliography-converter` | Research & Citations | **No** | Implemented (needs Origin integration) | Missing from `ORIGIN_CATALOGUE` |
| 18 | `citation-formatter` | Research & Citations | Yes | Fully implemented & tested | Bundled `en-US` CSL locale |
| 19 | `reference-sorter` | Research & Citations | Yes | Fully implemented & tested | — |
| 20 | `ats-analyzer` | Career & Applications | Yes | Fully implemented & tested | — |
| 21 | `resume-studio` | Career & Applications | Yes | Fully implemented & tested | — |
| 22 | `cover-letter-studio` | Career & Applications | Yes | Fully implemented & tested | — |
| 23 | `application-tracker` | Career & Applications | Yes | Fully implemented & tested | — |
| 24 | `academic-formatter` | Academic Formatting | Yes | Fully implemented & tested | — |
| 25 | `reference-audit` | Academic Formatting | Yes | Fully implemented & tested | Candidate enhancement: LaTeX `\cite{}` key support |
| 26 | `research-audit` | Academic Formatting | Yes | Fully implemented & tested | — |
| 27 | `template-studio` | Templates | Yes | Fully implemented & tested | — |
| 28 | `latex-table-generator` | LaTeX & Manuscript | **No** | Implemented (needs Origin integration) | Missing from `ORIGIN_CATALOGUE` |
| 29 | `latex-escaper` | LaTeX & Manuscript | **No** | Implemented (needs Origin integration) | Missing from `ORIGIN_CATALOGUE` |
| 30 | `acronym-auditor` | LaTeX & Manuscript | **No** | Implemented (needs Origin integration) | Missing from `ORIGIN_CATALOGUE` |

---

## 3. Original 31-Tool Backlog Reconciliation (`ORIGIN_CATALOGUE` WIP Entries)

All 31 WIP entries already have stable slugs, localized names/descriptions (`origin.tool.<slug>.*` in all 7 locales), and `io`/tag metadata in `src/ui/origin-dashboard.ts`. **Preserve these exact IDs when promoting each tool to `REAL(...)`:**

### Documents (2)
1. **`pdf-watermark`** (*Watermark PDF*, `pdf>pdf`): Stamp configurable translucent diagonal/header text across PDF pages using `pdf-lib`.
2. **`md-print`** (*Markdown to Print*, `md>print`): Render Markdown to clean printable HTML/PDF layout (reuses shared Markdown parser with `md-preview` + `document-pdf.ts`).

### Images (7)
3. **`photo-studio`** (*Adjust Photo*, `image>png`): Canvas-based brightness, contrast, saturation, and orientation adjustments.
4. **`img-resize`** (*Resize Image*, `image>png`): Pixel dimension scaling with aspect-ratio lock via browser Canvas.
5. **`img-compress`** (*Compress Image*, `image>webp`): Lossy/lossless WebP/JPEG quality compression with byte-savings preview.
6. **`img-convert`** (*Convert Image*, `image>png jpg webp`): Client-side Canvas format conversion between PNG, JPEG, and WebP.
7. **`img-crop`** (*Crop to Ratio*, `image>png`): Center/custom aspect-ratio cropping (`1:1`, `16:9`, `4:3`, `9:16`).
8. **`img-palette`** (*Image Palette*, `image>hex`): Quantize dominant hex color swatches from an uploaded image via Canvas `getImageData`.
9. **`svg-raster`** (*SVG to PNG*, `svg>png`): Sanitized SVG rendering to 1x–4x PNG (`img` + Canvas, strictly blocking `<script>` / external `href` under CSP).

### Writing (4)
10. **`case-convert`** (*Change Case*, `text>text`): Title, UPPER, lower, Sentence, camelCase, snake_case, kebab-case transforms.
11. **`md-preview`** (*Markdown Editor*, `md>html`): Safe, sanitized live Markdown-to-HTML preview & export (shares parser with `md-print`).
12. **`line-tools`** (*Line Sorter*, `text>text`): Sort A–Z/Z–A, natural/numeric sort, deduplicate, trim, reverse, and filter blank lines.
13. **`lorem-gen`** (*Placeholder Text*, `none>text`): Deterministic offline paragraph/sentence/word generator (`allowEmptyFiles: true`).

### Data (8)
14. **`json-format`** (*JSON Formatter*, `json>json`): Parse, validate with line/column error reporting, prettify (2/4 spaces/tabs), or minify JSON.
15. **`csv-json`** (*CSV ↔ JSON*, `csv<>json`): Bidirectional RFC 4180 CSV/TSV ↔ JSON array conversion (reuses CSV state-machine parser from `latex-table-generator.ts`).
16. **`yaml-json`** (*Config ↔ JSON*, `env yaml<>json`): Lightweight offline `.env` & subset YAML ↔ JSON converter (no heavy YAML dependency unless justified).
17. **`base64-tool`** (*Base64 Encoder*, `any<>base64`): UTF-8 text and binary file ↔ Base64 / Data URI encoder-decoder.
18. **`url-parser`** (*URL Inspector*, `url>json`): Parse `URL` / `URLSearchParams` offline (protocol, host, path, decoded query table).
19. **`regex-lab`** (*Regex Tester*, `text>matches`): Safe regex matching with flags, capture-group table, and timeout/length guard against ReDoS.
20. **`jwt-decode`** (*JWT Inspector*, `jwt>json`): Base64URL decode JWT header/payload offline (clearly states signature is *not* cryptographically verified offline).
21. **`time-epoch`** (*Timestamp Converter*, `unix<>iso`): Unix seconds/ms ↔ ISO 8601 / UTC / local time conversion.

### Design (7)
22. **`color-studio`** (*Contrast Checker*, `colors>ratio`): WCAG 2.2 AA/AAA foreground/background contrast calculator (`#hex`, `rgb()`, `hsl()`).
23. **`gradient-lab`** (*Gradient Builder*, `none>css`): Linear/radial CSS gradient builder with copyable CSS output.
24. **`qr-studio`** (*QR Code*, `text>svg`): Offline pure-TS QR matrix generator exporting clean `<svg>` (zero network requests).
25. **`shadow-lab`** (*Shadow Builder*, `none>css`): Multi-layer CSS `box-shadow` composer with live preview.
26. **`type-scale`** (*Type Scale*, `none>css`): Modular typographic scale generator (`px`/`rem` CSS variables).
27. **`unit-calc`** (*Unit Converter*, `px>rem`): Instant CSS/print unit converter (`px`, `rem`, `em`, `pt`, `mm`, `in`).
28. **`code-minify`** (*CSS / HTML Minifier*, `css html>css html`): Whitespace/comment minifier with byte-reduction summary.

### Security (3)
29. **`pass-forge`** (*Password Generator*, `none>password`): Cryptographically random password/passphrase generator via `crypto.getRandomValues` (`allowEmptyFiles: true`).
30. **`hash-gen`** (*Checksums*, `any>sha`): Streaming/chunked SHA-256, SHA-384, SHA-512 via Web Crypto `crypto.subtle.digest` + published checksum comparison.
31. **`uuid-gen`** (*UUID Generator*, `none>uuid`): Batch UUID v4 generator via `crypto.randomUUID` (`allowEmptyFiles: true`).

---

## 4. Original 13 Research & LaTeX Utilities Reconciliation

| Group | Original Count | Completed / Covered | Remaining / Enhancement Recommendation |
| --- | ---: | --- | --- |
| **BibTeX & Citation** | 6 | `bibtex-cleaner` (Batch 1), `bibliography-converter` (Batch 1), `citation-formatter`, `reference-sorter`, `reference-audit` (**5**) | Enhance `bibtex-cleaner` + `reference-audit` for offline completeness/DOI-syntax validation & LaTeX `\cite{}` scanning (**no** network DOI lookup due to `connect-src 'none'`). |
| **LaTeX** | 2 | `latex-table-generator` (Batch 2), `latex-escaper` (Batch 2) (**2**) | **0 new tools needed**; optional future enhancement: LaTeX brace/environment balance check. |
| **Manuscript Analysis** | 2 | `acronym-auditor` (Batch 2), `research-audit` (**2**) | **0 new tools needed**; enhance `readability` sentence-boundary & LaTeX-command stripping. |
| **Academic Submission** | 3 | `limit-checker`, `remove-pdf-metadata`, `submission-pack` (**3**) | **0 new tools needed**; `md-print` (WIP #2) adds printable manuscript export. |

---

## 5. Housekeeping & Integration Prerequisites (Batch 0)

Before implementing new WIP tools, complete these small, high-impact fixes:
1. **Wire 4 existing tools into `ORIGIN_CATALOGUE`** (`src/ui/origin-dashboard.ts`): Add `REAL('bibliography-converter', 'data', ...)`, `REAL('latex-table-generator', 'writing', ...)`, `REAL('latex-escaper', 'writing', ...)`, `REAL('acronym-auditor', 'writing', ...)` so all 30 registered tools are discoverable on the Origin dashboard.
2. **Update `README.md`:** Update tool count from `26` to `30`, add `bibliography-converter`, `latex-table-generator`, `latex-escaper`, `acronym-auditor`, and document the `LaTeX & Manuscript` category.
3. **Fix `readability` sentence-boundary heuristic:** Ignore decimal numbers (`3.14`) and common abbreviations (`Dr.`, `e.g.`, `i.e.`, `et al.`).

---

## 6. Recommended Implementation Batches (3–5 Tools Each)

| Batch | Focus | Tools (Exact IDs) | Complexity | Key Dependencies & Risks | Required Tests |
| --- | --- | --- | --- | --- | --- |
| **Batch 0** | Housekeeping & Integration | Wire 4 tools into `ORIGIN_CATALOGUE`, `README.md` (26→30), `readability` sentence fix | Small | Zero new dependencies; verify `discovery.test.ts` & `i18n.test.ts` | Vitest (`discovery`, `i18n`, `readability`), Playwright Origin search |
| **Batch 1** | Security & Deterministic Generators | `pass-forge`, `hash-gen`, `uuid-gen`, `lorem-gen` | Small | Uses native `crypto.getRandomValues` / `crypto.subtle` / `crypto.randomUUID`; guard large-file hashing memory | Unit tests for entropy/lengths/SHA-256 vectors/empty inputs; CSP & offline E2E |
| **Batch 2** | Writing & Text Utilities | `case-convert`, `line-tools`, `md-preview`, `md-print` | Medium | Shared sanitized Markdown renderer (strict XSS sanitization under CSP); `md-print` uses `document-pdf.ts` | Unit tests for XSS stripping, Unicode case/sort, print PDF export; Playwright preview |
| **Batch 3** | Core Data Utilities (Part 1) | `json-format`, `csv-json`, `base64-tool`, `time-epoch` | Medium | Reuse CSV parser from `latex-table-generator.ts`; guard large JSON/Base64 memory (>50 MB warning) | Unit tests for RFC 4180 CSV, UTF-8 Base64, invalid JSON line/col errors, epoch edge cases |
| **Batch 4** | Core Data Utilities (Part 2) | `yaml-json`, `url-parser`, `regex-lab`, `jwt-decode` | Medium | ReDoS guard (input/pattern bounds) in `regex-lab`; explicit "signature not verified" notice in `jwt-decode` | Unit tests for malformed YAML/URL/JWT, regex capture groups & timeout/bound guards |
| **Batch 5** | PDF Watermark & Image Core | `pdf-watermark`, `img-convert`, `img-resize`, `img-compress` | Large | Uses `pdf-lib` (`pdf-watermark`) & Canvas (`img-*`); guard EXIF orientation (`image-utils.ts`) & >50 MP memory | Unit tests for PDF watermark output, WebP/JPEG/PNG canvas conversion, EXIF preservation; E2E |
| **Batch 6** | Remaining Image Tools | `photo-studio`, `img-crop`, `img-palette`, `svg-raster` | Large | `svg-raster` must strip `<script>`/external URLs before Blob `<img>` load to respect CSP | Unit tests for SVG sanitization, palette extraction, crop ratios; E2E zero-network check |
| **Batch 7** | Design & CSS Utilities | `color-studio`, `gradient-lab`, `qr-studio`, `shadow-lab`, `type-scale`, `unit-calc`, `code-minify` | Medium | Pure TypeScript QR encoder (zero external QR API/CDN); WCAG luminance math in `color-studio` | Unit tests for WCAG contrast math, QR SVG structure, CSS minification & unit conversion |

---

## 7. Universal Acceptance Criteria (Per Tool)

Every promoted tool must satisfy all of the following before merging to `main`:
1. Registered once in `src/tools/registry.ts`, `TOOL_METADATA` (`metadata.ts`), `TOOL_CATEGORIES` / `TOOL_FORMATS_BY_ID` (`categories.ts`), `src/preview/adapters.ts`, and `ORIGIN_CATALOGUE` (`REAL(...)`).
2. Full translations in all 7 locales (`en`, `ja`, `ko`, `zh-CN`, `ar` RTL, `fr`, `es`) verified by `src/i18n/i18n.test.ts`.
3. Generated static page under `/tools/<slug>/` and inclusion in `public/sitemap.xml` via `npm run build:pages`.
4. Strict `connect-src 'none'` compliance, `AbortSignal` cancellation support, friendly error handling for empty/malformed/oversized inputs, and unit + Playwright regression tests.
