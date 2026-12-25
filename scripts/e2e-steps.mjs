// The steps of `npm run test:e2e` (scripts/test-e2e.mjs), kept apart so a unit test can check them for Windows too.
// Each step runs Node with the tool's own script and no shell. On Windows, `shell: true` joined the arguments
// with spaces, so the Playwright command reached firebase as several arguments and a folder with a space broke.
import path from 'node:path';

// Release values are blanked, so the emulator build is the same everywhere (its privacy page says it is not ready).
const RELEASE_VALUES = [
  'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID',
  'VITE_FUNCTIONS_REGION', 'VITE_PRIVACY_CONTACT', 'VITE_DATA_LOCATION', 'VITE_RETENTION_PERIOD',
];
const EMULATOR_BUILD = { VITE_USE_EMULATORS: 'true', ...Object.fromEntries(RELEASE_VALUES.map((name) => [name, ''])) };

/**
 * Quotes one argument for the shell that `firebase emulators:exec` runs its script in: cmd.exe on Windows, sh
 * elsewhere. cmd.exe has no safe way to pass some characters inside quotes, so those are refused on Windows.
 */
export function quoteArg(arg, platform) {
  if (/^[A-Za-z0-9._\/=:,-]+$/.test(arg)) return arg;
  if (platform === 'win32') {
    if (/["%^&|<>!]/.test(arg)) throw new Error(`On Windows a test name cannot contain " % ^ & | < > or !: ${arg}`);
    return `"${arg}"`;
  }
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

/** The three steps, each as Node + script + arguments, a folder and extra environment values. */
export function e2eSteps({ root, platform, names, node }) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const playwright = ['npx', 'playwright', 'test', ...names].map((arg) => quoteArg(arg, platform)).join(' ');
  return [
    {
      label: 'build the site',
      command: node,
      args: [p.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'warn'],
      cwd: root,
      env: EMULATOR_BUILD,
    },
    { label: 'build the quiz server', command: node, args: ['build.mjs'], cwd: p.join(root, 'functions'), env: {} },
    {
      label: 'run the browser tests',
      command: node,
      args: [
        p.join(root, 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js'),
        'emulators:exec', '--project', 'demo-code-orbit', '--only', 'auth,firestore,functions,storage', playwright,
      ],
      cwd: root,
      env: { ...EMULATOR_BUILD, CODE_ORBIT_E2E: 'true' },
    },
  ];
}
