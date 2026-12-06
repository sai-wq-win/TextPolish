# TextPolish

**Useful document tools. Your files stay on your device.**

TextPolish is a free, open-source, browser-based toolkit for students, teachers, and researchers. It helps with everyday document work—from PDF page operations and text cleanup to citation formatting—without sending your documents to a processing server.

<p align="center">
  <a href="https://sai-wq-win.github.io/TextPolish/"><strong>Open TextPolish</strong></a>
  ·
  <a href="https://github.com/sai-wq-win/TextPolish/issues/new/choose">Report a bug or suggest a feature</a>
  ·
  <a href="https://github.com/sai-wq-win/TextPolish/blob/main/PRIVACY.md">Privacy details</a>
</p>

> **Privacy by design:** document processing happens in your browser. The app's Content Security Policy sets `connect-src 'none'`; there are no analytics, ads, third-party CDNs, or user accounts.

## What can I do with it?

TextPolish currently includes 18 tools:

| Area | Tools |
| --- | --- |
| Writing and text | Count words, Clean text, Readability (English), Text diff, Redact helper |
| PDF and documents | Merge PDFs, Extract pages, Split PDF, Rotate & delete pages, Reorder pages, PDF to text, Remove PDF metadata, Images to PDF, Submission pack |
| Research references | BibTeX cleaner, Citation formatter, Reference list sorter |
| Submission checks | Word & page limit checker |

See the [tool guide](docs/TOOL-GUIDE.md) for supported inputs, what each tool does, and important limitations.

## Screenshots

Screenshots of the current public release will be added here after a fresh desktop and mobile capture. We don't use mockups or outdated screenshots as product evidence.

## Get started

1. Open the [TextPolish workspace](https://sai-wq-win.github.io/TextPolish/app/).
2. Add files using **Choose files** or drag and drop them into the workspace.
3. Select the files you want to work with. TextPolish shows tools that match those files.
4. Choose a tool, review its options and result, then export a new file.

Your original files are not overwritten. Keep a copy of important documents as you would with any document editor.

### Supported input formats

- PDF: `.pdf`
- Word: `.docx`
- Plain text: `.txt`
- Markdown: `.md`
- Images: `.jpg`, `.jpeg`, `.png`
- BibTeX: `.bib`

Files above 50 MB trigger a slower-processing warning. Files above 200 MB are refused to reduce the risk of exhausting browser memory. Actual limits can vary with the device and browser.

## Privacy and local data

TextPolish is designed to process documents locally:

- The app's Content Security Policy blocks outbound connections from the page with `connect-src 'none'`.
- There are no analytics scripts, advertisements, external fonts, third-party CDNs, or accounts.
- Files are held in temporary browser-tab memory for processing; they are not stored as document contents in TextPolish's IndexedDB history.
- IndexedDB keeps a short recent-activity list containing tool names, file names, and timestamps. Theme and writing-goal preferences may be stored in localStorage.
- The service worker caches app resources so the workspace can work offline after the first successful load.

**Important:** browser storage is controlled by your browser and device. Clearing site data removes local preferences, recent activity, and cached app resources. See [PRIVACY.md](PRIVACY.md) for the detailed data inventory and a practical verification checklist.

## Known limitations

- PDF to text extracts an existing text layer; it does not perform OCR on scanned pages.
- Readability scores are English-language estimates, not a definitive assessment of writing quality.
- Redact helper detects common patterns such as emails, phone numbers, and numeric IDs. It cannot guarantee complete anonymisation; review every result.
- Citation formatting and reference matching can have edge cases. Verify references against the style guide required by your institution or publisher.
- Large files can use substantial memory. The 50 MB warning and 200 MB refusal are guardrails, not a guarantee that every smaller file will process on every device.

## Run locally

Requirements: **Node.js 20.19 or newer** (Node 22 recommended).

```bash
git clone https://github.com/sai-wq-win/TextPolish.git
cd TextPolish
npm install
npm run dev
```

Vite prints the local development URL in the terminal.

### Build and verify

```bash
npm run test          # Unit tests
npm run build         # Generate tool pages, type-check, and build
npm run preview       # Preview the production build
```

For browser tests, install the Playwright browser once:

```bash
npx playwright install chromium
npm run test:e2e
```

To reproduce the GitHub Pages project-site path locally:

```bash
VITE_BASE=/TextPolish/ npm run build
VITE_BASE=/TextPolish/ npm run preview
```

## Contributing

Bug reports, accessibility findings, documentation fixes, and thoughtful feature ideas are welcome. Start with the [contribution guide](CONTRIBUTING.md), then use the [issue forms](https://github.com/sai-wq-win/TextPolish/issues/new/choose).

Please do not attach private documents, personal data, API keys, or other secrets to an issue. A small synthetic example is usually enough.

## Project principles

- **Local-first:** no server-side document processing.
- **Privacy-conscious:** no analytics, ads, or third-party runtime services.
- **Lightweight:** use browser capabilities and load heavier local engines only when needed.
- **Accessible:** keyboard access, visible focus, readable contrast, and responsive layouts matter.
- **Honest:** tool limitations and approximate results should be stated clearly.

## License

See [LICENSE](LICENSE).
