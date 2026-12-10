# OriginLocal3 Core Reliability Gap Tracker

**Sprint branch:** `fix/core-reliability-sprint`
**Baseline:** `e44ef3104edae9ea6c22dacd9f47bef6dc5ff0ab` (`origin/main`, fetched 2026-12-10)
**Scope:** Confirmed, reproducible reliability defects and risks. This tracker does not treat an unverified risk as a confirmed defect.

Statuses used: `IDENTIFIED`, `REPRODUCED`, `IMPLEMENTED`, `LOCALLY TESTED`, `CI VERIFIED`, `MERGED`, `NOT CONFIRMED`.

## Confirmed findings

| ID | Severity | Affected tools/area | Reproduction / evidence | Root cause | Correction | Regression coverage | Status |
|---|---|---|---|---|---|---|---|
| CR-001 | P2 | 15 tools: `count-words`, `clean-text`, `limit-checker`, `readability`, `redact-helper`, `bibtex-cleaner`, `citation-formatter`, `ats-analyzer`, `resume-studio`, `cover-letter-studio`, `application-tracker`, `academic-formatter`, `reference-audit`, `research-audit`, `template-studio` | Prior characterization against this baseline called each with a valid synthetic fixture and already-aborted signal; each returned successfully. Registry contract tests now verify pre-aborted invocations reject before entering the tool body. | The shared tool contract allowed cancellation, but those implementations did not check the signal before work. | Add a cancellation boundary to every registered tool invocation and reject results if the signal aborts before completion. | `src/tools/cancellation-contract.test.ts` checks every registry entry for a named `AbortError`. | LOCALLY TESTED |
| CR-002 | P2 | `application-tracker`, `template-studio` persistence | Deterministic deferred `File.text()` reads: abort after read starts, then resolve it. Prior behavior resolved and persisted imported state after cancellation. | Import flows awaited file reading and committed to local storage without checking the signal after the await. | Check cancellation on entry and after reads, before persisting imports; ensure abort errors are not converted into validation errors. | Deferred-read tests assert `AbortError` and unchanged records/templates. | LOCALLY TESTED |
| CR-003 | P2 | Shared processing worker: diff, ZIP, ZIP preview | Controlled worker with two pending diff calls: aborting one terminated the shared worker and rejected the unrelated request. | One module-global worker was shared across request IDs; cancelling any request tore down the worker and rejected all pending requests. | Give each request an owned worker lifecycle; clean it up on completion, error, post failure, or abort. | `src/workers/worker-isolation.test.ts` proves one abort leaves the other request alive; existing worker-client and ZIP preview tests pass. | LOCALLY TESTED |
| CR-004 | P3 | Shared cancellation error contract | Existing worker cancellation/helper checks rejected with `Error('Cancelled')` whose name was `Error`, not the documented `AbortError`. | Cancellation helper and worker abort path created generic `Error` objects. | Mark cooperative cancellation errors with `name === 'AbortError'`. | Registry and worker isolation tests assert the name; existing message-based cancellation tests remain green. | LOCALLY TESTED |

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
- Current `npm run typecheck`: passed.
- Current full unit suite: 27 files, 224 tests passed.
- Current `npm run build` and `npm run build -- --base=/TextPolish/`: passed; existing large-chunk advisory remains.
- Current full Playwright regression suite: 45 tests passed (Chromium), including panel-close and option-change cancellation cases.
- Current `npm audit --omit=dev`: 0 production dependency vulnerabilities. `npm ci` reports 3 advisories including development dependencies (1 moderate, 2 critical); dependency changes are outside this stage.
- GitHub Actions: no run exists for the pushed sprint commit; CI only triggers on pushes to `main` or pull requests targeting `main`. No pull request was opened, per sprint instructions.
- No confirmed P0/P1 defect has been established from the reproduction performed so far. Existing PDF tool regression tests verify page counts/order/rotation and metadata-removal output integrity; browser coverage includes the 26-tool product shell, workflow discovery, PDF preview, offline operation, all locales/themes, and career/academic/template workflows. A comprehensive fresh output/edge audit of all 26 tools has not yet been completed and remains in scope.
- No dependency, storage schema/key, tool ID, route, locale, theme, CSP, service-worker, or deployment-base changes are part of the current fixes.
