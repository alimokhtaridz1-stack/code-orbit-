// The optional class name / student ID (npm run test:e2e -- student-id): a student may add one on the
// start page, only the quiz's teacher ever sees it (Results, student details and the teacher CSVs),
// the device remembers it until it is cleared, and other students never see it. Made-up people and
// data on the emulators only; saved data is read back with the rules off.
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { collection, getDocs } from 'firebase/firestore';
import { admin, finishQuizNow, readDoc, readTries, seedFinishedTry, seedQuiz, seedTeacher, signInAs, waitForBoard, type TestTeacher } from './helpers';

const ID_LABEL = 'Logiscool username';
const ID_HINT = 'Only your teacher sees this.';
const PASSWORD_NOTE = 'Do not enter your Logiscool password.';
const TOO_LONG = 'Your Logiscool username is too long. Use 40 characters or fewer.';

const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const openStudent = (page: Page, id: string) => page.goto(`./?quiz=${encodeURIComponent(id)}`);
const idBox = (page: Page) => page.getByLabel(ID_LABEL);

/** Every saved student ID of a quiz, by try ID, read with the rules off. */
async function readIdentities(quizId: string): Promise<Map<string, Record<string, unknown>>> {
  return admin(async (d) => {
    const snap = await getDocs(collection(d, 'quizzes', quizId, 'attemptIdentities'));
    return new Map(snap.docs.map((s) => [s.id, s.data() as Record<string, unknown>]));
  });
}

/** Starts a try from the start page (the nickname and ID boxes are filled as given). */
async function startTry(page: Page, id: string, nickname: string, studentId = 'pupil.1'): Promise<void> {
  await openStudent(page, id);
  await page.getByLabel('Nickname').fill(nickname);
  await idBox(page).fill(studentId);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
}

/** Answers every question right (the made-up questions' right answer is 4) and finishes. */
async function finishAllRight(page: Page): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await page.getByRole('radio', { name: '4' }).check();
    if (i < 2) await page.getByRole('button', { name: 'Next' }).click();
  }
  await finishQuizNow(page);
  await expect(page.getByText('Score saved.', { exact: true })).toBeVisible();
}

async function signInTeacher(page: Page, info: TestInfo): Promise<TestTeacher> {
  const p = await signInAs(page, { email: mail(info, 'ids'), name: 'Ida IDs' });
  await seedTeacher({ ...p, name: 'Ida IDs' });
  return p;
}

async function openResults(page: Page, quizId: string): Promise<void> {
  await page.goto('teacher.html#results');
  await page.reload();
  await page.getByLabel('Quiz', { exact: true }).selectOption(quizId);
  await page.getByRole('tab', { name: 'Students' }).click();
  await expect(page.getByRole('tabpanel', { name: 'Students' })).toBeVisible();
}

const downloadCsv = async (page: Page, name: string): Promise<string> => {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]);
  return readFile((await download.path())!, 'utf8');
};

test('the start page asks for the Logiscool username first, and starting stores it for the teacher only', async ({ page }) => {
  const id = await seedQuiz();
  await openStudent(page, id);
  await expect(page.getByLabel('Nickname')).toBeVisible();
  await expect(idBox(page)).toBeVisible();
  await expect(idBox(page)).toHaveAttribute('type', 'text');
  await expect(page.getByText(ID_HINT)).toBeVisible();
  await expect(page.getByText(PASSWORD_NOTE)).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  // The username box comes before the nickname box (Ali, 2026-12-05).
  const order = await page.locator('.start-form input[type="text"]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).labels?.[0]?.textContent));
  expect(order).toEqual(['Logiscool username', 'Nickname']);

  await startTry(page, id, 'S03', ' 7B-14 ');
  const tries = await readTries(id);
  expect(tries).toHaveLength(1);
  expect(tries[0]).not.toHaveProperty('studentId');
  const identities = await readIdentities(id);
  expect([...identities.keys()]).toEqual([tries[0]!.id]);
  const saved = identities.get(tries[0]!.id)!;
  expect(Object.keys(saved).sort()).toEqual(['createdAt', 'expireAt', 'studentId']);
  expect(saved.studentId).toBe('7B-14'); // trimmed
  // The student never sees their own ID on the quiz page.
  await expect(page.locator('body')).not.toContainText('7B-14');
});

test('an invalid student ID is refused at its box and no try starts', async ({ page }) => {
  const id = await seedQuiz();
  await openStudent(page, id);
  await page.getByLabel('Nickname').fill('S04');
  await idBox(page).fill('x'.repeat(41));
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('alert')).toHaveText(TOO_LONG);
  await expect(idBox(page)).toBeFocused();
  await expect(idBox(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('button', { name: 'Start quiz' })).toBeEnabled();
  expect(await readTries(id)).toHaveLength(0);
  expect((await readIdentities(id)).size).toBe(0);

  // Fixing it starts the try, with the ID the student typed.
  await idBox(page).fill('7B-20');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
  const identities = await readIdentities(id);
  expect([...identities.values()].map((v) => v.studentId)).toEqual(['7B-20']);
});

test('the teacher sees the student ID in Results, details and both CSVs; deleting the try deletes the ID', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const id = await seedQuiz({ teacherId: t.uid, name: 'ID quiz' });

  // One finished try with a username, then a second one from the same device with another username.
  await startTry(page, id, 'S03', '7B-14');
  await finishAllRight(page);
  await openStudent(page, id);
  await expect(idBox(page)).toHaveValue('7B-14');
  await idBox(page).fill('7B-15');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
  await finishAllRight(page);
  const tries = await readTries(id);
  expect(tries).toHaveLength(2);
  expect((await readIdentities(id)).size).toBe(2);

  await openResults(page, id);
  const students = page.getByRole('tabpanel', { name: 'Students' });
  const row = students.getByRole('row').filter({ hasText: 'S03' });
  await expect(row).toContainText('S03 · Usernames: 7B-15; 7B-14');

  await students.getByRole('button', { name: 'Show tries: S03', exact: true }).click();
  const details = page.getByRole('region', { name: /Tries of S03/ });
  await expect(details.getByRole('heading', { name: /Tries of S03/ })).toContainText('Usernames: 7B-15; 7B-14');
  await expect(details.getByText('Only you see the Logiscool username.')).toBeVisible();
  const tryRows = details.getByRole('row');
  await expect(tryRows.nth(1)).toContainText('7B-14'); // try 1
  await expect(tryRows.nth(2)).toContainText('7B-15'); // try 2 has its own

  const names = await downloadCsv(page, 'Download nicknames CSV');
  expect(names.startsWith('﻿"Nickname","Logiscool username","Tries"')).toBe(true);
  expect(names).toContain('"S03","7B-15; 7B-14","2"');
  const triesCsv = await downloadCsv(page, 'Download tries CSV');
  expect(triesCsv).toContain('"S03","7B-14","1","finished"');
  expect(triesCsv).toContain('"S03","7B-15","2","finished"');

  // Deleting try 1 deletes its username too; the nickname then shows only try 2's.
  await details.getByRole('button', { name: 'Delete try 1' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete try' }).click();
  await expect(page.getByText('The try was deleted.')).toBeVisible();
  expect((await readIdentities(id)).size).toBe(1);
  const rowAfter = students.getByRole('row').filter({ hasText: 'S03' });
  await expect(rowAfter).toContainText('S03 · Username: 7B-15');
});

test('other students never see the student ID: not in the ranking, not on their pages, not in the ranking data', async ({ page, browser }, info) => {
  const SECRET = '7B-14-SECRET';
  const id = await seedQuiz();
  await startTry(page, id, 'S03', SECRET);
  await finishAllRight(page);
  await waitForBoard(id, 1);
  // Not even the student who typed it sees it again.
  await expect(page.locator('body')).not.toContainText(SECRET);

  const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport });
  const other = await context.newPage();
  await openStudent(other, id);
  await expect(idBox(other)).toHaveValue('');
  await expect(other.locator('body')).not.toContainText(SECRET);
  await startTry(other, id, 'Bee');
  await finishAllRight(other);
  // The ranking shows S03's nickname and stars, and never the ID.
  const ranking = other.getByRole('complementary', { name: 'Ranking' });
  if (await ranking.isVisible().catch(() => false)) {
    await expect(ranking).toContainText('S03');
  } else {
    const fold = other.locator('details.ranking-fold');
    await fold.locator('summary').click();
    await expect(fold).toContainText('S03');
  }
  await expect(other.locator('body')).not.toContainText(SECRET);
  await context.close();

  const board = await readDoc(`quizzes/${id}/public/board`);
  expect(JSON.stringify(board)).not.toContain(SECRET);
  expect(JSON.stringify(board)).toContain('S03');
  const tries = await readTries(id);
  for (const t of tries) expect(JSON.stringify(t)).not.toContain(SECRET);
});

test('the device remembers the ID, emptying the box clears it, and Not you? Change clears both', async ({ page }) => {
  const id = await seedQuiz();
  await startTry(page, id, 'S03', '7B-14');
  await finishAllRight(page);

  // Remembered: nickname and ID are filled in again.
  await openStudent(page, id);
  await expect(page.getByLabel('Nickname')).toHaveValue('S03');
  await expect(idBox(page)).toHaveValue('7B-14');

  // Emptying the box removes the remembered ID at once; the nickname stays.
  await idBox(page).fill('');
  await page.reload();
  await expect(page.getByLabel('Nickname')).toHaveValue('S03');
  await expect(idBox(page)).toHaveValue('');

  // Remember it again, then Not you? Change clears nickname, ID and the device record.
  await idBox(page).fill('7B-14');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
  await finishAllRight(page);
  await openStudent(page, id);
  await expect(idBox(page)).toHaveValue('7B-14');
  await page.getByRole('button', { name: 'Not you? Change' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('your nickname, username and any unfinished try');
  await dialog.getByRole('button', { name: 'Clear this device' }).click();
  await expect(page.getByLabel('Nickname')).toHaveValue('');
  await expect(idBox(page)).toHaveValue('');
  await expect(idBox(page)).toBeFocused();
  expect(await page.evaluate((key) => localStorage.getItem(key), `code-orbit:quiz:${id}`)).toBeNull();
  await page.reload();
  await expect(page.getByLabel('Nickname')).toHaveValue('');
  await expect(idBox(page)).toHaveValue('');

  // The next student types their own username, and it is saved for their try.
  await startTry(page, id, 'New Kid', 'new.kid');
  const tries = await readTries(id);
  const mine = tries.find((t) => t.nickname === 'New Kid')!;
  expect((await readIdentities(id)).get(mine.id)?.studentId).toBe('new.kid');
});

test('starting without a Logiscool username is refused at its box and no try starts', async ({ page }) => {
  const id = await seedQuiz();
  await openStudent(page, id);
  await page.getByLabel('Nickname').fill('Plain Pat');
  await idBox(page).fill('   ');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('alert')).toHaveText('Type your Logiscool username.');
  await expect(idBox(page)).toBeFocused();
  expect(await readTries(id)).toHaveLength(0);
  expect((await readIdentities(id)).size).toBe(0);
});

test('the privacy page explains the Logiscool username in a few plain lines', async ({ page }) => {
  const id = await seedQuiz();
  await openStudent(page, id);
  await expect(page.getByText('Only your teacher sees your Logiscool username. Other students only see your nickname.')).toBeVisible();
  await page.getByRole('link', { name: 'Read the privacy page' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy');
  await expect(page.getByText('Students type their Logiscool username and a nickname. There are no student accounts.')).toBeVisible();
  await expect(page.getByText('Only your teacher sees your username. Other students only see nicknames.')).toBeVisible();
  await expect(page.getByText('Do not enter your Logiscool password.').first()).toBeVisible();
  await expect(page.getByText('Your username is kept apart from your try, where only your teacher can read it.')).toBeVisible();
  await expect(page.getByText('but not your results or username')).toBeVisible();
  await expect(page.getByText('It never shows your username.', { exact: false })).toBeVisible();
  await expect(page.getByText('Not you? Change')).toBeVisible();
  await expect(page.getByText('class name / student ID')).toHaveCount(0);
});

// Pictures for the owner, made only with SHOTS=1 (`SHOTS=1 SHOTS_DIR=<folder> npm run test:e2e -- student-id`).
const SHOTS_DIR = process.env.SHOTS_DIR ?? 'shots-agent3';
test.describe('pictures', () => {
  test.skip(process.env.SHOTS !== '1', 'Pictures are made only with SHOTS=1.');

  async function newPage(browser: Browser, info: TestInfo, size: { width: number; height: number }): Promise<Page> {
    const context = await browser.newContext({
      baseURL: info.project.use.baseURL, viewport: size, deviceScaleFactor: 2, hasTouch: size.width < 600, reducedMotion: 'reduce',
    });
    return context.newPage();
  }
  async function shot(page: Page, name: string): Promise<void> {
    mkdirSync(SHOTS_DIR, { recursive: true });
    await page.screenshot({ path: `${SHOTS_DIR}/${name}.png`, fullPage: true, animations: 'disabled' });
  }

  test('start page with the ID box, and teacher Results with IDs', async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'Pictures are made once, at set sizes.');
    const teacherPage = await newPage(browser, info, { width: 1280, height: 900 });
    const t = await signInTeacher(teacherPage, info);
    const id = await seedQuiz({ teacherId: t.uid, name: 'Week 3 practice' });

    const desktop = await newPage(browser, info, { width: 1280, height: 900 });
    await openStudent(desktop, id);
    await desktop.getByLabel('Nickname').fill('S03');
    await idBox(desktop).fill('7B-14');
    await shot(desktop, 'start-with-student-id-desktop');

    const phone = await newPage(browser, info, { width: 360, height: 800 });
    await openStudent(phone, id);
    await phone.getByLabel('Nickname').fill('S03');
    await idBox(phone).fill('7B-14');
    await shot(phone, 'start-with-student-id-phone');

    await desktop.getByRole('button', { name: 'Start quiz' }).click();
    await expect(desktop.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
    await finishAllRight(desktop);

    await openResults(teacherPage, id);
    await expect(teacherPage.getByRole('tabpanel', { name: 'Students' }).getByRole('row').filter({ hasText: 'S03' }))
      .toContainText('Username: 7B-14');
    await shot(teacherPage, 'teacher-results-with-student-id');
    await teacherPage.getByRole('button', { name: 'Show tries: S03', exact: true }).click();
    await expect(teacherPage.getByRole('region', { name: /Tries of S03/ })).toBeVisible();
    await shot(teacherPage, 'teacher-details-with-student-id');
  });
});

test('the same student ID under two nicknames is marked, with a merge hint in the details', async ({ page, browser }, info) => {
  const t = await signInTeacher(page, info);
  const quizId = await seedQuiz({ teacherId: t.uid, name: 'Shared ID class' });
  const otherId = await seedQuiz({ teacherId: t.uid, name: 'Other class' });
  const studentPage = await (await browser.newContext()).newPage();
  await startTry(studentPage, quizId, 'S03', '7B-14');
  await finishAllRight(studentPage);
  await openStudent(studentPage, quizId);
  await studentPage.getByRole('button', { name: 'Not you? Change' }).click();
  await studentPage.getByRole('dialog').getByRole('button', { name: 'Clear this device' }).click();
  await startTry(studentPage, quizId, 's03-new', '7B-14');
  await finishAllRight(studentPage);
  await startTry(studentPage, otherId, 'S03', '7B-99');
  await finishAllRight(studentPage);

  await openResults(page, quizId);
  const row = page.getByRole('row').filter({ hasText: 'S03 · Username: 7B-14' }).first();
  await expect(row).toContainText('Same username as s03-new');
  await page.getByRole('button', { name: 'Show tries: S03', exact: true }).click();
  const details = page.getByRole('region', { name: /Tries of S03/ });
  await expect(details).toContainText('This username also appears under s03-new on this link. If it is the same student, merge the nicknames below.');
  // The other link's different ID is not mixed in.
  await expect(details).not.toContainText('7B-99');
});

test('the same student ID on another of my links is shown in the details; another teacher\'s link is not', async ({ page, browser }, info) => {
  const t = await signInTeacher(page, info);
  const quizId = await seedQuiz({ teacherId: t.uid, name: 'Week 1 class' });
  const otherId = await seedQuiz({ teacherId: t.uid, name: 'Week 2 class' });
  const stranger = await signInAs(await (await browser.newContext()).newPage(), { email: mail(info, 'other'), name: 'Other Teacher' });
  await seedTeacher({ ...stranger, name: 'Other Teacher' });
  const strangerQuiz = await seedQuiz({ teacherId: stranger.uid, name: 'Stranger class' });

  const studentPage = await (await browser.newContext()).newPage();
  await startTry(studentPage, quizId, 'S03', '7B-14');
  await finishAllRight(studentPage);
  await startTry(studentPage, otherId, 'orbit-fox', '7B-14');
  await finishAllRight(studentPage);
  await startTry(studentPage, strangerQuiz, 'S03', '7B-14');
  await finishAllRight(studentPage);

  await openResults(page, quizId);
  await page.getByRole('button', { name: 'Show tries: S03', exact: true }).click();
  const details = page.getByRole('region', { name: /Tries of S03/ });
  await expect(details.getByRole('heading', { name: 'Same username on your other links' })).toBeVisible();
  await expect(details).toContainText('Week 2 class');
  await expect(details).toContainText('username 7B-14 as orbit-fox');
  await expect(details).toContainText('1 finished try of 1');
  await expect(details).not.toContainText('Stranger class');
});

test('a busy student ID shows its 20 most recent tries on another link, and a second ID is not crowded out', async ({ page, browser }, info) => {
  const t = await signInTeacher(page, info);
  const quizId = await seedQuiz({ teacherId: t.uid, name: 'Week 1 class' });
  const busyId = await seedQuiz({ teacherId: t.uid, name: 'Busy class' });

  // One nickname carrying two student IDs on Week 1.
  const studentPage = await (await browser.newContext()).newPage();
  await startTry(studentPage, quizId, 'S03', '7B-14');
  await finishAllRight(studentPage);
  await startTry(studentPage, quizId, 'S03', '7B-15');
  await finishAllRight(studentPage);

  // On Busy class, ID 7B-14 has 21 finished tries: the oldest is the only perfect one, under
  // another nickname, so the 20 most recent tries must not include it. ID 7B-15 has 2 tries.
  const base = Date.now() - 3_600_000;
  await seedFinishedTry(busyId, { nickname: 'old-fox', total: 3, questionResults: [1, 1, 1], finishedAt: new Date(base), studentId: '7B-14' });
  for (let i = 1; i <= 20; i++) {
    await seedFinishedTry(busyId, { nickname: 'busy-fox', total: 1, questionResults: [1, 0, 0], finishedAt: new Date(base + i * 60_000), studentId: '7B-14' });
  }
  await seedFinishedTry(busyId, { nickname: 'quiet-fox', total: 2, questionResults: [1, 1, 0], finishedAt: new Date(base + 21 * 60_000), studentId: '7B-15' });
  await seedFinishedTry(busyId, { nickname: 'quiet-fox', total: 2, questionResults: [1, 1, 0], finishedAt: new Date(base + 22 * 60_000), studentId: '7B-15' });

  await openResults(page, quizId);
  await page.getByRole('button', { name: 'Show tries: S03', exact: true }).click();
  const details = page.getByRole('region', { name: /Tries of S03/ });
  const idSection = details.locator('div.stack.tight').filter({ has: page.getByRole('heading', { name: 'Same username on your other links' }) });
  await expect(idSection).toContainText('username 7B-14 as busy-fox');
  await expect(idSection).toContainText('In the 20 most recent tries: 20 finished');
  await expect(idSection).toContainText('Best 33%');
  await expect(idSection).not.toContainText('old-fox');
  // The second ID still gets its own complete entry.
  await expect(idSection).toContainText('username 7B-15 as quiet-fox');
  await expect(idSection).toContainText('2 finished tries of 2');
});
