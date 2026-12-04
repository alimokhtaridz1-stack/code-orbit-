// Teacher sign-in with email and password against the emulator build (npm run test:e2e -- email-signin): creating an
// account, verifying the email through the Auth emulator, waiting for the owner's approval, and the messages that never
// say whether an email has an account. Every test uses its own made-up emails, because tests run in parallel.
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { doc, setDoc, Timestamp } from 'firebase/firestore';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { admin, readDoc, seedOwner, signInAs } from './helpers';

const NOTICE = 'Unofficial practice quiz. Not made or approved by Logiscool.';
const SIGN_IN_PROVIDER = 'Google provides teacher sign-in, with Google or with email and password. Email sign-in uses Google reCAPTCHA to check that you are a person.';
const WRONG_LOGIN = 'Email or password is not right.';
const RESET_SENT = 'If this email has an account, we sent a reset link.';
const SIGN_UP_FAILED = "We couldn't create this account. If you already have one, sign in or reset your password.";
const SHORT_PASSWORD = 'Your password is too short. Use at least 10 characters.';
const PASSWORD_HINT = 'Use at least 10 characters. Never use your Logiscool password.';
const LOGISCOOL_HINT = 'This is not a Logiscool login. Never use your Logiscool password here.';
const NOT_VERIFIED_YET = 'Your email is not verified yet. Open the link in the email, then press the button again.';
const REQUEST_SENT = "Your account is waiting for the site owner's approval. Check back later.";
const PASSWORD = 'a-long-password-1';
const PROJECT = 'demo-code-orbit';

const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Teacher menu' });
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });

function authHost(): string {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!host) throw new Error('These tests need the Auth emulator. Run them with npm run test:e2e.');
  return host;
}

type OobCode = { email: string; oobLink: string; requestType: string };
/** The emails the Auth emulator would have sent to this address. */
async function emails(email: string, type: 'VERIFY_EMAIL' | 'PASSWORD_RESET'): Promise<OobCode[]> {
  const r = await fetch(`http://${authHost()}/emulator/v1/projects/${PROJECT}/oobCodes`);
  const all = ((await r.json()) as { oobCodes?: OobCode[] }).oobCodes ?? [];
  return all.filter((c) => c.email === email && c.requestType === type);
}

/** Opens the newest verification link, as the teacher does from the email. */
async function clickVerifyLink(email: string): Promise<void> {
  const link = (await emails(email, 'VERIFY_EMAIL')).at(-1);
  if (!link) throw new Error(`No verification email for ${email}`);
  expect((await fetch(link.oobLink)).ok).toBe(true);
}

/** An email-and-password account made straight in the Auth emulator, not verified. */
async function makeAccount(email: string, password = PASSWORD): Promise<void> {
  const r = await fetch(`http://${authHost()}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  expect(r.ok).toBe(true);
}

async function seedCourses(): Promise<void> {
  await admin(async (d) => {
    for (const c of STARTER_COURSES) {
      await setDoc(doc(d, 'courses', c.id), {
        name: c.name, active: c.active, sections: c.sections.map((s) => ({ id: s.id, title: s.title })), createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
      });
    }
  });
}

test.describe('email and password', () => {
  test('a teacher creates an account, verifies the email, waits for approval, then makes a link', async ({ page, browser }, info) => {
    const email = mail(info, 'erin');
    await seedCourses();
    await page.goto('teacher.html');
    await expect(h1(page)).toHaveText('Teacher sign-in');
    await expect(page.getByText(SIGN_IN_PROVIDER)).toHaveCount(0); // on the privacy page only
    await expect(page.getByText(NOTICE, { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();

    await page.getByRole('button', { name: 'Create an account' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Create an account' })).toBeFocused();
    await expect(field(page, 'Password')).toHaveAccessibleDescription(`${PASSWORD_HINT} ${LOGISCOOL_HINT}`);
    await field(page, 'Your name').fill('  Erin   Email ');
    await field(page, 'Email').fill(email);
    await field(page, 'Password').fill('too-short');
    await page.getByRole('button', { name: 'Create account' }).click();
    // The problem is marked on the field itself, and the field gets the keyboard.
    await expect(field(page, 'Password')).toHaveAttribute('aria-invalid', 'true');
    await expect(field(page, 'Password')).toBeFocused();
    await expect(page.getByText(SHORT_PASSWORD)).toBeVisible();
    await field(page, 'Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();

    // Check your email: no teacher pages, not even the access request.
    await expect(h1(page)).toHaveText('Check your email');
    await expect(page.getByText(`We sent an email to ${email}.`)).toBeVisible();
    await expect(menu(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Send the email again' })).toBeDisabled(); // just sent
    await expect(page.getByText(/You can send it again in \d+ seconds\./)).toBeVisible();
    await expect.poll(async () => (await emails(email, 'VERIFY_EMAIL')).length).toBe(1);
    await page.getByRole('button', { name: "I've verified, continue" }).click();
    await expect(page.getByRole('alert')).toHaveText(NOT_VERIFIED_YET);
    await page.reload(); // still signed in, still waiting
    await expect(h1(page)).toHaveText('Check your email');

    await clickVerifyLink(email);
    await page.getByRole('button', { name: "I've verified, continue" }).click();
    await expect(h1(page)).toHaveText('Ask for access');
    await expect(page.getByText('Erin Email', { exact: true })).toBeVisible(); // the name given at sign-up
    const uid = (await page.getByTestId('user-id').textContent())!.trim();
    await page.getByRole('button', { name: 'Ask for access' }).click();
    await expect(page.getByText(REQUEST_SENT)).toBeVisible();
    expect(await readDoc(`teacherRequests/${uid}`)).toMatchObject({ name: 'Erin Email', email });
    await page.goto('teacher.html#create');
    await expect(page.getByText(REQUEST_SENT)).toBeVisible();
    await expect(menu(page)).toHaveCount(0);

    // The owner approves, exactly as for a Google account.
    const ownerPage = await (await browser.newContext()).newPage();
    const owner = await signInAs(ownerPage, { email: mail(info, 'owner'), name: 'Olive Owner' }, 'teacher.html#teachers');
    await seedOwner(owner.uid);
    await ownerPage.reload();
    const request = ownerPage.getByRole('listitem').filter({ hasText: email });
    await expect(request).toContainText('Erin Email');
    await request.getByRole('button', { name: 'Approve' }).click();
    await ownerPage.getByRole('dialog', { name: 'Approve this teacher?' }).getByRole('button', { name: 'Approve' }).click();
    await expect.poll(async () => (await readDoc(`teachers/${uid}`))?.approvedBy).toBe(owner.uid);

    await page.getByRole('button', { name: 'Check again' }).click();
    await expect(menu(page).getByRole('link', { name: 'Home' })).toBeVisible();
    await page.goto('teacher.html#create');
    const form = page.getByRole('region', { name: 'New quiz link' });
    await form.getByLabel('Quiz name').fill('Email week');
    await form.getByLabel('Course', { exact: true }).selectOption({ label: '221 - Blox Advanced fast' });
    await form.getByRole('button', { name: 'Create link' }).click();
    const link = page.getByRole('textbox', { name: 'Quiz link' });
    await expect(link).toBeVisible({ timeout: 30_000 });
    const value = await link.inputValue();
    expect(value).toContain('?quiz=221-email-week-'); // course + quiz name only
    expect(value).not.toContain('erin'); // a new link never carries the teacher's name
  });

  test('a wrong password and an unknown email show the same message', async ({ page }, info) => {
    const email = mail(info, 'wes');
    await makeAccount(email);
    await page.goto('teacher.html');
    await field(page, 'Email').fill(email);
    await field(page, 'Password').fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText(WRONG_LOGIN);
    await field(page, 'Email').fill(mail(info, 'nobody'));
    await field(page, 'Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText(WRONG_LOGIN);
    await expect(h1(page)).toHaveText('Teacher sign-in');

    // The right password signs in; the email is not verified yet.
    await field(page, 'Email').fill(email);
    await field(page, 'Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(h1(page)).toHaveText('Check your email');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(h1(page)).toHaveText('Teacher sign-in');
  });

  test('forgot password says the same whether or not the email has an account', async ({ page }, info) => {
    const email = mail(info, 'fay');
    await makeAccount(email);
    await page.goto('teacher.html');
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Reset your password' })).toBeFocused();
    await expect(field(page, 'Password')).toHaveCount(0);
    await field(page, 'Email').fill(email);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByRole('status').filter({ hasText: RESET_SENT })).toBeVisible();
    await expect.poll(async () => (await emails(email, 'PASSWORD_RESET')).length).toBe(1);

    const nobody = mail(info, 'nobody');
    await field(page, 'Email').fill(nobody);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByRole('status').filter({ hasText: RESET_SENT })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(await emails(nobody, 'PASSWORD_RESET')).toHaveLength(0);

    await page.getByRole('button', { name: 'Back to sign in' }).click();
    // The sign-in form has no heading (the welcome above it has the page's h2).
    await expect(page.getByRole('region', { name: 'Sign in' }).getByRole('heading', { level: 2 })).toHaveCount(0);
    await expect(field(page, 'Email')).toBeFocused();
  });

  test('an email that already has an account gets the same neutral message as any failed sign-up', async ({ page }, info) => {
    const email = mail(info, 'dot');
    await makeAccount(email);
    await page.goto('teacher.html');
    await page.getByRole('button', { name: 'Create an account' }).click();
    await field(page, 'Your name').fill('Dot Double');
    await field(page, 'Email').fill(email);
    await field(page, 'Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('alert')).toHaveText(SIGN_UP_FAILED);
    await expect(h1(page)).toHaveText('Teacher sign-in');
  });

  test('if the check-your-email messages cannot load, it says so and Try again loads them', async ({ page }, info) => {
    const email = mail(info, 'vera');
    await makeAccount(email);
    await page.goto('teacher.html');
    await field(page, 'Email').fill(email);
    await field(page, 'Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(h1(page)).toHaveText('Check your email');

    // A fresh load whose email messages cannot be fetched: the page says so instead of loading for ever.
    let blocked = true;
    await page.route('**/emailAuth-*.js', async (route) => {
      if (blocked) await route.abort();
      else await route.continue();
    });
    await page.reload();
    await expect(h1(page)).toHaveText('Check your email');
    await expect(page.getByText('Could not connect. Check your internet and try again.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: "I've verified, continue" })).toHaveCount(0);

    blocked = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText(`We sent an email to ${email}.`)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: "I've verified, continue" })).toBeVisible();
  });

  test('fits a phone screen without sideways scrolling', async ({ page }) => {
    await page.goto('teacher.html');
    await page.getByRole('button', { name: 'Create an account' }).click();
    await expect(field(page, 'Your name')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
