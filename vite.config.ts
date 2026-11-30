import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { resolve } from 'node:path';
import { APP_NAME } from './src/config.ts';

// Replaces %APP_NAME% in the HTML pages so the name lives only in src/config.ts.
function appNameInTitle(): Plugin {
  return {
    name: 'app-name-in-title',
    transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', APP_NAME),
  };
}

export default defineConfig({
  base: './',
  plugins: [preact(), appNameInTitle()],
  build: {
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
