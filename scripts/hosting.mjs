// Firebase Hosting helpers (firebase.json "hosting"), used by the local test server (scripts/serve-hosting.mjs),
// the unit tests and `npm run check:hosting` (a check before each deploy, after `npm run build`).
//
// They copy the parts of Hosting this site uses:
// - header blocks matched against the request path, either with `source` ("**" or "/folder/**") or with `regex`;
//   every matching block applies, a later block wins for the same header name;
// - cleanUrls: /teacher serves teacher.html, and /teacher.html moves (301) to /teacher.
//
// checkHosting() compares the build with the Content-Security-Policy: the student and teacher pages must be allowed to
// contact the quiz server of the region and project they were built for, and the teacher page to open the sign-in window of its
// auth domain. Otherwise the deployed site would quietly fail.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageValues } from './check-build.mjs';

/** A RegExp for a Hosting `source` glob. Only "**" and "/folder/**" are used (a unit test checks this). */
function globToRegExp(glob) {
  if (glob === '**') return /^\/.*$/;
  const m = /^(\/[a-z0-9/_-]*)\/\*\*$/.exec(glob);
  if (!m) throw new Error(`Unsupported Hosting source glob: ${glob}`);
  return new RegExp(`^${m[1].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}/.*$`);
}

const matches = (block, urlPath) => (block.regex ? new RegExp(block.regex) : globToRegExp(block.source)).test(urlPath);

/**
 * The headers Hosting sends for this request path: lower-case name -> value.
 * @param {{ headers?: { source?: string; regex?: string; headers: { key: string; value: string }[] }[] }} hosting
 * @param {string} urlPath
 * @returns {Record<string, string>}
 */
export function headersFor(hosting, urlPath) {
  const out = {};
  for (const block of hosting.headers ?? []) {
    if (!matches(block, urlPath)) continue;
    for (const { key, value } of block.headers) out[key.toLowerCase()] = value;
  }
  return out;
}

/**
 * With cleanUrls, where an address ending in .html moves to (index.html moves to its folder), else undefined.
 * @param {{ cleanUrls?: boolean }} hosting
 * @param {string} urlPath
 */
export function cleanUrlRedirect(hosting, urlPath) {
  if (!hosting.cleanUrls || !urlPath.endsWith('.html')) return undefined;
  const bare = urlPath.slice(0, -'.html'.length);
  return bare.endsWith('/index') ? bare.slice(0, -'index'.length) : bare;
}

/**
 * The file (relative to the public folder, with "/") that answers this request path, or undefined if the path
 * leaves the folder. With cleanUrls, a path without an extension is tried as path + ".html" by the caller.
 * @param {{ cleanUrls?: boolean }} hosting
 * @param {string} urlPath
 */
export function fileForPath(hosting, urlPath) {
  const parts = urlPath.split('/').filter((p) => p !== '');
  if (parts.some((p) => p === '.' || p === '..' || /[\\:\0]/.test(p))) return undefined;
  if (parts.length === 0 || urlPath.endsWith('/')) return [...parts, 'index.html'].join('/');
  const name = parts.join('/');
  return hosting.cleanUrls && !path.posix.extname(name) ? `${name}.html` : name;
}

/**
 * A Content-Security-Policy as directive -> sources, in order.
 * @param {string} value
 * @returns {Map<string, string[]>}
 */
export function parseCsp(value) {
  const out = new Map();
  for (const part of value.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/).filter(Boolean);
    if (name) out.set(name.toLowerCase(), sources);
  }
  return out;
}

const cspText = (policy) => [...policy].map(([name, sources]) => [name, ...sources].join(' ')).join('; ');

/**
 * The policy with these addresses added to connect-src ('none' is dropped). For the local emulators in tests only:
 * firebase.json itself never names them.
 * @param {string} value
 * @param {readonly string[]} sources
 */
export function withConnectSources(value, sources) {
  const policy = parseCsp(value);
  const current = (policy.get('connect-src') ?? []).filter((s) => s !== "'none'");
  policy.set('connect-src', [...current, ...sources.filter((s) => !current.includes(s))]);
  return cspText(policy);
}

const PAGE_PATHS = { 'index.html': '/', 'teacher.html': '/teacher', 'privacy.html': '/privacy' };

/**
 * Checks that the build in `dir` and the Hosting headers agree. One message per problem; an empty list means none.
 * @param {string} dir
 * @param {object} hosting firebase.json "hosting"
 * @returns {Promise<string[]>}
 */
export async function checkHosting(dir, hosting) {
  const problems = [];
  const policies = {};
  for (const [page, urlPath] of Object.entries(PAGE_PATHS)) {
    const value = headersFor(hosting, urlPath)['content-security-policy'];
    if (!value) problems.push(`${page}: Hosting sends no Content-Security-Policy for ${urlPath}. Add one to firebase.json.`);
    else policies[page] = parseCsp(value);
  }

  // The student page calls the quiz server; the teacher page calls it for the teacher code.
  for (const [page, who] of [['index.html', 'student page calls the quiz server'], ['teacher.html', 'teacher page calls the server for the teacher code']]) {
    if (!policies[page]) continue;
    const v = await pageValues(dir, page, ['VITE_FUNCTIONS_REGION', 'VITE_FIREBASE_PROJECT_ID']);
    const server = `https://${v.get('VITE_FUNCTIONS_REGION')}-${v.get('VITE_FIREBASE_PROJECT_ID')}.cloudfunctions.net`;
    if (!(policies[page].get('connect-src') ?? []).includes(server)) {
      problems.push(`${page}: the ${who} at ${server}, but its Content-Security-Policy connect-src does not allow it. Check VITE_FUNCTIONS_REGION and VITE_FIREBASE_PROJECT_ID, or firebase.json.`);
    }
  }
  if (policies['teacher.html']) {
    const v = await pageValues(dir, 'teacher.html', ['VITE_FIREBASE_AUTH_DOMAIN']);
    const handler = `https://${v.get('VITE_FIREBASE_AUTH_DOMAIN')}`;
    if (!(policies['teacher.html'].get('frame-src') ?? []).includes(handler)) {
      problems.push(`teacher.html: Google sign-in uses ${handler}, but the teacher page's Content-Security-Policy frame-src does not allow it. Check VITE_FIREBASE_AUTH_DOMAIN, or firebase.json.`);
    }
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const { hosting } = JSON.parse(await readFile(path.join(root, 'firebase.json'), 'utf8'));
  const dir = path.join(root, hosting.public);
  const problems = await checkHosting(dir, hosting);
  if (problems.length > 0) {
    console.error(`Hosting check failed (${path.relative(process.cwd(), dir) || dir}):\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  console.log('Hosting check passed: the build and the Content-Security-Policy agree.');
}
