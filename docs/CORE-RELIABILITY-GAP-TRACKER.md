# Core Reliability Audit — 2026-12-09

## Baseline and scope

- Repository: `sai-wq-win/TextPolish`
- Audit branch: `fix/core-tool-reliability`
- Verified base: `origin/main` at `702508c71f02e196aae71e11ad0c0675491c7a79`
- Worktree: isolated and clean at audit start; no other worktree was changed.
- Registry count: 26 tools. Input constraints below are read from `Tool` metadata and `toolEnabled()`. “No max” means no `maxFiles` cap is registered, not unlimited browser memory.
- Global import behavior: the file picker/dropzone warns above 50 MiB and rejects files above 200 MiB. ZIP preview additionally applies the central ZIP limits documented in `src/utils/zip-limits.ts`.

## Registered tool inventory

| Tool ID | Accepted inputs and file count | Outputs | Explicit limits / known limitations | Existing focused coverage |
|---|---|---|---|---|
| `count-words` | TXT, MD, DOCX; 1+, no max; requires 1 | TXT report | DOCX formatting is discarded; counts extracted text | `src/tools/tools-audit.test.ts` |
| `clean-text` | TXT, MD, DOCX; 1+, no max; requires 1 | TXT or MD | Normalizes whitespace, smart quotes and BOM; DOCX exports as plain text/Markdown | `src/tools/tools-audit.test.ts`; `e2e/live-preview.spec.ts` |
| `limit-checker` | TXT, MD, DOCX, PDF; 1+, no max; requires 1 | TXT report | Word limits for text/DOCX; page limits for PDF | `src/tools/tools-audit.test.ts`; `src/tools/pdf-robustness.test.ts` |
| `readability` | TXT, MD, DOCX; 1+, no max; requires 1 | TXT report | English prose only; passive-voice checks are heuristic | `src/tools/readability.test.ts`; `src/tools/tools-audit.test.ts` |
| `text-diff` | TXT, MD, DOCX; exactly 2 | MD report | Compares extracted text, not DOCX styling | `src/tools/text-diff.test.ts`; `src/tools/tools-audit.test.ts`; `e2e/chunk6-final-qa.spec.ts` |
| `redact-helper` | TXT, MD, DOCX; 1+, no max; requires 1 | TXT | Masks configured email, phone and ID patterns only; not PDF redaction or secure redaction | `src/tools/redact-helper.test.ts` |
| `merge-pdfs` | PDF; 2+, no max | PDF | Password-protected and corrupted inputs are rejected | `src/tools/pdf-robustness.test.ts`; `e2e/smoke.spec.ts` |
| `extract-pages` | PDF; exactly 1 | PDF | Copies selected pages from the source | `src/tools/pdf-robustness.test.ts`; `e2e/smoke.spec.ts` |
| `split-pdf` | PDF; exactly 1 | ZIP of page PDFs | One source PDF per run | `src/tools/pdf-robustness.test.ts`; `e2e/chunk6-final-qa.spec.ts` |
| `rotate-delete-pages` | PDF; exactly 1 | PDF | Clockwise rotation in 90-degree increments; may delete page ranges | `src/tools/pdf-robustness.test.ts`; `src/preview/preview.test.ts`; `e2e/live-preview.spec.ts` |
| `reorder-pages` | PDF; exactly 1 | PDF | Page order is explicitly supplied; subset behavior is option-controlled | `src/tools/pdf-robustness.test.ts` |
| `images-to-pdf` | JPG, JPEG, PNG; 1+, no max | PDF | Per-file limit is 200 MiB; JPEG/PNG only | `e2e/qa-verification.spec.ts` |
| `pdf-to-text` | PDF; exactly 1 | TXT or MD | Extracts embedded text only; no OCR for scanned image-only PDFs | `src/tools/pdf-to-text.test.ts`; `e2e/qa-verification.spec.ts`; `e2e/workspace.spec.ts` |
| `remove-pdf-metadata` | PDF; 1+, no max | One PDF, or ZIP for multiple PDFs | Removes selected metadata structures; visible page body remains unchanged | `src/tools/pdf-robustness.test.ts`; `e2e/qa-verification.spec.ts` |
| `bibtex-cleaner` | BIB; 1+, no max | BIB | Deduplicates by DOI and normalized Unicode title; preserves supported BibTeX blocks | `src/tools/bibtex-cleaner.test.ts`; `e2e/qa-verification.spec.ts` |
| `citation-formatter` | BIB, TXT, MD; 0+, no max; empty input allowed for pasted references | TXT, MD, DOCX, CSL JSON | Bundled en-US styles; verify final punctuation against the applicable style guide | `src/tools/citation-formatter.test.ts`; `src/tools/tools-audit.test.ts` |
| `reference-sorter` | TXT, MD, DOCX, BIB; 1+, no max | TXT or MD | Exact duplicates may be removed; near-duplicates are only flagged | No dedicated unit test identified |
| `submission-pack` | PDF, TXT, MD, DOCX; 1+, no max | ZIP | Bundles a manifest and selected outputs; no tool-specific maximum beyond import limits identified | No dedicated unit test identified |
| `ats-analyzer` | TXT, MD, DOCX, PDF; 0–1; empty input allowed for pasted resume text | MD or TXT | Deterministic structural/keyword checks; does not emulate employer scoring systems | `e2e/chunk3-career-studio.spec.ts` |
| `resume-studio` | TXT, MD, DOCX; 0–1; empty input allowed for form-generated resume | PDF, DOCX or MD | DOCX visual styling is approximate; PDF uses bundled fonts | `src/tools/career-studio.test.ts`; `e2e/chunk3-career-studio.spec.ts` |
| `cover-letter-studio` | TXT, MD, DOCX; 0–1; empty input allowed for form-generated letter | PDF, DOCX or TXT | DOCX styling is approximate | `src/tools/career-studio.test.ts`; `e2e/chunk3-career-studio.spec.ts` |
| `application-tracker` | TXT, MD, DOCX, JSON, CSV; 0–1; empty input allowed | CSV, JSON or MD when saved rows exist | Persists rows in browser localStorage; CSV export neutralizes formula-leading values | `e2e/chunk3-career-studio.spec.ts` |
| `academic-formatter` | TXT, MD, DOCX; 0–1; empty input allowed for form manuscript text | PDF, DOCX or MD | PDF uses WinAnsi serif fonts; DOCX and MD preserve UTF-8 Unicode | `src/tools/academic-studio.test.ts`; `e2e/chunk4-academic-studio.spec.ts` |
| `reference-audit` | TXT, MD, DOCX, BIB; 1+, no max; pasted options can supply content | MD or TXT | DOI syntax is checked locally; no external DOI requests | `src/tools/academic-studio.test.ts`; `e2e/chunk4-academic-studio.spec.ts` |
| `research-audit` | TXT, MD, DOCX; 0–1; empty input allowed for pasted manuscript | MD or TXT | IMRaD headings, abstract length and figure/table numbering are heuristic checks | `src/tools/academic-studio.test.ts`; `e2e/chunk4-academic-studio.spec.ts` |
| `template-studio` | JSON, TXT, MD; 0–1; empty input allowed for built-in templates | PDF, DOCX, MD or template JSON | DOCX styling is approximate; imported blueprints are schema-validated | `src/templates/template-engine.test.ts`; `src/preview/preview.test.ts`; `e2e/chunk5-templates.spec.ts` |

## Audit execution and results

Synthetic, generated fixtures were used; no personal documents were used or committed. Direct runtime probes exercised all 26 registered tools with representative valid input and empty/corrupted input. Multi-file-capable tools were also exercised with pairs, including mixed formats where accepted. Registry checks rejected unsupported extensions and enforced each registered minimum/maximum. Configurable export options were exercised; generated PDF, DOCX, ZIP and JSON outputs were parsed/opened where the Node runtime supported them.

Additional stress probes used 840 KB synthetic text for applicable text tools and 1,500-entry/199 KB BibTeX. The browser check formatted 4,000 synthetic reference lines (435 KB) in about 5.6 seconds in Chromium; a 25 ms page timer continued to run with a maximum observed interval of 58 ms. This did not reproduce a frozen UI.

Environment-specific probe limits: direct Node execution of `pdf-to-text` cannot initialize the browser-bundled PDF.js worker (`Invalid workerSrc type`); browser E2E does exercise PDF-to-text. Direct `application-tracker` export probes had no browser localStorage and therefore had no saved rows to export; its browser persistence workflow is covered by E2E. These are harness limitations, not reported product defects.

Baseline checks at the verified main commit:

- `npm ci`: passed; npm reported 3 full-tree advisories (1 moderate, 2 critical). `npm audit --omit=dev`: 0 production advisories.
- `npm run typecheck`: passed.
- `npm test`: 24 files, 182 tests passed.
- `npm run build`: passed.
- `npm run build -- --base=/TextPolish/`: passed.
- Chromium E2E: 43/43 passed on both root and `/TextPolish/`.
- Full Firefox and WebKit E2E on `/TextPolish/`: each had 42/43 pass. Both failures reproduced the same PDF-toolbar clipping issue tracked below.

Final verification after the fix:

- `npm run typecheck`: passed.
- `npm test`: 24 files, 182 tests passed.
- Root `npm run build`: passed.
- Root Chromium E2E: 44/44 passed.
- `npm run build -- --base=/TextPolish/`: passed.
- `/TextPolish/` E2E: Chromium 44/44, Firefox 44/44 and WebKit 44/44 passed.
- All final checks were run locally; CI verification and merge are pending.

## Core reliability gap tracker

Statuses: `IDENTIFIED` → `IMPLEMENTED` → `LOCALLY TESTED` → `CI VERIFIED` → `MERGED`.

| ID | Affected tools/workflows | Reproduction; expected vs actual | Severity | Root cause / affected code | Correction and regression test | Status |
|---|---|---|---|---|---|---|
| CR-001 | PDF input and output preview workflows, including merge, extract, split, rotate, reorder, image-to-PDF, PDF-to-text, metadata removal, and generated PDF previews | Load a synthetic two-page PDF at 1600 px, resize to 700 px (also reproduced at 390 px), zoom, navigate to page 2, then activate Fit width. Expected all toolbar buttons remain within the viewport and operable. Actual: the preview shell expanded to 950 px inside a 674 px card; at 700 px the Fit width button began at x≈764 and was clipped. Firefox and WebKit Playwright clicks timed out as outside viewport. | P1 — high | Grid intrinsic minimum sizing propagated from `#original-preview-mount` / `.orig-viewer-body` through the PDF shell and toolbar; `src/styles/layout.css` | Constrain preview mount/body and PDF shell minimum sizing, use a zero-minimum grid track, and allow toolbar groups to wrap. Added `e2e/pdf-toolbar-responsive.spec.ts`; existing fit-width/page-navigation test also reproduces the defect. | LOCALLY TESTED |
| CR-002 | All browser workflows | Inspect `.github/workflows/ci.yml`. Expected CI to run browser regression coverage. Actual: CI runs `npm ci`, Vitest and build/typecheck only; no Playwright install or E2E invocation. | P2 — medium | Browser E2E is absent from the `verify` job in `.github/workflows/ci.yml`. | Proposed only; no workflow policy change made. Smallest first step: after the existing build in `verify`, install Chromium with `npx playwright install --with-deps chromium` and run `npm run test:e2e`. Local Chromium full-suite time is about two minutes for 44 tests; a single-browser CI addition appears reasonable but adds browser-install minutes. Cache Playwright browser binaries only if CI timing warrants it. | IDENTIFIED |
| CR-003 | 15 tools: `count-words`, `clean-text`, `limit-checker`, `readability`, `redact-helper`, `bibtex-cleaner`, `citation-formatter`, `ats-analyzer`, `resume-studio`, `cover-letter-studio`, `application-tracker`, `academic-formatter`, `reference-audit`, `research-audit`, `template-studio` | Call each with a valid synthetic input and an already-aborted `AbortSignal`. Expected cooperative cancellation. Actual: these 15 calls completed and returned results; worker/PDF-related tools generally rejected as cancelled. | P2 — medium | Cancellation is not uniformly checked by tool implementations; `ToolRunOptions.signal` is documented in `src/tools/types.ts`, but many synchronous/local pipelines do not stop on an already-aborted signal. A long-running call can continue consuming local resources after its panel is closed. | Follow-up: add focused cancellation checkpoints to long-running paths, then test abort-before-start and abort-during-processing; do not broaden into a worker rewrite without profiling. | IDENTIFIED |

No P0 defects were confirmed. CR-001 is the only confirmed P1 defect in this audit batch. CR-002 and CR-003 are retained as P2 follow-ups and are not represented as fixes. No workflow changes have been made.

## Browser coverage recommendation

The current Playwright configuration uses the production preview server and all 44 E2E cases complete locally in Chromium; the existing full suite also exercises offline/PWA flows and service-worker behavior. Firefox and WebKit are installed locally and the toolbar regression is checked in all three engines. To keep CI reliable and cost bounded, begin with one Chromium E2E job step after the existing build; defer a three-engine CI matrix until runner timing and flake rates are observed. Root and GitHub Pages subpath builds/E2E remain separately verified locally.
