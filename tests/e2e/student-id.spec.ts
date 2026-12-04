// The optional class name / student ID (npm run test:e2e -- student-id): a student may add one on the
// start page, only the quiz's teacher ever sees it (Results, student details and the teacher CSVs),
// the device remembers it until it is cleared, and other students never see it. Made-up people and
// data on the emulators only; saved data is read back with the rules off.
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { collection, getDocs } from 'firebase/firestore';
import { admin, finishQuizNow, readDoc, readTries, seedQuiz, seedTeacher, signInAs, waitForBoard, type TestTeacher } from './helpers';

const ID_LABEL = 'Class name / student ID';
const ID_HINT = 'Optional. Only your teacher can see this.';
const PASSWORD_NOTE = 'Do not enter your Logiscool password.';
const TOO_LONG = 'Your class name / student ID is too long. Use 40 characters or fewer.';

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
async function startTry(page: Page, id: string, nickname: string, studentId?: string): Promise<void> {
  await openStudent(page, id);
  await page.getByLabel('Nickname').fill(nickname);
  if (studentId !== undefined) await idBox(page).fill(studentId);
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
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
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

test('the start page offers the optional student ID, and starting with one stores it for the teacher only', async ({ page }) => {
  const id = await seedQuiz();
  await openStudent(page, id);
  await expect(page.getByLabel('Nickname')).toBeVisible();
  await expect(idBox(page)).toBeVisible();
  await expect(idBox(page)).toHaveAttribute('type', 'text');
  await expect(page.getByText(ID_HINT)).toBeVisible();
  await expect(page.getByText(PASSWORD_NOTE)).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByText('Logiscool username')).toHaveCount(0);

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

  // One finished try with an ID, then a second one from the same device with the box emptied.
  await startTry(page, id, 'S03', '7B-14');
  await finishAllRight(page);
  await openStudent(page, id);
  await expect(idBox(page)).toHaveValue('7B-14');
  await idBox(page).fill('');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
  await finishAllRight(page);
  const tries = await readTries(id);
  expect(tries).toHaveLength(2);
  expect((await readIdentities(id)).size).toBe(1);

  await openResults(page, id);
  const students = page.getByRole('tabpanel', { name: 'Students' });
  const row = students.getByRole('row').filter({ hasText: 'S03' });
  await expect(row).toContainText('S03 · ID: 7B-14');

  await students.getByRole('button', { name: 'Show tries: S03' }).click();
  const details = page.getByRole('region', { name: /Tries of S03/ });
  await expect(details.getByRole('heading', { name: /Tries of S03/ })).toContainText('ID: 7B-14');
  await expect(details.getByText('The class name / student ID is shown only to you.')).toBeVisible();
  const tryRows = details.getByRole('row');
  await expect(tryRows.nth(1)).toContainText('7B-14'); // try 1
  await expect(tryRows.nth(2)).not.toContainText('7B-14'); // try 2 has none

  const names = await downloadCsv(page, 'Download nicknames CSV');
  expect(names.startsWith('﻿"Nickname","Student ID","Tries"')).toBe(true);
  expect(names).toContain('"S03","7B-14","2"');
  const triesCsv = await downloadCsv(page, 'Download tries CSV');
  expect(triesCsv).toContain('"S03","7B-14","1","finished"');
  expect(triesCsv).toContain('"S03","","2","finished"');

  // Deleting try 1 deletes its student ID too; the nickname then shows no ID.
  await details.getByRole('button', { name: 'Delete try 1' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete try' }).click();
  await expect(page.getByText('The try was deleted.')).toBeVisible();
  expect((await readIdentities(id)).size).toBe(0);
  const rowAfter = students.getByRole('row').filter({ hasText: 'S03' });
  await expect(rowAfter).not.toContainText('ID:');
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
  await expect(dialog).toContainText('your class name / student ID');
  await dialog.getByRole('button', { name: 'Clear this device' }).click();
  await expect(page.getByLabel('Nickname')).toHaveValue('');
  await expect(idBox(page)).toHaveValue('');
  await expect(page.getByLabel('Nickname')).toBeFocused();
  expect(await page.evaluate((key) => localStorage.getItem(key), `code-orbit:quiz:${id}`)).toBeNull();
  await page.reload();
  await expect(page.getByLabel('Nickname')).toHaveValue('');
  await expect(idBox(page)).toHaveValue('');

  // The next student starts without an ID, and none is saved for their try.
  await startTry(page, id, 'New Kid');
  const tries = await readTries(id);
  const mine = tries.find((t) => t.nickname === 'New Kid')!;
  expect((await readIdentities(id)).has(mine.id)).toBe(false);
});

test('starting without a student ID works exactly as before', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const id = await seedQuiz({ teacherId: t.uid, name: 'Plain quiz' });
  await startTry(page, id, 'Plain Pat');
  await finishAllRight(page);
  expect((await readIdentities(id)).size).toBe(0);

  await openResults(page, id);
  const students = page.getByRole('tabpanel', { name: 'Students' });
  await expect(students.getByRole('cell', { name: 'Plain Pat', exact: true })).toBeVisible();
  const names = await downloadCsv(page, 'Download nicknames CSV');
  expect(names).toContain('"Plain Pat","","1"');
});

test('the privacy page explains the student ID exactly', async ({ page }) => {
  const id = await seedQuiz();
  await openStudent(page, id);
  await expect(page.getByText('and your class name / student ID if you add one')).toBeVisible();
  await page.getByRole('link', { name: 'Read the privacy page' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy');
  await expect(page.getByText('They type a nickname, and they may add their class name / student ID.')).toBeVisible();
  await expect(page.getByText('Only your teacher can see it, so they can tell which student each nickname is.')).toBeVisible();
  await expect(page.getByText('Do not enter your Logiscool password.').first()).toBeVisible();
  await expect(page.getByText('Your class name / student ID is kept apart from your try, where only your teacher can read it.')).toBeVisible();
  await expect(page.getByText('saved only so your teacher can tell which student a nickname is')).toBeVisible();
  await expect(page.getByText('but not your results or your class name / student ID')).toBeVisible();
  await expect(page.getByText('They never see your class name / student ID.')).toBeVisible();
  await expect(page.getByText('It never shows your class name / student ID.')).toBeVisible();
  await expect(page.getByText('It also stores your class name / student ID if you added one')).toBeVisible();
  await expect(page.getByText('Empty the class name / student ID box on the quiz page to remove it from this device.')).toBeVisible();
  await expect(page.getByText('Not you? Change')).toBeVisible();
  await expect(page.getByText('Your class name / student ID is deleted together with the try it was saved with.')).toBeVisible();
  await expect(page.getByText('Deleting your tries also deletes your class name / student ID.')).toBeVisible();
  await expect(page.getByText('Logiscool username')).toHaveCount(0);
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
      .toContainText('ID: 7B-14');
    await shot(teacherPage, 'teacher-results-with-student-id');
    await teacherPage.getByRole('button', { name: 'Show tries: S03' }).click();
    await expect(teacherPage.getByRole('region', { name: /Tries of S03/ })).toBeVisible();
    await shot(teacherPage, 'teacher-details-with-student-id');
  });
});
