import { defineConfig } from 'vitest/config';

// Unit tests by default: Playwright runs tests/e2e.
// The database tests in tests/rules need the Firestore emulator, so they are included only inside
// `firebase emulators:exec` (npm run test:rules), which sets FIRESTORE_EMULATOR_HOST and runs
// vitest with `--dir tests/rules`. Include patterns are relative to that folder.
// Some tests check every valid value set, which is slow on a busy machine.
const include = process.env.FIRESTORE_EMULATOR_HOST ? ['**/*.test.ts'] : ['tests/unit/**/*.test.ts'];

// With the Auth emulator running too (npm run test:data), the data modules use the emulators.
const env = process.env.FIREBASE_AUTH_EMULATOR_HOST
  ? { VITE_USE_EMULATORS: 'true', VITE_FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? '', VITE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST }
  : {};

export default defineConfig({ test: { include, env, exclude: ['**/node_modules/**', 'tests/e2e/**', '**/e2e/**'], testTimeout: 30000 } });
