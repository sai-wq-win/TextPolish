<div align="center">
  <img src="public/icon.svg" alt="Origin" width="52" height="52" />
  <h1>Origin</h1>
  <p><em>Your work. Your control. No compromises.</em></p>
  <p>
    <a href="https://sai-wq-win.github.io/TextPolish/">Open Origin</a> ·
    <a href="https://github.com/sai-wq-win/TextPolish">Source Code</a> ·
    <a href="./PRIVACY.md">Privacy</a> ·
    <a href="./docs/TOOL-GUIDE.md">Tool Guide</a>
  </p>
</div>

<p align="center">
  A privacy-first workspace bringing everyday document, image, writing, data, design, and security tools together in one browser-based application.<br />
  Files are processed locally in your browser. Origin does not require an Origin processing backend.
</p>

<p align="center">
  <img src="docs/screenshots/origin-home.png" alt="Origin homepage showing the hero, Smart Drop card, and six studios" width="100%" />
</p>

---

<details>
<summary><strong>Explore the six studios (93 tools)</strong></summary>

<br />

| Studio | Tools | Focus |
| --- | :---: | --- |
| **Documents** | 14 | Merge, split, rotate, reorder, watermark, Bates numbering, compare, sanitize metadata, organize PDFs, and print Markdown |
| **Images** | 10 | Adjust, resize, compress, convert, crop, rotate/flip, inspect/strip metadata, classical upscale, palettes, and SVG rasterization |
| **Writing** | 27 | Word counts, text cleanup, diffs, citations, academic formatting, LaTeX, career studios, HTML/Markdown converters, and link extraction |
| **Data** | 23 | JSON, JSONL, schema, query, deep merge, CSV profiler/extractor, XML, SQL, YAML, Base64, URL, Regex, JWT, binary diff, and BibTeX/RIS |
| **Design** | 12 | WCAG contrast, color converter, color-blindness simulator, CSS animations, favicons, sprite sheets, gradients, shadows, type scales, units, QR codes, and minifier |
| **Security** | 7 | AES-256-GCM file encryption, TOTP authenticator, password strength analyzer, pattern redaction, password/UUID generation, and SHA hashing |

<br />

![PDF Page Organizer workbench](docs/screenshots/origin-workbench.png)
*PDF Page Organizer workbench — visual thumbnails, page rotation/reordering, undo/redo, and local export.*

![JSON Formatter & Validator workbench](docs/screenshots/origin-tool-example.png)
*JSON Formatter & Validator workbench — live validation, tree view, undo/redo, and local export.*

<details>
<summary>Full tool directory (93 verified tools)</summary>

<br />

- **Documents (14):** Merge PDFs (`merge-pdfs`) · Split PDF (`split-pdf`) · Rotate & delete pages (`rotate-delete-pages`) · Images to PDF (`images-to-pdf`) · Remove PDF metadata (`remove-pdf-metadata`) · Extract pages (`extract-pages`) · Reorder pages (`reorder-pages`) · PDF to text (`pdf-to-text`) · Submission pack (`submission-pack`) · Watermark PDF (`pdf-watermark`) · PDF Page Organizer (`pdf-organizer`) · Markdown Print (`md-print`) · PDF Comparison (`pdf-comparison`) · PDF Bates Numbering (`pdf-bates-numbering`)
- **Images (10):** Adjust Photo (`photo-studio`) · Resize Image (`img-resize`) · Compress Image (`img-compress`) · Convert Image (`img-convert`) · Crop to Ratio (`img-crop`) · Image Palette (`img-palette`) · SVG to PNG (`svg-raster`) · Image Metadata Inspector (`image-metadata-inspector`) · Image Upscaler (classical, non-AI) (`image-upscaler`) · Image Rotate & Flip (`image-rotate-flip`)
- **Writing (27):** Count words (`count-words`) · Text diff (`text-diff`) · Clean text (`clean-text`) · Word & page limit checker (`limit-checker`) · Readability (English only) (`readability`) · Citation formatter (`citation-formatter`) · Reference list sorter (`reference-sorter`) · ATS resume analyzer (`ats-analyzer`) · Resume / CV studio (`resume-studio`) · Cover letter studio (`cover-letter-studio`) · Academic formatting studio (`academic-formatter`) · Citation & reference auditor (`reference-audit`) · Research structure checker (`research-audit`) · Template studio (`template-studio`) · LaTeX Table Generator (`latex-table-generator`) · LaTeX Escaper (`latex-escaper`) · Acronym Auditor (`acronym-auditor`) · Placeholder Text (`lorem-gen`) · CRediT Author Contribution Generator (`credit-author-generator`) · Author & Affiliation Formatter (`author-affiliation-formatter`) · Double-Blind Manuscript Anonymizer (`double-blind-anonymizer`) · Case Converter (`case-convert`) · Markdown Preview (`md-preview`) · Line Tools (`line-tools`) · HTML to Markdown (`html-to-markdown`) · Markdown to Plain Text (`md-to-plain-text`) · Markdown Link Extractor (`markdown-link-extractor`)
- **Data (23):** BibTeX cleaner (`bibtex-cleaner`) · Bibliography format converter (`bibliography-converter`) · Application tracker (`application-tracker`) · JSON Formatter & Validator (`json-format`) · CSV <-> JSON Converter (`csv-json`) · YAML <-> JSON Converter (`yaml-json`) · Base64 Encoder / Decoder (`base64-tool`) · URL Parser (`url-parser`) · Regex Tester (`regex-lab`) · JWT Decoder (`jwt-decode`) · Unix Timestamp Converter (`time-epoch`) · Duplicate Citation Finder (`duplicate-citation-finder`) · Title Case & Brace Fixer (`title-case-brace-fixer`) · Page Range & En-Dash Fixer (`page-range-fixer`) · XML Formatter & Validator (`xml-formatter`) · SQL Formatter (`sql-formatter`) · JSON Schema Generator (`json-schema-generator`) · CSV Data Profiler (`csv-profiler`) · JSON Query Extractor (`json-query`) · Binary Compare (`binary-compare`) · CSV Column Extractor (`csv-column-extractor`) · JSONL Converter (`jsonl-converter`) · JSON Deep Merge (`json-deep-merge`)
- **Design (12):** Contrast Checker (`color-studio`) · Gradient Builder (`gradient-lab`) · QR Code (`qr-studio`) · Shadow Builder (`shadow-lab`) · Type Scale (`type-scale`) · Unit Converter (`unit-calc`) · CSS / HTML Minifier (`code-minify`) · CSS Animation Generator (`css-animation-generator`) · Favicon Generator (`favicon-generator`) · Sprite Sheet Generator (`sprite-sheet-generator`) · Color Blindness Simulator (`color-blindness-simulator`) · Color Converter (`color-converter`)
- **Security (7):** Redact helper (`redact-helper`) · Password Generator (`pass-forge`) · Hash Generator (`hash-gen`) · UUID Generator (`uuid-gen`) · Password Strength Analyzer (`password-strength-analyzer`) · TOTP Authenticator (`totp-generator`) · AES File Encrypt/Decrypt (`aes-file-encrypt`)

See [docs/TOOL-GUIDE.md](./docs/TOOL-GUIDE.md) for workspace details and tool behavior notes.

</details>

</details>

<details>
<summary><strong>Supported languages</strong></summary>

<br />

The Origin interface is localized into **7 languages** with selectable switching in the header and local persistence:

| Code | Language | Direction |
| --- | --- | --- |
| `en` | English | LTR |
| `ja` | 日本語 (Japanese) | LTR |
| `ko` | 한국어 (Korean) | LTR |
| `zh-CN` | 简体中文 (Simplified Chinese) | LTR |
| `ar` | العربية (Arabic) | RTL |
| `fr` | Français (French) | LTR |
| `es` | Español (Spanish) | LTR |

- Arabic switches the interface layout to right-to-left (`dir="rtl"`).
- Prose/Markdown HTML previews use `dir="auto"`, while code, diff, regex, LaTeX, and BibTeX previews stay `dir="ltr"`.
- Interface translation is separate from individual tool language limits — for example, **Readability** (`readability`) uses English Flesch formulas and passive-voice patterns only, and **Citation formatter** uses the bundled `en-US` CSL locale.

</details>

<details>
<summary><strong>Privacy and security</strong></summary>

<br />

- **Browser-local processing:** Selected, dropped, or pasted files are processed in memory on your device using client-side JavaScript, Web Workers, Canvas, and bundled libraries.
- **No Origin backend or tracking:** Origin has no user accounts, no file-upload processing server, no paid API dependency, and no analytics or telemetry scripts.
- **Strict Content Security Policy:** Application pages enforce `connect-src 'none'`, `object-src 'none'`, `frame-src 'none'`, `form-action 'none'`, and `font-src 'self'`. Fonts (`Geist`, `Geist Mono`, `Newsreader`) are self-hosted.
- **Hardened local parsing:** `svg-raster` parses SVG as XML via `DOMParser` with an explicit allowlist, `regex-lab` runs patterns inside a terminable Web Worker (2 s timeout, fails closed without Workers), and `jwt-decode` decodes locally without claiming signature verification.
- **Hosting disclosure:** Static files are served via **GitHub Pages**. While Origin itself does not upload your documents or run trackers, hosting infrastructure and internet routing may log standard HTTP request metadata (such as IP address, user-agent, timestamp, and requested asset path) under GitHub's own policies.

Read more in [PRIVACY.md](./PRIVACY.md), [privacy.html](./privacy.html), and [terms.html](./terms.html).

</details>

<details>
<summary><strong>How to use Origin</strong></summary>

<br />

1. Open [Origin](https://sai-wq-win.github.io/TextPolish/).
2. Choose a studio pill, search (`Ctrl+K` / `⌘K`), or drop a file into the **Smart Drop** card to see compatible tools.
3. Open the tool's workspace (5 dedicated workbenches for PDF organization, text cleanup/lines, and CSV/JSON, plus a live-preview result panel for the remaining 63 tools).
4. Select, drop, or paste your input where required.
5. Configure options and inspect the live output preview.
6. Export or copy the result — or chain it into a compatible tool with **Continue with…** / **Add output to files**.

Switch between **Light**, **Dark**, and **Blueprint** themes at any time from the header.

</details>

<details>
<summary><strong>Run locally</strong></summary>

<br />

Requires **Node.js >= 20.19.0** and **npm**.

```bash
# Install dependencies
npm ci

# Start the development server
npm run dev

# Type-check and run unit tests (Vitest)
npm run typecheck
npm test

# Build static tool pages, type-check, and create the production bundle
npm run build

# Preview the production build locally
npm run preview
```

Optional Playwright browser tests:

```bash
npx playwright install chromium
npm run test:e2e
```

**Windows PowerShell / GitHub Pages base path:** Use `npm.cmd` / `npx.cmd` on Windows, and build with the `/TextPolish/` subpath when matching the GitHub Pages deployment:

```powershell
$env:VITE_BASE='/TextPolish/'; npm.cmd run build
```

</details>

<details>
<summary><strong>Architecture</strong></summary>

<br />

- **Build & runtime:** Vite 7 + TypeScript 5.7 static multi-page app (93 generated tool pages plus the Origin workspace).
- **Client-side libraries:** `pdf-lib`, `pdfjs-dist` (with local CMap chunks), `mammoth`, `citeproc`, and `fflate`.
- **Offline / PWA:** Service Worker (`public/sw.js`) using immutable generation caches, `textpolish-meta` metadata, and a read-only `fetch` handler after initial load. See [docs/SW-LIFECYCLE.md](./docs/SW-LIFECYCLE.md).
- **Local persistence:** Preferences, pinned tools, recent tool IDs, custom templates, and Application Tracker entries stay in `localStorage`; recent activity entries (tool ID, file names, timestamp — never file contents) use IndexedDB `textpolish-db` v1.
- **Repository note:** The repository and internal storage identifiers retain the historical `TextPolish` name to preserve existing bookmarks, installed PWAs, and saved user data. See [docs/GITHUB-PAGES-MIGRATION-PLAN.md](./docs/GITHUB-PAGES-MIGRATION-PLAN.md).

</details>

<details>
<summary><strong>Contributing and feedback</strong></summary>

<br />

- **Guidelines:** [CONTRIBUTING.md](./CONTRIBUTING.md)
- **Issue tracker:** [GitHub Issues](https://github.com/sai-wq-win/TextPolish/issues)
- **Report a bug:** [Bug report template](./.github/ISSUE_TEMPLATE/bug_report.yml)
- **Suggest a tool or change:** [Feature request template](./.github/ISSUE_TEMPLATE/feature_request.yml)

> **Privacy notice:** Do **not** attach confidential documents, personal files, or sensitive data to public GitHub issues. Use a small synthetic sample file instead.

</details>

<details>
<summary><strong>Frequently asked questions</strong></summary>

<br />

- **Is Origin free?** Yes. Origin is free to use and source-available under [PolyForm Noncommercial License 1.0.0](./LICENSE) (see [NOTICE.md](./NOTICE.md) and [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md)), with no paid APIs.
- **Do my files get uploaded to an Origin server?** No. Origin has no file-processing backend; processing runs in your browser. Standard static asset requests are served by GitHub Pages.
- **Does Origin require an account?** No. Open the app and start working immediately.
- **Does Origin work offline?** Yes. After the Service Worker finishes installing on your first online visit, Origin continues loading and processing files offline.
- **Can I contribute?** Yes — see [CONTRIBUTING.md](./CONTRIBUTING.md). Contributions must stay strictly client-side, preserve `connect-src 'none'`, support all seven locales for new UI strings, and keep existing tests passing.

</details>

---

## License

This project is licensed under **PolyForm Noncommercial License 1.0.0** ([`LICENSE`](./LICENSE)). See [`NOTICE.md`](./NOTICE.md) for details and [`THIRD-PARTY-NOTICES.md`](./THIRD-PARTY-NOTICES.md) for third-party dependencies and bundled fonts.

- **Free to use:** Anyone is welcome to use the live hosted app at <https://sai-wq-win.github.io/TextPolish/> for free.
- **Open to learn & improve:** You may study, modify, and build better **noncommercial** projects from this code as long as you keep the license terms and the `Required Notice:` credit to `sai-wq-win` (<https://github.com/sai-wq-win/TextPolish>).
- **No commercial repackaging:** Copying, repackaging, or rewriting this code (including with AI tools) to sell products, charge subscriptions, run ads, or monetize users without written permission is **not permitted**.
- **Prior versions:** Commits published before this license switch remain under their original MIT license.

---

<p align="center">
  <a href="./LICENSE">PolyForm Noncommercial 1.0.0</a> · <a href="./NOTICE.md">Notice</a> · <a href="./THIRD-PARTY-NOTICES.md">Third-Party Notices</a> · <a href="./changelog.html">Changelog</a> · <a href="https://github.com/sai-wq-win/TextPolish">github.com/sai-wq-win/TextPolish</a>
</p>
