// Progress on this device (Agent 4, round 3): the results page keeps a small local history for the
// nickname, shows concept trends, and can clear it. Run: npm run test:e2e -- student-progress
import { expect, test, type Page } from '@playwright/test';
import { finishQuizNow, fixedQuestion, seedQuiz } from './helpers';

const open = (page: Page, id: string) => page.goto(`./?quiz=${encodeURIComponent(id)}`);

async function startQuiz(page: Page, id: string, nickname: string) {
  await open(page, id);
  await page.getByLabel('Logiscool username').fill('user.7');
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
}

/** Answers the three fixed questions with these choice texts, then finishes. */
async function answerAndFinish(page: Page, choices: [string, string, string]) {
  for (const [i, choice] of choices.entries()) {
    await expect(page.getByRole('heading', { name: `Question ${i + 1} of 3` })).toBeVisible();
    await page.getByRole('radio', { name: choice, exact: true }).check();
    if (i < 2) await page.getByRole('button', { name: 'Next' }).click();
  }
  await finishQuizNow(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
  await expect(page.locator('.save-state')).toHaveText('Saved', { timeout: 30_000 });
}

test('the results page shows progress on this device, with trends, and can clear it', async ({ page }) => {
  test.setTimeout(120_000);
  const id = await seedQuiz({ label: 'progress-quiz', questions: [fixedQuestion('p1'), fixedQuestion('p2'), fixedQuestion('p3', 's2')] });

  // First try: one right of three.
  await startQuiz(page, id, 'Prog Pat');
  await answerAndFinish(page, ['4', '5', '5']);
  await expect(page.getByText('You scored 1 of 3.')).toBeVisible();
  const progress = page.locator('.results-progress');
  await expect(progress.getByRole('heading', { name: 'Your progress on this device' })).toBeVisible();
  await expect(progress.getByText(/saved only on this device/i)).toBeVisible();
  await expect(progress.getByText(/1 of 3 · 33%/)).toBeVisible();
  await expect(progress.getByText(/Other questions: 33% \(first time here\)/)).toBeVisible();

  // Second try: everything right. The trend compares with the first try.
  await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
  await answerAndFinish(page, ['4', '4', '4']);
  await expect(page.getByText('You scored 3 of 3.')).toBeVisible();
  await expect(progress.getByText(/3 of 3 · 100%/)).toBeVisible();
  await expect(progress.getByText(/1 of 3 · 33%/)).toBeVisible();
  await expect(progress.getByText(/Other questions: 100% \(up from 33%\)/)).toBeVisible();
  await expect(progress.getByText(/Your score went up: 33% last time, 100% now/)).toBeVisible();

  // The history is on the device only, under this quiz's record.
  const stored = await page.evaluate((key) => localStorage.getItem(key), `code-orbit:quiz:${id}`);
  expect(stored).toContain('"progress"');

  // Clearing asks first, then the list is gone and stays gone after another try. The buttons swap
  // in place, so the keyboard follows: the first confirm button takes focus, keeping the progress
  // returns focus to the Clear button, and clearing lands on the cleared note.
  await progress.getByRole('button', { name: 'Clear my progress on this device' }).click();
  await expect(progress.getByText(/Clear this progress list\?/)).toBeVisible();
  await expect(progress.getByRole('button', { name: 'Yes, clear it' })).toBeFocused();
  await progress.getByRole('button', { name: 'Keep my progress' }).click();
  await expect(progress.getByRole('button', { name: 'Clear my progress on this device' })).toBeFocused();
  await expect(progress.getByText(/3 of 3 · 100%/)).toBeVisible();
  await progress.getByRole('button', { name: 'Clear my progress on this device' }).click();
  await expect(progress.getByRole('button', { name: 'Yes, clear it' })).toBeFocused();
  await progress.getByRole('button', { name: 'Yes, clear it' }).click();
  await expect(progress.getByText('Progress cleared.')).toBeVisible();
  await expect(progress.getByText(/Progress cleared\./)).toBeFocused();
  await expect(progress.getByText(/3 of 3 · 100%/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
  await answerAndFinish(page, ['4', '5', '5']);
  await expect(progress.getByText(/1 of 3 · 33%/)).toBeVisible();
  await expect(progress.getByText(/3 of 3 · 100%/)).toHaveCount(0);
});

test('another nickname on the same device does not see the first nickname\u2019s progress', async ({ page }) => {
  test.setTimeout(120_000);
  const id = await seedQuiz({ label: 'progress-quiz-2', questions: [fixedQuestion('p1'), fixedQuestion('p2'), fixedQuestion('p3', 's2')] });

  await startQuiz(page, id, 'First Fran');
  await answerAndFinish(page, ['4', '4', '4']);
  await expect(page.locator('.results-progress').getByText(/3 of 3 · 100%/)).toBeVisible();

  // A different nickname typed on the same device gets its own list.
  await startQuiz(page, id, 'Second Sam');
  await answerAndFinish(page, ['5', '5', '5']);
  const progress = page.locator('.results-progress');
  await expect(progress.getByText(/0 of 3 · 0%/)).toBeVisible();
  await expect(progress.getByText(/3 of 3 · 100%/)).toHaveCount(0);

  // And the first nickname's list is still there when they come back.
  await startQuiz(page, id, 'First Fran');
  await answerAndFinish(page, ['4', '5', '5']);
  await expect(progress.getByText(/1 of 3 · 33%/)).toBeVisible();
  await expect(progress.getByText(/3 of 3 · 100%/)).toBeVisible();
  await expect(progress.getByText(/0 of 3 · 0%/)).toHaveCount(0);
});
