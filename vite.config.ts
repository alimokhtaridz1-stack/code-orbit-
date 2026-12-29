import { defineConfig, loadEnv, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { resolve } from 'node:path';
import { APP_NAME, missingFirebaseSettings, missingFunctionsRegion, missingPrivacySettings, usesEmulators } from './src/config.ts';

// Replaces %APP_NAME% in the HTML pages so the name lives only in src/config.ts.
function appNameInTitle(): Plugin {
  return {
    name: 'app-name-in-title',
    transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', APP_NAME),
  };
}

// A production build stops if a public Firebase setting, the quiz server region or a privacy detail is missing (emulator builds need none:
// their privacy page says it is not ready for real students).
function requireFirebaseSettings(): Plugin {
  return {
    name: 'require-firebase-settings',
    apply: 'build',
    configResolved(config) {
      const env = { ...loadEnv(config.mode, config.envDir || process.cwd(), 'VITE_'), ...config.env };
      if (usesEmulators(env)) return;
      const missing = missingFirebaseSettings(env);
      if (missing.length > 0) {
        throw new Error(`Firebase settings are missing: ${missing.join(', ')}. Add them (for example in .env.production.local) before building, or build with VITE_USE_EMULATORS=true for the local emulators.`);
      }
      if (missingFunctionsRegion(env)) {
        throw new Error('Quiz server region is missing: VITE_FUNCTIONS_REGION. Use the same region as FUNCTIONS_REGION (see SETUP.md).');
      }
      const privacy = missingPrivacySettings(env);
      if (privacy.length > 0) {
        throw new Error(`Privacy details are missing: ${privacy.join(', ')}. Add them (see SETUP.md) before building for real students.`);
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [preact(), appNameInTitle(), requireFirebaseSettings()],
  build: {
    modulePreload: false,
    rollupOptions: {
      // review.html is served by the dev server only.
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        teacher: resolve(import.meta.dirname, 'teacher.html'),
        privacy: resolve(import.meta.dirname, 'privacy.html'),
      },
    },
  },
});
