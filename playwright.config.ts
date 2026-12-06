import { defineConfig } from '@playwright/test';

// Match the base path used by the build under test. Defaults to / for local
// runs; CI can set VITE_BASE=/TextPolish/ to test the GitHub Pages build.
function normalizeBase(raw?: string): string {
  const trimmed = (raw || '/').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withLead = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLead.endsWith('/') ? withLead : `${withLead}/`;
}

const basePath = normalizeBase(process.env.VITE_BASE);
const origin = 'http://127.0.0.1:4173';
const baseURL = `${origin}${basePath}`;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: {
    baseURL,
    acceptDownloads: true
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    env: {
      VITE_BASE: basePath
    }
  }
});
