// The signed-out teacher sign-in page against the emulator build (npm run test:e2e -- signin-page): one narrow card
// at the top, both sign-in buttons in the first screen, the pop-up hint only after the pop-up fails, and the
// show/hide password button.
import { expect, test, type Page } from '@playwright/test';

const POPUPS = 'If no Google window opened, your browser may have blocked pop-ups. Allow pop-ups for this site, then try again.';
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

  test('the pop-up hint is hidden at first and is the only message after the Google pop-up is blocked', async ({ page }) => {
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
    // One message only, in a polite live region, so screen readers announce it too.
    await expect(page.getByRole('status').filter({ hasText: POPUPS })).toBeVisible();
    await expect(page.getByText(POPUPS)).toHaveCount(1);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText(/sign-in window was blocked/)).toHaveCount(0);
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
