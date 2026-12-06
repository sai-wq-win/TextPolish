# TextPolish

TextPolish is a privacy-first, offline-capable document toolkit for students, teachers, and researchers. Every tool runs locally inside the browser with a strict Content-Security-Policy (`connect-src 'none'`). Nothing is ever uploaded.

## Requirements

- **Node.js 20.19+** (Node 22 recommended)

## Commands

```bash
# 1. Install dependencies
npm install

# 2. Run unit tests (Vitest)
npm run test

# 3. Generate static tool pages, type-check, and build production site
npm run build

# 4. Preview the production build locally (http://localhost:4173)
npm run preview

# Optional: run the Playwright end-to-end smoke test
npx playwright install chromium
npm run test:e2e
