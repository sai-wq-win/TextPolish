# TextPolish 1.1 — Seven-Language Internationalization & RTL Audit Report

- **Branch:** `feat/textpolish-1.1-major-delivery`
- **Audited locales (`7`):** `en` (English, LTR), `ja` (Japanese, LTR), `ko` (Korean, LTR), `zh-CN` (Simplified Chinese, LTR), `ar` (Arabic, RTL), `fr` (French, LTR), `es` (Spanish, LTR)
- **Automated coverage:** `src/i18n/i18n.test.ts`, `src/tools/discovery.test.ts`, `e2e/workspace.spec.ts`, `e2e/chunk1-accessibility.spec.ts`, `e2e/chunk2-discovery.spec.ts`, `e2e/chunk6-final-qa.spec.ts`

## 1. Key Parity & Anti-Fallback Verification

- All 7 dictionary files (`en.ts`, `ja.ts`, `ko.ts`, `zh-CN.ts`, `ar.ts`, `fr.ts`, `es.ts`) are validated programmatically in `src/i18n/i18n.test.ts` for:
  - **100% key parity** (zero missing keys and zero orphan extra keys against `en.ts`)
  - **Non-empty values** across every single key
  - **Exact placeholder token alignment** (`{count}`, `{name}`, `{limit}`, `{days}`, etc.)
  - **All 26 tools** (`tool.<id>.name` and `tool.<id>.desc`), including the 8 new TextPolish 1.1 studios (`ats-analyzer`, `resume-studio`, `cover-letter-studio`, `application-tracker`, `academic-formatter`, `reference-audit`, `research-audit`, `template-studio`), have localized non-English descriptions (`en` fallback leak check passes).
  - Readability continues to explicitly warn `(English only)` in all 7 locales.

## 2. Locale-Aware Numbers, Relative Times & Dates

- Added `formatLocaleNumber()` (`Intl.NumberFormat(locale)`) and `formatLocaleDate()` (`Intl.DateTimeFormat(locale, { dateStyle: 'medium' })`) in `src/i18n/index.ts`.
- Replaced raw host `.toLocaleString()` calls in:
  - `src/main.ts` (`goals.wordsSelected` live progress readout)
  - `src/tools/count-words.ts` (word/character/sentence/section/limit counts)
  - `src/tools/limit-checker.ts` (measured counts & limit deltas)
  - `src/tools/readability.ts` (word & sentence totals)
- Relative timestamps in Recent Work continue formatting via localized keys (`recent.justNow`, `minutesAgo`, `hoursAgo`, `daysAgo`).

## 3. Arabic RTL Layout & CJK Typography

- Switching to Arabic sets `<html lang="ar" dir="rtl">` consistently across landing (`/`), workspace (`/app/`), static pages, and generated tool guide pages (`/tools/<slug>/`).
- CSS uses logical properties (`inset-inline-start`, `inset-inline-end`, `padding-inline-end`, `border-inline-start`, `text-align: start`, `margin-inline`) across workbench cards, favourite star buttons, slide-over result panels, and Chunk 3–5 studio previews/tables.
- CJK wrapping enforces `overflow-wrap: break-word` and `line-break: strict` cleanly (`layout.css:2638-2647`).
- Word counting handles Han/Hiragana/Katakana characters individually while tokenizing Latin, accented French/Spanish, Korean Hangul spacing, and Arabic words cleanly (`src/utils/format.ts`).

## 4. Native Speaker Review Status & Recommendations

| Locale | Direction | Key Parity | Script / Numeral Rendering | Status & Follow-up Note |
| --- | --- | --- | --- | --- |
| `en` | LTR | 100% | `Intl.NumberFormat('en')` | Authoritative baseline. |
| `ja` | LTR | 100% | `Intl.NumberFormat('ja')`, bundled PDF.js CMaps | All 26 tools + 6 workflows translated; native proofreading pass recommended on technical career/research labels before public release notes. |
| `ko` | LTR | 100% | `Intl.NumberFormat('ko')`, bundled PDF.js CMaps | All 26 tools + 6 workflows translated; native review recommended for studio phrasing consistency. |
| `zh-CN` | LTR | 100% | `Intl.NumberFormat('zh-CN')`, bundled PDF.js CMaps | All 26 tools + 6 workflows translated; native review recommended on academic formatting terminology. |
| `ar` | RTL | 100% | RTL verified at 390px, 768px & desktop across Chromium, Firefox, WebKit | All 26 tools + 6 workflows translated and verified in headless RTL layout tests; native copyedit recommended for idiomatic tone. |
| `fr` | LTR | 100% | `Intl.NumberFormat('fr')` | All 26 tools + 6 workflows translated; native review recommended for typography spacing rules. |
| `es` | LTR | 100% | `Intl.NumberFormat('es')` | All 26 tools + 6 workflows translated; native review recommended for regional vs neutral Spanish register. |
