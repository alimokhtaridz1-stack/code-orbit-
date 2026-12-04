// The signed-out teacher sign-in page against the emulator build (npm run test:e2e -- signin-page): the welcome
// beside (on phones above) one narrow card, both sign-in buttons in the first screen, the full-page sign-in
// fallback when the Google pop-up is blocked, and the show/hide password button.
import { expect, test, type Page } from '@playwright/test';

const POPUPS = 'Google sign-in did not finish. Allow pop-ups for this site, then try again, or sign in with email below.';
const LOGISCOOL_HINT = 'This is not a Logiscool login. Never use your Logiscool password here.';
const RECAPTCHA = 'This site is protected by reCAPTCHA and the Google Privacy Policy and Terms of Service apply.';

const google = (page: Page) => page.getByRole('button', { name: 'Sign in with Google' });
const signInButton = (page: Page) => page.getByRole('button', { name: 'Sign in', exact: true });
const password = (page: Page) => page.getByLabel('Password', { exact: true });

/** True when the whole element is inside the first screen, without scrolling. */
const inFirstScreen = (page: Page, name: string, exact = false) =>
  page.getByRole('button', { name, exact }).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return window.scrollY === 0 && r.top >= 0 && r.bottom <= window.innerHeight;
  });

test.describe('teacher sign-in page', () => {
  for (const [width, height] of [[1366, 768], [390, 844]] as const) {
    test(`Google and Sign in are in the first screen at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('teacher.html');
      await expect(google(page)).toBeVisible();
      expect(await inFirstScreen(page, 'Sign in with Google')).toBe(true);
      expect(await inFirstScreen(page, 'Sign in', true)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }

  test('one narrow card: Google first, then "or", then the email form; buttons as wide as the fields', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('teacher.html');
    const card = page.getByRole('region', { name: 'Sign in' });
    await expect(card).toBeVisible();
    expect((await card.boundingBox())!.width).toBeLessThanOrEqual(440);
    await expect(card.getByRole('heading')).toHaveCount(0);

    const top = async (name: string, exact = false) => (await card.getByRole('button', { name, exact }).boundingBox())!.y;
    const or = (await card.getByText('or', { exact: true }).boundingBox())!.y;
    expect(await top('Sign in with Google')).toBeLessThan(or);
    expect(or).toBeLessThan((await card.getByLabel('Email', { exact: true }).boundingBox())!.y);
    expect((await card.getByLabel('Email', { exact: true }).boundingBox())!.y).toBeLessThan(await top('Sign in', true));

    const field = (await card.getByLabel('Email', { exact: true }).boundingBox())!.width;
    expect(Math.abs((await google(page).boundingBox())!.width - field)).toBeLessThan(2);
    expect(Math.abs((await signInButton(page).boundingBox())!.width - field)).toBeLessThan(2);
    // The Google button is white with a thin grey border; Sign in is the blue button.
    const look = await google(page).evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, border: s.borderTopWidth };
    });
    expect(look).toEqual({ bg: 'rgb(255, 255, 255)', border: '1px' });
    await expect(google(page).locator('svg')).toHaveCount(1);
  });

  test('phone: the card fills the width with 16 px at each side', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('teacher.html');
    const box = (await page.getByRole('region', { name: 'Sign in' }).boundingBox())!;
    expect(Math.round(box.x)).toBe(16);
    expect(Math.round(box.width)).toBe(390 - 32);
  });

  test('a blocked Google pop-up falls back to the full-page sign-in (no hint, no stuck "Signing in...")', async ({ page }) => {
    await page.addInitScript(() => {
      // Firebase first loads Google's iframe helper (gapi) from apis.google.com, then opens the window. A small
      // stand-in for gapi keeps the test offline, and window.open returns nothing, as a pop-up blocker does.
      const iframe = { restyle: async () => undefined, ping: (done: () => void) => Promise.resolve(done()), register: () => undefined };
      (window as unknown as { gapi: unknown }).gapi = {
        iframes: {
          Iframe: function Iframe() {},
          CROSS_ORIGIN_IFRAMES_FILTER: {},
          getContext: () => ({ open: (_options: unknown, ready: (f: typeof iframe) => unknown) => ready(iframe) }),
        },
      };
      window.open = () => null;
    });
    await page.goto('teacher.html');
    await expect(google(page)).toBeVisible();
    await expect(page.getByText(POPUPS)).toHaveCount(0);
    await google(page).click();
    // The pop-up failed, so the page leaves for Google's full-page sign-in (the Auth emulator's handler
    // page here) instead of sitting on "Signing in...". Completing that sign-in is covered in public-pages.
    await page.waitForURL(/\/emulator\/auth\/handler/, { timeout: 30_000 });
  });

  test('when both Google ways fail, only the polite pop-up hint shows (no alert, no stuck button)', async ({ page }) => {
    await page.addInitScript(() => {
      // The pop-up window is refused, and starting the full-page sign-in fails too: Firebase first
      // notes the pending redirect in session storage, and that note cannot be written here.
      let popupTried = false;
      const iframe = { restyle: async () => undefined, ping: (done: () => void) => Promise.resolve(done()), register: () => undefined };
      (window as unknown as { gapi: unknown }).gapi = {
        iframes: {
          Iframe: function Iframe() {},
          CROSS_ORIGIN_IFRAMES_FILTER: {},
          getContext: () => ({ open: (_options: unknown, ready: (f: typeof iframe) => unknown) => ready(iframe) }),
        },
      };
      window.open = () => {
        popupTried = true;
        return null;
      };
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (popupTried && key.includes('pendingRedirect')) throw new Error('storage refused');
        return setItem.call(this, key, value);
      };
    });
    await page.goto('teacher.html');
    await expect(google(page)).toBeVisible();
    await google(page).click();
    // One polite hint, and nothing else: no generic error beside it, no raw text, no stuck button.
    await expect(page.getByText(POPUPS)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText('Google sign-in did not finish. Try again.', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Signing in...')).toHaveCount(0);
    await expect(google(page)).toBeEnabled();
  });

  test('if the move to Google is stopped, the button comes back with a plain message', async ({ page }) => {
    // The full-page sign-in starts, but Google's page answers with nothing to show (204), so the
    // browser stays on this page: the move was stopped and sign-in must not wedge.
    await page.route('**/emulator/auth/handler**', async (route) => {
      await route.fulfill({ status: 204, body: '' });
    });
    await page.addInitScript(() => {
      const iframe = { restyle: async () => undefined, ping: (done: () => void) => Promise.resolve(done()), register: () => undefined };
      (window as unknown as { gapi: unknown }).gapi = {
        iframes: {
          Iframe: function Iframe() {},
          CROSS_ORIGIN_IFRAMES_FILTER: {},
          getContext: () => ({ open: (_options: unknown, ready: (f: typeof iframe) => unknown) => ready(iframe) }),
        },
      };
      window.open = () => null;
    });
    await page.goto('teacher.html');
    await expect(google(page)).toBeVisible();
    await google(page).click();
    // The button's own text changes while it waits, so follow it by its class, not its name.
    await expect(page.locator('.google-btn')).toHaveText(/Signing in\.\.\./);
    // Still here after the short wait: the button works again and says plainly what happened.
    await expect(page.getByRole('alert')).toHaveText('Google sign-in did not finish. Try again.', { timeout: 30_000 });
    await expect(google(page)).toBeEnabled();
    await expect(page.getByText('Signing in...')).toHaveCount(0);
    await expect(page.getByText(POPUPS)).toHaveCount(0);
  });

  test('if the email form cannot load, it says so and Try again loads it', async ({ page }) => {
    let blocked = true;
    await page.route('**/emailAuth-*.js', async (route) => {
      if (blocked) await route.abort();
      else await route.continue();
    });
    await page.goto('teacher.html');
    // The Google path never waits for the email form, and the form's place says what happened.
    await expect(google(page)).toBeVisible();
    await expect(page.getByText('Could not connect. Check your internet and try again.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel('Email', { exact: true })).toHaveCount(0);
    blocked = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(signInButton(page)).toBeVisible();
  });

  test('the show/hide password button switches the password field, in sign-in and sign-up', async ({ page }) => {
    await page.goto('teacher.html');
    await expect(password(page)).toHaveAccessibleDescription(LOGISCOOL_HINT);
    for (const step of ['sign in', 'sign up']) {
      if (step === 'sign up') await page.getByRole('button', { name: 'Create an account' }).click();
      await password(page).fill('a-long-password-1');
      const toggle = page.getByRole('button', { name: 'Show password' });
      await expect(password(page)).toHaveAttribute('type', 'password');
      await expect(toggle).toHaveAttribute('aria-pressed', 'false');
      await toggle.click();
      await expect(password(page)).toHaveAttribute('type', 'text');
      const hide = page.getByRole('button', { name: 'Hide password' });
      await expect(hide).toHaveAttribute('aria-pressed', 'true');
      await expect(password(page)).toHaveValue('a-long-password-1');
      await hide.click();
      await expect(password(page)).toHaveAttribute('type', 'password');
      const size = (await page.getByRole('button', { name: 'Show password' }).boundingBox())!;
      expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);
    }
  });

  test('notes: the student line, the owner approval, the reCAPTCHA notice with its links, and privacy', async ({ page }) => {
    await page.goto('teacher.html');
    await expect(page.getByText('Open the quiz link your teacher gave you.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Student?' })).toBeVisible();
    await expect(page.getByText('New accounts are approved by the site owner.')).toBeVisible();
    await expect(page.getByText(RECAPTCHA)).toBeVisible();
    for (const [name, href] of [['Privacy Policy', 'https://policies.google.com/privacy'], ['Terms of Service', 'https://policies.google.com/terms']] as const) {
      const link = page.getByRole('link', { name, exact: true });
      await expect(link).toHaveAttribute('href', href);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
    await expect(page.getByRole('link', { name: 'Privacy notice' })).toHaveAttribute('href', 'privacy.html');
    await expect(page.getByRole('button', { name: 'Forgot password?' })).toBeVisible();
  });
});
