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
// - has inline scripts, styles or event handlers in a page (the Content-Security-Policy in firebase.json blocks them);
// - loads more JavaScript or CSS than its performance budget (BUDGETS below; reasoning in docs/engineering-rules.md).
// Pages read the build values from Vite's import.meta.env, which a build writes into the code as
// `NAME:"value"`. That is how the settings are found.
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const PAGES = ['index.html', 'teacher.html', 'privacy.html'];
const FIREBASE = ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID'];
const PRIVACY = ['VITE_PRIVACY_CONTACT', 'VITE_DATA_LOCATION', 'VITE_RETENTION_PERIOD'];
/** Pages and the build values each one needs. */
const NEEDS = { 'index.html': [...FIREBASE, 'VITE_FUNCTIONS_REGION'], 'teacher.html': [...FIREBASE, 'VITE_FUNCTIONS_REGION'], 'privacy.html': PRIVACY };
/** Pages that must not load the sign-in code. */
const NO_AUTH = ['index.html', 'privacy.html'];

/**
 * Performance budgets per page, in bytes of JavaScript + CSS (docs/engineering-rules.md has the measured sizes and
 * the headroom reasoning). `firstLoad`: files the page's HTML references directly. `total`: first load plus every
 * script those files import later, so code-splitting cannot hide weight. Both raw and gzipped sizes are checked.
 * Raising a budget is deliberate: same commit as the feature that needs it, reason stated.
 */
export const BUDGETS = {
  // Tightened 2026-12-04 (round 3 public-pages merge): the landing page and the teacher
  // sign-in now render before any Firebase code loads, so first loads measure ~65,000 raw /
  // ~21,000 gz (index) and ~199,000 / ~62,000 (teacher). Totals tightened to match, leaving
  // room for the student-identity merge. Re-measure after that merge.
  // Raised 2026-12-08: index total raw 750,000 -> 800,000 for the 46 new built-in question types (about 755,000 raw).
  // They load in a lazy chunk, so the first load does not change.
  // Later 2026-12-08 (course 312): the student page stopped loading the question engine (publicQuiz.ts), so its
  // total fell to ~685,000 raw / ~212,000 gz and was tightened. The teacher page holds all 188 types now:
  // ~1,047,000 raw / ~312,000 gz, so its total was raised. See docs/engineering-rules.md.
  // Raised 2026-12-08 (course 312 publish): index first load raw 72,000 -> 74,000. The shared stylesheet gained the
  // Python code box (~1,200 B: 70,682 -> 71,861 with CI's made-up settings), and the real production settings are
  // ~260 B longer than those, so the production build measured 72,125 and the publish stopped.
  'index.html': { firstLoad: { raw: 74_000, gzip: 24_000 }, total: { raw: 730_000, gzip: 225_000 } },
  // Raised 2026-12-14 (course 431): the teacher page holds all 293 types now: ~1,118,000 raw / ~333,000 gz, so its
  // total went 1,100,000 / 330,000 -> 1,170,000 / 350,000. The student page does not load the question types.
  'teacher.html': { firstLoad: { raw: 220_000, gzip: 68_000 }, total: { raw: 1_170_000, gzip: 350_000 } },
  'privacy.html': { firstLoad: { raw: 80_000, gzip: 30_000 }, total: { raw: 90_000, gzip: 35_000 } },
};

/** Checked in every file. One problem per rule and file. */
const EVERY_FILE = [
  { test: /__testSignIn/, message: 'contains the emulator test sign-in (__testSignIn). Build without VITE_USE_EMULATORS.' },
  { test: /\b(?:127\.0\.0\.1|localhost|0\.0\.0\.0):(?:8080|9099|5001|4000|4400|8085)\b|demo-code-orbit/, message: 'contains an emulator address or the emulator project. Build without VITE_USE_EMULATORS.' },
  { test: /TEACHER_INVITE_CODE/, message: 'names the teacher code secret (TEACHER_INVITE_CODE). Only the server function may use it.' },
  { test: /-----BEGIN [A-Z ]*PRIVATE KEY-----|["']private_key["']\s*:|["']type["']\s*:\s*["']service_account["']/, message: 'contains private-key text. Never put private keys or service-account files in the site.' },
];
// Firebase Auth, its email sign-in and the reCAPTCHA that protects it: teacher pages only. (The reCAPTCHA script
// addresses themselves are not a sign: firebase/app, on every page, lists them as scripts it may load.)
const AUTH = /identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|signInWithPopup|signInWithRedirect|signInWithIdp|signInWithPassword|accounts:signUp|recaptchaConfig|grecaptcha/;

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

/** The files a page's HTML references directly (scripts, styles, preloads): its first load. */
async function htmlRefs(root, page) {
  const html = await readFile(path.join(root, page), 'utf8');
  const refs = [];
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    const t = inside(root, page, m[1]);
    if (t) refs.push(t);
  }
  return refs;
}

/** Every file a page loads: its scripts, styles and preloads, and every script those import, now or later. */
async function loadedBy(root, page) {
  const queue = [...(await htmlRefs(root, page))];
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

/** Raw and gzipped byte totals of the JavaScript and CSS among `files`. Missing files count as nothing. */
async function codeSizes(root, files) {
  let raw = 0;
  let gzip = 0;
  for (const file of files) {
    if (!file.endsWith('.js') && !file.endsWith('.css')) continue;
    let buf;
    try {
      buf = await readFile(path.join(root, file));
    } catch {
      continue;
    }
    raw += buf.length;
    gzip += gzipSync(buf).length;
  }
  return { raw, gzip };
}

/**
 * The JavaScript + CSS sizes of a page of the build in `dir`: `firstLoad` (referenced by the HTML) and `total`
 * (everything the page loads, lazy imports included), each raw and gzipped, in bytes.
 * @param {string} dir
 * @param {string} page
 * @returns {Promise<{ firstLoad: { raw: number, gzip: number }, total: { raw: number, gzip: number } }>}
 */
export async function pageSizes(dir, page) {
  const root = path.resolve(dir);
  const firstLoad = await codeSizes(root, await htmlRefs(root, page));
  const total = await codeSizes(root, await loadedBy(root, page));
  return { firstLoad, total };
}

/** One message per budget a page exceeds; an empty list means within budget. */
async function budgetProblems(root, page, budget) {
  if (!budget) return [];
  const sizes = await pageSizes(root, page);
  const problems = [];
  for (const scope of ['firstLoad', 'total']) {
    const label = scope === 'firstLoad' ? 'first-load' : 'total';
    for (const measure of ['raw', 'gzip']) {
      const actual = sizes[scope][measure];
      const limit = budget[scope][measure];
      if (actual > limit) {
        problems.push(
          `${page}: ${label} JavaScript and CSS is ${actual} bytes ${measure === 'gzip' ? 'gzipped' : 'raw'}, over its budget of ${limit} bytes. Code-split the page, or raise the budget deliberately in scripts/check-build.mjs (see docs/engineering-rules.md).`,
        );
      }
    }
  }
  return problems;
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
 * `budgets`: per-page performance budgets (defaults to BUDGETS; pass `{}` to skip the budget check).
 * @param {string} dir
 * @param {{ secrets?: string[], budgets?: Record<string, { firstLoad: { raw: number, gzip: number }, total: { raw: number, gzip: number } }> }} [options]
 * @returns {Promise<string[]>}
 */
export async function checkBuild(dir, { secrets = [], budgets = BUDGETS } = {}) {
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
    problems.push(...(await budgetProblems(root, page, budgets[page])));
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
  for (const page of PAGES) {
    if (!(await exists(path.join(dir, page)))) continue;
    const { firstLoad, total } = await pageSizes(dir, page);
    const b = BUDGETS[page];
    console.log(`${page}: first load ${firstLoad.raw} raw / ${firstLoad.gzip} gz (budget ${b.firstLoad.raw} / ${b.firstLoad.gzip}); total ${total.raw} raw / ${total.gzip} gz (budget ${b.total.raw} / ${b.total.gzip})`);
  }
  const problems = await checkBuild(dir, { secrets });
  if (problems.length > 0) {
    console.error(`Build check failed (${path.relative(process.cwd(), dir) || dir}):\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  console.log('Build check passed.');
}
