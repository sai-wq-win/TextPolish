# Origin

**Your work. Your control. No compromises.**

*One origin. Infinite possibilities.*

Origin is a free, open-source, local-first, privacy-focused document and productivity workspace. It brings **46 implemented document tools**, **6 audience workspaces**, and an offline-capable **Document Template Studio** together in a single browser-native application — with zero accounts, zero telemetry, and zero file uploads.

[Open Origin](https://sai-wq-win.github.io/TextPolish/) · [Open workspace](https://sai-wq-win.github.io/TextPolish/app/) · [View source](https://github.com/sai-wq-win/TextPolish) · [Report an issue](https://github.com/sai-wq-win/TextPolish/issues)

> **Deployment note:** Origin is currently hosted from the `sai-wq-win/TextPolish` repository at `/TextPolish/` to preserve existing bookmarks and installed PWAs. See [docs/GITHUB-PAGES-MIGRATION-PLAN.md](./docs/GITHUB-PAGES-MIGRATION-PLAN.md) for the planned repository and URL transition.

## Workspaces

Origin organizes 46 implemented tools across six dedicated workspaces:

- **For Writers:** Word counting, text cleaning, readability analysis, inline diffing, redaction helpers, and document templates.
- **For Researchers:** BibTeX cleaning, CSL citation formatting, reference sorting, citation auditing, research structure checks, and PDF metadata stripping.
- **For Students:** Assignment word/page limit verification, PDF page extraction, reordering, rotation, image-to-PDF conversion, and submission packaging.
- **For Professionals:** Resume & CV Studio, Cover Letter Studio, ATS Resume Analyzer, and Application Tracker.
- **For Analysts:** Text extraction from PDFs, structured diffing, text normalization, and document inspection.
- **For Business:** Document Template Studio, PDF merging/splitting, redaction helpers, and clean export workflows (`TXT`, `MD`, `DOCX`, `PDF`, `ZIP`).

## Tools (46 built-in utilities)

### Text and writing

| Tool | Accepts | What it does |
| --- | --- | --- |
| Count words | `TXT`, `MD`, `DOCX` | Reports word, character, and sentence counts (space-delimited words and CJK characters), reading time (~225 wpm), Markdown sections, and optional word-limit checks. |
| Clean text | `TXT`, `MD`, `DOCX` | Removes BOM and zero-width characters, trims trailing whitespace, collapses repeated spaces and blank lines, converts curly quotes to straight quotes, and exports `.txt` or `.md`. |
| Readability | `TXT`, `MD`, `DOCX` | Calculates English Flesch Reading Ease, Flesch-Kincaid Grade Level, average sentence length, and passive-voice pattern estimates. |
| Text diff | `TXT`, `MD`, `DOCX` | Compares two manuscript or note drafts inline and exports a `.md` comparison report. |
| Redact helper | `TXT`, `MD`, `DOCX` | Masks structured email, phone, and ID patterns locally and exports a `.txt` copy. |
| Placeholder Text | Local | Generates bounded placeholder paragraphs, sentences, or words offline. |
| Case Converter | `TXT`, `MD`, `DOCX` | Converts plain text (including plain text extracted from `.docx`) between `UPPERCASE`, `lowercase`, `Title Case`, `Sentence case`, `camelCase`, `PascalCase`, `snake_case`, `kebab-case`, and `CONSTANT_CASE` and exports `.txt` (DOCX formatting not preserved). |
| Line Tools | `TXT`, `MD`, `CSV`, `TSV`, `DOCX` | Trims lines, removes blank or duplicate lines, sorts, reverses, numbers, filters, and adds prefixes or suffixes locally, exporting `.txt` (DOCX formatting not preserved). |
| Markdown Preview | `MD`, `TXT` | Renders Markdown offline with headings, lists, blockquotes, code blocks, links, and tables while escaping raw HTML and blocking unsafe URLs. |
| Markdown Print | `MD`, `TXT` | Converts Markdown into a self-contained, print-ready HTML document with embedded `@page` print CSS and zero external resources. |
| Document Template Studio | Templates / JSON | Create, customize, preview, and export reusable structured documents (reports, letters, briefs, memos) to `.md` or `.docx`. |

### PDF tools

| Tool | Accepts | What it does |
| --- | --- | --- |
| Merge PDFs | `PDF` | Combines two or more PDF files in your chosen order. |
| Split PDF | `PDF` | Splits individual pages (up to 500 pages per file) into a downloadable `.zip` archive. |
| Extract pages | `PDF` | Creates a new PDF from specific pages and ranges (such as `1-3, 5, 8-10`). |
| Rotate & delete pages | `PDF` | Rotates selected pages clockwise (`0°`, `90°`, `180°`, `270°`) and deletes specified ranges. |
| Reorder pages | `PDF` | Rearranges pages into a custom sequence, with an option to keep only a subset. |
| Images to PDF | `JPG`, `PNG` | Converts validated JPEG and PNG images into an `A4`, `US Letter`, or fit-to-image PDF. |
| PDF to text | `PDF` | Extracts selectable, embedded page text to `.txt` or `.md` using a local `pdfjs-dist` worker. |
| Remove PDF metadata | `PDF` | Inspects and strips document metadata, embedded attachments, and reviewer author/date fields while preserving readable page content and links. |

### Citations, research, and submissions

| Tool | Accepts | What it does |
| --- | --- | --- |
| BibTeX cleaner | `BIB` | Parses `.bib` libraries (including `@string` macros, `#` concatenation, and Unicode normalization), removes duplicate entries by DOI or title, disambiguates duplicate keys, sorts keys, and flags missing fields. |
| Bibliography format converter | `BIB`, `RIS`, `JSON` | Converts reference entries locally between BibTeX, RIS, and CSL-JSON formats. |
| Citation formatter | `BIB`, `TXT`, `MD`, pasted text | Formats bibliographies in APA 7, MLA 9, Harvard, IEEE, and Chicago (Author-Date) via `citeproc`, exporting `.txt`, `.md`, or `.docx`. |
| Reference list sorter | `TXT`, `MD`, `DOCX`, `BIB` | Sorts reference lists alphabetically, optionally removes exact duplicates, and flags near-duplicates across Latin, CJK, and Hangul text; exports `.txt` or `.md`. |
| Reference & citation auditor | `TXT`, `MD`, `DOCX`, `BIB` | Cross-checks in-text citations against bibliography entries to surface missing or uncited references. |
| Research structure checker | `TXT`, `MD`, `DOCX` | Checks academic manuscripts for structural sections, headings, and abstract/conclusion completeness. |
| Academic formatting studio | `TXT`, `MD`, `DOCX` | Applies clean academic formatting presets and exports `.md` or `.docx`. |
| Word & page limit checker | `TXT`, `MD`, `DOCX`, `PDF` | Checks a draft against target word limits or a PDF against target page limits before submission. |
| Submission pack | `PDF`, `TXT`, `MD`, `DOCX` | Cleans manuscript text, optionally merges and strips metadata from supporting PDFs, adds a `manifest.txt` summary, and bundles everything into `submission-pack.zip`. |

### Career and productivity

| Tool | Accepts | What it does |
| --- | --- | --- |
| Resume & CV Studio | Structured input | Builds clean, ATS-friendly resumes and CVs locally with `.md` and `.docx` export. |
| Cover Letter Studio | Structured input | Drafts tailored cover letters locally with `.txt`, `.md`, and `.docx` export. |
| ATS Resume Analyzer | `TXT`, `MD`, `DOCX`, `PDF` | Compares a resume against a target job description to highlight keyword alignment and formatting readiness. |
| Application Tracker | Local records | Tracks job and academic applications locally in your browser without cloud sync. |

### LaTeX and manuscript

| Tool | Accepts | What it does |
| --- | --- | --- |
| LaTeX Table Generator | `CSV`, `TSV`, `MD`, `TXT` | Converts CSV, TSV, or Markdown tables into LaTeX `tabular`/`table` environments with custom alignment and `booktabs` options. |
| LaTeX Escaper | `TXT`, `MD`, `TEX` | Escapes reserved LaTeX characters and `\char"XXXX` Unicode sequences in a single pass, or reverses common unambiguous escapes. |
| Acronym Auditor | `TXT`, `MD`, `DOCX` | Audits manuscripts for undefined, unused, redefined, out-of-order, or inconsistently capitalized/pluralized acronyms. |

### Security and identifiers

| Tool | Accepts | What it does |
| --- | --- | --- |
| Password Generator | Local | Generates random passwords locally via `crypto.getRandomValues()` with rejection sampling and zero persistence. |
| Hash Generator | Text, any file (<= 50 MB) | Computes `SHA-1` (legacy), `SHA-256`, `SHA-384`, and `SHA-512` digests locally via `crypto.subtle.digest()`. |
| UUID Generator | Local | Generates batches of random UUID v4 values locally via `crypto.randomUUID()` / `crypto.getRandomValues()`. |

### Data and developer utilities

| Tool | Accepts | What it does |
| --- | --- | --- |
| JSON Formatter & Validator | `JSON`, `TXT` | Pretty-prints (2/4 spaces or tabs), minifies, and validates JSON locally with line/column error reporting without altering values. |
| CSV <-> JSON Converter | `CSV`, `TSV`, `JSON`, `TXT` | Converts RFC-4180 CSV/TSV (quoted cells, embedded newlines, custom delimiters, headerless/duplicate headers) to JSON and JSON arrays of objects to CSV. |
| Base64 Encoder / Decoder | `TXT`, `B64`, `MD`, `JSON`, `CSV` | Encodes UTF-8 text to Base64 and decodes Base64 back to text safely using `TextEncoder`/`TextDecoder` (encoding only, not encryption). |
| Unix Timestamp Converter | Local, `TXT` | Converts explicit Unix seconds/milliseconds and ISO 8601 dates across UTC and browser-local timezones. |
| YAML <-> JSON Converter | `YAML`, `YML`, `JSON`, `TXT` | Converts a safe YAML 1.2 Core-Schema subset (mappings, sequences, flow collections, multiline scalars) to JSON and JSON to YAML, rejecting anchors, aliases, merge keys, and custom tags. |
| URL Parser | `URL`, `TXT` | Parses URLs into protocol, host, path, duplicate-preserving query parameters, and hash (requiring explicit Base URL for relative URLs and redacting credentials from all outputs), plus component vs full-URL encoding/decoding. |
| Regex Tester | `TXT`, `MD` | Tests JavaScript `RegExp` patterns, flags, indices, and capture groups inside an isolated, terminable Web Worker (2 s deadline) with zero-length match protection, 100k-char cap, and backtracking warnings. |
| JWT Decoder | `JWT`, `TXT` | Decodes JWT headers, payloads, and timestamp claims in transient memory without network requests or signature verification (decoding is not verification). |

## Privacy and architecture

Origin is built as a static, browser-only web application with no backend servers or user accounts:

- **Strict Content Security Policy:** Both the HTML documents and [public/_headers](./public/_headers) enforce `connect-src 'none'`, blocking outbound runtime network requests from application code.
- **Local document processing:** Parsing, transformation, and archive generation happen strictly in memory on your device using bundled libraries (`pdf-lib`, `pdfjs-dist`, `mammoth`, `citeproc`, `fflate`).
- **Offline support:** A service worker ([public/sw.js](./public/sw.js)) caches application assets locally for offline use after the first load.
- **Local storage only:** Preferences, favorites, recent tools, goals, custom templates, and applications are stored locally in `localStorage` (`textpolish-*` keys preserved for backward compatibility), and recent run entries (tool name, file names, and timestamp — never file contents) are stored in `IndexedDB` (`textpolish-db`).

See [privacy.html](./privacy.html) and [terms.html](./terms.html) for the published project policies.

## Important limitations

- **No OCR:** `PDF to text` extracts embedded, selectable text only. Image-only scans return empty page results.
- **English-only readability:** `Readability` applies English Flesch formulas and English passive-voice patterns and is not calibrated for other languages.
- **Pattern-based text masking:** `Redact helper` only masks structured patterns (emails, phone numbers, and recognized IDs) in plain text and `.docx` extracts. It does not detect free-form names or postal addresses, and it does not redact PDFs.
- **Structural PDF metadata removal:** `Remove PDF metadata` strips Info dictionary fields, XMP `/Metadata` streams, `PieceInfo`, embedded file attachments (`/Names/EmbeddedFiles`, `/AF`, `/FileAttachment`), and markup annotation `/T`, `/CreationDate`, `/M`, and `/RC` fields while keeping `/Link` annotations, form field names (`/Widget /T`), and visible page graphics untouched. Visible author names, headers, footers, or images inside pages must be removed at the source.
- **Verify formatted citations:** `Citation formatter` uses the bundled `en-US` CSL locale and five built-in styles; always review formatted references against your journal or department style guide.
- **Browser memory bounds:** Files larger than 50 MB trigger a memory warning, files larger than 200 MB are declined, and `Split PDF` caps single files at 500 pages.

## Languages and accessibility

- **Seven interface languages:** English, Japanese, Korean, Simplified Chinese, Arabic (with full right-to-left layout), French, and Spanish, selectable in the workspace and remembered locally.
- **Five surface themes plus System mode:** `Light`, `Dark`, `Paper`, `Midnight`, and `High contrast`, alongside automatic OS-following `System` mode.
- **Keyboard shortcuts:** Press `Ctrl/Cmd + K` to jump to any tool, `?` to view available shortcuts, and `Esc` to dismiss active drawers or dialogs.

## Quick start

### Use online

Open [https://sai-wq-win.github.io/TextPolish/](https://sai-wq-win.github.io/TextPolish/), choose a workspace or tool, and drop your files in. Nothing is uploaded, and once cached the workspace continues working offline.

### Run locally

Requires **Node.js 20.19+** (Node 22 recommended).

```bash
# Install dependencies
npm install

# Start the local development server
npm run dev

# Run unit tests (Vitest)
npm run test

# Generate static tool pages, type-check, and build the production bundle
npm run build

# Preview the production build locally (http://localhost:4173)
npm run preview
```

Optional Playwright browser smoke tests:

```bash
npx playwright install chromium
npm run test:e2e
```

## Contributing

Contributions that improve reliability, accessibility, translations, or test coverage while keeping Origin strictly browser-local (`connect-src 'none'`, zero external runtime requests, no accounts) are welcome.

- **Report a bug:** [Open an issue](https://github.com/sai-wq-win/TextPolish/issues) with your browser version, the tool used, file format/approximate size, and steps to reproduce.
- **Propose a change:** Open an issue to discuss larger tool changes or new translation coverage before writing code.
- **Submit a pull request:** Fork the repository, create a focused branch, ensure unit tests and the production build pass (`npm run test` and `npm run build`), and open a pull request against `main`.

## Project information

- **Live workspace:** [https://sai-wq-win.github.io/TextPolish/](https://sai-wq-win.github.io/TextPolish/)
- **Source & issues:** [github.com/sai-wq-win/TextPolish](https://github.com/sai-wq-win/TextPolish)
- **Release history:** [changelog.html](./changelog.html)
- **License:** MIT License ([LICENSE](./LICENSE), Copyright © 2026 sai-wq-win)
