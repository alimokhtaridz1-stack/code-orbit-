// Checks the built site in dist/ before publishing: `npm run check:build` (after `npm run build`).
// It refuses a build that:
// - misses a page, or includes review.html (development only);
// - misses privacy details (VITE_PRIVACY_CONTACT, VITE_DATA_LOCATION, VITE_RETENTION_PERIOD) on privacy.html;
// - misses public Firebase settings (VITE_FIREBASE_*) on the student or teacher page, or the quiz server region
//   (VITE_FUNCTIONS_REGION) on the student page;
// - contains the emulator test sign-in, an emulator address or the emulator project, or private-key text;
// - names the teacher code's secret (TEACHER_INVITE_CODE) or contains a value from functions/.secret.local (the
//   emulator's made-up teacher code); the real code is only in Secret Manager and only the server reads it;
// - loads Firebase Auth (the sign-in code) or reCAPTCHA in any file of the student page or the privacy page;
// - has inline scripts, styles or event handlers in a page (the Content-Security-Policy in firebase.json blocks them).
// Pages read the build values from Vite's import.meta.env, which a build writes into the code as
// `NAME:"value"`. That is how the settings are found.
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PAGES = ['index.html', 'teacher.html', 'privacy.html'];
const FIREBASE = ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID'];
const PRIVACY = ['VITE_PRIVACY_CONTACT', 'VITE_DATA_LOCATION', 'VITE_RETENTION_PERIOD'];
/** Pages and the build values each one needs. */
const NEEDS = { 'index.html': [...FIREBASE, 'VITE_FUNCTIONS_REGION'], 'teacher.html': [...FIREBASE, 'VITE_FUNCTIONS_REGION'], 'privacy.html': PRIVACY };
/** Pages that must not load the sign-in code. */
const NO_AUTH = ['index.html', 'privacy.html'];

/** Checked in every file. One problem per rule and file. */
const EVERY_FILE = [
  { test: /__testSignIn/, message: 'contains the emulator test sign-in (__testSignIn). Build without VITE_USE_EMULATORS.' },
  { test: /\b(?:127\.0\.0\.1|localhost|0\.0\.0\.0):(?:8080|9099|5001|4000|4400|8085)\b|demo-code-orbit/, message: 'contains an emulator address or the emulator project. Build without VITE_USE_EMULATORS.' },
  { test: /TEACHER_INVITE_CODE/, message: 'names the teacher code secret (TEACHER_INVITE_CODE). Only the server function may use it.' },
  { test: /-----BEGIN [A-Z ]*PRIVATE KEY-----|["']private_key["']\s*:|["']type["']\s*:\s*["']service_account["']/, message: 'contains private-key text. Never put private keys or service-account files in the site.' },
];
// Firebase Auth, its email sign-in and the reCAPTCHA that protects it: teacher pages only. (The reCAPTCHA script
// addresses themselves are not a sign: firebase/app, on every page, lists them as scripts it may load.)
const AUTH = /identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|signInWithPopup|signInWithIdp|signInWithPassword|accounts:signUp|recaptchaConfig|grecaptcha/;

/** Inline code in a page: a <script> without src, a <style> element, a style="" attribute or an on...="" handler. */
const INLINE = /<script\b(?![^>]*\ssrc\s*=)[^>]*>|<style\b|<[a-z][^>]*\s(?:style|on[a-z]+)\s*=/i;

async function exists(file) {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

async function allFiles(dir, base = dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await allFiles(full, base)));
    else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out.sort();
}

/** A path inside the build for an address used in `from` (a file in the build), or undefined. */
function inside(root, from, address) {
  if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(address)) return undefined; // another website or a data address
  const clean = address.split(/[?#]/, 1)[0];
  const target = clean.startsWith('./') || clean.startsWith('../') ? path.posix.join(path.posix.dirname(from), clean) : path.posix.normalize(clean.replace(/^\/+/, ''));
  if (target.startsWith('..')) return undefined;
  return target;
}

/** Every file a page loads: its scripts, styles and preloads, and every script those import, now or later. */
async function loadedBy(root, page) {
  const html = await readFile(path.join(root, page), 'utf8');
  const queue = [];
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    const t = inside(root, page, m[1]);
    if (t) queue.push(t);
  }
  const seen = new Set();
  while (queue.length > 0) {
    const file = queue.shift();
    if (seen.has(file) || !(await exists(path.join(root, file)))) continue;
    seen.add(file);
    if (!file.endsWith('.js')) continue;
    const code = await readFile(path.join(root, file), 'utf8');
    for (const m of code.matchAll(/["'`]((?:\.{1,2}\/|assets\/)[^"'`\s]+?\.js)["'`]/g)) {
      const t = inside(root, file, m[1]);
      if (t) queue.push(t);
    }
  }
  return [...seen];
}

/** The build values found in this code with a non-empty value: name -> value (the first one found). */
function valuesIn(code, names) {
  const found = new Map();
  for (const name of names) {
    const re = new RegExp(`["'\`]?${name}["'\`]?\\s*:\\s*(["'\`])([^"'\`]*)\\1`, 'g');
    for (const m of code.matchAll(re)) if (m[2].trim() !== '' && !found.has(name)) found.set(name, m[2].trim());
  }
  return found;
}

/**
 * The build values (for example VITE_FUNCTIONS_REGION) in every script a page of the build in `dir` loads.
 * @param {string} dir
 * @param {string} page
 * @param {readonly string[]} names
 * @returns {Promise<Map<string, string>>}
 */
export async function pageValues(dir, page, names) {
  const root = path.resolve(dir);
  const loaded = await loadedBy(root, page);
  const code = (await Promise.all(loaded.filter((f) => f.endsWith('.js')).map((f) => readFile(path.join(root, f), 'utf8')))).join('\n');
  return valuesIn(code, names);
}

/**
 * The values in a dotenv-style secrets file (functions/.secret.local), 4 or more characters long. None if missing.
 * @param {string} file
 * @returns {Promise<string[]>}
 */
export async function secretValues(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    return [];
  }
  return text.split(/\r?\n/).map((line) => /^\s*[A-Z0-9_]+\s*=\s*(.*)$/.exec(line)?.[1]?.trim().replace(/^["']|["']$/g, '') ?? '').filter((v) => v.length >= 4);
}

/**
 * Checks the built site in `dir`. Returns one message per problem, each starting with the file it is about.
 * An empty list means no problems. `secrets`: values that must appear in no file (the emulator's test code).
 * @param {string} dir
 * @param {{ secrets?: string[] }} [options]
 * @returns {Promise<string[]>}
 */
export async function checkBuild(dir, { secrets = [] } = {}) {
  const root = path.resolve(dir);
  const problems = [];
  const files = await allFiles(root);

  if (files.includes('review.html')) problems.push('review.html: the review page is for development only and must not be published.');
  for (const page of PAGES) {
    if (!files.includes(page)) {
      problems.push(`${page}: this page is missing.`);
      continue;
    }
    const html = await readFile(path.join(root, page), 'utf8');
    if (INLINE.test(html)) {
      problems.push(`${page}: has an inline script, style or event handler. The Content-Security-Policy (firebase.json) blocks it; load it from a file instead.`);
    }
    const loaded = await loadedBy(root, page);
    const code = (await Promise.all(loaded.filter((f) => f.endsWith('.js')).map((f) => readFile(path.join(root, f), 'utf8')))).join('\n');
    const needs = NEEDS[page];
    const found = valuesIn(code, needs);
    const missing = needs.filter((n) => !found.has(n));
    if (missing.length > 0) {
      const what = needs === PRIVACY ? 'privacy details are missing' : 'public Firebase settings or the quiz server region are missing';
      problems.push(`${page}: ${what}: ${missing.join(', ')}. Add them before building.`);
    }
    if (NO_AUTH.includes(page)) {
      for (const f of loaded) {
        if (f.endsWith('.js') && AUTH.test(await readFile(path.join(root, f), 'utf8'))) {
          problems.push(`${page}: loads Firebase Auth (the sign-in code) in ${f}. Only teacher pages may load it.`);
        }
      }
    }
  }

  for (const file of files) {
    const text = (await readFile(path.join(root, file))).toString('latin1');
    for (const rule of EVERY_FILE) if (rule.test.test(text)) problems.push(`${file}: ${rule.message}`);
    const utf8 = (await readFile(path.join(root, file))).toString('utf8');
    if (secrets.some((v) => utf8.includes(v) || text.includes(v))) {
      problems.push(`${file}: contains a value from functions/.secret.local (a teacher code). The code must stay on the server.`);
    }
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', process.argv[2] ?? 'dist');
  const secrets = await secretValues(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'functions', '.secret.local'));
  const problems = await checkBuild(dir, { secrets });
  if (problems.length > 0) {
    console.error(`Build check failed (${path.relative(process.cwd(), dir) || dir}):\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  console.log('Build check passed.');
}
