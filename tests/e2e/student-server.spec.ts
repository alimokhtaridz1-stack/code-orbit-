// The student page with the quiz server (npm run test:e2e -- student-server): what reaches the browser, the
// draw of questionsPerTry from a bank, and tries that continue or finish across a reload.
import { expect, test, type Page } from '@playwright/test';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { builtInQuestions } from '../../src/quiz/content';
import { builtQuestions, finishQuizNow, fixedQuestion, openQuestionNav, readTries, seedQuiz } from './helpers';

const COURSE = STARTER_COURSES[0]!;
const builtInAll = () => builtInQuestions(COURSE.id);
const SAVED = 'Saved';
const NOT_SAVED = 'Not saved. Keep this page open.';
const CALLABLE = /\/(startTry|resumeTry|checkAnswer|finishTry)$/;
const FINISH = '**/finishTry';
/** Field names that would give answers away. */
const SECRETS = ['"key"', '"explanation"', '"accepted"', '"valueKey"'];

const open = (page: Page, id: string) => page.goto(`./?quiz=${encodeURIComponent(id)}`);

async function startQuiz(page: Page, id: string, nickname: string, total: number) {
  await open(page, id);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: `Question 1 of ${total}` })).toBeVisible({ timeout: 30_000 });
}

async function finishQuiz(page: Page) {
  await finishQuizNow(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
}

type Reply = { name: string; body: string };
/** Every quiz server reply the page receives, in order (its body as text). */
function watchReplies(page: Page): () => Promise<Reply[]> {
  const seen: Promise<Reply>[] = [];
  page.on('response', (r) => {
    const m = new URL(r.url()).pathname.match(CALLABLE);
    if (!m || r.request().method() !== 'POST') return;
    seen.push(r.text().then((body) => ({ name: m[1]!, body }), () => ({ name: m[1]!, body: '' })));
  });
  return () => Promise.all(seen);
}
const secretsIn = (body: string) => SECRETS.filter((s) => body.includes(s));

/** The question IDs of the try on the results page. */
const resultIds = (page: Page): Promise<string[]> =>
  page.locator('[data-question]').evaluateAll((els) => els.map((e) => e.getAttribute('data-question')!));

test.describe('what reaches the browser', () => {
  test('no reply has an answer key, explanation or accepted text before the results reply', async ({ page }) => {
    test.setTimeout(120_000);
    const replies = watchReplies(page);
    const id = await seedQuiz({ questions: [...builtInAll(), fixedQuestion('f1', 's9')], questionsPerTry: 75, showAnswers: true });
    await startQuiz(page, id, 'Net Ned', 75);
    await page.getByRole('button', { name: 'Next' }).click();
    await finishQuiz(page);
    await expect(page.locator('.save-state')).toHaveText(SAVED, { timeout: 30_000 });
    await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 75' })).toBeVisible({ timeout: 30_000 });

    const all = await replies();
    expect(all.map((r) => r.name)).toEqual(['startTry', 'finishTry', 'startTry']);
    for (const r of all.filter((x) => x.name !== 'finishTry')) {
      expect(r.body.length).toBeGreaterThan(1000);
      expect(secretsIn(r.body), r.name).toEqual([]);
    }
    // The results reply of a quiz that shows answers has them.
    expect(all[1]!.body).toContain('"explanation"');
    expect(all[1]!.body).not.toContain('"valueKey"');
    // The device keeps the questions, never their answers.
    const stored = await page.evaluate((key) => localStorage.getItem(key), `code-orbit:quiz:${id}`);
    expect(stored).toContain('"questions"');
    expect(secretsIn(stored!)).toEqual([]);
  });

  test('with answers turned off, not even the results reply has them', async ({ page }) => {
    const replies = watchReplies(page);
    const id = await seedQuiz({ questions: [...builtInAll(), fixedQuestion('f1', 's9')], questionsPerTry: 10, showAnswers: false });
    await startQuiz(page, id, 'Off Olga', 10);
    await finishQuiz(page);
    await expect(page.locator('.save-state')).toHaveText(SAVED, { timeout: 30_000 });
    await expect(page.getByText('Your teacher has turned off answers for this quiz.')).toBeVisible();
    const all = await replies();
    expect(all.map((r) => r.name)).toEqual(['startTry', 'finishTry']);
    for (const r of all) expect(secretsIn(r.body), r.name).toEqual([]);
    expect(all[1]!.body).not.toContain('"correct"');
  });
});

test.describe('a bank of questions', () => {
  test('a 74-question quiz with 20 per try shows 20, and Start says so', async ({ page }) => {
    const id = await seedQuiz({ questions: builtInAll(), questionsPerTry: 20 });
    await open(page, id);
    await expect(page.locator('.quiz-details div', { hasText: 'Questions' })).toContainText('20 questions, chosen from 74');
    await page.getByLabel('Nickname').fill('Bank Bo');
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 20' })).toBeVisible({ timeout: 30_000 });
    await openQuestionNav(page);
    await expect(page.getByRole('navigation', { name: 'Questions' }).getByRole('button')).toHaveCount(20);
    // Students never see a level.
    await expect(page.getByLabel(/^Level: /)).toHaveCount(0);
    await expect(page.locator('.chip.level')).toHaveCount(0);
    const [row] = await readTries(id);
    expect(row).toMatchObject({ questionCount: 20, status: 'started' });
    expect(row!.questionIndexes).toHaveLength(20);
  });

  test('a retry draws a different set: the questions the last try did not have come first', async ({ page }) => {
    test.setTimeout(90_000);
    const id = await seedQuiz({ questions: builtInAll(), questionsPerTry: 20 });
    await startQuiz(page, id, 'Two Sets', 20);
    await finishQuiz(page);
    await expect(page.locator('.save-state')).toHaveText(SAVED, { timeout: 30_000 });
    const first = await resultIds(page);
    expect(first).toHaveLength(20);
    await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 20' })).toBeVisible({ timeout: 30_000 });
    await finishQuiz(page);
    await expect(page.locator('.save-state')).toHaveText(SAVED, { timeout: 30_000 });
    const second = await resultIds(page);
    expect(second).toHaveLength(20);
    expect([...second].sort()).not.toEqual([...first].sort());
    // 54 questions were not in the first try, so the second try uses only those.
    const unseen = builtInAll().map((q) => q.id).filter((q) => !first.includes(q));
    expect(unseen).toHaveLength(54);
    for (const q of second) expect(unseen, q).toContain(q);
  });

  test('a resume keeps the same set, in the same order', async ({ page }) => {
    const id = await seedQuiz({ questions: builtInAll(), questionsPerTry: 20 });
    await startQuiz(page, id, 'Same Set', 20);
    const [row] = await readTries(id);
    const built = (await builtQuestions(id, row!.id)).map((q) => q.questionId);
    const prompt = await page.locator('.question .prompt').textContent();
    await page.reload();
    await page.getByRole('button', { name: 'Continue your try' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 20' })).toBeVisible();
    await expect(page.locator('.question .prompt')).toHaveText(prompt!);
    await finishQuiz(page);
    await expect(page.locator('.save-state')).toHaveText(SAVED, { timeout: 30_000 });
    const shown = await page.locator('[data-question]').evaluateAll((els) => els
      .map((e) => ({ n: Number(e.getAttribute('data-number')), id: e.getAttribute('data-question')! }))
      .sort((a, b) => a.n - b.n).map((x) => x.id));
    expect(shown).toEqual(built);
    expect(await readTries(id)).toHaveLength(1);
  });

  test('reloading after finishing, when the reply was lost, shows the stored results', async ({ page }) => {
    const id = await seedQuiz({ shuffle: false });
    await startQuiz(page, id, 'Reload Rae', 3);
    await page.getByRole('radio', { name: '4' }).check();
    await page.route(FINISH, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      await route.fetch(); // saved on the server; the reply is lost
      await route.abort();
    });
    await finishQuiz(page);
    await expect(page.locator('.save-state')).toHaveText(NOT_SAVED);
    await expect.poll(async () => (await readTries(id)).map((t) => t.status)).toEqual(['finished']);
    await page.unroute(FINISH);
    page.on('dialog', (d) => { void d.accept(); });
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
    await expect(page.locator('.save-state')).toHaveText(SAVED);
    await expect(page.getByText('You scored 1 of 3.')).toBeVisible();
    await expect(page.locator('[data-question] .verdict')).toHaveText(['Right', 'Not right', 'Not right']);
    await expect(page.getByRole('button', { name: 'Continue your try' })).toHaveCount(0);
    const tries = await readTries(id);
    expect(tries).toHaveLength(1);
    expect(tries[0]).toMatchObject({ status: 'finished', totalScore: 1, endedBy: 'student' });
    await page.reload(); // saved: the device has forgotten the try
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Start');
  });

  test('a new nickname on the same device never sends the last nickname\'s try as its previous try', async ({ page }) => {
    const id = await seedQuiz({ questions: builtInAll(), questionsPerTry: 20 });
    const sentPrevious: (string | undefined)[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/startTry')) {
        sentPrevious.push((JSON.parse(r.postData() ?? '{}') as { data?: { previousTryId?: string } }).data?.previousTryId);
      }
    });
    await startQuiz(page, id, 'First Fin', 20);
    await finishQuiz(page);
    await expect(page.locator('.save-state')).toHaveText(SAVED, { timeout: 30_000 });
    const firstId = await page.evaluate((key) => (JSON.parse(localStorage.getItem(key)!) as { previous: { tryId: string } }).previous.tryId, `code-orbit:quiz:${id}`);
    await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 20' })).toBeVisible({ timeout: 30_000 });
    await finishQuiz(page);
    await expect(page.locator('.save-state')).toHaveText(SAVED, { timeout: 30_000 });
    await open(page, id);
    await page.getByLabel('Nickname').fill('Other Ola');
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 20' })).toBeVisible({ timeout: 30_000 });
    expect(sentPrevious).toHaveLength(3);
    expect(sentPrevious[0]).toBeUndefined();
    expect(sentPrevious[1]).toBe(firstId);
    expect(sentPrevious[2]).toBeUndefined();
  });
});
