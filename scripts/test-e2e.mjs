// Browser tests against the local emulators: `npm run test:e2e -- [test names]`.
// 1. Builds the site in emulator mode (made-up project demo-code-orbit, never a real one), and the quiz server.
// 2. Starts the Auth, Firestore and Functions emulators and, inside them, runs Playwright with the given test names.
//    Playwright serves the build at http://127.0.0.1:4173/ like Firebase Hosting (scripts/serve-hosting.mjs).
// review.spec.ts is left out: `npm run test:ui` runs it against the development server.
// The steps are in scripts/e2e-steps.mjs. They run with no shell, so they work the same on Windows.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { e2eSteps } from './e2e-steps.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function run({ command, args, cwd, env }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env }, shell: false });
    child.on('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
    child.on('error', (error) => {
      console.error(error.message);
      resolve(1);
    });
  });
}

let code = 0;
for (const step of e2eSteps({ root, platform: process.platform, names: process.argv.slice(2), node: process.execPath })) {
  code = await run(step);
  if (code !== 0) {
    console.error(`test:e2e stopped: could not ${step.label}.`);
    break;
  }
}
process.exit(code);
