// Bundles the quiz server into lib/index.js: the functions in src/ and the pure quiz engine from ../src/quiz
// (one source of truth). firebase-functions and firebase-admin stay outside the bundle and are installed
// from package.json when the owner deploys.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'lib/index.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
  sourcemap: true,
  logLevel: 'warning',
});
