# TextPolish

**A quiet, browser-based workspace for academic writing, citations, and PDF preparation.**

TextPolish brings 18 focused document utilities together in a single offline-capable web application. Everything runs locally in your browser without accounts, telemetry, or file uploads.

[Open TextPolish](https://sai-wq-win.github.io/TextPolish/) · [Explore tools](https://sai-wq-win.github.io/TextPolish/#tools) · [View source](https://github.com/sai-wq-win/TextPolish) · [Report an issue](https://github.com/sai-wq-win/TextPolish/issues)

## Interface preview

Real workspace screenshots (covering the `Paper`, `Light`, `Dark`, `Midnight`, and `High contrast` themes alongside representative tool panels) are not yet committed to this repository and will be added in a follow-up update.

## Tools

All 18 tools are organized around common stages of academic work, alongside four guided workflows for preparing a paper, cleaning references, packaging a PDF submission, and checking submission limits.

### Text and writing

| Tool | Accepts | What it does |
| --- | --- | --- |
| Count words | `TXT`, `MD`, `DOCX` | Reports word, character, and sentence counts (handling space-delimited words and CJK characters), reading time (~225 wpm), Markdown sections, and optional word-limit checks. |
| Clean text | `TXT`, `MD`, `DOCX` | Removes BOM and zero-width characters, trims trailing whitespace, collapses repeated spaces and blank lines, converts curly quotes to straight quotes, and exports `.txt` or `.md`. |
| Readability | `TXT`, `MD`, `DOCX` | Calculates English Flesch Reading Ease, Flesch-Kincaid Grade Level, average sentence length, and a passive-voice pattern estimate. |
| Text diff | `TXT`, `MD`, `DOCX` | Compares two manuscript or note drafts inline and exports a `.md` comparison report. |
| Redact helper | `TXT`, `MD`, `DOCX` | Masks structured email, phone, and ID patterns locally and exports a `.txt` copy. |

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

### Citations and references

| Tool | Accepts | What it does |
| --- | --- | --- |
| BibTeX cleaner | `BIB` | Parses `.bib` libraries (including `@string` macros, `#` concatenation, and Unicode normalization), removes duplicate entries by DOI or title, disambiguates duplicate keys, sorts keys, and flags missing fields. |
| Citation formatter | `BIB`, `TXT`, `MD`, pasted text | Formats bibliographies in APA 7, MLA 9, Harvard, IEEE, and Chicago (Author-Date) via `citeproc`, exporting `.txt`, `.md`, or `.docx`. |
| Reference list sorter | `TXT`, `MD`, `DOCX`, `BIB` | Sorts reference lists alphabetically, optionally removes exact duplicates, and flags near-duplicates across Latin, CJK, and Hangul text; exports `.txt` or `.md`. |

### Research and submission preparation

| Tool | Accepts | What it does |
| --- | --- | --- |
| Word & page limit checker | `TXT`, `MD`, `DOCX`, `PDF` | Checks a draft against target word limits or a PDF against target page limits before submission. |
| Remove PDF metadata | `PDF` | Inspects and strips document metadata, embedded attachments, and reviewer author/date fields while preserving readable page content and links. |
| Submission pack | `PDF`, `TXT`, `MD`, `DOCX` | Cleans manuscript text, optionally merges and strips metadata from supporting PDFs, adds a `manifest.txt` summary, and bundles everything into `submission-pack.zip`. |

## Who it is for

- **Students** verifying essay word counts, cleaning copied text, formatting citation lists, and assembling assignment PDFs without uploading coursework to external services.
- **Researchers** tidying `.bib` libraries, cross-checking duplicate references, stripping reviewer metadata before peer review, and bundling supplementary files.
- **Teachers and academics** splitting handouts, rotating scanned packets, extracting embedded text from lecture PDFs, and reviewing draft changes.
- **Writers** comparing manuscript revisions with `Text diff`, tightening prose readability in English, and stripping distracting formatting noise from plain text.

## Privacy and architecture

TextPolish is built as a static, browser-only web application with no backend servers or user accounts:

- **Strict Content Security Policy:** Both the HTML documents and [public/_headers](./public/_headers) enforce `connect-src 'none'`, blocking outbound runtime network requests from application code.
- **Local document processing:** Parsing, transformation, and archive generation happen strictly in memory on your device using bundled libraries (`pdf-lib`, `pdfjs-dist`, `mammoth`, `citeproc`, `fflate`).
- **Offline support:** A service worker ([public/sw.js](./public/sw.js)) caches application assets locally for offline use after the first load.
- **Local storage only:** Theme, language, pinned favourites, goals, onboarding state, and up to 6 recent tools are stored in `localStorage` (`textpolish-*`), and up to 10 recent run entries (tool name, file names, and timestamp — never file contents) are stored in `IndexedDB` (`textpolish-db`).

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

Open [https://sai-wq-win.github.io/TextPolish/](https://sai-wq-win.github.io/TextPolish/), select an audience or tool, and drop your files into the workspace. Nothing is uploaded, and once cached the workspace continues working offline.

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

Contributions that improve reliability, accessibility, translations, or test coverage while keeping TextPolish strictly browser-local (`connect-src 'none'`, zero external runtime requests, no accounts) are welcome.

- **Report a bug:** [Open an issue](https://github.com/sai-wq-win/TextPolish/issues) with your browser version, the tool used, file format/approximate size, and steps to reproduce.
- **Propose a change:** Open an issue to discuss larger tool changes or new translation coverage before writing code.
- **Submit a pull request:** Fork the repository, create a focused branch, ensure unit tests and the production build pass (`npm run test` and `npm run build`), and open a pull request against `main`.

## Project information

- **Live workspace:** [https://sai-wq-win.github.io/TextPolish/](https://sai-wq-win.github.io/TextPolish/)
- **Source & issues:** [github.com/sai-wq-win/TextPolish](https://github.com/sai-wq-win/TextPolish)
- **Release history:** [changelog.html](./changelog.html)
- **License:** MIT License ([LICENSE](./LICENSE), Copyright © 2026 sai-wq-win)
