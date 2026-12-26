// Practice mode (npm run test:e2e -- student-practice): Check marks one question on the quiz server, locks it and
// shows right or wrong with the correct answer; streak celebrations; the best streak on every results page.
import { expect, test, type Page } from '@playwright/test';
import { finishQuizNow, goToLastQuestion, fixedQuestion, openQuestionNav, seedQuiz } from './helpers';

const five = () => ['f1', 'f2', 'f3', 'f4', 'f5'].map((id) => fixedQuestion(id));
const badge = (page: Page) => page.locator('.streak-badge');
const particles = (page: Page) => page.locator('.celebration .spark');

async function startQuiz(page: Page, id: string, nickname: string, total = 5) {
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: `Question 1 of ${total}` })).toBeVisible({ timeout: 30_000 });
}

/** Answers the shown question with this choice text and checks it, then waits for the verdict. */
async function answerAndCheck(page: Page, choice: '4' | '5') {
  await page.getByRole('radio', { name: choice, exact: true }).check();
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(page.locator('.quiz-panel .verdict')).toHaveText(choice === '4' ? 'Right! Nice work.' : 'Not right — see why below.', { timeout: 30_000 });
}

async function next(page: Page) {
  await page.getByRole('button', { name: 'Next' }).click();
}

async function finishQuiz(page: Page) {
  await finishQuizNow(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
}

test.describe('practice mode', () => {
  test('Check locks the question and shows Right or Not right, the correct answer and the explanation', async ({ page }) => {
    // Answers are turned off for the results, but practice always shows them after Check.
    const id = await seedQuiz({ questions: five(), practiceMode: true, shuffle: false, showAnswers: false });
    await startQuiz(page, id, 'Pia Practice');
    const check = page.getByRole('button', { name: 'Check', exact: true });
    await expect(check).toBeDisabled(); // nothing chosen yet
    await answerAndCheck(page, '5');
    await expect(check).toHaveCount(0);
    await expect(page.getByRole('radio', { name: '4 Correct answer', exact: true })).toBeDisabled();
    await expect(page.locator('.quiz-panel .verdict .icon')).toHaveCount(1);
    await expect(page.locator('.quiz-panel .your-answer')).toContainText('5');
    await expect(page.locator('.quiz-panel .correct-answer')).toContainText('4');
    await expect(page.locator('.quiz-panel .explanation')).toContainText('Add them.');
    await openQuestionNav(page);
    await expect(page.getByRole('button', { name: 'Question 1, checked, not right' })).toBeVisible();
    // No celebration for a wrong answer.
    await expect(badge(page)).toHaveCount(0);

    await next(page);
    await answerAndCheck(page, '4');
    await expect(page.locator('.quiz-panel .correct-answer')).toContainText('4');
    await expect(page.getByRole('button', { name: 'Question 2, checked, right' })).toBeVisible();
    // Going back shows the locked question as it was checked.
    await page.getByRole('button', { name: 'Previous' }).click();
    await expect(page.locator('.quiz-panel .verdict')).toHaveText('Not right — see why below.');
    await expect(page.getByRole('button', { name: 'Check', exact: true })).toHaveCount(0);
  });

  test('3 in a row plays a celebration that never moves focus or blocks clicks', async ({ page }) => {
    const id = await seedQuiz({ questions: five(), practiceMode: true, shuffle: false });
    await startQuiz(page, id, 'Sam Streak');
    // A practice link explains the practice star rule beside the questions.
    const rule = page.getByRole('complementary', { name: 'Ranking' }).locator('.ranking-stars-rule');
    if (await rule.count()) await expect(rule).toHaveAccessibleName('50% earns 1 star, 75% earns 2, and 100% earns 3.');
    const live = page.locator('.celebration');
    await expect(live).toHaveAttribute('aria-live', 'polite');
    await answerAndCheck(page, '4');
    await next(page);
    await answerAndCheck(page, '4');
    await expect(badge(page)).toHaveCount(0);
    await next(page);
    await answerAndCheck(page, '4');
    await expect(badge(page)).toHaveText('3 in a row!');
    expect(await particles(page).count()).toBeGreaterThan(0);
    await expect(page.locator('.quiz-panel .question-result')).toBeFocused();
    expect(await live.evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
    // Clicks go through while it plays.
    await next(page);
    await expect(page.getByRole('heading', { name: 'Question 4 of 5' })).toBeVisible();
    // It ends by itself.
    await expect(badge(page)).toHaveCount(0, { timeout: 5_000 });
    await expect(particles(page)).toHaveCount(0);
    // A wrong answer resets the streak, with no animation.
    await answerAndCheck(page, '5');
    await expect(page.getByText('In a row: 0')).toBeVisible();
    await expect(badge(page)).toHaveCount(0);
  });

  test('with reduced motion only the badge shows, without particles', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const id = await seedQuiz({ questions: five(), practiceMode: true, shuffle: false });
    await startQuiz(page, id, 'Calm Cleo');
    for (let i = 0; i < 3; i++) {
      if (i > 0) await next(page);
      await answerAndCheck(page, '4');
    }
    await expect(badge(page)).toHaveText('3 in a row!');
    await expect(page.locator('.celebration .spark, .celebration .star')).toHaveCount(0);
  });

  test('a resumed try keeps its checks, their correct answers and the streak', async ({ page }) => {
    const id = await seedQuiz({ questions: five(), practiceMode: true, shuffle: false });
    await startQuiz(page, id, 'Rae Resume');
    await answerAndCheck(page, '5');
    await next(page);
    await answerAndCheck(page, '4');
    await page.reload();
    await page.getByRole('button', { name: 'Continue your try' }).click();
    await expect(page.getByRole('heading', { name: 'Question 2 of 5' })).toBeVisible();
    await page.getByRole('button', { name: 'Previous' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 5' })).toBeVisible();
    await expect(page.locator('.quiz-panel .verdict')).toHaveText('Not right — see why below.');
    // The device keeps right or wrong only; the correct answer and explanation come back from the quiz server.
    await expect(page.locator('.quiz-panel .correct-answer')).toContainText('4', { timeout: 30_000 });
    await expect(page.locator('.quiz-panel .explanation')).toContainText('Add them.');
    await expect(page.getByRole('radio', { name: '4 Correct answer', exact: true })).toBeDisabled();
    const stored = await page.evaluate(() => Object.entries(localStorage).find(([k]) => k.startsWith('code-orbit:quiz:'))?.[1] ?? '');
    expect(stored).not.toMatch(/"(correct|explanation|key)"/);
    await next(page);
    await expect(page.locator('.quiz-panel .verdict')).toHaveText('Right! Nice work.');
    await expect(page.getByText('In a row: 1')).toBeVisible();
    // The streak goes on from the check before the reload: 2, 3, 4.
    await next(page);
    await answerAndCheck(page, '4');
    await expect(badge(page)).toHaveCount(0);
    await next(page);
    await answerAndCheck(page, '4');
    await expect(badge(page)).toHaveText('3 in a row!');
  });

  test('the results show the best streak in the order of checking, with a celebration', async ({ page }) => {
    const id = await seedQuiz({ questions: five(), practiceMode: true, shuffle: false });
    await startQuiz(page, id, 'Best Bo');
    // Checked in the order 5, 4, 3: three right in a row, though questions 1 and 2 are not checked.
    await openQuestionNav(page);
    for (const n of [5, 4, 3]) {
      await page.getByRole('button', { name: new RegExp(`^Question ${n},`) }).click();
      await answerAndCheck(page, '4');
    }
    await finishQuiz(page);
    await expect(page.getByText('You scored 3 of 5.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/0 wrong .* 2 unanswered/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Wrong or unanswered (2)' })).toBeVisible();
    await expect(page.getByText('Best streak: 3 in a row')).toBeVisible();
    await expect(badge(page)).toHaveText('3 in a row!');
    await expect(page.getByRole('heading', { name: 'Practice quiz', level: 2 })).toBeFocused();
  });

  test('works at 360 px wide', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const id = await seedQuiz({ questions: five(), practiceMode: true, shuffle: false });
    await startQuiz(page, id, 'Tiny Tam');
    for (let i = 0; i < 3; i++) {
      if (i > 0) await next(page);
      await answerAndCheck(page, '4');
    }
    await expect(badge(page)).toHaveText('3 in a row!');
    await goToLastQuestion(page);
    await expect(page.getByRole('button', { name: 'Finish quiz' })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});

test.describe('exam-style quizzes', () => {
  test('have no Check button, and the results show the best streak in question order', async ({ page }) => {
    const id = await seedQuiz({ questions: five(), shuffle: false });
    await startQuiz(page, id, 'Exam Eve');
    await expect(page.getByRole('button', { name: 'Check', exact: true })).toHaveCount(0);
    await expect(page.getByText(/In a row/)).toHaveCount(0);
    for (const choice of ['4', '5', '4', '4', '4'] as const) {
      await page.getByRole('radio', { name: choice, exact: true }).check();
      if (!(await page.getByRole('button', { name: 'Next' }).isDisabled())) await next(page);
    }
    await finishQuiz(page);
    await expect(page.getByText('You scored 4 of 5.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Best streak: 3 in a row')).toBeVisible();
    await expect(badge(page)).toHaveText('3 in a row!');
  });

  test('a best streak under 3 shows without a celebration', async ({ page }) => {
    const id = await seedQuiz({ shuffle: false });
    await startQuiz(page, id, 'Low Lu', 3);
    await page.getByRole('radio', { name: '4', exact: true }).check();
    await finishQuiz(page);
    await expect(page.getByText(/Best streak:/)).toHaveCount(0);
    await expect(page.locator('.celebration')).toBeAttached();
    await expect(badge(page)).toHaveCount(0);
  });
});
