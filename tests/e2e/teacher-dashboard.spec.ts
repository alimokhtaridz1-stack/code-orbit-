// The teacher dashboard views on Student results (npm run test:e2e -- teacher-dashboard): the class snapshot,
// Teach next, the concept heatmap, the Students and Hardest questions tabs, and their states.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { doc, setDoc, Timestamp } from 'firebase/firestore';
import { admin, builtIn, seedQuiz, seedTeacher, signInAs, type TestTeacher } from './helpers';

const MIN = 60_000;
const FIRESTORE = '**/google.firestore.v1.Firestore/**';

const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Teacher menu' });
const stat = (page: Page, label: string) => page.locator('.snapshot-grid div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd').first();
const heat = (page: Page) => page.getByRole('region', { name: 'Concept scores table, scroll sideways' });
const students = (page: Page) => page.getByRole('tabpanel', { name: 'Students' });
const hardest = (page: Page) => page.getByRole('tabpanel', { name: 'Hardest questions' });
const nickRow = (page: Page, name: string) => students(page).getByRole('row').filter({ has: page.getByRole('cell', { name, exact: true }) });

async function signInTeacher(page: Page, info: TestInfo, who = 'dash'): Promise<TestTeacher> {
  const p = await signInAs(page, { email: mail(info, who), name: 'Dana Dashboard' });
  await seedTeacher({ ...p, name: 'Dana Dashboard' });
  return p;
}
async function openResults(page: Page): Promise<void> {
  await page.goto('teacher.html#results');
  await page.reload();
  await expect(menu(page).getByRole('link', { name: 'Quiz links' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'Student results' })).toHaveAttribute('aria-current', 'page');
}

let seq = 0;
/** One try as the quiz server saves it. `results` null means still started. */
async function seedTry(quizId: string, nickname: string, start: number, results: (0 | 1)[] | null, indexes?: number[]): Promise<void> {
  const id = `${Date.now().toString(16)}${(++seq).toString(16)}`.padEnd(32, '0');
  const idx = indexes ?? (results ?? []).map((_, i) => i);
  const total = (results ?? []).reduce<number>((a, b) => a + b, 0);
  await admin((d) => setDoc(doc(d, 'quizzes', quizId, 'attempts', id), {
    nickname, nicknameKey: nickname.toLowerCase(), status: results ? 'finished' : 'started',
    startedAt: Timestamp.fromMillis(start), questionCount: idx.length, sectionCounts: {}, questionIndexes: idx,
    ...(results ? {
      finishedAt: Timestamp.fromMillis(start + 5 * MIN), totalScore: total, sectionScores: {},
      secondsUsed: 300, endedBy: 'student', questionResults: results, stars: 0,
    } : {}),
  }));
}

/**
 * A class of 12 finished students over 8 questions (content order: Coordinates x2, Loops x2, Nested loops x2,
 * Lists x2), plus one in-progress and one unfinished nickname. Class: Loops 43%, Lists 54%, Coordinates 54%,
 * Nested loops 71%. S03 and S07 have a second try.
 */
async function seedClass(teacherId: string): Promise<string> {
  const now = Date.now();
  const quiz = await seedQuiz({
    teacherId, name: 'Class quiz',
    questions: builtIn('1A', '1B', '3A', '3B', '4A', '4B', '5A', '5B'), questionsPerTry: 8, timeLimitMinutes: 10,
  });
  const t = (minsAgo: number) => now - minsAgo * MIN;
  await seedTry(quiz, 'S01', t(120), [1, 1, 0, 0, 1, 1, 1, 1]);
  await seedTry(quiz, 'S02', t(115), [1, 1, 0, 0, 1, 0, 1, 0]);
  await seedTry(quiz, 'S03', t(110), [1, 0, 0, 1, 1, 1, 1, 0]);
  await seedTry(quiz, 'S03', t(15), [1, 1, 1, 1, 1, 1, 1, 1]);
  await seedTry(quiz, 'S04', t(105), [1, 0, 0, 0, 1, 1, 1, 1]);
  await seedTry(quiz, 'S05', t(100), [1, 1, 0, 1, 1, 0, 0, 0]);
  await seedTry(quiz, 'S06', t(35), [0, 0, 0, 0, 1, 1, 1, 0]);
  await seedTry(quiz, 'S07', t(90), [1, 0, 1, 1, 1, 0, 1, 0]);
  await seedTry(quiz, 'S07', t(25), [0, 0, 0, 0, 1, 0, 0, 0]);
  await seedTry(quiz, 'S08', t(85), [1, 1, 0, 1, 1, 1, 0, 0]);
  await seedTry(quiz, 'علي', t(80), [0, 0, 0, 1, 1, 0, 1, 1]);
  await seedTry(quiz, 'S10', t(45), [1, 0, 0, 0, 1, 0, 1, 0]);
  await seedTry(quiz, 'S11', t(70), [1, 0, 1, 1, 1, 1, 1, 0]);
  await seedTry(quiz, 'A very long nickname here', t(55), [0, 0, 1, 1, 0, 0, 1, 0]);
  await seedTry(quiz, 'S13', t(2), null, [0, 1, 2, 3, 4, 5, 6, 7]);
  await seedTry(quiz, 'S14', t(60), null, [0, 1, 2, 3, 4, 5, 6, 7]);
  return quiz;
}

test('snapshot, Teach next and heatmap match the seeded class', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  await seedClass(t.uid);
  await openResults(page);

  await expect(stat(page, 'Nicknames')).toHaveText('14');
  await expect(stat(page, 'Finished tries')).toHaveText('14');
  await expect(stat(page, 'Average best score')).toHaveText('58%');
  await expect(stat(page, 'In progress')).toHaveText('1');
  await expect(page.getByText('12 with a finished try')).toBeVisible();
  await expect(page.getByText('8 questions in each try')).toBeVisible();
  await expect(page.getByText('1 unfinished try in all')).toBeVisible();
  await expect(page.getByText('Results loaded. 14 nicknames, 14 finished tries. Weakest concept: Loops, 43%.')).toBeAttached();

  const teach = page.locator('.teach-row');
  await expect(teach).toHaveCount(3);
  await expect(teach.nth(0)).toContainText('Loops');
  await expect(teach.nth(0)).toContainText('43%');
  await expect(teach.nth(0)).toContainText('9 of 12 students below 70% · 12 of 28 answers right');
  // Lists and Coordinates tie at 54%; Lists has more students below 70, so it comes first.
  await expect(teach.nth(1)).toContainText('Lists');
  await expect(teach.nth(1)).toContainText('8 of 12 students below 70% · 15 of 28 answers right');
  await expect(teach.nth(2)).toContainText('Coordinates');
  await expect(teach.nth(2)).toContainText('7 of 12 students below 70% · 15 of 28 answers right');

  const heads = await heat(page).getByRole('columnheader').allInnerTexts();
  expect(heads.map((h) => h.trim())).toEqual(['Nickname', 'Loops', 'Lists', 'Coordinates', 'Nested loops', 'Overall']);
  const classRow = heat(page).getByRole('row').nth(1);
  await expect(classRow).toContainText('43%');
  await expect(classRow).toContainText('54%');
  await expect(classRow).toContainText('71%');
  await expect(classRow).toContainText('55%');
  // Weakest overall first: S07 pooled 6/16 after the weak second try.
  await expect(heat(page).getByRole('row').nth(2)).toContainText('S07');
  const s01 = heat(page).getByRole('row').filter({ has: page.getByRole('button', { name: 'Show tries of S01' }) });
  await expect(s01.getByText('S01, Loops: 0 percent, 0 of 2 right, teach again, fewer than 3 questions.')).toBeAttached();
  await expect(s01.getByText('S01, Nested loops: 100 percent, 2 of 2 right, doing well, fewer than 3 questions.')).toBeAttached();
  const s11 = heat(page).getByRole('row').filter({ has: page.getByRole('button', { name: 'Show tries of S11' }) });
  await expect(s11.getByText('S11, Loops: 100 percent, 2 of 2 right, doing well, fewer than 3 questions.')).toBeAttached();
  const s13 = heat(page).getByRole('row').filter({ has: page.getByRole('button', { name: 'Show tries of S13' }) });
  await expect(s13.getByText('S13, Loops: no finished try with this concept yet.')).toBeAttached();
  // The legend names every band in words, not colour only.
  await expect(page.getByText('70% or more: doing well')).toBeVisible();
  await expect(page.getByText('Under 50%: teach again')).toBeVisible();
});

test('tabs work with the keyboard; students search, sort and details keep focus', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  await seedClass(t.uid);
  await openResults(page);
  await expect(stat(page, 'Nicknames')).toHaveText('14');

  const conceptsTab = page.getByRole('tab', { name: 'Concepts' });
  await conceptsTab.click();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Students' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Students' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Hardest questions' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'Students' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(conceptsTab).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('tab', { name: 'Students' }).click();
  await expect(students(page).getByText('Showing 14 of 14 nicknames.')).toBeVisible();
  await page.getByLabel('Search nicknames').fill('علي');
  await expect(students(page).getByText('Showing 1 of 14 nicknames.')).toBeVisible();
  await expect(nickRow(page, 'علي')).toBeVisible();
  await page.getByLabel('Search nicknames').fill('zzz');
  await expect(students(page).getByText('No nickname matches “zzz”.')).toBeVisible();
  await students(page).getByRole('button', { name: 'Clear search' }).click();
  await expect(students(page).getByText('Showing 14 of 14 nicknames.')).toBeVisible();

  await page.getByLabel('Sort by').selectOption({ label: 'Lowest best score' });
  await expect(students(page).getByRole('row').nth(1)).toContainText('S06');
  await expect(students(page).getByRole('row').nth(1)).toContainText('3 / 8 · 38%');
  if (info.project.name === 'phone') {
    // Phone card rows hide the header row; the Sort by select is the sort control there.
    await page.getByLabel('Sort by').selectOption({ label: 'Highest best score' });
  } else {
    await students(page).getByRole('columnheader', { name: 'Best' }).getByRole('button').click();
    await expect(students(page).getByRole('columnheader', { name: 'Best' })).toHaveAttribute('aria-sort', 'descending');
  }
  await expect(students(page).getByRole('row').nth(1)).toContainText('S03');
  await expect(students(page).getByRole('row').nth(1)).toContainText('8 / 8 · 100%');
  // Needs practice is on the concept axis.
  await expect(nickRow(page, 'S01')).toContainText('Loops · 0%');
  await expect(nickRow(page, 'S13')).toContainText('-');

  await nickRow(page, 'S01').getByRole('button', { name: 'Show tries: S01' }).click();
  const details = page.getByRole('region', { name: 'Tries of S01' });
  await expect(details).toBeVisible();
  await details.getByRole('button', { name: 'Close' }).click();
  await expect(nickRow(page, 'S01').getByRole('button', { name: 'Show tries: S01' })).toBeFocused();
});

test('hardest questions rank the seeded class, hardest first', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  await seedClass(t.uid);
  await openResults(page);
  await page.getByRole('tab', { name: 'Hardest questions' }).click();
  const rows = hardest(page).locator('.hardest-row');
  await expect(rows).toHaveCount(8);
  await expect(rows.nth(0)).toContainText('Question 3:');
  await expect(rows.nth(0)).toContainText('Loops');
  await expect(rows.nth(0)).toContainText('4 of 14 correct (29%)');
  await expect(rows.nth(1)).toContainText('Question 8:');
  await expect(rows.nth(1)).toContainText('Lists');
  await expect(rows.nth(1)).toContainText('4 of 14 correct (29%)');
  await expect(rows.nth(2)).toContainText('Question 2:');
  await expect(rows.nth(2)).toContainText('5 of 14 correct (36%)');
  await expect(rows.nth(7)).toContainText('Question 5:');
  await expect(rows.nth(7)).toContainText('13 of 14 correct (93%)');
  await expect(hardest(page).getByText('Not enough tries yet')).toHaveCount(0);
});

test('the hardest threshold flips at the fifth finished try after Refresh', async ({ page }, info) => {
  const t = await signInTeacher(page, info, 'flip');
  const now = Date.now();
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Flip quiz', questions: builtIn('1A', '4A'), questionsPerTry: 2 });
  for (let i = 0; i < 4; i++) await seedTry(quiz, `F${i}`, now - (40 - i * 5) * MIN, [1, 0]);
  await openResults(page);
  await page.getByRole('tab', { name: 'Hardest questions' }).click();
  await expect(hardest(page).getByText('Only 4 finished tries so far, so the percentages can still change a lot.')).toBeVisible();
  await expect(hardest(page).getByRole('heading', { name: 'Not enough tries yet' })).toBeVisible();
  await seedTry(quiz, 'F4', now - 5 * MIN, [0, 0]);
  await page.getByRole('button', { name: 'Refresh' }).click();
  const rows = hardest(page).locator('.hardest-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Question 2:');
  await expect(rows.nth(0)).toContainText('0 of 5 correct (0%)');
  await expect(rows.nth(1)).toContainText('Question 1:');
  await expect(rows.nth(1)).toContainText('4 of 5 correct (80%)');
  await expect(hardest(page).getByText('Not enough tries yet')).toHaveCount(0);
});

test('no finished tries yet: every view says so', async ({ page }, info) => {
  const t = await signInTeacher(page, info, 'none');
  const now = Date.now();
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Waiting quiz', questions: builtIn('1A', '4A'), questionsPerTry: 2, timeLimitMinutes: 10 });
  await seedTry(quiz, 'Early', now - 2 * MIN, null, [0, 1]);
  await seedTry(quiz, 'Gone', now - 60 * MIN, null, [0, 1]);
  await openResults(page);
  await expect(stat(page, 'Nicknames')).toHaveText('2');
  await expect(stat(page, 'Finished tries')).toHaveText('0');
  await expect(stat(page, 'Average best score')).toHaveText('-');
  await expect(stat(page, 'In progress')).toHaveText('1');
  await expect(page.getByText('No finished tries yet. Scores appear when a student finishes.').first()).toBeVisible();
  await expect(page.getByText('No finished tries yet. Scores appear when a student finishes.')).toHaveCount(2);
  await page.getByRole('button', { name: 'See the Students tab' }).click();
  await expect(page.getByRole('tab', { name: 'Students' })).toHaveAttribute('aria-selected', 'true');
  await expect(students(page).getByRole('row')).toHaveCount(3);
  await page.getByRole('tab', { name: 'Hardest questions' }).click();
  await expect(hardest(page).getByText('No finished tries yet. Scores appear when a student finishes.')).toBeVisible();
});

test('a failed Refresh keeps the last complete results', async ({ page }, info) => {
  const t = await signInTeacher(page, info, 'keep');
  const now = Date.now();
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Keep quiz', questions: builtIn('1A', '4A'), questionsPerTry: 2 });
  await seedTry(quiz, 'Ana', now - 30 * MIN, [1, 0]);
  await seedTry(quiz, 'Bob', now - 20 * MIN, [0, 0]);
  await openResults(page);
  await expect(stat(page, 'Nicknames')).toHaveText('2');
  await page.route(FIRESTORE, (route) => route.abort());
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText('The results could not be loaded again. You are seeing the results from', { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(stat(page, 'Nicknames')).toHaveText('2');
  await expect(page.getByRole('tab', { name: 'Concepts' })).toBeVisible();
  await page.unroute(FIRESTORE);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('The results could not be loaded again.', { exact: false })).toHaveCount(0, { timeout: 30_000 });
  await expect(stat(page, 'Nicknames')).toHaveText('2');
});

test('CSV downloads do not change after sorting and searching', async ({ page }, info) => {
  const t = await signInTeacher(page, info, 'csv');
  await seedClass(t.uid);
  await openResults(page);
  await expect(stat(page, 'Nicknames')).toHaveText('14');
  const download = async (): Promise<string> => {
    const [d] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download nicknames CSV' }).click(),
    ]);
    return readFile(await d.path(), 'utf8');
  };
  const before = await download();
  await page.getByRole('tab', { name: 'Students' }).click();
  await page.getByLabel('Sort by').selectOption({ label: 'Highest best score' });
  await page.getByLabel('Search nicknames').fill('S0');
  await expect(students(page).getByText('Showing 8 of 14 nicknames.')).toBeVisible();
  const after = await download();
  expect(after).toBe(before);
});
