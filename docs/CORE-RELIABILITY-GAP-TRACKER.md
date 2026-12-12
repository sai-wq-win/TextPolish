# OriginLocal3 Core Reliability Gap Tracker

**Sprint branch:** `fix/critical-reliability-sprint-2`
**Baseline:** `87939b1493554e0cafd4cabaee00a06a2560922a` (`origin/main`, fetched 2026-12-11)
**Scope:** Confirmed, reproducible reliability defects and risks. This tracker does not treat an unverified risk as a confirmed defect.

Statuses used: `IDENTIFIED`, `REPRODUCED`, `IMPLEMENTED`, `LOCALLY TESTED`, `CI VERIFIED`, `MERGED`, `NOT CONFIRMED`.

## Confirmed findings

| ID | Severity | Affected tools/area | Reproduction / evidence | Root cause | Correction | Regression coverage | Status |
|---|---|---|---|---|---|---|---|
| CR-001 | P2 | 15 tools: `count-words`, `clean-text`, `limit-checker`, `readability`, `redact-helper`, `bibtex-cleaner`, `citation-formatter`, `ats-analyzer`, `resume-studio`, `cover-letter-studio`, `application-tracker`, `academic-formatter`, `reference-audit`, `research-audit`, `template-studio` | Prior characterization against this baseline called each with a valid synthetic fixture and already-aborted signal; each returned successfully. Registry contract tests now verify pre-aborted invocations reject before entering the tool body. | The shared tool contract allowed cancellation, but those implementations did not check the signal before work. | Add a cancellation boundary to every registered tool invocation and reject results if the signal aborts before completion. | `src/tools/cancellation-contract.test.ts` checks every registry entry for a named `AbortError`. | LOCALLY TESTED |
| CR-002 | P2 | `application-tracker`, `template-studio` persistence | Deterministic deferred `File.text()` reads: abort after read starts, then resolve it. Prior behavior resolved and persisted imported state after cancellation. | Import flows awaited file reading and committed to local storage without checking the signal after the await. | Check cancellation on entry and after reads, before persisting imports; ensure abort errors are not converted into validation errors. | Deferred-read tests assert `AbortError` and unchanged records/templates. | LOCALLY TESTED |
| CR-003 | P2 | Shared processing worker: diff, ZIP, ZIP preview | Controlled worker with two pending diff calls: aborting one terminated the shared worker and rejected the unrelated request. | One module-global worker was shared across request IDs; cancelling any request tore down the worker and rejected all pending requests. | Give each request an owned worker lifecycle; clean it up on completion, error, post failure, or abort. | `src/workers/worker-isolation.test.ts` proves one abort leaves the other request alive; existing worker-client and ZIP preview tests pass. | LOCALLY TESTED |
| CR-004 | P3 | Shared cancellation error contract | Existing worker cancellation/helper checks rejected with `Error('Cancelled')` whose name was `Error`, not the documented `AbortError`. | Cancellation helper and worker abort path created generic `Error` objects. | Mark cooperative cancellation errors with `name === 'AbortError'`. | Registry and worker isolation tests assert the name; existing message-based cancellation tests remain green. | LOCALLY TESTED |
| CR-008 | P2 | `application-tracker` CSV import | Export a saved application to CSV, then re-import that same file. The import produced two rows: the real application plus a phantom `{ id: "ID", company: "Company", role: "Role", status: "Saved" }` row, which persists into local storage. | Header detection tested only `cols[0] ?? cols[1]` for `company`, so the exported header `ID,Company,Role,…` short-circuited on `ID` and was never skipped. | Detect a header row by locating `company` in column 0–1 and `role` in column 1–2, matching both the exported `ID,…` header and user `Company,…` headers. | `career-studio.test.ts` exporter→importer round-trip asserts exactly one preserved record. | LOCALLY TESTED |
| CR-009 | P2 | `cover-letter-studio`, `academic-formatter`, `template-studio` PDF export | PDFs rendered with WinAnsi standard fonts silently replaced CJK/Cyrillic/Arabic characters with `?`. `renderStructuredPdf` returned `hadUnsupportedUnicode`, but only `resume-studio` read it; cover letter, academic formatter, and template exports produced a degraded PDF with no indication. | PDF output did not surface the existing `hadUnsupportedUnicode` flag to the user or summary. | Append a substitution warning to each tool summary and expose it from `exportCompiledTemplate`, directing users to DOCX/MD (or TXT) for full Unicode; output bytes/format unchanged. | CJK cover-letter, Cyrillic academic, and CJK template tests assert the warning; the clean template path asserts no warning. | LOCALLY TESTED |
| CR-010 | P3 | `reference-audit` inline citation extraction | A manuscript containing `jose@example.com` reported a phantom missing citation key `example.com`, inflating the missing-key count and failing the "cited keys resolved" check. | The `@key` matcher accepted any `@` preceded by a word character, so e-mail addresses and DOI e-mail-like fragments parsed as citations. | Require the `@` not to be preceded by an e-mail local-part character (`A-Za-z0-9._%+`), so `jose@example.com` no longer matches while `"@key"`, `(@key; @key2)` and Pandoc's `-@key` still parse. | `academic-studio.test.ts` asserts e-mail addresses yield no keys, parenthesized `(@a; @b)` citations still parse, and quoted / `-@` citations survive. | LOCALLY TESTED |
| CR-011 | P2 | Live Preview original-document tabs (`preview/viewers.ts`) | In the dashboard original-file viewer with two selected files, selecting a fast TXT tab while an earlier DOCX tab was still extracting left the DOCX content on screen after the late render resolved: the tab strip showed TXT but the body showed the DOCX text and limitation note. Reproduced in Playwright by delaying the lazily loaded DOCX parser; the failure showed `DOCX ORIGINAL CONTENT` in the TXT tab. | `renderSelectedFile` only guarded against `destroyed`, so an older in-flight `readTextFromFile` could overwrite the DOM after a newer selection; it could also wipe a mounted PDF navigator without destroying it. | Tag each render with a monotonically increasing token and discard results whose token is no longer current. | `e2e/live-preview.spec.ts` delays the DOCX chunk, switches to TXT, and asserts the DOCX render never replaces it; fails before the fix and passes after. | LOCALLY TESTED |
| CR-012 | P2 | All text tools; `application-tracker` CSV import; `template-studio` JSON/text import | A UTF-16LE `.txt`/`.csv` file written by Windows Notepad or Excel with a BOM was decoded as UTF-8 by `Blob.text()`, producing replacement characters and embedded NULs; tools then counted/exported corrupted text and CSV/JSON imports failed or stored mojibake. | The shared text reader assumed UTF-8 unconditionally. | Add `readTextBlob`, which detects UTF-16LE/BE BOMs and decodes with `TextDecoder`, otherwise keeps the existing UTF-8 path; use it in `readTextFromFile` and the direct CSV/JSON import reads. | `format.test.ts` covers UTF-16LE, UTF-16BE, and UTF-8 BOM; `career-studio.test.ts` imports a UTF-16 CSV and asserts accented text with no NUL/U+FFFD. | LOCALLY TESTED |

| CR-013 | P2 | Structured DOCX exports: `resume-studio`, `cover-letter-studio`, `academic-formatter`, `template-studio`; shared `createStructuredDocxBlob` | Unzipping a generated resume/cover/academic/template DOCX and reading `[Content_Types].xml` showed the `.rels` default part type as `application/vnd.openxmlformats-officedocument.relationships+xml`. The OPC package relationship part type is `application/vnd.openxmlformats-package.relationships+xml`, which `createSimpleDocxBlob` (citation export) already used, so the two DOCX writers disagreed. | One writer used the transitional WordprocessingML relationships type instead of the OPC package relationships type for the `.rels` default extension. | Correct the `.rels` default content type to `application/vnd.openxmlformats-package.relationships+xml`, matching the OPC spec and the simple writer. | `tools-audit.test.ts` unzips both structured and simple DOCX outputs and asserts the package relationships type is present and the old type is absent; fails before the fix. | LOCALLY TESTED |
| CR-014 | P2 | PDF navigator in every preview (`preview/viewers.ts`, `styles/layout.css`), Firefox | At a 700px viewport with the preview zoomed to 150%, Firefox measured `.pdf-nav-shell` at 1834px inside a 676px card. The `Fit width` button sat at x≈1646, outside the 700px viewport and clipped by the shell's `overflow: hidden`; Playwright Firefox timed out with `element is outside of the viewport`. Chromium measured the same shell at 626px and passed. | `.pdf-nav-shell` is a grid with an implicit `auto` column. Firefox sizes that track from the zoomed canvas's intrinsic width, so the canvas expands the shell instead of scrolling inside `.pdf-canvas-viewport`. | Give the shell a zero-min track (`grid-template-columns: minmax(0, 1fr)`) plus `min-width: 0; max-width: 100%`, so the canvas viewport keeps the horizontal scroll and the toolbar stays inside the card. | `e2e/live-preview-zoom.spec.ts` asserts the shell is no wider than its card and the Fit width button ends inside the 700px viewport before clicking it; fails on Firefox before the fix. | LOCALLY TESTED |

## Open findings and risks

| ID | Severity | Affected tools/area | Evidence / status | Root cause or uncertainty | Next action | Status |
|---|---|---|---|---|---|---|
| CR-005 | P2 | The 15 tools listed in CR-001 and shared file/PDF helpers | Cancellation now reaches shared text/DOCX reads and PDF reads; checks fence results after reads, imports, page-copy operations, and PDF serialization. A deterministic test confirms copied pages are discarded when cancellation arrives during pdf-lib copying. | The registry cannot interrupt synchronous analysis or library calls that do not accept a signal; some older tools still lack cooperative checkpoints. | Continue adding cooperative checkpoints to long-running tool loops; document remaining uninterruptible work and test each high-impact boundary. | IDENTIFIED |
| CR-006 | P2 | Tool panel option-change lifecycle | A deferred run and Playwright's fake clock reproduced completion against changed options during the 220 ms debounce. The option-change handler now aborts and invalidates the run immediately. | Active work was only cancelled when the debounced replacement run started. | Keep the deterministic option-change race test and verify through the full browser suite. | LOCALLY TESTED |
| CR-007 | P2 | PDF.js loading and page operations | `pdf-to-text` now checks before file reads, destroys its loading task on abort, checks after page/text awaits, suppresses stale results, and destroys the loaded document in `finally`. Mocked cancellation tests cover abort during load and late text completion. | PDF.js load/getPage/text calls do not accept an AbortSignal; cancellation is cooperative at await boundaries, not instantaneous. | Retain the limitation and expand browser coverage for real PDF.js resource cleanup. | LOCALLY TESTED |

## Coverage and verification

- Baseline `npm run typecheck`: passed.
- Baseline `npm test`: 24 files, 182 tests passed.
- Focused post-fix checks: cancellation contract, worker isolation, worker-client, and PDF robustness — 4 files, 48 tests passed.
- Current cancellation regression batch: 5 files, 60 tests passed, including deferred text/PDF reads, registry coverage, PDF.js task cleanup, cancellation during PDF page copying, and pre-aborted BibTeX/citation/reference file reads.
- Final `npm run typecheck`: passed.
- Final full unit suite: 27 files, 229 tests passed. (One earlier full run under heavy external CPU load failed only the wall-clock `text-diff` performance assertion at 3.3 s vs its 2 s bound; the isolated file ran in 194 ms and two subsequent full runs passed. The assertion is unchanged.)
- Final root `npm run build` and `npm run build -- --base=/TextPolish/`: passed; existing large-chunk advisory remains.
- Final full Playwright suite (Chromium): 46 tests passed against the root build, including the new stale-tab regression.
- Final Playwright suite against the `/TextPolish/` Pages build (`VITE_BASE=/TextPolish/`): 46 tests passed.
- Final `npm audit --omit=dev`: 0 production dependency vulnerabilities. `npm ci` reports 3 advisories including development dependencies (1 moderate, 2 critical); dependency changes are outside this stage.
- GitHub Actions: no run exists for the sprint commits yet; CI only triggers on pushes to `main` or pull requests targeting `main`. The consolidated PR will trigger CI; its exact status must be read from that run and is not claimed here.
- No confirmed P0/P1 defect was established. PDF regression tests verify page counts/order/rotation and metadata-removal output integrity; browser coverage exercises the 26-tool product shell, workflow discovery, PDF preview, offline operation, all locales/themes, career/academic/template workflows, and the multi-file original-document viewer.
- No dependency, storage schema/key, tool ID, route, locale, theme, CSP, service-worker (`ignoreVary: true` untouched), or deployment-base changes are part of the fixes; `public/sw.js`, `vite.config.ts`, and the storage layer were not modified.

## Next-major reliability audit (2026-12-11)

**Branch:** `fix/next-major-reliability-audit` (based on `main` at `57ce738eba80ce5100537c4319d95fcc05eb9312` plus the preserved PR #1 carry-forward docs commit).

### Confirmed and fixed

| ID | Severity | Area | Evidence | Correction | Status |
|---|---|---|---|---|---|
| CR-013 | P2 | Structured DOCX exports (`resume-studio`, `cover-letter-studio`, `academic-formatter`, `template-studio`) via `createStructuredDocxBlob` | Both writers were inspected after unzipping their output. The structured writer declared the `.rels` default part as `application/vnd.openxmlformats-officedocument.relationships+xml`; the simple citation writer used the OPC-correct `application/vnd.openxmlformats-package.relationships+xml`. The regression test failed against the old value and passes after correction. | Use the OPC package relationships content type for the `.rels` default extension, matching the simple writer and `[Content_Types].xml` semantics. | IMPLEMENTED, LOCALLY TESTED |

### Audited and not confirmed as shipping defects

- **Readability sentence counts** treat decimals and abbreviations (e.g. `3.14`, `Dr.`) as sentence boundaries. This is an accuracy limitation of the English heuristic, not a crash/data-loss defect; thresholds and existing tests were left unchanged.
- **Preview text decoding** uses `Blob.text()` (UTF-8) in two viewer paths. All app-generated text outputs are created as UTF-8 and Submission-pack entries are written with `strToU8`, so no reproducible mojibake path was found. Uploaded text originals go through `readTextFromFile`, which handles UTF-16 BOMs.
- **CSV import with quoted embedded newlines** is not supported because rows are split on newlines before quote parsing. The app's own CSV export neutralises newlines inside cells, so exported→imported round-trips are safe; multiline third-party CSV remains a documented limitation rather than a confirmed app defect.
- Recents/IndexedDB failures are caught and fall back to an empty list or in-memory state; no data-loss or unhandled-rejection path was reproduced in the persistence code.
- No P0/P1 defect was established across the 26 tools, 6 workspaces, 7 locales, 5 themes + System, live preview, workers, ZIP limits, CSP, PWA shell, or `/TextPolish/` base path.

### Coverage gaps

- Playwright is configured for Chromium only; Firefox and WebKit were not run and are not claimed.
- No CI run exists for this branch yet; CI will be triggered by the consolidated PR and its result must be read from that run.
- Browser coverage does not exercise every tool option combination; the audit combined unit/regression tests with targeted manual inspection.

### Verification (this sprint)

- Baseline `npm run typecheck`: passed. Baseline `npm test`: 27 files, 230 tests passed.
- `npm ci`: completed; 3 advisories are development-only (1 moderate, 2 critical).
- `npm run typecheck` after the fix: passed.
- `npm test` after the fix: 27 files, 231 tests passed.
- Root `npm run build`: passed (existing large-chunk advisory remains).
- `VITE_BASE=/TextPolish/ npm run build`: passed; built HTML and service worker use the `/TextPolish/` base and a content-hashed cache name.
- Playwright (Chromium) against the root build: 46 passed.
- Playwright (Chromium) against the `/TextPolish/` build: 46 passed.
- `npm audit --omit=dev`: 0 production dependency vulnerabilities.
- No tool ID/route, workspace ID, locale, theme, DOM contract, storage key/schema, CSP, sanitizer, ZIP limit, `ignoreVary: true`, or client-side-only processing change is part of this fix.

## Sprint 2 reliability and security audit (2026-12-11)

**Branch:** `fix/critical-reliability-sprint-2` (based on `origin/main` at `87939b1493554e0cafd4cabaee00a06a2560922a`).
**Scope:** cancellation/async, memory and large files, PDF correctness, file/preview security, all 26 tools, cross-browser/accessibility, PWA/offline, and dependencies. Only reproducible defects were changed.

### Confirmed and fixed

| ID | Severity | Area | Evidence | Correction | Status |
|---|---|---|---|---|---|
| CR-014 | P2 | PDF navigator in the original-file and result previews, Firefox | At a 700px viewport after zooming to 150%, `.pdf-nav-shell` measured 1834px inside a 676px card, placing the `Fit width` button at x≈1646 outside the viewport and clipped by `overflow: hidden`. Playwright Firefox could not click it (`element is outside of the viewport`). Chromium measured 626px for the same shell. | Force a zero-min grid track on `.pdf-nav-shell` (`minmax(0, 1fr)`) with `min-width: 0; max-width: 100%`, keeping horizontal scrolling inside `.pdf-canvas-viewport` so the toolbar is never clipped. | IMPLEMENTED, LOCALLY TESTED |

The regression in `e2e/live-preview-zoom.spec.ts` asserts both that the shell is no wider than its card and that the Fit width button's right edge is inside the 700px viewport before it is clicked.

### Audited and not confirmed as shipping defects

- **BibTeX `O(n²)` duplicate scan** (`bibtex-cleaner`) and **reference near-duplicate scan** (`reference-sorter`) are synchronous and have no yield points, but both execute in the request-owned processing worker. Cancelling a run terminates that worker, so the UI thread is not blocked; no main-thread freeze or cross-request cancellation was reproduced.
- **PDF metadata sanitisation** (`sanitizePdfMetadata`) walks every indirect object synchronously, but it runs in the processing worker and its existing metadata-removal tests confirm the Info dictionary, XMP packets, embedded files, identifiers, and unreachable objects are removed. No data leak or failure was reproduced.
- **`parsePageRange` duplicates** are intentional for `extract-pages` (a user may request a page twice). `reorder-pages` independently rejects duplicates and missing pages unless `allowSubset` is set; no silent page loss was found.
- **PDF correctness** was re-checked for merge, extract, rotate/delete, split, reorder, images-to-PDF, PDF-to-text, submission pack, and structured PDF rendering: page counts/order/rotation, metadata stripping, Unicode warnings, and ZIP limits behave as documented.
- **Preview security** was re-checked: preview HTML still passes through the sanitizer, object URLs and PDF handles are destroyed on rerender/teardown, and ZIP inspection stays within its configured ratio/entry limits.
- **Storage and PWA**: favourites/recents/IndexedDB failures remain caught with in-memory fallback; service-worker cache versioning, `ignoreVary: true`, and the `/TextPolish/` scope derivation are unchanged and passed offline tests.
- **No P0 or P1 defect was established** in the 26 tools, 6 workspaces, 7 locales, 5 themes + System, CSP (`connect-src 'none'`), client-side-only processing, or dependency surface.

### Coverage gaps and limitations

- The repository has no GitHub Actions workflow file; cross-browser runs below were executed manually on installed browsers. The default Playwright config remains Chromium-only, so `npm run test:e2e` alone does not exercise Firefox or WebKit.
- Firefox initially produced three timeout-only failures when run with two workers under load (ATS analysis, a rotated-output canvas, and a service-worker reload); each passed in isolation, and the full suite passed 46/46 with `--workers=1`. This is treated as a local load limitation, not a product defect.
- Browser coverage still does not exercise every option combination of every tool; unit/regression tests and targeted PDF fixtures cover the boundaries.

### Verification (Sprint 2)

- `npm ci`: completed; 3 advisories are development-only (1 moderate in `@vitest/mocker`, 2 critical in `tinypool`). `npm audit --omit=dev`: 0 production vulnerabilities. No dependency versions were changed because the only fix path is a breaking Vitest major upgrade.
- `npm run typecheck`: passed.
- `npm test`: 27 files, 231 tests passed.
- Root `npm run build`: passed (existing large-chunk advisory remains).
- `VITE_BASE=/TextPolish/ npm run build`: passed.
- Playwright Chromium against the `/TextPolish/` build: 46 passed.
- Playwright Firefox against the `/TextPolish/` build (`--workers=1`): 46 passed, including the CR-014 regression.
- Playwright WebKit against the root build (`--workers=1`): 46 passed.
- No tool ID/route, workspace ID, locale, theme, DOM contract, storage key/schema, CSP, sanitizer, ZIP limit, service-worker behaviour, `ignoreVary: true`, deployment base, or client-side-only processing contract was changed.
- No P0/P1 defect was found or claimed. CR-014 is the only code change in this sprint.
