// Public pages before sign-in against the emulator build (npm run test:e2e -- public-pages): the landing
// page at / for a visitor with no quiz link, the teacher welcome above the sign-in form, fast first load
// (the landing never downloads the quiz or Firebase code), and the Google sign-in redirect fallback when
// the pop-up is blocked or stays silent.
import { expect, test, type Page, type Route } from '@playwright/test';
import { seedTeacher } from './helpers';

const NOTICE = 'Unofficial practice quiz. Not made or approved by Logiscool.';
const NOT_AVAILABLE = 'This quiz is not available. Ask your teacher for a new link.';

const googleButton = (page: Page) => page.getByRole('button', { name: 'Sign in with Google' });

/**
 * Firebase first loads Google's iframe helper (gapi) from apis.google.com, then opens the sign-in window.
 * A small stand-in for gapi keeps these tests offline; each test then chooses what window.open does.
 */
const gapiStub = () => {
  // send answers the SDK's web-storage check ("supported"), so the pop-up flow reaches the point where
  // it waits for the window, as it does with Google's real helper. Like the real helper (a message
  // round-trip), the answer arrives asynchronously.
  const iframe = {
    restyle: async () => undefined,
    ping: (done: () => void) => Promise.resolve(done()),
    register: (name: string, handler: (event: unknown) => void) => {
      // The redirect test hands the emulator's real sign-in result to this stand-in through local
      // storage (Google's real transport cannot load offline); deliver it like the helper iframe would.
      if (name !== 'authEvent') return;
      const stored = localStorage.getItem('codeOrbitTestAuthEvent');
      if (!stored) return;
      localStorage.removeItem('codeOrbitTestAuthEvent');
      setTimeout(() => handler({ authEvent: JSON.parse(stored) as unknown }), 0);
    },
    send: (key: string, _data: unknown, done: (result: unknown) => void) => {
      setTimeout(() => {
        try {
          done([{ [key]: true }]);
        } catch {
          // The real helper delivers answers through a message listener, whose errors go nowhere.
        }
      }, 0);
    },
  };
  (window as unknown as { gapi: unknown }).gapi = {
    iframes: {
      Iframe: function Iframe() {},
      CROSS_ORIGIN_IFRAMES_FILTER: {},
      getContext: () => ({ open: (_options: unknown, ready: (f: typeof iframe) => unknown) => ready(iframe) }),
    },
  };
};

test.describe('the landing page', () => {
  test('says what Code Orbit is, with the teacher and student paths, three steps and answers', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open your quiz link');
    await expect(page.getByText('Free practice quizzes for the Logiscool Visual Programming Exam (courses 221 and 212).')).toBeVisible();

    const teachers = page.getByRole('region', { name: 'For teachers' });
    await expect(teachers.getByRole('link', { name: 'Sign in with Google' })).toHaveAttribute('href', 'teacher.html');
    await expect(page.getByRole('link', { name: 'Teacher sign-in', exact: true })).toHaveAttribute('href', 'teacher.html');

    // Ali (2026-12-05): the student box is one short line, with no steps or extra notes.
    const students = page.getByRole('region', { name: 'For students' });
    await expect(students.getByText('Open the quiz link from your teacher.')).toBeVisible();
    await expect(students.locator('p')).toHaveCount(1);
    await expect(students.locator('ol, ul')).toHaveCount(0);

    const how = page.getByRole('region', { name: 'How Code Orbit works' });
    await expect(how.getByRole('listitem')).toHaveCount(3);
    await expect(how.getByText('A teacher creates a quiz link')).toBeVisible();
    await expect(how.getByText('Students open the link and practise')).toBeVisible();
    await expect(how.getByText('The teacher sees what to teach next')).toBeVisible();

    await expect(page.getByRole('figure')).toContainText('Example results page (made-up numbers).');
    await expect(page.getByText(NOTICE, { exact: true })).toBeVisible();

    const faq = page.getByRole('region', { name: 'Questions and answers' });
    await expect(faq.locator('details')).toHaveCount(6);
    await faq.getByText('How long are results kept?').click();
    await expect(faq.getByText(/Tries are deleted automatically 30 days after they start/)).toBeVisible();
    await faq.getByText('Do students need an account?').click();
    await expect(faq.getByText(/There is no student password/)).toBeVisible();
  });

  test('downloads no quiz or Firebase code: the landing is light', async ({ page }) => {
    const scripts: string[] = [];
    let scriptBytes = 0;
    page.on('response', async (r) => {
      if (r.url().endsWith('.js')) {
        scripts.push(r.url());
        scriptBytes += (await r.body().catch(() => Buffer.alloc(0))).length;
      }
    });
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open your quiz link');
    await page.waitForLoadState('networkidle');
    expect(scripts.length).toBeGreaterThan(0);
    for (const url of scripts) {
      expect(url, url).not.toMatch(/Question-|App-|firebase|firestore|identitytoolkit/);
    }
    expect(scriptBytes).toBeLessThan(120_000);
  });

  test('works at 360 px with full-size targets and no sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('./');
    await expect(page.getByRole('link', { name: 'Sign in with Google' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    for (const name of ['Sign in with Google', 'Teacher sign-in']) {
      const box = (await page.getByRole('link', { name }).boundingBox())!;
      expect(box.height, name).toBeGreaterThanOrEqual(48);
    }
    const summary = (await page.locator('.landing-faq summary').first().boundingBox())!;
    expect(summary.height).toBeGreaterThanOrEqual(48);
  });

  test('keyboard: the skip link works and the teacher path is reachable with a visible focus', async ({ page }) => {
    await page.goto('./');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('content');

    const cta = page.getByRole('link', { name: 'Sign in with Google' });
    for (let i = 0; i < 12 && !(await cta.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press('Tab');
    }
    await expect(cta).toBeFocused();
    const outline = await cta.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe('none');
  });

  test('right-to-left: the layout mirrors and nothing scrolls sideways', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('./');
    await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const badge = (await page.locator('.landing-how .step-badge').first().boundingBox())!;
    expect(badge.x).toBeGreaterThan(180); // the first step starts from the right
    const bar = (await page.locator('.dash-bar').first().boundingBox())!;
    const fill = (await page.locator('.dash-fill').first().boundingBox())!;
    expect(Math.abs((fill.x + fill.width) - (bar.x + bar.width))).toBeLessThan(2); // bars fill from the right
    await expect(page.getByRole('link', { name: 'Sign in with Google' })).toBeVisible();
  });

  test('a quiz link that cannot open shows its message, with the landing page below it', async ({ page }) => {
    await page.goto('./?quiz=no-such-quiz-0000000000000000');
    await expect(page.getByRole('heading', { name: 'Quiz not available' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(NOT_AVAILABLE)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Sign in with Google' })).toBeVisible();
    await expect(page.getByText('Open the quiz link from your teacher.')).toBeVisible();
  });

  test('without JavaScript the static skeleton and the JavaScript note show', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('./');
    await expect(page.getByText('Loading Code Orbit…')).toBeVisible();
    await expect(page.getByText(/Code Orbit needs JavaScript to run/)).toBeVisible();
    await expect(page.getByText(NOTICE, { exact: true })).toBeVisible();
    await context.close();
  });
});

test.describe('the teacher sign-in page', () => {
  test('welcomes the teacher and explains the three steps, with the form unchanged', async ({ page }) => {
    await page.goto('teacher.html');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Teacher sign-in');
    const welcome = page.getByRole('region', { name: 'Welcome, teacher' });
    await expect(welcome.getByText(/Practice quizzes for the Logiscool Visual Programming Exam \(courses 221 and 212\)/)).toBeVisible();
    await expect(welcome.getByText('Create a quiz link for your class.')).toBeVisible();
    await expect(welcome.getByText('Students open it with their Logiscool username and a nickname.')).toBeVisible();
    await expect(welcome.getByText('See scores and the concepts to teach next.')).toBeVisible();
    await expect(googleButton(page)).toBeVisible();
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
    await welcome.getByRole('link', { name: 'See how Code Orbit works' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open your quiz link');
  });

  test('a blocked Google pop-up falls back to the full-page sign-in and lands signed in', async ({ page }) => {
    // A fresh account per project: the desktop run approves its account, and the emulator gives the
    // same email the same user id, so a shared email would land the phone run straight on Home.
    const email = `redirect-teacher-${test.info().project.name}@example.com`;
    await page.addInitScript(gapiStub);
    await page.addInitScript(() => { window.open = () => null; }); // a pop-up blocker
    await page.goto('teacher.html');
    await expect(googleButton(page)).toBeVisible();
    await googleButton(page).click();

    // The full-page sign-in: Google's page, served here by the Auth emulator.
    await page.waitForURL(/\/emulator\/auth\/handler/, { timeout: 30_000 });

    // Google sends the teacher back to the teacher page. There, Google's helper iframe would hand the
    // sign-in result to the page through gapi; that transport cannot load in this offline test (and the
    // page's Content-Security-Policy rightly keeps test frames out). So the test carries the real
    // result the emulator stored for the helper, and the gapi stand-in delivers it through the SDK's
    // own event path (see gapiStub). Everything else — the redirect, the account, the sign-in
    // exchange with the emulator — is the real flow.
    // The return navigation is held on a blank page first: if the real page loaded before the result
    // was ready to hand over, the SDK would settle the redirect as empty and clear its pending state,
    // and the result could no longer be delivered.
    const holdReturn = async (route: Route) => {
      await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>hold</title>' });
    };
    await page.route('**/teacher**', holdReturn);

    await page.getByRole('button', { name: /add new account/i }).click();
    await page.getByLabel(/email/i).fill(email);
    await page.getByLabel(/display name/i).fill('Redirect Teacher');
    await page.getByRole('button', { name: /sign in with google\.com/i }).click();

    await page.waitForURL(/\/teacher/, { timeout: 30_000 });
    await page.goto('http://127.0.0.1:9099/emulator/auth/iframe?apiKey=demo-api-key&appName=%5BDEFAULT%5D');
    const authEvent = await page.evaluate(() => sessionStorage.getItem('firebase:redirectEvent:demo-api-key:[DEFAULT]'));
    expect(authEvent).toBeTruthy();
    await page.unroute('**/teacher**', holdReturn);
    await page.addInitScript((e) => {
      if (location.pathname.includes('teacher')) localStorage.setItem('codeOrbitTestAuthEvent', e!);
    }, authEvent);
    await page.goto('teacher.html');

    // Signed in: a new account asks for access first.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ask for access', { timeout: 30_000 });
    await expect(page.getByText(email)).toBeVisible();
    await expect(page.getByText('Signing in…')).toHaveCount(0);

    // Approved by the owner, the same sign-in opens the teacher pages.
    const uid = (await page.getByTestId('user-id').textContent())!.trim();
    await seedTeacher({ uid, name: 'Redirect Teacher', email });
    await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Home', { timeout: 30_000 });
  });

  test('a silent Google pop-up times out into the full-page sign-in, and the button never wedges', async ({ page }) => {
    let handlerHits = 0;
    await page.route('**/emulator/auth/handler**', async (route) => {
      handlerHits++;
      const back = new URL('teacher.html', route.request().frame().url()).href;
      await route.fulfill({ status: 302, headers: { location: back } });
    });
    await page.addInitScript(gapiStub);
    await page.addInitScript(() => {
      (window as unknown as { __codeOrbitPopupTimeoutMs: number }).__codeOrbitPopupTimeoutMs = 2500;
      // A window that opens but never answers: the fresh-tab failure behind "Signing in…" for ever.
      window.open = () => ({ closed: false, close() {}, focus() {}, location: { href: '' } }) as unknown as Window;
    });
    await page.goto('teacher.html');
    await expect(googleButton(page)).toBeVisible();
    await googleButton(page).click();
    // The button's own text changes while it waits, so follow it by its class, not its name.
    const google = page.locator('.google-btn');
    await expect(google).toHaveText(/Signing in…/);

    // The timeout sends the page to Google's full-page sign-in; the route sends it straight back.
    await expect.poll(() => handlerHits, { timeout: 30_000 }).toBeGreaterThan(0);
    await expect(googleButton(page)).toBeEnabled({ timeout: 30_000 });
    await expect(googleButton(page)).toHaveText(/Sign in with Google/);
    await expect(page.getByText('Signing in…')).toHaveCount(0);
  });
});
