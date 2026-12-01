// Browser tests against the local emulators: `npm run test:e2e -- [test names]`.
// 1. Builds the site in emulator mode (made-up project demo-code-orbit, never a real one), and the quiz server.
// 2. Starts the Auth, Firestore and Functions emulators and, inside them, runs Playwright with the given test names.
//    Playwright serves the build at http://127.0.0.1:4173/ like Firebase Hosting (scripts/serve-hosting.mjs).
// review.spec.ts is left out: `npm run test:ui` runs it against the development server.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = (name) => path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name);

/** Quotes one argument for the shell that `firebase emulators:exec` uses. */
function quote(arg) {
  if (/^[A-Za-z0-9._\/=:-]+$/.test(arg)) return arg;
  if (process.platform === 'win32') return `"${arg.replace(/"/g, '\\"')}"`;
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

function run(command, args, env) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env }, shell: process.platform === 'win32' });
    child.on('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
    child.on('error', (error) => {
      console.error(error.message);
      resolve(1);
    });
  });
}

const names = process.argv.slice(2);
// Release values are blanked, so the emulator build is the same everywhere (its privacy page says it is not ready).
const RELEASE_VALUES = [
  'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID',
  'VITE_FUNCTIONS_REGION', 'VITE_PRIVACY_CONTACT', 'VITE_DATA_LOCATION', 'VITE_RETENTION_PERIOD',
];
const emulatorBuild = { VITE_USE_EMULATORS: 'true', ...Object.fromEntries(RELEASE_VALUES.map((name) => [name, ''])) };

let code = await run(bin('vite'), ['build', '--logLevel', 'warn'], emulatorBuild);
if (code === 0) code = await run('npm', ['--prefix', 'functions', 'run', 'build']);
if (code === 0) {
  const playwright = ['npx', 'playwright', 'test', ...names].map(quote).join(' ');
  code = await run(
    bin('firebase'),
    ['emulators:exec', '--project', 'demo-code-orbit', '--only', 'auth,firestore,functions', playwright],
    { ...emulatorBuild, CODE_ORBIT_E2E: 'true' },
  );
}
process.exit(code);
