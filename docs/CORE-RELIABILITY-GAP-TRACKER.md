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
| CR-005 | P2 | The 15 tools listed in CR-001 | Pre-aborted work is blocked and results are fenced, but the shared registry wrapper cannot interrupt an already-running legacy tool that never checks its signal. The prior audit found no cooperative checkpoints in these implementations. | Long file reads, synchronous analysis, or exports may continue consuming CPU/memory after the panel closes; currently not reproduced as a user-visible output leak. | Add deterministic in-flight tests and cooperative checkpoints to long loops/helpers in small tool batches; document uninterruptible library calls and post-await checks. | IDENTIFIED |
| CR-006 | P2 | Tool panel option-change lifecycle | `scheduleRun()` debounces for 220 ms and the active controller is aborted when the next run starts. This is confirmed by source inspection, not yet by a controlled browser reproduction. | The active run can continue during the debounce window. | Characterize with a deferred tool result and fake timers, then invalidate/abort on the option event if stale completion is confirmed. | IDENTIFIED |
| CR-007 | P2 | PDF.js loading and page operations | `pdf-to-text` has per-page checks and destroys a loaded document in `finally`; PDF.js load/getPage/text calls do not accept the signal. Pre-aborted probes confirm the PDF file is read/loaded before rejection in existing tool-level paths. In-flight cleanup was not verified. | Library operations are not directly abort-aware; cleanup after an abort at each await boundary needs deterministic tests. | Test load/page cancellation and destruction in browser-compatible mocks; add post-await guards where appropriate. | IDENTIFIED |

## Coverage and verification

- Baseline `npm run typecheck`: passed.
- Baseline `npm test`: 24 files, 182 tests passed.
- Focused post-fix checks: cancellation contract, worker isolation, worker-client, and PDF robustness — 4 files, 48 tests passed.
- Post-fix `npm run typecheck`: passed.
- Post-fix `npm run build`: passed; existing large-chunk advisory remains.
- Post-fix `npm run build -- --base=/TextPolish/`: passed; existing large-chunk advisory remains.
- Full Playwright regression suite: 44 tests passed (Chromium). After the final cancellation-error refactor, the panel-close cancellation case passed at `/` and a PDF merge/offline scenario passed at `/TextPolish/` (2 focused tests).
- `npm audit --omit=dev`: 0 production dependency vulnerabilities. `npm ci` reports 3 total advisories including development dependencies (1 moderate, 2 critical); dependency changes are outside this stage.
- No confirmed P0/P1 defect has been established from the reproduction performed so far. Existing PDF tool regression tests verify page counts/order/rotation and metadata-removal output integrity; browser coverage includes the 26-tool product shell, workflow discovery, PDF preview, offline operation, all locales/themes, and career/academic/template workflows. Additional tool-by-tool edge/output validation remains in scope.
- No dependency, storage schema/key, tool ID, route, locale, theme, CSP, service-worker, or deployment-base changes are part of the current fixes.
