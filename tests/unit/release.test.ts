// Release checks: the picture checker (scripts/check-images.mjs), the build checker (scripts/check-build.mjs),
// and the privacy details a production build needs.
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { build } from 'vite';
import { checkImages, PICTURE_NAME } from '../../scripts/check-images.mjs';
import { checkBuild, secretValues } from '../../scripts/check-build.mjs';
import { missingPrivacySettings, NOT_READY, privacyDetails, PRIVACY_SETTING_NAMES } from '../../src/config';
import { PICTURE_FILE } from '../../src/quiz/validate';

const root = resolve(import.meta.dirname, '../..');
let work: string;
beforeAll(async () => { work = await mkdtemp(join(tmpdir(), 'code-orbit-release-')); });
afterAll(async () => { await rm(work, { recursive: true, force: true }); });
afterEach(() => { vi.unstubAllEnvs(); });

let n = 0;
/** A new folder with these files (name -> contents). */
async function folder(files: Record<string, string | Uint8Array>): Promise<string> {
  const dir = join(work, `f${++n}`);
  await mkdir(dir, { recursive: true });
  for (const [name, body] of Object.entries(files)) {
    await mkdir(join(dir, name, '..'), { recursive: true });
    await writeFile(join(dir, name), body);
  }
  return dir;
}

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const WEBP = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);

describe('checkImages', () => {
  it('uses the same name rule as the question checks', () => {
    expect(PICTURE_NAME.source).toBe(PICTURE_FILE.source);
  });

  it('accepts PNG, JPEG and WebP pictures with safe names, and a missing folder', async () => {
    const dir = await folder({ 'loop-example.png': PNG, 'pen2.jpg': JPEG, 'cat.jpeg': JPEG, 'robot-3.webp': WEBP });
    expect(await checkImages(dir)).toEqual([]);
    expect(await checkImages(join(work, 'no-such-folder'))).toEqual([]);
  });

  it('refuses unsafe names', async () => {
    const dir = await folder({ 'Big Cat.png': PNG, 'UPPER.png': PNG, 'a--b.png': PNG, '.hidden.png': PNG, 'x.gif': PNG, 'more/inner.png': PNG });
    const problems = await checkImages(dir);
    for (const name of ['Big Cat.png', 'UPPER.png', 'a--b.png', '.hidden.png', 'x.gif', 'more']) {
      expect(problems.some((p) => p.startsWith(`${name}:`)), name).toBe(true);
    }
    expect(problems).toHaveLength(6);
  });

  it('refuses contents that do not match the name, and SVG files', async () => {
    const dir = await folder({
      'fake.png': JPEG, 'text.jpg': 'hello', 'short.webp': Uint8Array.from([0x52, 0x49]), 'logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
      'sneaky.png': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    });
    const problems = await checkImages(dir);
    expect(problems).toHaveLength(5);
    expect(problems.find((p) => p.startsWith('logo.svg:'))).toMatch(/SVG/);
    expect(problems.find((p) => p.startsWith('fake.png:'))).toMatch(/do not match its name/);
  });

  it('refuses pictures over 2 MB', async () => {
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set(PNG);
    const exact = new Uint8Array(2 * 1024 * 1024);
    exact.set(PNG);
    const problems = await checkImages(await folder({ 'big.png': big, 'exact.png': exact }));
    expect(problems).toEqual([expect.stringMatching(/^big\.png: .*2 MB/)]);
  });
});

describe('privacy details', () => {
  const ALL = { VITE_PRIVACY_CONTACT: 'Ask your teacher, or write to privacy@example.invalid', VITE_DATA_LOCATION: 'Belgium (europe-west1)', VITE_RETENTION_PERIOD: 'until the end of the course' };

  it('needs a contact, a data location and a retention period', () => {
    expect(PRIVACY_SETTING_NAMES).toEqual({ contact: 'VITE_PRIVACY_CONTACT', location: 'VITE_DATA_LOCATION', retention: 'VITE_RETENTION_PERIOD' });
    expect(privacyDetails(ALL)).toEqual({ contact: ALL.VITE_PRIVACY_CONTACT, location: ALL.VITE_DATA_LOCATION, retention: ALL.VITE_RETENTION_PERIOD });
    expect(privacyDetails({ ...ALL, VITE_DATA_LOCATION: ' ' })).toBeNull();
    expect(missingPrivacySettings({ VITE_DATA_LOCATION: 'x' })).toEqual(['VITE_PRIVACY_CONTACT', 'VITE_RETENTION_PERIOD']);
    expect(NOT_READY).toBe('Not ready for real students.');
  });
});

const FIREBASE_ENV = 'VITE_FIREBASE_API_KEY:`k`,VITE_FIREBASE_APP_ID:`a`,VITE_FIREBASE_AUTH_DOMAIN:`example.invalid`,VITE_FIREBASE_PROJECT_ID:`p`,VITE_FUNCTIONS_REGION:`us-central1`';
const PRIVACY_ENV = 'VITE_PRIVACY_CONTACT:`Ask your teacher`,VITE_DATA_LOCATION:`EU`,VITE_RETENTION_PERIOD:`one year`';
const page = (script: string) => `<!doctype html><html><head><script type="module" crossorigin src="./assets/${script}"></script></head><body></body></html>`;

/** A small built site that passes every check, with some files replaced. */
function site(change: Record<string, string> = {}): Record<string, string> {
  return {
    'index.html': page('index.js').replace('</head>', '<link rel="modulepreload" crossorigin href="./assets/shared.js"></head>'),
    'teacher.html': page('teacher.js'),
    'privacy.html': page('privacy.js'),
    'assets/index.js': 'import{a}from"./shared.js";const q=()=>import("./later.js");',
    'assets/later.js': 'export const later=1;',
    'assets/shared.js': `const e={${FIREBASE_ENV},${PRIVACY_ENV}};export const a=e;`,
    'assets/teacher.js': 'import{a}from"./shared.js";const u="https://identitytoolkit.googleapis.com/v1";',
    'assets/privacy.js': 'import{a}from"./shared.js";',
    ...change,
  };
}

describe('checkBuild', () => {
  it('accepts a complete build', async () => {
    expect(await checkBuild(await folder(site()))).toEqual([]);
  });

  it('refuses missing privacy details and missing public Firebase settings', async () => {
    const shared = `const e={VITE_FIREBASE_API_KEY:\`k\`,VITE_FIREBASE_APP_ID:\`\`,VITE_FIREBASE_AUTH_DOMAIN:\`example.invalid\`,VITE_PRIVACY_CONTACT:\` \`,VITE_DATA_LOCATION:\`EU\`};export const a=e;`;
    const problems = await checkBuild(await folder(site({ 'assets/shared.js': shared })));
    expect(problems.join('\n')).toMatch(/privacy.html: .*VITE_PRIVACY_CONTACT, VITE_RETENTION_PERIOD/);
    expect(problems.join('\n')).toMatch(/index.html: .*VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID/);
    expect(problems.join('\n')).toMatch(/teacher.html: .*VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID/);
  });

  it('refuses the teacher code: its secret name, or a value from functions/.secret.local, in any file of any page', async () => {
    const secrets = ['made-up-test-code-2027'];
    expect(await checkBuild(await folder(site()), { secrets })).toEqual([]);
    for (const [file, text] of [
      ['assets/teacher.js', 'const s="TEACHER_INVITE_CODE";'],
      ['assets/index.js', 'const s=`TEACHER_INVITE_CODE`;'],
    ] as const) {
      const problems = await checkBuild(await folder(site({ [file]: `${site()[file]}${text}` })));
      expect(problems).toEqual([expect.stringMatching(new RegExp(`^${file}: names the teacher code secret`))]);
    }
    for (const file of ['assets/teacher.js', 'assets/later.js', 'teacher.html', 'assets/teacher.js.map']) {
      const problems = await checkBuild(await folder(site({ [file]: `${site()[file] ?? ''}const c="made-up-test-code-2027";` })), { secrets });
      expect(problems, file).toEqual([`${file}: contains a value from functions/.secret.local (a teacher code). The code must stay on the server.`]);
    }
  });

  it('secretValues reads the values of a secrets file (none if it is missing)', async () => {
    const dir = await folder({ '.secret.local': 'TEACHER_INVITE_CODE=made-up-test-code-2027\n# note\nOTHER="quoted-value"\nSHORT=off\n' });
    expect(await secretValues(join(dir, '.secret.local'))).toEqual(['made-up-test-code-2027', 'quoted-value']);
    expect(await secretValues(join(dir, 'missing'))).toEqual([]);
  });

  it('refuses a teacher page without the quiz server region (the teacher code calls the server)', async () => {
    const shared = `const e={${FIREBASE_ENV.replace(',VITE_FUNCTIONS_REGION:`us-central1`', '')},${PRIVACY_ENV}};export const a=e;`;
    const problems = await checkBuild(await folder(site({ 'assets/shared.js': shared })));
    expect(problems.join('\n')).toMatch(/teacher.html: .*VITE_FUNCTIONS_REGION/);
  });

  it('refuses a missing page and review.html', async () => {
    const dir = await folder({ ...site(), 'review.html': page('review.js'), 'assets/review.js': '' });
    await rm(join(dir, 'privacy.html'));
    const problems = await checkBuild(dir);
    expect(problems).toContain('review.html: the review page is for development only and must not be published.');
    expect(problems).toContain('privacy.html: this page is missing.');
  });

  it('refuses the test sign-in, emulator addresses and private-key text in any file', async () => {
    const cases: [string, string][] = [
      ['assets/teacher.js', 'window.__testSignIn=1;'],
      ['assets/later.js', 'const h=`127.0.0.1:8080`;'],
      ['assets/later.js', 'const h=`localhost:9099`;'],
      ['assets/later.js', 'const p=`demo-code-orbit`;'],
      ['fonts/notes.txt', '-----BEGIN PRIVATE KEY-----\nabc'],
      ['assets/later.js', '{"type":"service_account","private_key":"x"}'],
    ];
    for (const [file, text] of cases) {
      const problems = await checkBuild(await folder(site({ [file]: `${site()[file] ?? ""}${text}` })));
      expect(problems.length, text).toBe(1);
      expect(problems[0]!.startsWith(`${file}:`), problems[0]).toBe(true);
    }
  });

  it('refuses inline scripts, styles and event handlers in a page: the Content-Security-Policy would block them', async () => {
    const cases = ['<script>window.x=1</script>', '<script type="module">import "./a.js"</script>', '<style>p{color:red}</style>', '<p style="color:red">x</p>', '<img src="a.png" onerror="x()">'];
    for (const text of cases) {
      const problems = await checkBuild(await folder(site({ 'teacher.html': page('teacher.js').replace('<body>', `<body>${text}`) })));
      expect(problems, text).toEqual([expect.stringMatching(/^teacher.html: .*inline.*Content-Security-Policy/)]);
    }
  });

  it('refuses Firebase Auth in any file the student page loads, even later', async () => {
    for (const file of ['assets/index.js', 'assets/shared.js', 'assets/later.js']) {
      const problems = await checkBuild(await folder(site({ [file]: `${site()[file]}const u="https://identitytoolkit.googleapis.com/v1";` })));
      expect(problems.some((p) => p.startsWith('index.html:') && p.includes('Firebase Auth')), file).toBe(true);
    }
  });
});


describe('checkBuild and reCAPTCHA', () => {
  it('refuses reCAPTCHA and email sign-in code on the student and privacy pages, but not on the teacher page', async () => {
    const texts = [
      'window.grecaptcha.enterprise.ready(f);',
      'const r="/recaptchaConfig";',
      'const r="/accounts:signInWithPassword";',
      'const r="/accounts:signUp";',
    ];
    for (const text of texts) {
      for (const [file, pageName] of [['assets/index.js', 'index.html'], ['assets/later.js', 'index.html'], ['assets/privacy.js', 'privacy.html']] as const) {
        const problems = await checkBuild(await folder(site({ [file]: `${site()[file]}${text}` })));
        expect(problems.some((p) => p.startsWith(`${pageName}:`) && p.includes('Firebase Auth')), `${file} ${text}`).toBe(true);
      }
      expect(await checkBuild(await folder(site({ 'assets/teacher.js': `${site()['assets/teacher.js']}${text}` }))), text).toEqual([]);
    }
  });

  it('accepts the reCAPTCHA script addresses that firebase/app lists on every page', async () => {
    const list = 'const l=[`https://apis.google.com/js/api.js`,`https://www.google.com/recaptcha/api.js`,`https://www.google.com/recaptcha/enterprise.js`];';
    expect(await checkBuild(await folder(site({ 'assets/shared.js': `${site()['assets/shared.js']}${list}` })))).toEqual([]);
  });
});

const MADE_UP = {
  VITE_FIREBASE_API_KEY: 'made-up-key', VITE_FIREBASE_AUTH_DOMAIN: 'example.invalid', VITE_FIREBASE_PROJECT_ID: 'made-up-project', VITE_FIREBASE_APP_ID: 'made-up-app',
  VITE_FUNCTIONS_REGION: 'us-central1',
  VITE_PRIVACY_CONTACT: 'Ask your teacher.', VITE_DATA_LOCATION: 'Made-up place', VITE_RETENTION_PERIOD: 'Until the end of the course.',
};

/** Builds the real site into a new folder with these build values. */
async function buildSite(env: Record<string, string>): Promise<string> {
  // The budgets in scripts/check-build.mjs were measured on the production build
  // (docs/engineering-rules.md). Vitest runs workers with NODE_ENV=test, which inflates the
  // chunks with development code (~90 KB on the teacher page) and is not the build that ships,
  // so build as production here; the assertions below are unchanged.
  vi.stubEnv('NODE_ENV', 'production');
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  const outDir = join(work, `dist${++n}`);
  await build({ root, configFile: resolve(root, 'vite.config.ts'), logLevel: 'silent', mode: 'production', build: { outDir, emptyOutDir: true } });
  return outDir;
}

describe('the real build', () => {
  it('a production build with made-up public settings passes every check', async () => {
    vi.stubEnv('VITE_USE_EMULATORS', '');
    const dir = await buildSite(MADE_UP);
    expect(await checkBuild(dir)).toEqual([]);
    // The teacher page prepares reCAPTCHA for email sign-in; that code is only in teacher files.
    const files = await readdir(join(dir, 'assets'));
    const withRecaptcha: string[] = [];
    for (const f of files.filter((x) => x.endsWith('.js'))) {
      if (/recaptchaConfig/.test(await readFile(join(dir, 'assets', f), 'utf8'))) withRecaptcha.push(f);
    }
    expect(withRecaptcha.length).toBeGreaterThan(0);
    for (const f of withRecaptcha) expect(f, f).not.toMatch(/^(index|privacy)/);
  }, 120_000);

  it('an emulator build fails the checks', async () => {
    const blank = Object.fromEntries(Object.keys(MADE_UP).map((k) => [k, '']));
    const problems = await checkBuild(await buildSite({ ...blank, VITE_USE_EMULATORS: 'true' }));
    expect(problems.join('\n')).toMatch(/__testSignIn/);
    expect(problems.join('\n')).toMatch(/emulator/);
    expect(problems.join('\n')).toMatch(/privacy.html: .*VITE_PRIVACY_CONTACT/);
  }, 120_000);

  it('the student and teacher pages need the quiz server region', async () => {
    const shared = `const e={${FIREBASE_ENV.replace('VITE_FUNCTIONS_REGION:`us-central1`', 'VITE_FUNCTIONS_REGION:``')},${PRIVACY_ENV}};export const a=e;`;
    const problems = await checkBuild(await folder(site({ 'assets/shared.js': shared })));
    expect(problems).toEqual([expect.stringMatching(/^index.html: .*VITE_FUNCTIONS_REGION/), expect.stringMatching(/^teacher.html: .*VITE_FUNCTIONS_REGION/)]);
  });

  it('a production build stops when the quiz server region is missing', async () => {
    vi.stubEnv('VITE_USE_EMULATORS', '');
    await expect(buildSite({ ...MADE_UP, VITE_FUNCTIONS_REGION: ' ' })).rejects.toThrow(/Quiz server region is missing: VITE_FUNCTIONS_REGION/);
  }, 120_000);

  it('a production build stops when privacy details are missing', async () => {
    vi.stubEnv('VITE_USE_EMULATORS', '');
    await expect(buildSite({ ...MADE_UP, VITE_RETENTION_PERIOD: '' })).rejects.toThrow(/Privacy details are missing: VITE_RETENTION_PERIOD/);
  }, 120_000);
});
