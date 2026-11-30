import { defineConfig } from '@playwright/test';

// A fixed port that is not Vite's usual one. The run stops if something else already uses it.
const PORT = 5183;
const baseURL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.ts',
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
  webServer: {
    command: `npx vite --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `${baseURL}/review.html`,
    reuseExistingServer: false,
  },
});
