// Firebase Hosting (firebase.json "hosting"): the site, the checks that run before every deploy, and the headers
// every page gets: a Content-Security-Policy per page and the other security and cache headers. The local test
// server (scripts/serve-hosting.mjs) applies the same headers with the helpers tested here.
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkHosting, cleanUrlRedirect, fileForPath, headersFor, parseCsp, withConnectSources } from '../../scripts/hosting.mjs';

const root = resolve(import.meta.dirname, '../..');
const config = JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8'));
const hosting = config.hosting;
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const FUNCTIONS = 'https://me-central1-code-orbit-8545e.cloudfunctions.net';
const FIRESTORE = 'https://firestore.googleapis.com';
// The Google sign-in window: the site's own address (the same site as the page, so Safari and Firefox let the
// full-page sign-in finish), and the project's firebaseapp.com address that older builds still use.
const AUTH_HANDLERS = ['https://code-practice-uae-2027.web.app', 'https://code-orbit-8545e.firebaseapp.com'];
const SIGN_IN = ['https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com'];
const STUDENT = ['/', '/index.html'];
const TEACHER = ['/teacher', '/teacher.html'];
const PRIVACY = ['/privacy', '/privacy.html'];
const PAGES = [...STUDENT, ...TEACHER, ...PRIVACY];

const header = (path: string, name: string) => headersFor(hosting, path)[name.toLowerCase()];
const csp = (path: string) => parseCsp(header(path, 'Content-Security-Policy') ?? '');

describe('the Hosting site', () => {
  it('publishes dist/ to the site code-practice-uae-2027, without dot files and without a catch-all rewrite', () => {
    expect(hosting.site).toBe('code-practice-uae-2027');
    expect(hosting.public).toBe('dist');
    expect(hosting.ignore).toEqual(expect.arrayContaining(['firebase.json', '**/.*', '**/node_modules/**']));
    expect(hosting.cleanUrls).toBe(true);
    expect(hosting.rewrites).toBeUndefined();
    expect(hosting.redirects).toBeUndefined();
  });

  it('deploys only after the type checks, the unit tests, the build and both build checks pass', () => {
    expect(hosting.predeploy).toEqual(['npm run typecheck', 'npm test', 'npm run build', 'npm run check:build', 'npm run check:hosting']);
    // One plain command per step: no "&&", quotes or "=" (Firebase warns about "="), so it runs the same on Windows.
    for (const step of hosting.predeploy) expect(step, step).toMatch(/^npm (?:test|run [a-z:]+)$/);
    for (const step of hosting.predeploy) {
      const name = step === 'npm test' ? 'test' : step.slice('npm run '.length);
      expect(pkg.scripts[name], step).toBeTruthy();
    }
  });

  it('is the only way the site is published: the GitHub Pages workflow is gone, the tests workflow stays', () => {
    expect(existsSync(join(root, '.github/workflows/pages.yml'))).toBe(false);
    expect(existsSync(join(root, '.github/workflows/tests.yml'))).toBe(true);
  });

  it('uses only "**"-style globs and valid regular expressions, so the local test server matches like Hosting', () => {
    for (const block of hosting.headers) {
      expect(Boolean(block.source) !== Boolean(block.regex), JSON.stringify(block)).toBe(true);
      if (block.source) expect(block.source).toMatch(/^(?:\*\*|\/[a-z0-9/_-]*\/\*\*)$/);
      if (block.regex) expect(() => new RegExp(block.regex)).not.toThrow();
    }
  });
});

describe('headers on every address', () => {
  const everywhere = [...PAGES, '/assets/index-abc123.js', '/fonts/poppins-latin-400-normal.woff2', '/images/q1.png', '/nothing-here'];

  it('forces HTTPS, stops type guessing and framing, sends only the site address as referrer and turns off device features', () => {
    for (const path of everywhere) {
      expect(header(path, 'Strict-Transport-Security'), path).toMatch(/^max-age=(\d+); includeSubDomains$/);
      expect(Number(/max-age=(\d+)/.exec(header(path, 'Strict-Transport-Security')!)![1])).toBeGreaterThanOrEqual(31536000);
      expect(header(path, 'X-Content-Type-Options'), path).toBe('nosniff');
      expect(header(path, 'X-Frame-Options'), path).toBe('DENY');
      // Not "no-referrer": the API key's website restriction needs the site address in the Referer of Firebase calls.
      // "strict-origin" sends only https://site/ - never the path or ?quiz=... - and nothing over plain HTTP.
      expect(header(path, 'Referrer-Policy'), path).toBe('strict-origin');
      const pp = header(path, 'Permissions-Policy') ?? '';
      for (const feature of ['camera', 'microphone', 'geolocation', 'payment', 'usb']) expect(pp, path).toContain(`${feature}=()`);
      expect(header(path, 'Cross-Origin-Resource-Policy'), path).toBe('same-origin');
    }
  });

  it('caches hashed build files for a year, other files briefly, and pages never without asking again', () => {
    expect(header('/assets/index-abc123.js', 'Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(header('/assets/copy-abc123.css', 'Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(header('/fonts/poppins-latin-400-normal.woff2', 'Cache-Control')).toBe('public, max-age=86400');
    expect(header('/images/q1.png', 'Cache-Control')).toBe('public, max-age=3600');
    for (const path of PAGES) expect(header(path, 'Cache-Control'), path).toBe('no-cache');
  });
});

describe('Content-Security-Policy', () => {
  it('every page has one; other files need none', () => {
    for (const path of PAGES) expect(header(path, 'Content-Security-Policy'), path).toBeTruthy();
    expect(header('/assets/index-abc123.js', 'Content-Security-Policy')).toBeUndefined();
  });

  it('every page: nothing by default, own scripts only, no plugins, no <base>, no framing, forms only to the site', () => {
    for (const path of PAGES) {
      const p = csp(path);
      expect(p.get('default-src'), path).toEqual(["'none'"]);
      expect(p.get('script-src')![0], path).toBe("'self'");
      for (const bad of ["'unsafe-inline'", "'unsafe-eval'", "'unsafe-hashes'", "'wasm-unsafe-eval'", '*', 'data:', 'blob:', 'http:', 'https:']) {
        expect(p.get('script-src'), `${path} ${bad}`).not.toContain(bad);
      }
      expect(p.get('object-src'), path).toEqual(["'none'"]);
      expect(p.get('base-uri'), path).toEqual(["'none'"]);
      expect(p.get('frame-ancestors'), path).toEqual(["'none'"]);
      expect(p.get('form-action'), path).toEqual(["'self'"]);
      expect(p.get('font-src'), path).toEqual(["'self'"]);
      expect(p.get('img-src')![0], path).toBe("'self'");
      // Only HTTPS addresses, never a whole scheme or "*", and never the emulators (the test server adds those).
      for (const [name, sources] of p) {
        for (const s of sources) expect(s, `${path} ${name}`).toMatch(/^(?:'[a-z-]+'|https:\/\/[a-z0-9.-]+(?:\/[a-z/]*)?)$/);
      }
      expect(header(path, 'Content-Security-Policy'), path).not.toMatch(/127\.0\.0\.1|localhost|demo-code-orbit/);
    }
  });

  it('student page: Firestore and the quiz server in me-central1 only, no sign-in, reCAPTCHA, frames or inline styles', () => {
    for (const path of STUDENT) {
      const p = csp(path);
      expect(p.get('script-src'), path).toEqual(["'self'"]);
      expect(p.get('style-src'), path).toEqual(["'self'"]);
      expect(p.get('img-src'), path).toEqual(["'self'"]);
      expect(p.get('connect-src'), path).toEqual(["'self'", FIRESTORE, FUNCTIONS]);
      expect(p.get('frame-src'), path).toEqual(["'none'"]);
      expect(header(path, 'Cross-Origin-Opener-Policy'), path).toBe('same-origin');
    }
  });

  it('privacy page: no connections and no frames', () => {
    for (const path of PRIVACY) {
      const p = csp(path);
      expect(p.get('script-src'), path).toEqual(["'self'"]);
      expect(p.get('style-src'), path).toEqual(["'self'"]);
      expect(p.get('connect-src'), path).toEqual(["'none'"]);
      expect(p.get('frame-src'), path).toEqual(["'none'"]);
      expect(header(path, 'Cross-Origin-Opener-Policy'), path).toBe('same-origin');
    }
  });

  it('teacher page: Firebase sign-in, the Google sign-in window and reCAPTCHA as well; a popup-friendly opener policy', () => {
    for (const path of TEACHER) {
      const p = csp(path);
      expect(p.get('script-src'), path).toEqual(["'self'", 'https://apis.google.com', 'https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/']);
      // Google's sign-in helper and the reCAPTCHA badge set inline style attributes; scripts stay strict.
      expect(p.get('style-src'), path).toEqual(["'self'", "'unsafe-inline'"]);
      expect(p.get('img-src'), path).toEqual(["'self'", 'https://www.gstatic.com/recaptcha/']);
      // The server only for the teacher code (redeemTeacherCode).
      expect(p.get('connect-src'), path).toEqual(["'self'", FIRESTORE, FUNCTIONS, ...SIGN_IN, 'https://www.google.com/recaptcha/']);
      expect(p.get('frame-src'), path).toEqual([...AUTH_HANDLERS, 'https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/']);
      expect(header(path, 'Cross-Origin-Opener-Policy'), path).toBe('same-origin-allow-popups');
    }
  });

  it('only the teacher page allows sign-in, reCAPTCHA or Google script addresses', () => {
    for (const path of [...STUDENT, ...PRIVACY]) {
      expect(header(path, 'Content-Security-Policy'), path).not.toMatch(/identitytoolkit|securetoken|recaptcha|apis\.google\.com|firebaseapp\.com|web\.app|unsafe-inline/);
    }
  });
});

describe('the Hosting helpers the test server uses', () => {
  it('cleanUrls: .html addresses move to the address without .html, and that address serves the page', () => {
    expect(cleanUrlRedirect(hosting, '/teacher.html')).toBe('/teacher');
    expect(cleanUrlRedirect(hosting, '/privacy.html')).toBe('/privacy');
    expect(cleanUrlRedirect(hosting, '/index.html')).toBe('/');
    expect(cleanUrlRedirect(hosting, '/teacher')).toBeUndefined();
    expect(cleanUrlRedirect(hosting, '/')).toBeUndefined();
    expect(cleanUrlRedirect({ ...hosting, cleanUrls: false }, '/teacher.html')).toBeUndefined();
    expect(fileForPath(hosting, '/')).toBe('index.html');
    expect(fileForPath(hosting, '/teacher')).toBe('teacher.html');
    expect(fileForPath(hosting, '/assets/a.js')).toBe('assets/a.js');
    expect(fileForPath(hosting, '/../secret')).toBeUndefined();
  });

  it('later header blocks win, names are matched in lower case', () => {
    const h = { headers: [
      { source: '**', headers: [{ key: 'X-A', value: '1' }, { key: 'X-B', value: '1' }] },
      { source: '/assets/**', headers: [{ key: 'x-b', value: '2' }] },
      { regex: '^/p(?:\\.html)?$', headers: [{ key: 'X-C', value: '3' }] },
    ] };
    expect(headersFor(h, '/assets/x.js')).toEqual({ 'x-a': '1', 'x-b': '2' });
    expect(headersFor(h, '/p')).toEqual({ 'x-a': '1', 'x-b': '1', 'x-c': '3' });
    expect(headersFor(h, '/assetsx')).toEqual({ 'x-a': '1', 'x-b': '1' });
  });

  it('withConnectSources adds addresses to connect-src only (for the emulators in tests)', () => {
    const before = "default-src 'none'; connect-src 'self' https://a.example; script-src 'self'";
    const after = parseCsp(withConnectSources(before, ['http://127.0.0.1:8080']));
    expect(after.get('connect-src')).toEqual(["'self'", 'https://a.example', 'http://127.0.0.1:8080']);
    expect(after.get('script-src')).toEqual(["'self'"]);
    expect(parseCsp(withConnectSources("connect-src 'none'", ['http://x:1'])).get('connect-src')).toEqual(['http://x:1']);
  });
});

describe('checkHosting: the build and the Content-Security-Policy agree', () => {
  let work: string;
  beforeAll(async () => { work = await mkdtemp(join(tmpdir(), 'code-orbit-hosting-')); });
  afterAll(async () => { await rm(work, { recursive: true, force: true }); });

  const values = (o: { region?: string; project?: string; authDomain?: string } = {}) =>
    `const e={VITE_FIREBASE_API_KEY:\`k\`,VITE_FIREBASE_APP_ID:\`a\`,VITE_FIREBASE_AUTH_DOMAIN:\`${o.authDomain ?? 'code-orbit-8545e.firebaseapp.com'}\`,VITE_FIREBASE_PROJECT_ID:\`${o.project ?? 'code-orbit-8545e'}\`,VITE_FUNCTIONS_REGION:\`${o.region ?? 'me-central1'}\`};export const a=e;`;
  const html = (s: string) => `<!doctype html><html><head><script type="module" crossorigin src="./assets/${s}"></script></head><body></body></html>`;
  let n = 0;
  async function built(shared: string): Promise<string> {
    const dir = join(work, `b${++n}`);
    await mkdir(join(dir, 'assets'), { recursive: true });
    const files: Record<string, string> = {
      'index.html': html('index.js'), 'teacher.html': html('teacher.js'), 'privacy.html': html('privacy.js'),
      'assets/index.js': 'import{a}from"./shared.js";', 'assets/teacher.js': 'import{a}from"./shared.js";', 'assets/privacy.js': '',
      'assets/shared.js': shared,
    };
    for (const [f, body] of Object.entries(files)) await writeFile(join(dir, f), body);
    return dir;
  }

  it('accepts a build for code-orbit-8545e in me-central1', async () => {
    expect(await checkHosting(await built(values()), hosting)).toEqual([]);
  });

  it('refuses a build whose quiz server region or project the student page may not contact', async () => {
    const problems = await checkHosting(await built(values({ region: 'europe-west1' })), hosting);
    expect(problems).toEqual([
      expect.stringMatching(/^index.html: .*https:\/\/europe-west1-code-orbit-8545e\.cloudfunctions\.net.*connect-src/),
      expect.stringMatching(/^teacher.html: .*teacher code.*https:\/\/europe-west1-code-orbit-8545e\.cloudfunctions\.net.*connect-src/),
    ]);
    const other = await checkHosting(await built(values({ project: 'made-up-project' })), hosting);
    expect(other).toEqual([expect.stringMatching(/^index.html: .*made-up-project/), expect.stringMatching(/^teacher.html: .*made-up-project/)]);
  });

  it('accepts a build whose sign-in address is the site itself (code-practice-uae-2027.web.app)', async () => {
    expect(await checkHosting(await built(values({ authDomain: 'code-practice-uae-2027.web.app' })), hosting)).toEqual([]);
  });

  it('refuses a build whose sign-in address the teacher page may not open', async () => {
    const problems = await checkHosting(await built(values({ authDomain: 'example.invalid' })), hosting);
    expect(problems).toEqual([expect.stringMatching(/^teacher.html: .*https:\/\/example\.invalid.*frame-src/)]);
    const otherSite = await checkHosting(await built(values({ authDomain: 'some-other-site.web.app' })), hosting);
    expect(otherSite).toEqual([expect.stringMatching(/^teacher.html: .*https:\/\/some-other-site\.web\.app.*frame-src/)]);
  });

  it('refuses a page without a Content-Security-Policy', async () => {
    const noTeacher = { ...hosting, headers: hosting.headers.filter((b: { regex?: string }) => !b.regex?.includes('teacher')) };
    const problems = await checkHosting(await built(values()), noTeacher);
    expect(problems).toContain('teacher.html: Hosting sends no Content-Security-Policy for /teacher. Add one to firebase.json.');
  });
});
