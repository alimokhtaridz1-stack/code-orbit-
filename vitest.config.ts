import { defineConfig } from 'vitest/config';
import { RELEASE_SETTING_NAMES } from './src/config.ts';

// Unit tests by default: Playwright runs tests/e2e.
// The database tests in tests/rules need the Firestore emulator, so they are included only inside
// `firebase emulators:exec` (npm run test:rules), which sets FIRESTORE_EMULATOR_HOST and runs
// vitest with `--dir tests/rules`. Include patterns are relative to that folder.
// Some tests check every valid value set, which is slow on a busy machine.
const include = process.env.FIRESTORE_EMULATOR_HOST ? ['**/*.test.ts'] : ['tests/unit/**/*.test.ts'];

// With the emulators, release values (set for a real build, .env.production.local) are blanked: in Vitest import.meta.env
// reads process.env, and a real VITE_FUNCTIONS_REGION would send quiz server calls to a region the emulated
// server does not use. With the Auth emulator running too (npm run test:data, test:functions), the data
// modules use the emulators.
const blankRelease = Object.fromEntries(RELEASE_SETTING_NAMES.map((name) => [name, '']));
const env = process.env.FIREBASE_AUTH_EMULATOR_HOST
  ? { ...blankRelease, VITE_USE_EMULATORS: 'true', VITE_FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? '', VITE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST }
  : process.env.FIRESTORE_EMULATOR_HOST ? blankRelease : {};

export default defineConfig({ test: { include, env, exclude: ['**/node_modules/**', 'tests/e2e/**', '**/e2e/**'], testTimeout: 30000 } });
