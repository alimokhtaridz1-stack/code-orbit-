// The teacher's Student results page (npm run test:e2e -- teacher-results). Tries are made by student pages
// (with the quiz server) or saved with the rules off, exactly as the quiz server saves them.
import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { collection, doc, setDoc, Timestamp, writeBatch } from 'firebase/firestore';
import { COURSE, type TestTeacher, admin, builtIn, finishQuizNow, fixedQuestion, readDoc, readTries, seedQuiz, seedTeacher, signInAs } from './helpers';

const MIN = 60_000;
const COUNT = '**/*:runAggregationQuery*';
const FIRESTORE = '**/google.firestore.v1.Firestore/**';
const S1 = COURSE.sections[0]!.title;
const S2 = COURSE.sections[1]!.title;
const PRACTICE = 'Results are for practice, not official grades.';
const LATE = 'Finished late: the page was closed, or the device time was changed.';

const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Teacher menu' });
const chooser = (page: Page) => page.getByLabel('Quiz', { exact: true });
const stat = (page: Page, label: string) => page.locator('.snapshot-grid div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd').first();
const nicknames = (page: Page) => page.getByRole('tabpanel', { name: 'Students' });
const hardestPanel = (page: Page) => page.getByRole('tabpanel', { name: 'Hardest questions' });
const openTab = async (page: Page, name: string): Promise<void> => {
  await expect(page.getByRole('tab', { name })).toBeVisible();
  await page.getByRole('tab', { name }).click();
};
/** The row of one nickname in the Nicknames table, as its cells' text. */
const nickRow = (page: Page, name: string) => nicknames(page).getByRole('row').filter({ has: page.getByRole('cell', { name, exact: true }) });
const details = (page: Page, name: string) => page.getByRole('region', { name: `Tries of ${name}` });
// Phone card rows repeat each header as a visual label; strip it back off.
const cells = (row: Locator) => row.getByRole('cell').evaluateAll((els) => els.map((el) => {
  let t = (el as HTMLElement).innerText.trim();
  const label = el.getAttribute('data-label');
  if (label && t.startsWith(label)) t = t.slice(label.length).replace(/^\s+/, '');
  return t;
}));

async function signInTeacher(page: Page, info: TestInfo, who = 'res', name = 'Rana Results'): Promise<TestTeacher> {
  const p = await signInAs(page, { email: mail(info, who), name });
  await seedTeacher({ ...p, name });
  return p;
}
async function openResults(page: Page): Promise<void> {
  await page.goto('teacher.html#results');
  await page.reload(); // a change of # alone does not load the page again (the access check runs on load)
  await expect(menu(page).getByRole('link', { name: 'Quiz links' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'Student results' })).toHaveAttribute('aria-current', 'page');
}

type Try = {
  id?: string; nickname: string; start: number; finish?: number; indexes: number[]; results?: (0 | 1)[];
  sectionCounts: Record<string, number>; sectionScores?: Record<string, number>; seconds?: number; by?: 'student' | 'timer'; stars?: number;
  key?: string;
};
let seq = 0;
/** One try as the quiz server saves it. Times are milliseconds since 1970. */
async function seedTry(quizId: string, t: Try): Promise<string> {
  const id = t.id ?? `${Date.now().toString(16)}${(++seq).toString(16)}`.padEnd(32, '0');
  const total = (t.results ?? []).reduce<number>((a, b) => a + b, 0);
  await admin((d) => setDoc(doc(d, 'quizzes', quizId, 'attempts', id), {
    nickname: t.nickname, nicknameKey: t.key ?? t.nickname.toLowerCase(), status: t.finish ? 'finished' : 'started',
    startedAt: Timestamp.fromMillis(t.start), questionCount: t.indexes.length, sectionCounts: t.sectionCounts, questionIndexes: t.indexes,
    ...(t.finish ? {
      finishedAt: Timestamp.fromMillis(t.finish), totalScore: total, sectionScores: t.sectionScores ?? {}, secondsUsed: t.seconds ?? 60,
      endedBy: t.by ?? 'student', questionResults: t.results, stars: t.stars ?? 0,
    } : {}),
  }));
  return id;
}

const QUESTIONS = [fixedQuestion('r1'), fixedQuestion('r2'), fixedQuestion('r3', 's2'), fixedQuestion('r4', 's2')];

test('a teacher with no quiz links is told so', async ({ page }, info) => {
  await signInTeacher(page, info);
  await openResults(page);
  await expect(page.getByText('You have no quiz links yet.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create link' }).last()).toHaveAttribute('href', '#create');
});

test('shows the summary, nickname table, questions and every try detail; loads with Refresh, not live', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const now = Date.now();
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Week 4 quiz', questions: QUESTIONS, questionsPerTry: 2, timeLimitMinutes: 10 });
  await seedQuiz({ teacherId: t.uid, name: 'Another quiz' });
  // Ann: two finished tries (the second finished late, by the timer) and one in progress.
  await seedTry(quiz, { nickname: 'Ann Kid', start: now - 60 * MIN, finish: now - 55 * MIN, indexes: [0, 2], results: [0, 0], sectionCounts: { s1: 1, s2: 1 }, sectionScores: { s1: 0, s2: 0 }, seconds: 300 });
  await seedTry(quiz, { nickname: 'ann kid', start: now - 50 * MIN, finish: now - 20 * MIN, indexes: [1, 3], results: [1, 1], sectionCounts: { s1: 1, s2: 1 }, sectionScores: { s1: 1, s2: 1 }, seconds: 600, by: 'timer', stars: 3 });
  await seedTry(quiz, { nickname: 'Ann Kid', start: now - 2 * MIN, indexes: [0, 3], sectionCounts: { s1: 1, s2: 1 } });
  // Ben: two tries with the same start time, numbered by ID: an unfinished one, then a finished one.
  await seedTry(quiz, { id: '1'.repeat(32), nickname: 'Ben Kid', start: now - 40 * MIN, indexes: [0, 1], sectionCounts: { s1: 2 } });
  await seedTry(quiz, { id: '2'.repeat(32), nickname: 'Ben Kid', start: now - 40 * MIN, finish: now - 39 * MIN, indexes: [0, 1], results: [0, 1], sectionCounts: { s1: 2 }, sectionScores: { s1: 1 }, seconds: 75, stars: 1 });
  // An Arabic nickname: everything right.
  await seedTry(quiz, { nickname: 'علي', start: now - 10 * MIN, finish: now - 9 * MIN, indexes: [2, 3], results: [1, 1], sectionCounts: { s2: 2 }, sectionScores: { s2: 2 }, stars: 2 });

  await openResults(page);
  await expect(chooser(page)).toBeVisible();
  await chooser(page).selectOption({ label: 'Week 4 quiz' });
  await expect(page.getByText(PRACTICE)).toHaveCount(0);
  await expect(page.getByText('Results delete themselves after 30 days.', { exact: false })).toBeVisible();

  await expect(stat(page, 'Nicknames')).toHaveText('3');
  await expect(stat(page, 'Finished tries')).toHaveText('4');
  await expect(stat(page, 'In progress')).toHaveText('1');
  // Best shares 2/2, 1/2 and 2/2: mean 83%.
  await expect(stat(page, 'Average best score')).toHaveText('83%');
  await expect(page.getByText('3 with a finished try')).toBeVisible();
  await expect(page.getByText('2 questions in each try')).toBeVisible();
  await expect(page.getByText('1 unfinished try in all')).toBeVisible();
  await expect(page.getByText('Results are incomplete', { exact: false })).toHaveCount(0);

  await openTab(page, 'Students');
  const head = await nicknames(page).getByRole('columnheader').allInnerTexts();
  expect(head.map((h) => h.trim())).toEqual(['Nickname', 'Tries', 'Finished', 'Unfinished', 'In progress', 'Best', 'Latest', 'Needs practice', 'Stars', 'Last active', 'Details']);
  // Newest activity first; the latest spelling is shown.
  await expect(nicknames(page).getByRole('row').nth(1)).toContainText('Ann Kid');
  await expect(nicknames(page).getByRole('row').nth(2)).toContainText('علي');
  await expect(nicknames(page).getByRole('row').nth(3)).toContainText('Ben Kid');
  const local = (ms: number) => page.evaluate((m) => new Date(m).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }), ms);
  expect((await cells(nickRow(page, 'Ann Kid'))).slice(0, 10)).toEqual(['Ann Kid', '3', '2', '0', '1', '2 / 2 · 100%', '2 / 2 · 100%', 'Other questions · 50%', '3', await local(now - 2 * MIN)]);
  expect((await cells(nickRow(page, 'Ben Kid'))).slice(0, 10)).toEqual(['Ben Kid', '2', '1', '1', '0', '1 / 2 · 50%', '1 / 2 · 50%', 'Other questions · 50%', '1', await local(now - 39 * MIN)]);
  expect((await cells(nickRow(page, 'علي'))).slice(0, 10)).toEqual(['علي', '1', '1', '0', '0', '2 / 2 · 100%', '2 / 2 · 100%', 'None', '2', await local(now - 9 * MIN)]);
  await expect(nickRow(page, 'علي').getByRole('cell', { name: 'علي', exact: true })).toHaveAttribute('dir', 'auto');

  // Sorting and searching change only what is shown.
  await page.getByLabel('Sort by').selectOption({ label: 'Lowest best score' });
  await expect(nicknames(page).getByRole('row').nth(1)).toContainText('Ben Kid');
  await expect(nicknames(page).getByRole('row').nth(2)).toContainText('Ann Kid');
  await expect(nicknames(page).getByRole('row').nth(3)).toContainText('علي');
  await page.getByLabel('Search nicknames').fill('ann');
  await expect(nicknames(page).getByRole('row')).toHaveCount(2);
  await expect(page.getByText('Showing 1 of 3 nicknames.')).toBeVisible();
  await page.getByLabel('Search nicknames').fill('');
  await page.getByLabel('Sort by').selectOption({ label: 'Last active' });
  await expect(nicknames(page).getByRole('row').nth(1)).toContainText('Ann Kid');

  // Hardest questions: with 4 finished tries nothing can be ranked yet; counts cover only tries that drew each question.
  await openTab(page, 'Hardest questions');
  const hard = hardestPanel(page);
  await expect(hard.getByText('Only 4 finished tries so far, so the percentages can still change a lot.')).toBeVisible();
  await expect(hard.getByText('No question has been in 5 finished tries yet, so none can be ranked.')).toBeVisible();
  await expect(hard.getByRole('heading', { name: 'Not enough tries yet' })).toBeVisible();
  await expect(hard.getByText('Question 1: Fixed r1')).toBeVisible();
  await expect(hard.getByText('0 of 2 correct')).toBeVisible();
  await expect(hard.getByText('Question 3: Fixed r3')).toBeVisible();
  await expect(hard.getByText('1 of 2 correct')).toBeVisible();
  await expect(hard.getByText('2 of 2 correct')).toHaveCount(2);
  await openTab(page, 'Students');

  // Every try of a nickname, in start-time order.
  await nickRow(page, 'Ann Kid').getByRole('button', { name: 'Show tries: Ann Kid' }).click();
  const ann = details(page, 'Ann Kid');
  await expect(ann).toBeVisible();
  const annHead = (await ann.getByRole('columnheader').allInnerTexts()).map((h) => h.trim());
  expect(annHead).toEqual(['Try', 'Status', 'Score', S1, S2, 'Started', 'Time used', 'Finished by', 'Stars', 'Delete']);
  const annRows = ann.getByRole('row');
  await expect(annRows).toHaveCount(4);
  expect((await cells(annRows.nth(1))).slice(0, 9)).toEqual(['1', 'Finished', '0 / 2', '0 / 1', '0 / 1', await local(now - 60 * MIN), '5 min 0 s', 'Student', '0']);
  expect((await cells(annRows.nth(2))).slice(0, 9)).toEqual(['2', `Finished\n${LATE}`, '2 / 2', '1 / 1', '1 / 1', await local(now - 50 * MIN), '10 min 0 s', 'Timer', '3']);
  expect((await cells(annRows.nth(3))).slice(0, 9)).toEqual(['3', 'In progress', '-', '-', '-', await local(now - 2 * MIN), '-', '-', '-']);
  await expect(ann.getByText(LATE)).toHaveCount(1);

  await nickRow(page, 'Ben Kid').getByRole('button', { name: 'Show tries: Ben Kid' }).click();
  const ben = details(page, 'Ben Kid');
  expect((await cells(ben.getByRole('row').nth(1))).slice(0, 3)).toEqual(['1', 'Unfinished', '-']);
  expect((await cells(ben.getByRole('row').nth(2))).slice(0, 9)).toEqual(['2', 'Finished', '1 / 2', '1 / 2', '-', await local(now - 40 * MIN), '1 min 15 s', 'Student', '1']);

  // Not live: a new try appears only after Refresh.
  await seedTry(quiz, { nickname: 'Cat Kid', start: now - 5 * MIN, finish: now - 4 * MIN, indexes: [0, 1], results: [1, 1], sectionCounts: { s1: 2 }, sectionScores: { s1: 2 } });
  await page.waitForTimeout(1000);
  await expect(stat(page, 'Nicknames')).toHaveText('3');
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(stat(page, 'Nicknames')).toHaveText('4');
  await expect(stat(page, 'Finished tries')).toHaveText('5');
});

test.describe('in another time zone', () => {
  test.use({ timezoneId: 'Asia/Dubai', locale: 'en-GB' });
  test('dates are shown in the teacher\'s local time', async ({ page }, info) => {
    const t = await signInTeacher(page, info);
    const quiz = await seedQuiz({ teacherId: t.uid, name: 'Zone quiz', questions: QUESTIONS, questionsPerTry: 2 });
    const start = Date.UTC(2026, 10, 30, 8, 0);
    await seedTry(quiz, { nickname: 'Zed Kid', start, finish: start + 3 * MIN, indexes: [0, 1], results: [1, 0], sectionCounts: { s1: 2 }, sectionScores: { s1: 1 } });
    await openResults(page);
    await openTab(page, 'Students');
    // 08:03 UTC is 12:03 in Dubai.
    await expect(nickRow(page, 'Zed Kid').getByRole('cell').nth(9)).toHaveText('30 Nov 2026, 12:03');
    await nickRow(page, 'Zed Kid').getByRole('button', { name: 'Show tries: Zed Kid' }).click();
    await expect(details(page, 'Zed Kid').getByRole('row').nth(1).getByRole('cell').nth(5)).toHaveText('30 Nov 2026, 12:00');
  });
});

test('the tables scroll inside their own area and the page does not', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Narrow quiz', questions: [builtIn('1A')[0]!, fixedQuestion('w1')], questionsPerTry: 2 });
  await seedTry(quiz, { nickname: 'Wide Kid', start: Date.now() - 9 * MIN, finish: Date.now() - 8 * MIN, indexes: [0, 1], results: [1, 1], sectionCounts: { s1: 1, s3: 1 }, sectionScores: { s1: 1, s3: 1 } });
  await openResults(page);
  await expect(page.getByRole('heading', { name: 'Class snapshot' })).toBeVisible();
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(pageWidth).toBeLessThanOrEqual(page.viewportSize()!.width);
  if (info.project.name === 'phone') {
    // The heatmap scrolls sideways inside its own labelled area; the page does not.
    const heat = page.getByRole('region', { name: 'Concept scores table, scroll sideways' });
    await expect(heat).toBeVisible();
    expect(await heat.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(page.getByText('Scroll sideways to see all concepts.')).toBeVisible();
    // Card rows on the Students tab: everything fits without sideways scrolling.
    await openTab(page, 'Students');
    const box = nicknames(page).locator('.table-scroll');
    expect(await box.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(nickRow(page, 'Wide Kid').getByRole('button', { name: 'Show tries: Wide Kid' })).toBeVisible();
  } else {
    await openTab(page, 'Students');
    await expect(nickRow(page, 'Wide Kid')).toBeVisible();
  }
});

test('downloads both CSV files with a byte-order mark and safe cells', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'CSV quiz', questions: QUESTIONS, questionsPerTry: 2 });
  await seedTry(quiz, { nickname: '-Minus Kid', start: Date.now() - 9 * MIN, finish: Date.now() - 8 * MIN, indexes: [0, 3], results: [1, 0], sectionCounts: { s1: 1, s2: 1 }, sectionScores: { s1: 1, s2: 0 }, stars: 1 });
  await openResults(page);
  await openTab(page, 'Students');
  await expect(nickRow(page, '-Minus Kid')).toBeVisible();

  const get = async (name: string) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]);
    return { file: download.suggestedFilename(), text: await readFile((await download.path())!, 'utf8') };
  };
  const tries = await get('Download tries CSV');
  expect(tries.file).toMatch(/^csv-quiz-tries-\d{4}-\d{2}-\d{2}\.csv$/);
  // Round 3: both teacher CSVs carry a Student ID column after Nickname (empty here: no ID was given).
  expect(tries.text.startsWith('﻿"Nickname","Student ID","Try","Status"')).toBe(true);
  expect(tries.text).toContain('"Fixed r1","Fixed r2","Fixed r3","Fixed r4"');
  expect(tries.text).toContain('"\'-Minus Kid","","1","finished"');
  expect(tries.text).toContain('"1","","","0"\r\n');
  const names = await get('Download nicknames CSV');
  expect(names.file).toMatch(/^csv-quiz-nicknames-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(names.text).toContain('"Needs practice","Stars","Last active"');
  expect(names.text).toContain('"\'-Minus Kid","","1","1","0","0","1","1",');
});

test('stops at 2,000 tries, says results are incomplete, and shows totals only when everything is loaded', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'One run is enough: it saves 2,001 tries.');
  test.setTimeout(180_000);
  const t = await signInTeacher(page, info);
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Big quiz', questions: QUESTIONS, questionsPerTry: 2 });
  const start = Date.now() - 3 * 3_600_000;
  await admin(async (d) => {
    for (let from = 0; from < 2001; from += 400) {
      const b = writeBatch(d);
      for (let i = from; i < Math.min(2001, from + 400); i++) {
        const nickname = `Kid ${i % 3}`;
        b.set(doc(collection(d, 'quizzes', quiz, 'attempts')), {
          nickname, nicknameKey: nickname.toLowerCase(), status: 'finished', startedAt: Timestamp.fromMillis(start + i * 1000),
          questionCount: 2, sectionCounts: { s1: 2 }, questionIndexes: [0, 1], finishedAt: Timestamp.fromMillis(start + i * 1000 + 500),
          totalScore: 1, sectionScores: { s1: 1 }, secondsUsed: 30, endedBy: 'student', questionResults: [1, 0], stars: 0,
        });
      }
      await b.commit();
    }
  });
  await openResults(page);
  await expect(page.getByText('Results are incomplete.', { exact: false })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('2000 tries are loaded.', { exact: false })).toBeVisible();
  await expect(page.locator('.snapshot-grid')).toHaveCount(0);
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await expect(nicknames(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download tries CSV' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Download nicknames CSV' })).toBeDisabled();

  await page.getByRole('button', { name: 'Load the next 500 tries' }).click();
  await expect(stat(page, 'Finished tries')).toHaveText('2001', { timeout: 60_000 });
  await expect(stat(page, 'Nicknames')).toHaveText('3');
  await expect(page.getByText('Results are incomplete.', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download tries CSV' })).toBeEnabled();
});

test('merges one nickname into another after showing both with their counts; the old spelling can return', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Merge quiz', questions: QUESTIONS, questionsPerTry: 2 });
  const now = Date.now();
  const one = { indexes: [0, 1], results: [1, 0] as (0 | 1)[], sectionCounts: { s1: 2 }, sectionScores: { s1: 1 } };
  await seedTry(quiz, { nickname: 'Sammy', start: now - 30 * MIN, finish: now - 29 * MIN, ...one });
  await seedTry(quiz, { nickname: 'Sam Kid', start: now - 20 * MIN, finish: now - 19 * MIN, ...one });
  await seedTry(quiz, { nickname: 'Sam Kid', start: now - 10 * MIN, finish: now - 9 * MIN, ...one });
  await openResults(page);
  await openTab(page, 'Students');
  await nickRow(page, 'Sammy').getByRole('button', { name: 'Show tries: Sammy' }).click();
  const box = details(page, 'Sammy');
  await box.getByLabel('Merge into').selectOption({ label: 'Sam Kid (2 tries)' });
  await box.getByRole('button', { name: 'Merge' }).click();
  const dialog = page.getByRole('dialog', { name: 'Merge nicknames?' });
  await expect(dialog).toContainText('Sammy (1 try)');
  await expect(dialog).toContainText('Sam Kid (2 tries)');
  await expect(dialog).toContainText('This cannot be undone.');
  await dialog.getByRole('button', { name: 'Merge nicknames' }).click();
  await expect(page.getByText('The tries were merged.')).toBeVisible();
  await expect(nickRow(page, 'Sammy')).toHaveCount(0);
  await expect(nickRow(page, 'Sam Kid').getByRole('cell').nth(1)).toHaveText('3');
  expect((await readTries(quiz)).every((r) => r.nicknameKey === 'sam kid' && r.nickname === 'Sam Kid')).toBe(true);

  // A new try with the old spelling makes that nickname again.
  await seedTry(quiz, { nickname: 'Sammy', start: now - MIN, finish: now, ...one });
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(nickRow(page, 'Sammy').getByRole('cell').nth(1)).toHaveText('1');
  await expect(nickRow(page, 'Sam Kid').getByRole('cell').nth(1)).toHaveText('3');
});

test('deletes one try, then a nickname after an interrupted delete, then the whole quiz', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Delete quiz', questions: QUESTIONS, questionsPerTry: 2 });
  const other = await seedQuiz({ teacherId: t.uid, name: 'Keep quiz' });
  const now = Date.now();
  const one = { indexes: [0, 1], results: [1, 0] as (0 | 1)[], sectionCounts: { s1: 2 }, sectionScores: { s1: 1 } };
  const first = await seedTry(quiz, { nickname: 'Dee Kid', start: now - 30 * MIN, finish: now - 29 * MIN, ...one });
  await seedTry(quiz, { nickname: 'Dee Kid', start: now - 20 * MIN, finish: now - 19 * MIN, ...one });
  await seedTry(quiz, { nickname: 'Eve Kid', start: now - 15 * MIN, finish: now - 14 * MIN, ...one });
  await seedTry(quiz, { nickname: 'Eve Kid', start: now - 12 * MIN, finish: now - 11 * MIN, ...one });
  await openResults(page);
  await chooser(page).selectOption({ label: 'Delete quiz' });
  await openTab(page, 'Students');

  await nickRow(page, 'Dee Kid').getByRole('button', { name: 'Show tries: Dee Kid' }).click();
  await details(page, 'Dee Kid').getByRole('button', { name: 'Delete try 1' }).click();
  const d1 = page.getByRole('dialog', { name: 'Delete this try?' });
  await expect(d1).toContainText('Try 1 of Dee Kid');
  await expect(d1).toContainText('This cannot be undone.');
  await d1.getByRole('button', { name: 'Delete try' }).click();
  await expect(page.getByText('The try was deleted.')).toBeVisible();
  await expect(nickRow(page, 'Dee Kid').getByRole('cell').nth(1)).toHaveText('1');
  expect((await readTries(quiz)).map((r) => r.id)).not.toContain(first);
  expect(await readDoc(`quizzes/${quiz}/attempts/${first}/private/built`)).toBeUndefined();

  // Deleting a nickname stops partway: it says so, loads again and can continue.
  await nickRow(page, 'Eve Kid').getByRole('button', { name: 'Show tries: Eve Kid' }).click();
  await page.route(COUNT, (route) => route.abort());
  await details(page, 'Eve Kid').getByRole('button', { name: 'Delete all tries of Eve Kid' }).click();
  const d2 = page.getByRole('dialog', { name: 'Delete this nickname\'s tries?' });
  await expect(d2).toContainText('Eve Kid (2 tries)');
  await d2.getByRole('button', { name: 'Delete tries' }).click();
  await expect(page.getByText('Deleting stopped partway. Some tries are not deleted yet. The results were loaded again.', { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(nickRow(page, 'Eve Kid').getByRole('cell').nth(1)).toHaveText('2');
  await page.unroute(COUNT);
  await page.getByRole('button', { name: 'Continue deleting' }).click();
  await expect(page.getByText('The tries of Eve Kid were deleted.')).toBeVisible({ timeout: 30_000 });
  await expect(nickRow(page, 'Eve Kid')).toHaveCount(0);
  expect((await readTries(quiz)).filter((r) => r.nicknameKey === 'eve kid')).toHaveLength(0);

  // The whole quiz, with its quiz actions.
  await page.getByRole('button', { name: 'Delete: Delete quiz' }).click();
  await page.getByRole('dialog', { name: 'Delete this quiz link?' }).getByRole('button', { name: 'Delete quiz link' }).click();
  await expect(page.getByText('The quiz and its results were deleted.')).toBeVisible({ timeout: 30_000 });
  expect(await readDoc(`quizzes/${quiz}`)).toBeUndefined();
  expect(await readTries(quiz)).toHaveLength(0);
  await expect(chooser(page).locator('option')).toHaveText(['Keep quiz']);
  expect(await readDoc(`quizzes/${other}`)).toBeDefined();
});

test('a merge that fails its check before any change shows a plain error, with nothing to continue', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Odd merge', questions: QUESTIONS, questionsPerTry: 2 });
  const now = Date.now();
  const one = { indexes: [0, 1], results: [1, 0] as (0 | 1)[], sectionCounts: { s1: 2 }, sectionScores: { s1: 1 } };
  await seedTry(quiz, { nickname: 'Sammy', start: now - 30 * MIN, finish: now - 29 * MIN, ...one });
  // A saved key that does not match its nickname: the merge check refuses it before changing anything.
  await seedTry(quiz, { nickname: 'Sam Kid', key: 'old-key', start: now - 20 * MIN, finish: now - 19 * MIN, ...one });
  await openResults(page);
  await openTab(page, 'Students');
  await nickRow(page, 'Sammy').getByRole('button', { name: 'Show tries: Sammy' }).click();
  await details(page, 'Sammy').getByLabel('Merge into').selectOption({ label: 'Sam Kid (1 try)' });
  await details(page, 'Sammy').getByRole('button', { name: 'Merge' }).click();
  await page.getByRole('dialog', { name: 'Merge nicknames?' }).getByRole('button', { name: 'Merge nicknames' }).click();
  await expect(page.getByText('The nickname is not valid.', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Merging stopped', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Continue merging' })).toHaveCount(0);
  expect((await readTries(quiz)).map((r) => r.nicknameKey).sort()).toEqual(['old-key', 'sammy']);
});

test('renaming on this page loads the quiz again, so the CSV files get the new name; actions wait while tries change', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Old name', questions: QUESTIONS, questionsPerTry: 2 });
  const now = Date.now();
  const one = { indexes: [0, 1], results: [1, 0] as (0 | 1)[], sectionCounts: { s1: 2 }, sectionScores: { s1: 1 } };
  await seedTry(quiz, { nickname: 'Ann Kid', start: now - 30 * MIN, finish: now - 29 * MIN, ...one });
  await seedTry(quiz, { nickname: 'Bo Kid', start: now - 20 * MIN, finish: now - 19 * MIN, ...one });
  await openResults(page);
  await openTab(page, 'Students');
  await expect(nickRow(page, 'Ann Kid')).toBeVisible();

  await page.getByRole('button', { name: 'Rename: Old name' }).click();
  await expect(page.getByLabel('New name')).toBeFocused();
  await page.getByLabel('New name').fill('Fresh name');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByText('The quiz was renamed.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rename: Fresh name' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download tries CSV' })).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download tries CSV' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^fresh-name-tries-/);

  // While a nickname's tries are deleted, the quiz actions are off.
  await nickRow(page, 'Bo Kid').getByRole('button', { name: 'Show tries: Bo Kid' }).click();
  await page.route(COUNT, async (route) => {
    await new Promise((r) => setTimeout(r, 2500));
    await route.continue().catch(() => undefined);
  });
  await details(page, 'Bo Kid').getByRole('button', { name: 'Delete all tries of Bo Kid' }).click();
  await page.getByRole('dialog', { name: 'Delete this nickname\'s tries?' }).getByRole('button', { name: 'Delete tries' }).click();
  await expect(page.getByRole('button', { name: 'Rename: Fresh name' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Delete: Fresh name' })).toBeDisabled();
  await expect(page.getByText('The tries of Bo Kid were deleted.')).toBeVisible({ timeout: 30_000 });
  await page.unroute(COUNT);
  await expect(page.getByRole('button', { name: 'Rename: Fresh name' })).toBeEnabled();
});

test('a CSV downloaded right after a rename, while the results load again, has the new name', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Slow old', questions: QUESTIONS, questionsPerTry: 2 });
  const now = Date.now();
  await seedTry(quiz, { nickname: 'Ann Kid', start: now - 30 * MIN, finish: now - 29 * MIN, indexes: [0, 1], results: [1, 0], sectionCounts: { s1: 2 }, sectionScores: { s1: 1 } });
  await openResults(page);
  await openTab(page, 'Students');
  await expect(nickRow(page, 'Ann Kid')).toBeVisible();
  const csv = page.getByRole('button', { name: 'Download tries CSV' });
  await expect(csv).toBeEnabled();

  await page.getByRole('button', { name: 'Rename: Slow old' }).click();
  await page.getByLabel('New name').fill('Slow new');
  // Every database request now waits 2 seconds, so the results load again slowly after the rename.
  await page.route(FIRESTORE, async (route) => {
    await new Promise((r) => setTimeout(r, 2000));
    await route.continue().catch(() => undefined);
  });
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByText('The quiz was renamed.')).toBeVisible({ timeout: 30_000 });
  // The old results are still on screen, but their CSV would carry the old name: the download waits for the new ones.
  await expect(csv).toBeEnabled({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), csv.click()]);
  expect(download.suggestedFilename()).toMatch(/^slow-new-tries-/);
  await page.unroute(FIRESTORE);
});

test('Duplicate opens Create link with the form filled from the quiz', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  await admin((d) => setDoc(doc(d, 'courses', COURSE.id), {
    name: COURSE.name, sections: COURSE.sections.map((s) => ({ id: s.id, title: s.title })), active: true, createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
  }));
  await seedQuiz({ teacherId: t.uid, name: 'Copy me', questions: QUESTIONS, questionsPerTry: 2 });
  await openResults(page);
  await page.getByRole('button', { name: 'Duplicate: Copy me' }).click();
  await expect(page.getByRole('link', { name: 'Create link' }).first()).toHaveAttribute('aria-current', 'page');
  await expect(page.getByLabel('Quiz name')).toHaveValue('Copy me (copy)');
  await expect(page.getByText('The form has the questions and settings of "Copy me".')).toBeVisible();
});

test('another teacher cannot see any of these results', async ({ page, browser }, info) => {
  const t = await signInTeacher(page, info);
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Private quiz', questions: QUESTIONS, questionsPerTry: 2 });
  await seedTry(quiz, { nickname: 'Secret Kid', start: Date.now() - 9 * MIN, finish: Date.now() - 8 * MIN, indexes: [0, 1], results: [1, 1], sectionCounts: { s1: 2 }, sectionScores: { s1: 2 } });

  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  const o = await signInTeacher(other, info, 'other', 'Omar Other');
  await seedQuiz({ teacherId: o.uid, name: 'Omar quiz' });
  await openResults(other);
  await expect(chooser(other).locator('option')).toHaveText(['Omar quiz']);
  await expect(other.getByText('No tries yet.', { exact: false })).toBeVisible();
  await expect(other.getByText('Secret Kid')).toHaveCount(0);
  await expect(other.getByText('Private quiz')).toHaveCount(0);
  await ctx.close();
});

test.describe('with the quiz server', () => {
  async function studentTry(page: Page, quizId: string, nickname: string, right: boolean): Promise<void> {
    await page.goto(`./?quiz=${encodeURIComponent(quizId)}`);
    await page.getByLabel('Nickname').fill(nickname);
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 2' })).toBeVisible({ timeout: 30_000 });
    for (let i = 0; i < 2; i++) {
      if (right) await page.getByRole('radio', { name: '4' }).check();
      else if (i === 0) await page.getByRole('radio', { name: '5' }).check();
      if (i < 1) await page.getByRole('button', { name: 'Next' }).click();
    }
    await finishQuizNow(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
    await expect(page.locator('.save-state')).toHaveText('Saved', { timeout: 30_000 });
  }

  test('tries made by two student pages appear after Refresh', async ({ page, browser }, info) => {
    test.setTimeout(120_000);
    const t = await signInTeacher(page, info);
    const quiz = await seedQuiz({ teacherId: t.uid, name: 'Live quiz', questions: [fixedQuestion('l1'), fixedQuestion('l2')], questionsPerTry: 2, shuffle: false, ranking: false });
    await openResults(page);
    await expect(page.getByText('No tries yet.', { exact: false })).toBeVisible();

    const a = await browser.newContext();
    const b = await browser.newContext();
    await Promise.all([studentTry(await a.newPage(), quiz, 'Ann Student', true), studentTry(await b.newPage(), quiz, 'Ben Student', false)]);
    await a.close();
    await b.close();

    await expect(page.getByText('No tries yet.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(stat(page, 'Nicknames')).toHaveText('2');
    await expect(stat(page, 'Finished tries')).toHaveText('2');
    await expect(stat(page, 'Average best score')).toHaveText('50%');
    await openTab(page, 'Students');
    expect((await cells(nickRow(page, 'Ann Student'))).slice(0, 7)).toEqual(['Ann Student', '1', '1', '0', '0', '2 / 2 · 100%', '2 / 2 · 100%']);
    expect((await cells(nickRow(page, 'Ben Student'))).slice(0, 7)).toEqual(['Ben Student', '1', '1', '0', '0', '0 / 2 · 0%', '0 / 2 · 0%']);
    await nickRow(page, 'Ann Student').getByRole('button', { name: 'Show tries: Ann Student' }).click();
    await expect(details(page, 'Ann Student')).toBeVisible();
    const row = details(page, 'Ann Student').getByRole('row').nth(1);
    expect((await cells(row)).slice(0, 3)).toEqual(['1', 'Finished', '2 / 2']);
    // One section column (both questions are in section 1): Finished by, then Stars.
    await expect(row.getByRole('cell').nth(6)).toHaveText('Student');
    await expect(row.getByRole('cell').nth(7)).toHaveText(/^[0-3]$/);
    const review = async (name: string, values: string[]) => {
      const panel = details(page, name);
      let release!: () => void;
      const pending = new Promise<void>(resolve => { release = resolve; });
      await page.route('**/reviewTry', async route => {
        await pending;
        await route.continue();
      }, { times: 1 });
      await panel.getByText('Try 1 questions').click();
      try {
        await expect(panel.getByText('Loading answers…')).toBeVisible();
        await expect(panel.locator('.try-questions li')).toHaveCount(0);
      } finally {
        release();
      }
      await expect(panel.locator('.student-answer')).toHaveText(values, { timeout: 30000 });
      await expect(panel.locator('.correct-answer')).toHaveText(['Correct answer4', 'Correct answer4']);
      await expect(panel.locator('.explanation')).toHaveText(['ExplanationAdd them.', 'ExplanationAdd them.']);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    };
    await review('Ann Student', ['Student answer4', 'Student answer4']);
    await details(page, 'Ann Student').getByRole('button', { name: 'Close', exact: true }).click();
    await nickRow(page, 'Ben Student').getByRole('button', { name: 'Show tries: Ben Student' }).click();
    await review('Ben Student', ['Student answer5', 'Student answerNo answer']);
  });
});

test('Teach next and the heatmap show the class score per concept, weakest first', async ({ page }, info) => {
  const t = await signInTeacher(page, info, 'concepts', 'Cora Concepts');
  const now = Date.now();
  // Content order: the teacher-written question (Other questions), Coordinates, then two Loops.
  const quiz = await seedQuiz({
    teacherId: t.uid, name: 'Concept quiz',
    questions: [...builtIn('1A', '1B', '4A'), fixedQuestion('t1')], questionsPerTry: 4,
  });
  await seedTry(quiz, { nickname: 'Ana', start: now - 30 * MIN, finish: now - 25 * MIN, indexes: [0, 1, 2, 3], results: [1, 1, 0, 0], sectionCounts: { s1: 1, s2: 1, s3: 2 }, sectionScores: { s1: 1, s2: 1, s3: 0 } });
  await seedTry(quiz, { nickname: 'Bob', start: now - 20 * MIN, finish: now - 15 * MIN, indexes: [0, 1, 2, 3], results: [0, 1, 1, 0], sectionCounts: { s1: 1, s2: 1, s3: 2 }, sectionScores: { s1: 0, s2: 1, s3: 1 } });
  await seedTry(quiz, { nickname: 'Cid', start: now - 2 * MIN, indexes: [0, 1, 2, 3], sectionCounts: { s1: 1, s2: 1, s3: 2 } }); // in progress: not counted

  await openResults(page);
  await chooser(page).selectOption({ label: 'Concept quiz' });
  await expect(stat(page, 'Average best score')).toHaveText('50%');
  // Teach next: Loops 1/4 (25%), Other questions 1/2 (50%), Coordinates 2/2 (100%).
  const teach = page.locator('.teach-row');
  await expect(teach).toHaveCount(3);
  await expect(teach.nth(0)).toContainText('Loops');
  await expect(teach.nth(0)).toContainText('25%');
  await expect(teach.nth(0)).toContainText('2 of 2 students below 70% · 1 of 4 answers right');
  await expect(teach.nth(0)).toContainText('teach again');
  await expect(teach.nth(1)).toContainText('Other questions');
  await expect(teach.nth(1)).toContainText('1 of 2 students below 70% · 1 of 2 answers right');
  // Other questions rests on 2 answers: the low-evidence marker shows, it is not hidden.
  await expect(teach.nth(1)).toContainText('fewer than 3 questions');
  await expect(teach.nth(2)).toContainText('Coordinates');
  await expect(teach.nth(2)).toContainText('0 of 2 students below 70% · 2 of 2 answers right');
  await expect(teach.nth(2)).toContainText('doing well');

  // The heatmap: class row pooled, cells carry number + band, Cid has dash cells.
  const heat = page.getByRole('region', { name: 'Concept scores table, scroll sideways' });
  await expect(heat.getByRole('columnheader', { name: 'Loops' })).toBeVisible();
  const classRow = heat.getByRole('row').nth(1);
  await expect(classRow).toContainText('Class');
  await expect(classRow).toContainText('25%');
  await expect(classRow).toContainText('50%');
  const anaRow = heat.getByRole('row').filter({ has: page.getByRole('button', { name: 'Show tries of Ana' }) });
  await expect(anaRow).toContainText('0%');
  await expect(anaRow.getByText('Ana, Loops: 0 percent, 0 of 2 right, teach again, fewer than 3 questions.')).toBeAttached();
  const cidRow = heat.getByRole('row').filter({ has: page.getByRole('button', { name: 'Show tries of Cid' }) });
  await expect(cidRow.getByText('Cid, Loops: no finished try with this concept yet.')).toBeAttached();

  // Teach next jumps to the Concepts tab with the Loops column marked.
  await teach.nth(0).click();
  await expect(page.getByRole('tab', { name: 'Concepts' })).toHaveAttribute('aria-selected', 'true');
  await expect(heat.locator('th.highlight-col')).toHaveText(/Loops/);

  // A heatmap nickname opens that student's tries, landing focus on their Show tries button.
  await anaRow.getByRole('button', { name: 'Show tries of Ana' }).click();
  await expect(page.getByRole('tab', { name: 'Students' })).toHaveAttribute('aria-selected', 'true');
  await expect(details(page, 'Ana')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show tries: Ana' })).toBeFocused();
});
