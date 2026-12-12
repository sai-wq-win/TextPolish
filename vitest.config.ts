import { defineConfig } from 'vitest/config';
import { pdfjsCmaps } from './scripts/vite-pdfjs-cmaps';
export default defineConfig({
  plugins: [pdfjsCmaps()],
  test: { include: ['src/**/*.test.ts'], exclude: ['e2e/**', 'node_modules/**'], maxWorkers: 2 }
});
