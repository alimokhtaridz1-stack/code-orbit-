// The site as Firebase Hosting serves it (npm run test:e2e -- hosting): scripts/serve-hosting.mjs applies the headers
// and the Content-Security-Policy from firebase.json (plus the emulator addresses, in this test server only).
// A student quiz, the teacher sign-in and pages, and the privacy page must work without one CSP violation.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { headersFor } from '../../scripts/hosting.mjs';
import { seedQuiz, signInAs } from './helpers';

const { hosting } = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../firebase.json'), 'utf8'));
const NOTICE = 'Unofficial practice quiz. Not made or approved by Logiscool.';
/** Console messages about a blocked load: CSP, Permissions-Policy or cross-origin rules. */
const BLOCKED = /Content.Security.Policy|Refused to|Permissions.Policy|Cross-Origin|blocked/i;

type Violation = { page: string; directive: string; blocked: string; sample: string };

/** Records every CSP violation and every browser error in this context, from the first script of each page on. */
async function watch(context: BrowserContext) {
  const violations: Violation[] = [];
  const errors: string[] = [];
  await context.exposeBinding('__reportCsp', (_source, v: Violation) => { violations.push(v); });
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { __reportCsp: (v: Violation) => void }).__reportCsp({
        page: location.pathname, directive: e.effectiveDirective, blocked: e.blockedURI, sample: e.sample,
      });
    });
  });
  context.on('console', (m) => { if (m.type() === 'error') errors.push(`${new URL(m.page()?.url() ?? 'http://x/').pathname}: ${m.text()}`); });
  context.on('weberror', (e) => { errors.push(`page error: ${e.error().message}`); });
  return { violations, errors, blocked: () => errors.filter((e) => BLOCKED.test(e)) };
}

test('each page gets the headers from firebase.json; .html addresses move to the clean address', async ({ request }) => {
  for (const path of ['/', '/teacher', '/privacy']) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(200);
    const expected = headersFor(hosting, path);
    for (const name of ['strict-transport-security', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy', 'cache-control']) {
      expect(res.headers()[name], `${path} ${name}`).toBe(expected[name]);
    }
    expect(res.headers()['content-security-policy'], path).toContain("frame-ancestors 'none'");
  }
  for (const [from, to] of [['/teacher.html', '/teacher'], ['/privacy.html', '/privacy'], ['/index.html?quiz=x', '/?quiz=x']] as const) {
    const res = await request.get(from, { maxRedirects: 0 });
    expect(res.status(), from).toBe(301);
    expect(res.headers()['location'], from).toBe(to);
  }
  const asset = (await (await request.get('/')).text()).match(/assets\/[^"]+\.js/)![0];
  expect((await request.get(`/${asset}`)).headers()['cache-control']).toBe('public, max-age=31536000, immutable');
});

test('the policy is enforced and a violation is noticed', async ({ page, context }) => {
  const seen = await watch(context);
  await page.goto('privacy.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy');
  expect(seen.violations).toEqual([]);
  // An inline script, as an injection would add: blocked, and reported.
  await page.evaluate(() => {
    const s = document.createElement('script');
    s.textContent = 'window.__ran = true;';
    document.body.append(s);
  });
  await expect.poll(() => seen.violations.length).toBeGreaterThan(0);
  expect(seen.violations[0]).toMatchObject({ page: '/privacy', directive: 'script-src-elem' });
  expect(await page.evaluate(() => (window as unknown as { __ran?: boolean }).__ran)).toBeUndefined();
});

async function studentQuiz(page: Page) {
  const id = await seedQuiz({ showAnswers: true });
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await page.getByLabel('Nickname').fill('Careful Cat');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByText('Question 1 of 3')).toBeVisible({ timeout: 30_000 });
  for (let i = 0; i < 3; i++) {
    await page.getByRole('radio', { name: '4' }).check();
    if (i < 2) await page.getByRole('button', { name: 'Next' }).click();
  }
  await page.getByRole('button', { name: 'Finish quiz' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
  await expect(page.locator('.save-state')).toHaveText('Saved', { timeout: 30_000 });
}

test('a student quiz, the teacher sign-in and the privacy page run without a CSP violation', async ({ page, context }, info) => {
  test.setTimeout(120_000);
  const seen = await watch(context);

  await page.goto('./');
  await expect(page.getByText(NOTICE, { exact: true })).toBeVisible();
  await studentQuiz(page);

  await page.goto('teacher.html');
  await expect(page).toHaveURL(/\/teacher$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Teacher sign-in');
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  // Signed in (Auth emulator), the teacher page reads Firestore to ask for access.
  await signInAs(page, { email: `csp-${info.project.name}-${info.testId}@example.com`, name: 'Cora Csp' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ask for access');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Teacher sign-in');
  await page.getByRole('link', { name: 'Privacy notice' }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy');

  if (seen.errors.length > 0) await info.attach('browser errors', { body: seen.errors.join('\n') });
  expect(seen.violations).toEqual([]);
  expect(seen.blocked()).toEqual([]);
});
