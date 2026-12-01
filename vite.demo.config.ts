import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

// Class demo build: one static page, no Firebase. Output goes to dist-demo/.
export default defineConfig({
  base: './',
  plugins: [preact()],
  build: { assetsInlineLimit: 10_000_000, outDir: 'dist-demo', emptyOutDir: true, rollupOptions: { input: { index: 'demo.html' } } },
});
