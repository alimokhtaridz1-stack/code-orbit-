import { defineConfig } from 'vitest/config';

// Unit tests only: Playwright runs tests/e2e.
// Some tests check every valid value set, which is slow on a busy machine.
export default defineConfig({ test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30000 } });
