// Public pages before sign-in against the emulator build (npm run test:e2e -- public-pages): the landing
// page at / for a visitor with no quiz link, the teacher welcome above the sign-in form, fast first load
// (the landing never downloads the quiz or Firebase code), and same-tab Google sign-in.
import { expect, test, type Page, type Route } from '@playwright/test';
import { seedQuiz, seedTeacher, uidOfEmail } from './helpers';

const NOTICE = 'Unofficial practice quiz. Not made or approved by Logiscool.';
const NOT_AVAILABLE = 'This quiz is not available. Ask your teacher for a new link.';

const googleButton = (page: Page) => page.getByRole('button', { name: 'Sign in with Google' });

/**
 * Firebase first loads Google's iframe helper (gapi) from apis.google.com, then redirects in the same tab.
 * A small stand-in for gapi keeps these tests offline; each test then chooses what window.open does.
 */
const gapiStub = () => {
  // Answer the SDK's storage check asynchronously, like the real iframe.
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
  test('says what MyLogiBoard is in one line, with the teacher and student paths and no extra sections', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open your quiz link');
    await expect(page.getByText(/Practise Visual Programming, Mix and Python\./)).toBeVisible();

    const teachers = page.getByRole('region', { name: 'For teachers' });
    await expect(teachers.getByRole('link', { name: 'Sign in as a trainer' })).toHaveAttribute('href', 'teacher.html');
    await expect(page.getByRole('link', { name: 'Teacher sign-in', exact: true })).toHaveAttribute('href', 'teacher.html');

    const students = page.getByRole('region', { name: "For students" });
    await expect(students.getByRole('link',{name:'Join a class'})).toHaveAttribute('href','/?class=');
    await expect(students.getByText('Open the quiz link from your teacher.')).toBeVisible();
    await expect(students.getByText('No account or password needed.')).toBeVisible();

    // No long explaining sections: the old "How MyLogiBoard works" steps and the sample results picture are gone.
    await expect(page.getByRole('region', { name: 'How MyLogiBoard works' })).toHaveCount(0);
    await expect(page.getByRole('figure')).toHaveCount(0);
    await expect(page.getByText(/made up/)).toHaveCount(0);
    await expect(page.getByText(NOTICE, { exact: true })).toHaveCount(0);

    await expect(page.locator('.landing-faq')).toHaveCount(0);

    // No privacy summary box: the privacy page is one link away.
    await expect(page.getByRole('region', { name: 'Private by design' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Privacy', exact: true })).toHaveAttribute('href', 'privacy.html');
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
    await expect(page.getByRole('link', { name: 'Sign in as a trainer' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    for (const name of ['Sign in as a trainer', 'Teacher sign-in']) {
      const box = (await page.getByRole('link', { name }).boundingBox())!;
      expect(box.height, name).toBeGreaterThanOrEqual(48);
    }
  });

  test('keyboard: the skip link works and the teacher path is reachable with a visible focus', async ({ page }) => {
    await page.goto('./');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('content');

    const cta = page.getByRole('link', { name: 'Sign in as a trainer' });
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
    const heading = (await page.getByRole('heading', { name: 'For teachers' }).boundingBox())!;
    const card = (await page.getByRole('region', { name: 'For teachers' }).boundingBox())!;
    expect(heading.x + heading.width).toBeGreaterThan(card.x + card.width - 40); // text starts from the right
    await expect(page.getByRole('link', { name: 'Sign in as a trainer' })).toBeVisible();
  });

  test('a quiz link that cannot open shows its message, with the landing page below it', async ({ page }) => {
    await page.goto('./?quiz=no-such-quiz-0000000000000000');
    await expect(page.getByRole('heading', { name: 'Quiz not available' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(NOT_AVAILABLE)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Sign in as a trainer' })).toBeVisible();
    await expect(page.getByText('Open the quiz link from your teacher.')).toBeVisible();
  });

  test('without JavaScript the static skeleton and the JavaScript note show', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('./');
    await expect(page.getByText('Loading MyLogiBoard…')).toBeVisible();
    await expect(page.getByText(/MyLogiBoard needs JavaScript to run/)).toBeVisible();
    await expect(page.getByText(NOTICE, { exact: true })).toHaveCount(0);
    await context.close();
  });
});

test.describe('the teacher sign-in page', () => {
  test('welcomes the teacher with a short introduction, with the form unchanged', async ({ page }) => {
    await page.goto('teacher.html');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Teacher sign-in');
    const welcome = page.getByRole('region', { name: 'Welcome, teacher' });
    await expect(welcome.getByText('Create quizzes and check your class results.')).toBeVisible();
    await expect(googleButton(page)).toBeVisible();
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
    await welcome.getByRole('link', { name: 'About MyLogiBoard' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open your quiz link');
  });

  test('Google returns to the signed-in teacher page with popups blocked', async ({ page }) => {
    // A fresh account per project: the desktop run approves its account, and the emulator gives the
    // same email the same user id, so a shared email would land the phone run straight on Home.
    const email = `redirect-teacher-${test.info().project.name}-${test.info().testId}@example.com`;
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
    const uid = await uidOfEmail(email);
    await seedTeacher({ uid, name: 'Redirect Teacher', email });
    await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Home', { timeout: 30_000 });
  });

  test('Google sign-in uses the same tab without opening a popup or waiting for one', async ({ page }) => {
    let handlerHits = 0;
    await page.route('**/emulator/auth/handler**', async (route) => {
      handlerHits++;
      await route.fulfill({ status: 302, headers: { location: 'http://127.0.0.1:4173/teacher' } });
    });
    await page.addInitScript(gapiStub);
    await page.addInitScript(() => {
      window.open = () => {
        sessionStorage.setItem('popupTried', 'yes');
        return null;
      };
    });
    await page.goto('teacher.html');
    await expect(googleButton(page)).toBeVisible();
    await googleButton(page).click();
    await expect.poll(() => handlerHits, { timeout: 10_000 }).toBe(1);
    await page.waitForURL('**/teacher');
    await expect(googleButton(page)).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('popupTried'))).toBeNull();
    await expect(googleButton(page)).toBeEnabled({ timeout: 30_000 });
    await expect(googleButton(page)).toHaveText(/Sign in with Google/);
    await expect(page.getByText('Signing in…')).toHaveCount(0);
  });
});

test('class privacy and quiz startup',async({page})=>{
  await page.goto('/privacy.html');
  await expect(page.getByText(/Logiscool username/i).first()).toBeVisible();
  await expect(page.getByText(/branch ranking/i).first()).toBeVisible();
  await expect(page.getByText(/30 days after.*archiv/i).first()).toBeVisible();
  const methods:string[]=[];
  page.on('request',r=>{if(new URL(r.url()).pathname.endsWith('/startTry'))methods.push(r.method())});
  await page.goto('/?quiz='+await seedQuiz());
  await page.getByLabel('Nickname').fill('River');
  await page.getByRole('button',{name:'Start quiz'}).click();
  await expect(page.getByRole('heading',{name:'Question 1 of 3'})).toBeVisible({timeout:60000});
  expect(methods).not.toContain('GET');
  expect(methods).toContain('POST');
});
