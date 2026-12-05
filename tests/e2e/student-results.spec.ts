// Student results and retry against the emulator build (npm run test:e2e -- student-results).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { CONCEPTS, OTHER } from '../../src/quiz/concepts';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { builtInQuestions } from '../../src/quiz/content';
import { builtIn, closeQuiz, deleteQuizAll, deleteTryAll, finishQuizNow, fixedQuestion, readTries, seedQuiz } from './helpers';

const SAVING = 'Saving…';
const SAVED = 'Score saved.';
const NOT_SAVED = 'Not saved. Keep this page open.';
const REFUSED = 'Not saved.';
const UNCONFIRMED = 'Not sure it was saved. Ask your teacher.';
const ANSWERS_OFF = 'Your teacher has turned off answers for this quiz.';
const NOT_AVAILABLE = 'This quiz is not available. Ask your teacher for a new link.';
const NO_STORAGE = "This device can't remember your try. Don't close this page.";
const TRY_LIMIT_REACHED = 'You have used all your tries for this quiz on this device.';
const SCORE_PENDING = 'Getting your score…';
const SCORE_MISSING = 'Your score cannot be shown on this page.';
const FINISH = '**/finishTry';

type Hooks = { __codeOrbitFinishGate?: Promise<void>; __releaseFinish?: () => void; __codeOrbitFinishFault?: string };

const open = (page: Page, id: string) => page.goto(`./?quiz=${encodeURIComponent(id)}`);
const saveState = (page: Page): Locator => page.locator('.save-state');

async function startQuiz(page: Page, id: string, nickname = 'Star7', total = 3) {
  await open(page, id);
  await page.getByLabel('Logiscool username').fill('user.7');
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: `Question 1 of ${total}` })).toBeVisible();
}

async function finishQuiz(page: Page) {
  await finishQuizNow(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
}

/** Emulator builds only: holds the page's finish saves (not other saves) until releaseFinish. */
async function holdFinish(page: Page) {
  await page.evaluate(() => {
    const w = window as Hooks;
    w.__codeOrbitFinishGate = new Promise<void>((r) => { w.__releaseFinish = r; });
  });
}
const releaseFinish = (page: Page) => page.evaluate(() => {
  const w = window as Hooks;
  delete w.__codeOrbitFinishGate;
  w.__releaseFinish?.();
});

type Shown = { id: string; section: string; values: string };
/**
 * The questions of the try in try order (the results page groups them by concept, so it sorts by question number).
 * `values` is everything shown for the question but its number: the page never gets the value key, so new values
 * show as a different text.
 */
const shownQuestions = (page: Page): Promise<Shown[]> =>
  page.locator('[data-question]').evaluateAll((els) => els
    .map((e) => ({
      n: Number(e.getAttribute('data-number')),
      id: e.getAttribute('data-question')!,
      section: e.getAttribute('data-section')!,
      values: (e as HTMLElement).innerText.replace(/^\s*Question \d+\s*/, '').trim(),
    }))
    .sort((a, b) => a.n - b.n)
    .map(({ n: _n, ...q }) => q));

/** No section title of either starter course shows on the results page. */
async function expectNoSectionTitles(page: Page) {
  // The starter section titles are the concept titles now, so a title may show only as the heading of a concept
  // group that has questions in this try; never as a line of its own anywhere else.
  const headings = await page.locator('.result-section h3').allInnerTexts();
  const known = new Set<string>([...CONCEPTS.map((c) => c.title), OTHER.title]);
  for (const h of headings) expect(known.has(h.trim()), h).toBe(true);
  const lines = (await page.locator('main').innerText()).split('\n').map((l) => l.trim());
  for (const title of new Set(STARTER_COURSES.flatMap((c) => c.sections.map((s) => s.title)))) {
    const shown = lines.filter((l) => l === title).length;
    const asConcept = headings.filter((h) => h.trim() === title).length;
    const asRow = await page.locator('.concept-name', { hasText: new RegExp(`^${title}$`) }).count();
    expect(shown, title).toBe(asConcept + asRow);
  }
}

/** Answers every teacher-written question (What is 2 + 2?) right and leaves the built-in ones unanswered. */
async function answerFixedOnly(page: Page, total: number) {
  for (let i = 1; i <= total; i++) {
    await expect(page.getByRole('heading', { name: `Question ${i} of ${total}` })).toBeVisible();
    if (await page.getByText(/What is 2 \+ 2\?/).count()) await page.getByRole('radio', { name: '4', exact: true }).check();
    if (i < total) await page.getByRole('button', { name: 'Next' }).click();
  }
}

test.describe('results', () => {
  test('show the total, the sections and every question with both answers and the explanation', async ({ page }) => {
    const id = await seedQuiz({ questions: [fixedQuestion('f1'), fixedQuestion('f2'), fixedQuestion('f3', 's2')], shuffle: false });
    await startQuiz(page, id, 'Res Ray');
    await page.getByRole('radio', { name: '4' }).check();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('radio', { name: '5' }).check();
    await finishQuiz(page);
    await expect(page.getByText('You got 1 of 3 right.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Practice quiz', level: 2 })).toBeFocused();
    await expect(page.locator('.concept-name')).toHaveText(['Other questions']);
    await expect(page.locator('.concept-count')).toHaveText(['1 of 3 · 33%']);
    await expect(saveState(page)).toHaveText(SAVED);

    const questions = page.locator('[data-question]');
    await expect(questions).toHaveCount(3);
    const first = questions.nth(0);
    await expect(first.getByRole('heading', { name: 'Question 1' })).toBeVisible();
    await expect(first.getByText('What is 2 + 2? (f1)')).toBeVisible();
    await expect(first.locator('.verdict')).toHaveText('Right');
    // A right answer shows one box: it is the correct answer.
    await expect(first.locator('.your-answer')).toHaveCount(0);
    await expect(first.locator('.correct-answer')).toContainText('4');
    await expect(first.locator('.explanation')).toContainText('Add them.');
    const second = questions.nth(1);
    await expect(second.locator('.verdict')).toHaveText('Not right');
    await expect(second.locator('.your-answer')).toContainText('5');
    await expect(second.locator('.correct-answer')).toContainText('4');
    const third = questions.nth(2);
    await expect(third.locator('.verdict')).toHaveText('Not right');
    await expect(third.locator('.your-answer')).toContainText('No answer');
    await expect(third.locator('.explanation')).toContainText('Add them.');
    await expect(page.getByRole('heading', { name: 'Other questions', level: 3 })).toBeVisible();
    await expectNoSectionTitles(page);
    await expect(page.getByText(ANSWERS_OFF)).toHaveCount(0);
    // Every aria-labelledby points at something on the page (review mode has no answer help line).
    const missing = await page.evaluate(() => [...document.querySelectorAll('[aria-labelledby]')]
      .flatMap((e) => e.getAttribute('aria-labelledby')!.split(/\s+/).filter((ref) => !document.getElementById(ref))));
    expect(missing).toEqual([]);
  });

  test('with answers turned off: score, sections, your answers and right or wrong only', async ({ page }) => {
    const id = await seedQuiz({ showAnswers: false, shuffle: false });
    await startQuiz(page, id, 'Hidden Hal');
    await page.getByRole('radio', { name: '4' }).check();
    await finishQuiz(page);
    await expect(page.getByText('You got 1 of 3 right.')).toBeVisible();
    await expect(page.locator('.concept-count')).toHaveText(['1 of 3 · 33%']);
    await expectNoSectionTitles(page);
    await expect(page.getByText(ANSWERS_OFF, { exact: true })).toBeVisible();
    await expect(page.locator('[data-question] .verdict')).toHaveText(['Right', 'Not right', 'Not right']);
    await expect(page.locator('.correct-answer')).toHaveCount(0);
    await expect(page.locator('.result-list .your-answer-line')).toHaveText(['Your answer: 4', 'Your answer: No answer', 'Your answer: No answer']);
    await expect(page.locator('.explanation')).toHaveCount(0);
    await expect(page.getByText('Add them.')).toHaveCount(0);
    await expect(page.getByText('Correct answer')).toHaveCount(0);
  });

  test('Results opens from the menu after finishing, and is locked after a refresh', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id);
    await finishQuiz(page);
    const results = page.getByRole('button', { name: 'Results' });
    await expect(results).toBeEnabled();
    await expect(results).toHaveAttribute('aria-current', 'page');
    await results.click();
    await expect(page.getByText(/^You got \d of 3 right.$/)).toBeVisible();
    await expect(saveState(page)).toHaveText(SAVED);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Start');
    await expect(page.getByRole('button', { name: 'Results' })).toHaveAttribute('aria-disabled', 'true');
  });
});

test.describe('concepts', () => {
  test('rows in concept order with R of T, and Practise names exactly the weak concepts', async ({ page }) => {
    const id = await seedQuiz({ questions: [fixedQuestion('f1'), ...builtIn('8A', '1A', '3A', '2A'), fixedQuestion('f2', 's9')], shuffle: false });
    await startQuiz(page, id, 'Weak Wen', 6);
    await answerFixedOnly(page, 6);
    await finishQuiz(page);
    await expect(page.getByText('You got 2 of 6 right.')).toBeVisible();
    const block = page.getByRole('region', { name: 'Your concepts' });
    await expect(block.locator('.concept-name')).toHaveText(['Loops', 'Nested loops', 'Cloning', 'Other questions']);
    await expect(block.locator('.concept-count')).toHaveText(['0 of 2 · 0%', '0 of 1 · 0%', '0 of 1 · 0%', '2 of 2 · 100%']);
    await expect(block.locator('.concept-row')).toHaveText([/Needs practice/, /Needs practice/, /Needs practice/, /^(?!.*Needs practice)/]);
    await expect(block.getByText(/^Practise next:/)).toHaveText('Practise next: Loops, Nested loops, Cloning');
    await expect(page.getByText('Great work! Every concept went well.')).toHaveCount(0);
    // The question list is grouped by the same concepts, in the same order.
    await expect(page.locator('.result-section h3')).toHaveText(['Loops', 'Nested loops', 'Cloning', 'Other questions']);
    await expectNoSectionTitles(page);

    await page.setViewportSize({ width: 360, height: 740 });
    await expect(block.locator('.concept-row').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test('all strong: no Practise line, a well-done message instead', async ({ page }) => {
    const id = await seedQuiz({ questions: [fixedQuestion('f1'), fixedQuestion('f2')], shuffle: false });
    await startQuiz(page, id, 'Strong Sam', 2);
    await answerFixedOnly(page, 2);
    await finishQuiz(page);
    const block = page.getByRole('region', { name: 'Your concepts' });
    await expect(block.getByText('Great work! Every concept went well.')).toBeVisible();
    await expect(block.getByText(/^Practise next:/)).toHaveCount(0);
    await expect(block.locator('.concept-count')).toHaveText(['2 of 2 · 100%']);
    await expect(block.getByText('Needs practice')).toHaveCount(0);
  });
});

test.describe('retry', () => {
  for (const course of STARTER_COURSES) {
    test(`course ${course.id}: 3 tries keep the sections in order and change values and question order`, async ({ page }) => {
      test.setTimeout(120_000);
      const id = await seedQuiz({ course, questions: builtInQuestions(course.id) });
      const order = course.sections.map((s) => s.id);
      await startQuiz(page, id, 'Three Tries', 28);
      const tries: Shown[][] = [];
      for (let i = 0; i < 3; i++) {
        if (i > 0) {
          await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
          await expect(page.getByRole('heading', { name: 'Question 1 of 28' })).toBeVisible({ timeout: 30_000 });
        }
        await finishQuiz(page);
        await expect(saveState(page)).toHaveText(SAVED, { timeout: 30_000 });
        const shown = await shownQuestions(page);
        expect(shown).toHaveLength(28);
        tries.push(shown);
      }
      for (const shown of tries) {
        const sections = [...new Set(shown.map((q) => q.section))];
        expect(sections).toEqual(order.filter((s) => sections.includes(s)));
        // Each section's questions are together: the section changes only between sections.
        const changes = shown.filter((q, i) => i > 0 && shown[i - 1]!.section !== q.section).length;
        expect(changes).toBe(sections.length - 1);
      }
      for (let i = 1; i < 3; i++) {
        const before = tries[i - 1]!;
        const now = tries[i]!;
        for (const s of new Set(now.map((q) => q.section))) {
          const ids = (list: Shown[]) => list.filter((q) => q.section === s).map((q) => q.id);
          if (ids(now).length >= 2) expect(ids(now), `order in section ${s}, try ${i + 1}`).not.toEqual(ids(before));
        }
        for (const q of now) {
          const old = before.find((b) => b.id === q.id)!;
          expect(q.values, `values of ${q.id}, try ${i + 1}`).not.toBe('');
          expect(q.values, `values of ${q.id}, try ${i + 1}`).not.toBe(old.values);
        }
      }
      const saved = await readTries(id);
      expect(saved).toHaveLength(3);
      expect(saved.map((t) => t.status)).toEqual(['finished', 'finished', 'finished']);
    });
  }

  test('a retry after a refresh still gets new values (the device keeps the last try)', async ({ page }) => {
    const id = await seedQuiz({ questions: builtIn('3A'), shuffle: false });
    let last = '';
    for (let i = 0; i < 4; i++) {
      await startQuiz(page, id, 'Fresh Fin', 1);
      await finishQuiz(page);
      await expect(saveState(page)).toHaveText(SAVED);
      const [shown] = await shownQuestions(page);
      expect(shown!.values).not.toBe('');
      if (i > 0) expect(shown!.values).not.toBe(last);
      last = shown!.values;
      await page.reload();
    }
  });

  test('with storage blocked, Try the quiz again still gets new values from the try in page memory', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
    });
    const id = await seedQuiz({ questions: builtIn('3A', '3B'), shuffle: true });
    await open(page, id);
    await expect(page.getByText(NO_STORAGE)).toBeVisible();
    await startQuiz(page, id, 'Private Pip', 2);
    let last: Shown[] = [];
    for (let i = 0; i < 4; i++) {
      if (i > 0) {
        await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
        await expect(page.getByRole('heading', { name: 'Question 1 of 2' })).toBeVisible({ timeout: 30_000 });
      }
      await finishQuiz(page);
      await expect(saveState(page)).toHaveText(SAVED);
      const shown = await shownQuestions(page);
      if (i > 0) {
        expect(shown.map((q) => q.id)).not.toEqual(last.map((q) => q.id));
        for (const q of shown) expect(q.values).not.toBe(last.find((b) => b.id === q.id)!.values);
      }
      last = shown;
    }
    expect(await readTries(id)).toHaveLength(4);
  });

  test('the try limit hides Try the quiz again once it is reached', async ({ page }) => {
    const id = await seedQuiz({ tryLimit: 2 });
    await startQuiz(page, id, 'Twice Tom');
    await finishQuiz(page);
    await expect(saveState(page)).toHaveText(SAVED);
    await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
    await finishQuiz(page);
    await expect(saveState(page)).toHaveText(SAVED);
    await expect(page.getByRole('button', { name: 'Try the quiz again' })).toHaveCount(0);
    await expect(page.getByText(TRY_LIMIT_REACHED)).toBeVisible();
    expect(await readTries(id)).toHaveLength(2);
  });

  test('Try the quiz again waits for a save or Continue without saving; that try stays unfinished unless its save finishes later', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id, 'Wait Wes');
    await page.getByRole('radio', { name: '4' }).check();
    await holdFinish(page);
    await finishQuiz(page);
    // Only the quiz server marks a try, so the score waits for its reply.
    await expect(page.getByText(SCORE_PENDING)).toBeVisible();
    await expect(page.locator('.score')).toHaveCount(0);
    await expect(saveState(page)).toHaveText(SAVING);

    await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByText(SCORE_PENDING)).toBeVisible();
    expect(await readTries(id)).toHaveLength(1);

    await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Continue without saving' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
    const tries = await readTries(id);
    expect(tries.map((t) => t.status)).toEqual(['started', 'started']);

    await releaseFinish(page);
    await expect.poll(async () => (await readTries(id)).map((t) => t.status).sort()).toEqual(['finished', 'started']);
    // The late save still records the first try in this device's progress for the nickname, even
    // though the new try replaced it on the device while the finish was waiting (1 right of 3).
    await expect.poll(async () => page.evaluate((key) => {
      const raw = localStorage.getItem(key);
      const progress = raw ? (JSON.parse(raw) as { progress?: Record<string, { score: number; total: number }[]> }).progress : undefined;
      return progress?.['wait wes']?.map((e) => [e.score, e.total]) ?? [];
    }, `code-orbit:quiz:${id}`)).toEqual([[1, 3]]);
    // The late save does not remove the new try from this device.
    await page.reload();
    await expect(page.getByRole('button', { name: 'Continue your try' })).toBeVisible();
  });

  test('closing the quiz during a try still lets the student finish, but not retry', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id, 'Closed Cal');
    await closeQuiz(id);
    await finishQuiz(page);
    await expect(saveState(page)).toHaveText(SAVED);
    await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
    await expect(page.getByText(NOT_AVAILABLE)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
    await expect(page.getByText(/^You got \d of 3 right.$/)).toBeVisible();
    expect((await readTries(id)).map((t) => t.status)).toEqual(['finished']);
  });
});

test.describe('saving the result', () => {
  test('offline the finish says Not saved with no score yet, then saves and shows the score after reconnecting', async ({ page, context }) => {
    test.setTimeout(120_000);
    const id = await seedQuiz();
    await startQuiz(page, id, 'Offline Oz');
    await page.getByRole('radio', { name: '4' }).check();
    await context.setOffline(true);
    await finishQuiz(page);
    await expect(saveState(page)).toHaveText(NOT_SAVED, { timeout: 10_000 });
    await expect(page.getByText(SCORE_PENDING)).toBeVisible();
    await expect(page.locator('.score')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Save again' }).first()).toBeVisible();
    expect((await readTries(id)).map((t) => t.status)).toEqual(['started']);
    // Coming back online sends the same finish again by itself.
    await context.setOffline(false);
    await expect(saveState(page)).toHaveText(SAVED, { timeout: 60_000 });
    await expect(page.getByText('You got 1 of 3 right.')).toBeVisible();
    const [row] = await readTries(id);
    expect(row).toMatchObject({ status: 'finished', totalScore: 1 });
  });

  test('a finished try whose save had not gone out is sent again after a reload, never continued', async ({ page }) => {
    const id = await seedQuiz({ shuffle: false });
    await startQuiz(page, id, 'Frozen Flo');
    await page.getByRole('radio', { name: '4' }).check();
    await holdFinish(page); // the finish never leaves this page, like a page closed while offline
    await finishQuiz(page);
    await expect(page.getByText(SCORE_PENDING)).toBeVisible();
    expect((await readTries(id)).map((t) => t.status)).toEqual(['started']);
    page.on('dialog', (d) => { void d.accept(); });
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
    await expect(page.getByRole('button', { name: 'Continue your try' })).toHaveCount(0);
    await expect(page.getByText('You got 1 of 3 right.')).toBeVisible();
    await expect(page.locator('[data-question] .verdict')).toHaveText(['Right', 'Not right', 'Not right']);
    await expect(saveState(page)).toHaveText(SAVED);
    const tries = await readTries(id);
    expect(tries).toHaveLength(1);
    expect(tries[0]).toMatchObject({ status: 'finished', totalScore: 1, endedBy: 'student' });
    await page.reload(); // saved: the device has forgotten it
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Start');
    await expect(page.getByRole('button', { name: 'Continue your try' })).toHaveCount(0);
  });

  test('a finished try is never continued, even when its save is refused after a reload', async ({ page }) => {
    const id = await seedQuiz({ shuffle: false });
    await startQuiz(page, id, 'Frozen Fay');
    await page.getByRole('radio', { name: '4' }).check();
    await holdFinish(page);
    await finishQuiz(page);
    const [row] = await readTries(id);
    await deleteTryAll(id, row!.id); // as a teacher's delete: the server no longer knows the try
    page.on('dialog', (d) => { void d.accept(); });
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
    await expect(saveState(page)).toHaveText(REFUSED);
    await expect(page.getByText(SCORE_MISSING)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue your try' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Start');
    await expect(page.getByRole('button', { name: 'Continue your try' })).toHaveCount(0);
  });

  test('a connection error offers Save again, which saves the same try', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id, 'Again Ava');
    await page.evaluate(() => { (window as Hooks).__codeOrbitFinishFault = 'connection'; });
    await finishQuiz(page);
    await expect(saveState(page)).toHaveText(NOT_SAVED);
    await page.evaluate(() => { delete (window as Hooks).__codeOrbitFinishFault; });
    await page.getByRole('button', { name: 'Save again' }).first().click();
    await expect(saveState(page)).toHaveText(SAVED);
    await expect(page.getByRole('button', { name: 'Save again' })).toHaveCount(0);
    const tries = await readTries(id);
    expect(tries).toHaveLength(1);
    expect(tries[0]).toMatchObject({ status: 'finished' });
  });

  test('a finish whose reply was lost is sent again with Save again, and the server gives the stored result', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id, 'Lost Reply');
    await page.getByRole('radio', { name: '4' }).check();
    // The finish reaches the server and is saved, but the reply never reaches the page.
    await page.route(FINISH, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      await route.fetch();
      await route.abort();
    });
    await finishQuiz(page);
    await expect(saveState(page)).toHaveText(NOT_SAVED);
    await expect.poll(async () => (await readTries(id)).map((t) => t.status)).toEqual(['finished']);
    await page.unroute(FINISH);
    await page.getByRole('button', { name: 'Save again' }).first().click();
    await expect(saveState(page)).toHaveText(SAVED);
    await expect(page.getByText('You got 1 of 3 right.')).toBeVisible();
    const tries = await readTries(id);
    expect(tries).toHaveLength(1);
    expect(tries[0]).toMatchObject({ status: 'finished', totalScore: 1 });
  });

  test('a quiz server error after the finish may have saved it, so it says saving could not be confirmed (Review Focus 2)', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id, 'Error Eve');
    await page.getByRole('radio', { name: '4' }).check();
    await page.route(FINISH, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      await route.fetch(); // saved on the server
      await route.fulfill({
        status: 500, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ error: { status: 'INTERNAL', message: 'Something went wrong. Try again.' } }),
      });
    });
    await finishQuiz(page);
    await expect(saveState(page)).toHaveText(UNCONFIRMED);
    await expect(page.getByRole('button', { name: 'Save again' })).toHaveCount(0);
    await expect(page.getByText(NOT_SAVED)).toHaveCount(0);
    await expect(page.getByText(REFUSED, { exact: true })).toHaveCount(0);
  });

  test('deleting the quiz during a try says Not saved, and Try the quiz again says the quiz is not available', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id, 'Gone Gus');
    await page.getByRole('radio', { name: '4' }).check();
    await deleteQuizAll(id);
    await finishQuiz(page);
    // The quiz server knows the try is gone, so nothing was saved.
    await expect(saveState(page)).toHaveText(REFUSED);
    await expect(page.getByText(SCORE_MISSING)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save again' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('This result is not saved.');
    await expect(dialog).not.toContainText('unfinished');
    await dialog.getByRole('button', { name: 'Continue without saving' }).click();
    await expect(page.getByText(NOT_AVAILABLE)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
  });

  test('a save refused for certain before it is sent says Not saved, with no Save again', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id, 'Bad Bea');
    await page.evaluate(() => { (window as Hooks).__codeOrbitFinishFault = 'invalid'; });
    await finishQuiz(page);
    await expect(saveState(page)).toHaveText(REFUSED);
    await expect(page.getByRole('button', { name: 'Save again' })).toHaveCount(0);
    expect((await readTries(id)).map((t) => t.status)).toEqual(['started']);
  });

  test('the finished page warns before leaving while saving and after saving', async ({ page }) => {
    const id = await seedQuiz();
    await startQuiz(page, id, 'Warn Wyn');
    await holdFinish(page);
    await finishQuiz(page);
    await expect(saveState(page)).toHaveText(SAVING);
    const dialog = page.waitForEvent('dialog');
    await page.close({ runBeforeUnload: true });
    const d = await dialog;
    expect(d.type()).toBe('beforeunload');
    await d.dismiss();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
    await releaseFinish(page);
    await expect(saveState(page)).toHaveText(SAVED);
    // Saved, but the results are lost on reload, so leaving still warns.
    const dialog2 = page.waitForEvent('dialog');
    await page.close({ runBeforeUnload: true });
    const d2 = await dialog2;
    expect(d2.type()).toBe('beforeunload');
    await d2.dismiss();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
  });
});
