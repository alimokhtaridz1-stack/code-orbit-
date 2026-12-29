import { defineConfig } from '@playwright/test';
import { emulatorHosts } from './src/config.ts';

// Two kinds of run:
// - `npm run test:ui`: review.spec.ts against the Vite development server, on a fixed port that is not Vite's
//   usual one. The run stops if something else already uses it.
// - `npm run test:e2e` (scripts/test-e2e.mjs sets CODE_ORBIT_E2E): every other test, against the emulator build
//   served at http://127.0.0.1:4173/ like Firebase Hosting serves it (scripts/serve-hosting.mjs: the headers and
//   Content-Security-Policy from firebase.json, cleanUrls), inside `firebase emulators:exec`. Only that test server
//   adds the emulator addresses to the pages' connect-src.
const e2e = process.env.CODE_ORBIT_E2E === 'true';
const PORT = e2e ? 4173 : 5183;
const baseURL = `http://127.0.0.1:${PORT}/`;
const emulators = Object.values(emulatorHosts(process.env)).map((host) => `http://${host}`).join(' ');

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.ts',
  testIgnore: e2e ? '**/review.spec.ts' : undefined,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 1, // avoid competing with the local Java emulators
  forbidOnly: true,
  retries: 0,
  reporter: 'list',
  timeout: 120_000,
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
    ? { command: 'node scripts/serve-hosting.mjs', url: baseURL, reuseExistingServer: false, env: { EMULATOR_ORIGINS: emulators } }
    : {
        command: `npx vite --host 127.0.0.1 --port ${PORT} --strictPort`,
        url: `${baseURL}review.html`,
        reuseExistingServer: false,
        // Review also opens the public pages. Keep their Firebase initialization local.
        env: { VITE_USE_EMULATORS: 'true' },
      },
});
