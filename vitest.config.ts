import { defineConfig } from 'vitest/config';

// Some tests check every valid value set, which is slow on a busy machine.
export default defineConfig({ test: { testTimeout: 30000 } });
