import { defineConfig } from '@playwright/test';

// Two kinds of run:
// - `npm run test:ui`: review.spec.ts against the Vite development server, on a fixed port that is not Vite's
//   usual one. The run stops if something else already uses it.
// - `npm run test:e2e` (scripts/test-e2e.mjs sets CODE_ORBIT_E2E): every other test, against the emulator build
//   served at http://127.0.0.1:4173/code-orbit/ like a site in a subfolder (BASE_PATH changes the subfolder),
//   inside `firebase emulators:exec`.
const e2e = process.env.CODE_ORBIT_E2E === 'true';
const PORT = e2e ? 4173 : 5183;
const parts = (process.env.BASE_PATH ?? '/code-orbit/').split('/').filter(Boolean);
const base = e2e && parts.length > 0 ? `/${parts.join('/')}/` : '/';
const baseURL = `http://127.0.0.1:${PORT}${base}`;

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.ts',
  testIgnore: e2e ? '**/review.spec.ts' : undefined,
  fullyParallel: true,
  workers: 2, // more browsers at once make the dev server too slow
  forbidOnly: true,
  retries: 0,
  reporter: 'list',
  timeout: 60_000,
  expect: { timeout: 15_000 }, // the first page is slow while Vite prepares the files
  // The installed Chrome, so no browser is downloaded. Where there is no Chrome,
  // PW_CHROMIUM_PATH can point to another Chromium program instead.
  use: process.env.PW_CHROMIUM_PATH
    ? { baseURL, launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH } }
    : { baseURL, channel: 'chrome' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 360, height: 800 }, hasTouch: true } },
  ],
  webServer: e2e
    ? { command: 'node scripts/serve-subpath.mjs', url: baseURL, reuseExistingServer: false }
    : { command: `npx vite --host 127.0.0.1 --port ${PORT} --strictPort`, url: `${baseURL}review.html`, reuseExistingServer: false },
});
