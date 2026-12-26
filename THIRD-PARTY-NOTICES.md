# Third-Party Notices

Origin's own original code and content are licensed under **PolyForm Noncommercial License 1.0.0** (see [`LICENSE`](./LICENSE) and [`NOTICE.md`](./NOTICE.md)). That license applies **only** to Origin's original work.

Every third-party library and bundled asset listed below remains governed exclusively by its own license. Full license texts for npm dependencies are retained in their upstream repositories and installed `node_modules/` packages.

---

## Dual-Licensed Dependency Elections

### `citeproc` (`2.4.63`)
- **Upstream:** <https://github.com/juris-m/citeproc-js>
- **Upstream License Field:** `CPAL-1.0 OR AGPL-1.0` (`LICENSE` offers CPAL-1.0 or later, or AGPL-3.0 or later)
- **Elected License:** **`CPAL-1.0`** (bundled unmodified; **not** AGPL)
- **Verbatim Copyright Notice (`node_modules/citeproc/LICENSE`):**
  > `Copyright (c) 2009-2019 Frank Bennett`

### `jszip` (`3.10.2`, transitive via `mammoth`)
- **Upstream:** <https://github.com/Stuk/jszip>
- **Upstream License Field:** `(MIT OR GPL-3.0-or-later)`
- **Elected License:** **`MIT`** (**not** GPL-3.0-or-later)
- **Copyright Notice (`node_modules/jszip/LICENSE.markdown`):**
  > `Copyright (c) 2009-2016 Stuart Knightley, David Duponchel, Franz Buchinger, António Afonso`

---

## Direct Production Dependencies

| Package | Version | License | Copyright Notice | Upstream |
|---|---|---|---|---|
| `pdfjs-dist` | `4.10.38` | `Apache-2.0` | Mozilla PDF.js contributors (`node_modules/pdfjs-dist/LICENSE`) | <https://github.com/mozilla/pdf.js> |
| `pdf-lib` | `1.17.1` | `MIT` | `Copyright (c) 2019 Andrew Dillon` | <https://github.com/Hopding/pdf-lib> |
| `mammoth` | `1.13.0` | `BSD-2-Clause` | `Copyright (c) 2013, Michael Williamson` | <https://github.com/mwilliamson/mammoth.js> |
| `fflate` | `0.8.3` | `MIT` | `Copyright (c) 2026 Arjun Barrett` | <https://github.com/101arrowz/fflate> |

---

## Transitive Production Dependencies (`package-lock.json`)

| Package | Version | SPDX License |
|---|---|---|
| `@napi-rs/canvas` | `0.1.100` | `MIT` |
| `@napi-rs/canvas-android-arm64` | `0.1.100` | `MIT` |
| `@napi-rs/canvas-darwin-arm64` | `0.1.100` | `MIT` |
| `@napi-rs/canvas-darwin-x64` | `0.1.100` | `MIT` |
| `@napi-rs/canvas-linux-arm-gnueabihf` | `0.1.100` | `MIT` |
| `@napi-rs/canvas-linux-arm64-gnu` | `0.1.100` | `MIT` |
| `@napi-rs/canvas-linux-arm64-musl` | `0.1.100` | `MIT` |
| `@napi-rs/canvas-linux-riscv64-gnu` | `0.1.100` | `MIT` |
| `@napi-rs/canvas-linux-x64-gnu` | `0.1.100` | `MIT` |
| `@napi-rs/canvas-linux-x64-musl` | `0.1.100` | `MIT` |
| `@napi-rs/canvas-win32-arm64-msvc` | `0.1.100` | `MIT` |
| `@napi-rs/canvas-win32-x64-msvc` | `0.1.100` | `MIT` |
| `@pdf-lib/standard-fonts` | `1.0.0` | `MIT` |
| `@pdf-lib/upng` | `1.0.1` | `MIT` |
| `@xmldom/xmldom` | `0.8.15` | `MIT` |
| `argparse` | `1.0.10` | `MIT` |
| `base64-js` | `1.5.1` | `MIT` |
| `core-util-is` | `1.0.3` | `MIT` |
| `dingbat-to-unicode` | `1.0.2` | `BSD-2-Clause` |
| `duck` | `0.1.12` | `BSD` |
| `immediate` | `3.0.6` | `MIT` |
| `inherits` | `2.0.4` | `ISC` |
| `isarray` | `1.0.0` | `MIT` |
| `lie` | `3.3.0` | `MIT` |
| `lop` | `0.4.2` | `BSD-2-Clause` |
| `option` | `0.2.4` | `BSD-2-Clause` |
| `pako` | `1.0.11` | `(MIT AND Zlib)` |
| `process-nextick-args` | `2.0.1` | `MIT` |
| `readable-stream` | `2.3.8` | `MIT` |
| `safe-buffer` | `5.1.2` | `MIT` |
| `setimmediate` | `1.0.5` | `MIT` |
| `sprintf-js` | `1.0.3` | `BSD-3-Clause` |
| `string_decoder` | `1.1.1` | `MIT` |
| `tslib` | `1.14.1` | `0BSD` |
| `underscore` | `1.13.8` | `MIT` |
| `util-deprecate` | `1.0.2` | `MIT` |
| `xmlbuilder` | `10.1.1` | `MIT` |

---

## Bundled Fonts (`src/assets/fonts/`)

All bundled font files (`geist-latin-wght-normal.woff2`, `geist-mono-latin-wght-normal.woff2`, `newsreader-latin-wght-normal.woff2`, `newsreader-latin-wght-italic.woff2`) are licensed under the **SIL Open Font License, Version 1.1 (`OFL-1.1`)**. Full license text: [`src/assets/fonts/OFL-1.1.txt`](./src/assets/fonts/OFL-1.1.txt).

- **Newsreader:** `Copyright 2020 The Newsreader Project Authors (http://github.com/productiontype/Newsreader)`
- **Geist & Geist Mono:** `Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font)`
