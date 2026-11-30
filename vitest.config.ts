import { defineConfig } from 'vitest/config';

// Unit tests by default: Playwright runs tests/e2e.
// The database tests in tests/rules need the Firestore emulator, so they are included only inside
// `firebase emulators:exec` (npm run test:rules), which sets FIRESTORE_EMULATOR_HOST and runs
// vitest with `--dir tests/rules`. Include patterns are relative to that folder.
// Some tests check every valid value set, which is slow on a busy machine.
const include = process.env.FIRESTORE_EMULATOR_HOST ? ['**/*.test.ts'] : ['tests/unit/**/*.test.ts'];

export default defineConfig({ test: { include, exclude: ['**/node_modules/**', 'tests/e2e/**', '**/e2e/**'], testTimeout: 30000 } });
