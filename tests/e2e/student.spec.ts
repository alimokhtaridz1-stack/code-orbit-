// Student Start and quiz pages against the emulator build (npm run test:e2e -- student).
import { expect, test, type Browser, type Page, type Route } from '@playwright/test';
import { builtIn, closeQuiz, finishQuizNow, fixedQuestion, moveTryStart, openQuestionNav, readTries, seedQuiz } from './helpers';

const NOTICE = 'Unofficial practice quiz. Not made or approved by Logiscool.';
const NICKNAME_MESSAGE = "Don't use your real name. Use the same nickname each time.";
const NOT_AVAILABLE = 'This quiz is not available. Ask your teacher for a new link.';
const SLOW = 'Still loading. Check your internet, or try again in a few minutes.';
const NO_STORAGE = "This device can't remember your try. Don't close this page.";
const START_PRIVACY = 'Your teacher sees your nickname, scores and stars, and your class name / student ID if you add one, but not your answers.';
const FIRESTORE = '**/google.firestore.v1.Firestore/**';
/** The quiz server's start (the callable function, through the Functions emulator). */
const START = '**/startTry';

const open = (page: Page, id: string) => page.goto(`./?quiz=${encodeURIComponent(id)}`);
const timerSeconds = async (page: Page): Promise<number> => {
  const [m, s] = (await page.locator('.timer-value').textContent())!.split(':').map(Number);
  return m! * 60 + s!;
};

/** Opens the quiz and presses Start quiz; the start is refused with this message, and no try is shown. */
async function startRefused(page: Page, id: string, message: string) {
  await open(page, id);
  await page.getByLabel('Logiscool username').fill('user.7');
  await page.getByLabel('Nickname').fill('Star7');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('alert')).toHaveText(message);
  await expect(page.getByRole('heading', { name: /Question 1 of/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start quiz' })).toBeEnabled();
}

async function startQuiz(page: Page, id: string, nickname = 'Star7', total = 3) {
  await open(page, id);
  await page.getByLabel('Logiscool username').fill('user.7');
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  // 30 seconds, like the other start helpers: up to 20 browsers start at once on a small CI machine.
  await expect(page.getByRole('heading', { name: `Question 1 of ${total}` })).toBeVisible({ timeout: 30_000 });
}

/** Holds every request to start a try (a slow cold start of the quiz server) until `release` is called. */
async function holdStarts(page: Page): Promise<() => Promise<void>> {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  await page.route(START, async (route: Route) => {
    await gate;
    await route.continue().catch(() => undefined); // the browser may have given up on this request already
  });
  return async () => {
    release();
    await page.unroute(START);
  };
}

test.describe('opening the site', () => {
  test('without a quiz link: a short message and the teacher sign-in link, no quiz list', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open your quiz link');
    await expect(page.getByText('Open the quiz link from your teacher.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Teacher sign-in' })).toHaveAttribute('href', 'teacher.html');
    await expect(page.getByText(NOTICE, { exact: true })).toBeVisible();
  });

  test('damaged, missing and closed links all show the same message', async ({ page }) => {
    const closed = await seedQuiz();
    await closeQuiz(closed);
    const missing = `${closed.slice(0, -16)}2222222222222222`;
    for (const id of ['BAD!!', 'x', missing, closed]) {
      await open(page, id);
      await expect(page.getByText(NOT_AVAILABLE)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
      await expect(page.getByLabel('Nickname')).toHaveCount(0);
    }
  });

  test('an unsupported question version and damaged questions have their own messages', async ({ page }) => {
    // The page never reads the question copy: the quiz server finds the problem when a try starts.
    const future = await seedQuiz({ questions: builtIn('3A'), contentJson: (j) => j.replace('"templateVersion":1', '"templateVersion":2') });
    await startRefused(page, future, 'This quiz has a type of question this site cannot show. Ask your teacher for a new link.');
    const damaged = await seedQuiz({ contentJson: () => '{"version":1' });
    await startRefused(page, damaged, "This quiz cannot open because some saved information is broken. Ask your teacher for a new link.");
    expect(await readTries(damaged)).toHaveLength(0);
  });

  test('a quiz server that cannot be reached says so, and Start works again after', async ({ page }) => {
    const id = await seedQuiz();
    await page.route(START, (route) => route.abort());
    await startRefused(page, id, 'Could not connect. Check your internet and try again.');
    await page.unroute(START);
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
  });

  test('connection problems show their message, and Try again loads the quiz', async ({ page }) => {
    const id = await seedQuiz({ name: 'Connection quiz' });
    await page.route(FIRESTORE, (route) => route.abort());
    await open(page, id);
    await expect(page.getByText('Could not connect. Check your internet and try again.')).toBeVisible({ timeout: 30_000 });
    await page.unroute(FIRESTORE);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Connection quiz' })).toBeVisible({ timeout: 30_000 });
  });

  test('a busy quiz server shows its message, and Try again loads the quiz', async ({ page }) => {
    // Firestore cannot be made to refuse for its daily limit, so the emulator build lets a test choose the error.
    const id = await seedQuiz({ name: 'Limit quiz' });
    await page.addInitScript(() => { (window as { __codeOrbitLoadFault?: string }).__codeOrbitLoadFault = 'limit'; });
    await open(page, id);
    await expect(page.getByText('The quiz is busy right now. Try again in a few minutes.')).toBeVisible();
    await page.evaluate(() => { delete (window as { __codeOrbitLoadFault?: string }).__codeOrbitLoadFault; });
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Limit quiz' })).toBeVisible();
  });
});

test.describe('Start', () => {
  test('shows the quiz details, the nickname message, privacy and the notice; Results is locked', async ({ page }) => {
    const id = await seedQuiz({ name: 'Week 3 practice', timeLimitMinutes: 15 });
    await open(page, id);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Start');
    await expect(page.getByRole('heading', { name: 'Week 3 practice' })).toBeVisible();
    const details = page.locator('.quiz-details');
    await expect(details).toContainText('221 - Blox Advanced fast');
    await expect(details.locator('div', { hasText: 'Questions' })).toContainText('3');
    await expect(details.locator('div', { hasText: 'Sections' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'How it works' })).toBeVisible();
    await expect(page.getByText('You see the answers at the end.')).toBeVisible();
    await expect(page.getByText('You can skip a question and come back.')).toBeVisible();
    await expect(details.locator('div', { hasText: 'Time limit' })).toContainText('15 minutes');
    await expect(page.getByText(NICKNAME_MESSAGE, { exact: true })).toBeVisible();
    // One short privacy line with the link; the full notes are on the privacy page.
    await expect(page.locator('p', { hasText: START_PRIVACY })).toHaveText(`${START_PRIVACY} Read the privacy page`);
    await expect(page.getByRole('main')).not.toContainText(/Firebase|server/);
    await expect(page.getByRole('link', { name: 'Read the privacy page' })).toHaveAttribute('href', 'privacy.html');
    await expect(page.getByText(NOTICE, { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Results' })).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByText(NO_STORAGE)).toHaveCount(0);
  });

  test('checks the nickname before saving anything', async ({ page }) => {
    const id = await seedQuiz();
    await open(page, id);
    await page.getByLabel('Logiscool username').fill('user.7');
    await page.getByLabel('Nickname').fill('🙂🙂');
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(page.getByText('Use only letters, numbers, spaces, - and _. No emoji or other symbols.')).toBeVisible();
    await page.getByLabel('Logiscool username').fill('user.7');
    await page.getByLabel('Nickname').fill('a');
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(page.getByText('Your nickname is too short. Use at least 2 characters.')).toBeVisible();
    expect(await readTries(id)).toHaveLength(0);
  });

  test('before Opens it shows the opening time; after Closes the unavailable message', async ({ page }) => {
    const later = new Date(Date.now() + 3 * 86_400_000);
    const notYet = await seedQuiz({ opensAt: later });
    await open(page, notYet);
    await expect(page.getByText(/^This quiz opens on .+\.$/)).toBeVisible();
    await expect(page.getByLabel('Nickname')).toHaveCount(0);
    const ended = await seedQuiz({ closesAt: new Date(Date.now() - 60_000) });
    await open(page, ended);
    await expect(page.getByText(NOT_AVAILABLE)).toBeVisible();
    await expect(page.getByLabel('Nickname')).toHaveCount(0);
  });

  test('waits for the save, makes one try on a double click, and says when the save is slow', async ({ page }) => {
    test.setTimeout(90_000);
    const id = await seedQuiz();
    await open(page, id);
    await page.getByLabel('Logiscool username').fill('user.7');
    await page.getByLabel('Nickname').fill('Slow Sam');
    const release = await holdStarts(page);
    await page.getByRole('button', { name: 'Start quiz' }).dblclick();
    const starting = page.getByRole('button', { name: 'Starting…' });
    await expect(starting).toBeDisabled();
    await expect(page.getByText(SLOW)).toHaveCount(0);
    await expect(page.getByText(SLOW)).toBeVisible({ timeout: 20_000 });
    await expect(starting).toBeDisabled();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toHaveCount(0);
    await release();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });
    const tries = await readTries(id);
    expect(tries).toHaveLength(1);
    expect(tries[0]).toMatchObject({ nickname: 'Slow Sam', nicknameKey: 'slow sam', status: 'started' });
  });

  test('a link with answers turned off does not promise answers at the end', async ({ page }) => {
    const id = await seedQuiz({ shuffle: false, showAnswers: false });
    await page.goto(`/?quiz=${id}`);
    await expect(page.getByText('At the end you see your score, not the answers.')).toBeVisible();
    await expect(page.getByText('You see the answers at the end.')).toHaveCount(0);
    await startQuiz(page, id, 'Quiet Quinn');
    await page.getByRole('radio').first().click();
    await finishQuizNow(page);
    await expect(page.getByText('Your teacher has turned off answers for this quiz.')).toBeVisible();
    await expect(page.getByText('Correct answer')).toHaveCount(0);
  });

  test('Finish quiz shows from the last question on, and its check lists what is not answered yet', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id, 'Last Lou');
    const finish = page.getByRole('button', { name: 'Finish quiz' });
    // Finish is not shown until the student reaches the last question; then it stays.
    await expect(finish).toHaveCount(0);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(finish).toHaveCount(0);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { name: 'Question 3 of 3' })).toBeVisible();
    await expect(finish).toBeVisible();
    await page.getByRole('button', { name: 'Previous' }).click();
    await page.getByRole('button', { name: 'Previous' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
    await finish.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Finish the quiz?');
    await expect(dialog).toContainText('Not answered yet:');
    await expect(dialog.getByRole('button', { name: 'Go to question 2' })).toBeVisible();
    await dialog.getByRole('button', { name: 'No' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
    expect((await readTries(id))[0]).toMatchObject({ status: 'started' });
    // A reload resumes the try and Finish is still shown.
    await page.reload();
    await page.getByRole('button', { name: 'Continue your try' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
    await expect(finish).toBeVisible();
    await finish.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Yes' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    expect((await readTries(id))[0]).toMatchObject({ status: 'finished', endedBy: 'student' });
  });

  test('the soft try limit stops a new try for the same nickname on this device', async ({ page }) => {
    const id = await seedQuiz({ tryLimit: 1 });
    await startQuiz(page, id, 'Limit Lee');
    await finishQuizNow(page);
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    await open(page, id);
    await expect(page.getByLabel('Nickname')).toHaveValue('Limit Lee');
    await expect(page.getByText('You have used all your tries for this quiz on this device.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start quiz' })).toBeDisabled();
    await page.getByLabel('Logiscool username').fill('user.7');
    await page.getByLabel('Nickname').fill('Other Name');
    await expect(page.getByRole('button', { name: 'Start quiz' })).toBeEnabled();
    expect(await readTries(id)).toHaveLength(1);
  });
});

test.describe('taking the quiz', () => {
  test('Previous, Next, sections, skipping, changing answers, progress and Finish all work', async ({ page }) => {
    const id = await seedQuiz({ questions: [...builtIn('3A', '3B'), fixedQuestion('f9', 's9')], shuffle: false });
    await startQuiz(page, id);
    await expect(page.getByRole('navigation', { name: 'Student menu' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeFocused();
    await expect(page.locator('.timer')).toBeVisible();
    await expect(page.getByText('Answered 0 of 3')).toBeVisible();
    // Topic names are internal labels: no section tabs and no "Section X of Y" line.
    await expect(page.getByText('Nested loops', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/Section \d+ of \d+/)).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Sections' })).toHaveCount(0);
    await openQuestionNav(page);
    const nav = page.getByRole('navigation', { name: 'Questions' });
    await expect(nav.getByRole('button')).toHaveText(['1', '2', '3']);
    await expect(nav.getByRole('button', { name: 'Question 1, not answered' })).toHaveAttribute('aria-current', 'step');

    const prompt = page.locator('.question .prompt');
    const firstPrompt = await prompt.textContent();
    const firstCode = await page.locator('.code-text').textContent();
    await expect(page.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await page.getByRole('radio').first().check();
    await expect(page.getByText('Answered 1 of 3')).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Question 1, answered' })).toBeVisible();

    await page.getByRole('button', { name: 'Next' }).click();
    await expect(nav.getByRole('button', { name: 'Question 2, not answered' })).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('heading', { name: 'Question 2 of 3' })).toBeVisible();
    await page.getByRole('button', { name: 'Previous' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
    await expect(prompt).toHaveText(firstPrompt!);
    await expect(page.locator('.code-text')).toHaveText(firstCode!);
    await expect(page.getByRole('radio').first()).toBeChecked();
    await page.getByRole('radio').nth(1).check(); // changed answer
    await expect(page.getByRole('radio').first()).not.toBeChecked();
    await expect(page.getByText('Answered 1 of 3')).toBeVisible();

    // Skip question 2 by choosing question 3.
    await nav.getByRole('button', { name: 'Question 3, not answered' }).click();
    await expect(page.getByRole('heading', { name: 'Question 3 of 3' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Question 3 of 3' })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
    await page.getByRole('radio', { name: '4' }).check();
    await expect(page.getByText('Answered 2 of 3')).toBeVisible();

    await page.getByRole('button', { name: 'Finish quiz' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Not answered yet:');
    await expect(dialog.getByRole('button', { name: 'Go to question 2' })).toBeVisible();
    await dialog.getByRole('button', { name: 'No' }).click();
    await expect(page.getByRole('heading', { name: 'Question 3 of 3' })).toBeVisible();
    expect((await readTries(id))[0]).toMatchObject({ status: 'started' });

    await finishQuizNow(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    const [row] = await readTries(id);
    expect(row).toMatchObject({ status: 'finished', endedBy: 'student', questionCount: 3 });
    expect(row!.questionResults).toHaveLength(3);
    expect(row!.questionResults[2]).toBe(1);
  });

  test('time running out finishes the try once, even after the tab was paused', async ({ page }) => {
    const id = await seedQuiz({ timeLimitMinutes: 5 });
    await page.clock.install();
    await startQuiz(page, id, 'Timer Tia');
    await page.getByRole('radio', { name: '4' }).check();
    const [started] = await readTries(id);
    await moveTryStart(id, started!.id, 6 * 60_000); // the server counts the time used on its own clock
    const before = await timerSeconds(page);
    expect(before).toBeGreaterThan(290);
    await page.clock.fastForward('04:00'); // like a laptop that slept: timers do not run in between
    expect(await timerSeconds(page)).toBeLessThanOrEqual(before - 240);
    await page.clock.fastForward('01:30');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
    await expect(page.getByText('Time is up.')).toHaveCount(1);
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    await page.clock.fastForward('01:00');
    const tries = await readTries(id);
    expect(tries).toHaveLength(1);
    expect(tries[0]).toMatchObject({ status: 'finished', endedBy: 'timer', secondsUsed: 300, totalScore: 1 });
  });

  test('LEGO-style and Scratch-style guides open the first time, can be reopened, and the timer keeps going', async ({ page }) => {
    const id = await seedQuiz({ questions: [fixedQuestion('f1'), ...builtIn('7A', '8A')], shuffle: false });
    await startQuiz(page, id);
    const lego = page.getByRole('region', { name: 'How to read LEGO-style code' });
    const scratch = page.getByRole('region', { name: 'How to read Scratch-style code' });
    await expect(lego).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Show block guide' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Next' }).click();
    await expect(lego).toBeVisible();
    const t1 = await timerSeconds(page);
    await expect.poll(() => timerSeconds(page), { timeout: 5000 }).toBeLessThan(t1);
    await lego.getByRole('button', { name: 'Close guide' }).click();
    await expect(lego).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Show block guide' })).toBeFocused();

    await page.getByRole('button', { name: 'Next' }).click();
    await expect(scratch).toBeVisible();
    await scratch.getByRole('button', { name: 'Close guide' }).click();
    await page.getByRole('button', { name: 'Previous' }).click();
    await expect(page.getByRole('heading', { name: 'Question 2 of 3' })).toBeVisible();
    await expect(lego).toHaveCount(0); // only the first time
    await page.getByRole('button', { name: 'Show block guide' }).click();
    await expect(lego).toBeVisible();
    await expect(scratch).toHaveCount(0);
  });

  test('a missing picture shows its description and a message', async ({ page }) => {
    const id = await seedQuiz({ questions: [fixedQuestion('p1', 's1', { picture: { file: 'no-such-picture.png', alt: 'A robot next to a red ball' } })] });
    await startQuiz(page, id, 'Pic Pat', 1);
    await expect(page.getByText('This picture could not be loaded.')).toBeVisible();
    await expect(page.getByText('A robot next to a red ball')).toBeVisible();
  });

  test('the page warns before leaving during a try', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id);
    await page.getByRole('radio', { name: '4' }).check();
    const dialog = page.waitForEvent('dialog');
    await page.close({ runBeforeUnload: true });
    const d = await dialog;
    expect(d.type()).toBe('beforeunload');
    await d.dismiss();
  });
});

test.describe('this device remembers the try', () => {
  test('a refresh keeps the try unfinished, and Continue brings back the answers, values and time', async ({ page }) => {
    const id = await seedQuiz({ questions: [...builtIn('3A'), fixedQuestion('f2', 's9')], shuffle: false });
    await startQuiz(page, id, 'Star7', 2);
    const prompt = await page.locator('.question .prompt').textContent();
    await page.getByRole('radio').nth(2).check();
    const before = await timerSeconds(page);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Continue your try' })).toBeVisible();
    await expect(page.getByText(/Time left: \d+:\d\d/)).toBeVisible();
    await expect(page.getByLabel('Nickname')).toHaveCount(0);
    expect((await readTries(id)).map((t) => t.status)).toEqual(['started']);
    await page.getByRole('button', { name: 'Continue your try' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 2' })).toBeVisible();
    await expect(page.locator('.question .prompt')).toHaveText(prompt!);
    await expect(page.getByRole('radio').nth(2)).toBeChecked();
    await expect(page.getByText('Answered 1 of 2')).toBeVisible();
    const after = await timerSeconds(page);
    expect(after).toBeLessThanOrEqual(before);
    expect(after).toBeGreaterThan(before - 30);
    expect(await readTries(id)).toHaveLength(1);
  });

  test('Start again asks first, then starts a new try', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id);
    await page.reload();
    await page.getByRole('button', { name: 'Start again' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    expect(await readTries(id)).toHaveLength(1);
    await page.getByRole('button', { name: 'Start again' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Start again' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
    await expect(page.getByText('Answered 0 of 3')).toBeVisible();
    expect(await readTries(id)).toHaveLength(2);
  });

  test('closing the page past the time limit, then opening it, finishes the try with the timer', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const id = await seedQuiz({ timeLimitMinutes: 5 });
    await startQuiz(page, id, 'Late Lou');
    await page.getByRole('radio', { name: '4' }).check();
    await page.close();
    const [started] = await readTries(id);
    await moveTryStart(id, started!.id, 7 * 60_000);
    const later = await context.newPage();
    await later.clock.install({ time: Date.now() + 6 * 60_000 });
    await open(later, id);
    await expect(later.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
    await expect(later.getByText('Time is up.')).toBeVisible();
    await expect(later.getByText('Saved', { exact: true })).toBeVisible();
    const tries = await readTries(id);
    expect(tries).toHaveLength(1);
    expect(tries[0]).toMatchObject({ status: 'finished', endedBy: 'timer', secondsUsed: 300, totalScore: 1 });
    await open(later, id); // the finished try is gone from the device; the nickname stays
    await expect(later.getByLabel('Nickname')).toHaveValue('Late Lou');
    await expect(later.getByRole('button', { name: 'Continue your try' })).toHaveCount(0);
    await context.close();
  });

  test('Not you? Change clears this quiz from the device after asking', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id, 'Shared PC');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Continue your try' })).toBeVisible();
    await page.getByRole('button', { name: 'Not you? Change' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Clear this device' }).click();
    await expect(page.getByRole('button', { name: 'Continue your try' })).toHaveCount(0);
    await expect(page.getByLabel('Nickname')).toHaveValue('');
    await expect(page.getByLabel('Nickname')).toBeFocused();
    expect(await page.evaluate((key) => localStorage.getItem(key), `code-orbit:quiz:${id}`)).toBeNull();
    await page.reload();
    await expect(page.getByLabel('Nickname')).toHaveValue('');
  });

  test('the browser keeps only this quiz key and the Firebase heartbeat database', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id);
    await page.getByRole('radio', { name: '4' }).check();
    const stored = await page.evaluate(async () => ({
      keys: Object.keys(localStorage),
      databases: (await indexedDB.databases()).map((d) => d.name),
      session: sessionStorage.length,
      cookies: document.cookie,
    }));
    expect(stored.keys).toEqual([`code-orbit:quiz:${id}`]);
    expect(stored.databases.filter((n) => n !== 'firebase-heartbeat-database')).toEqual([]);
    expect(stored.session).toBe(0);
    expect(stored.cookies).toBe('');
  });

  test('Start again is hidden when the try limit is reached', async ({ page }) => {
    const id = await seedQuiz({ tryLimit: 1 });
    await startQuiz(page, id, 'Once Only');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Continue your try' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start again' })).toHaveCount(0);
  });

  test('Start again keeps Continue until the new try is saved, and gives new values', async ({ page }) => {
    const id = await seedQuiz({ questions: builtIn('3A'), shuffle: false });
    await startQuiz(page, id, 'Again Al', 1);
    const code = await page.locator('.code-text').textContent();
    await page.reload();
    const release = await holdStarts(page);
    await page.getByRole('button', { name: 'Start again' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Start again' }).click();
    await expect(page.getByRole('button', { name: 'Starting…' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Continue your try' })).toBeVisible();
    await release();
    await expect(page.getByRole('heading', { name: 'Question 1 of 1' })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.code-text')).not.toHaveText(code!);
  });

  test('an expired try on this device is finished with the timer, then another nickname can start', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const id = await seedQuiz({ timeLimitMinutes: 5 });
    await startQuiz(page, id, 'First Fay');
    await page.close();
    const [first] = await readTries(id);
    await moveTryStart(id, first!.id, 7 * 60_000);
    const later = await context.newPage();
    await later.clock.install({ time: Date.now() + 6 * 60_000 });
    await open(later, id);
    await expect(later.getByText('Saved', { exact: true })).toBeVisible();
    await open(later, id);
    await later.getByLabel('Logiscool username').fill('user.7');
    await later.getByLabel('Nickname').fill('Second Sid');
    await later.getByRole('button', { name: 'Start quiz' }).click();
    await expect(later.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
    const tries = await readTries(id);
    expect(tries.find((t) => t.nickname === 'First Fay')).toMatchObject({ status: 'finished', endedBy: 'timer' });
    expect(tries.find((t) => t.nickname === 'Second Sid')).toMatchObject({ status: 'started' });
    await context.close();
  });

  test('with storage blocked the quiz still works, without resume', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
    });
    const id = await seedQuiz();
    await open(page, id);
    await expect(page.getByText(NO_STORAGE)).toBeVisible();
    await page.getByLabel('Logiscool username').fill('user.7');
    await page.getByLabel('Nickname').fill('Private Pip');
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
    await page.getByRole('radio', { name: '4' }).check();
    await page.reload();
    await expect(page.getByLabel('Nickname')).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Continue your try' })).toHaveCount(0);
    expect((await readTries(id)).map((t) => t.status)).toEqual(['started']);
    await page.getByLabel('Logiscool username').fill('user.7');
    await page.getByLabel('Nickname').fill('Private Pip');
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await finishQuizNow(page);
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    expect((await readTries(id)).map((t) => t.status).sort()).toEqual(['finished', 'started']);
  });
});

test.describe('many students', () => {
  async function students(browser: Browser, id: string, names: string[]) {
    const contexts = await Promise.all(names.map(() => browser.newContext()));
    try {
      await Promise.all(contexts.map(async (c, i) => {
        const page = await c.newPage();
        await startQuiz(page, id, names[i]);
      }));
    } finally {
      await Promise.all(contexts.map((c) => c.close()));
    }
  }

  test('two nicknames in two browsers at once', async ({ browser }) => {
    const id = await seedQuiz();
    await students(browser, id, ['Ana', 'Ben']);
    expect((await readTries(id)).map((t) => t.nickname).sort()).toEqual(['Ana', 'Ben']);
  });

  test('20 students on one link all save their tries', async ({ browser }) => {
    test.setTimeout(120_000);
    const id = await seedQuiz();
    const names = Array.from({ length: 20 }, (_, i) => `Student ${i + 1}`);
    await students(browser, id, names);
    const tries = await readTries(id);
    expect(tries).toHaveLength(20);
    expect(tries.map((t) => t.nickname).sort()).toEqual([...names].sort());
  });
});
