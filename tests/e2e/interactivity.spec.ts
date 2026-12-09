// Interactivity (npm run test:e2e -- interactivity): keyboard answering (1-4 and arrows), the timer
// warnings at 2 and 1 minutes, the filling score meter, and the Wrong only filter on the results.
import { expect, test, type Page } from '@playwright/test';
import { builtIn, finishQuizNow, fixedQuestion, seedQuiz } from './helpers';

async function startQuiz(page: Page, id: string, nickname: string, total = 3) {
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: `Question 1 of ${total}` })).toBeVisible({ timeout: 30_000 });
}

test.describe('keyboard answering', () => {
  test('keys 1 to 4 choose, and the arrows move between questions', async ({ page }) => {
    const id = await seedQuiz({ shuffle: false });
    await startQuiz(page, id, 'Kea Keys');
    await page.keyboard.press('2');
    await expect(page.getByRole('radio', { name: '5', exact: true })).toBeChecked();
    await expect(page.getByText('Answer saved')).toBeVisible();
    await page.keyboard.press('1');
    await expect(page.getByRole('radio', { name: '4', exact: true })).toBeChecked();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('heading', { name: 'Question 2 of 3' })).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('heading', { name: 'Question 3 of 3' })).toBeVisible();
    await page.keyboard.press('ArrowRight'); // already on the last question: nowhere to go
    await expect(page.getByRole('heading', { name: 'Question 3 of 3' })).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('heading', { name: 'Question 2 of 3' })).toBeVisible();
    // The hint is shown where there is a keyboard, and hidden on touch screens (no hover), by design.
    const hint = page.getByText('Keyboard: press 1–4 to choose an answer. Use the arrow keys to move between questions.');
    const touch = await page.evaluate(() => matchMedia('(hover: none)').matches);
    if (touch) await expect(hint).toBeHidden();
    else await expect(hint).toBeVisible();
  });

  test('after "Use this order" the arrow keys still move between questions', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const id = await seedQuiz({ questions: [...builtIn('1D'), fixedQuestion('f2', 's9')], shuffle: false });
    await startQuiz(page, id, 'Ola Order', 2);
    await page.getByRole('button', { name: 'Use this order' }).click();
    await expect(page.getByText('This order is your answer.').first()).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('heading', { name: 'Question 2 of 2' })).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('heading', { name: 'Question 1 of 2' })).toBeVisible();
  });

  test('keys type in a text answer instead of answering or moving', async ({ page }) => {
    const id = await seedQuiz({ questions: [fixedQuestion('f1'), ...builtIn('7B')], shuffle: false });
    await startQuiz(page, id, 'Tex Typing', 2);
    await page.getByRole('button', { name: 'Next' }).click();
    const box = page.getByRole('textbox', { name: 'Your answer' });
    await box.click();
    await page.keyboard.type('12');
    await expect(box).toHaveValue('12');
    await page.keyboard.press('ArrowLeft'); // moves the caret, not the question
    await expect(page.getByRole('heading', { name: 'Question 2 of 2' })).toBeVisible();
  });
});

test.describe('timer warnings', () => {
  test('the timer chip warns below 2 minutes and below 1 minute left', async ({ page }) => {
    const id = await seedQuiz({ timeLimitMinutes: 5 });
    await page.clock.install();
    await startQuiz(page, id, 'Wren Warning');
    const chip = page.locator('.chip.timer');
    await expect(chip).not.toHaveClass(/warn|low/);
    await page.clock.fastForward('03:30'); // about 90 seconds left
    await expect(page.locator('.timer-left-label')).toHaveText('Less than 2 minutes left');
    await expect(chip).toHaveClass(/warn/);
    await expect(page.locator('p.visually-hidden[aria-live="polite"]').first()).toHaveText('Less than 2 minutes left.');
    await page.clock.fastForward('00:45'); // about 45 seconds left
    await expect(page.locator('.timer-left-label')).toHaveText('Less than 1 minute left');
    await expect(chip).toHaveClass(/low/);
    await expect(page.locator('p.visually-hidden[aria-live="polite"]').first()).toHaveText('Less than 1 minute left.');
  });
});

test.describe('results: filling score and Wrong only', () => {
  test('the score meter fills to the percent, and Wrong only hides the right answers', async ({ page }) => {
    const id = await seedQuiz({ shuffle: false });
    await startQuiz(page, id, 'Wyn Wrongonly');
    await page.getByRole('radio', { name: '4', exact: true }).check();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('radio', { name: '5', exact: true }).check();
    await finishQuizNow(page);
    await expect(page.getByText('You scored 1 of 3.')).toBeVisible();
    const meter = page.getByRole('progressbar', { name: 'Score' });
    await expect(meter).toHaveAttribute('aria-valuenow', '33');
    await expect(page.locator('.score-percent')).toHaveText('33%');
    await expect(page.locator('[data-question]')).toHaveCount(3);
    const toggle = page.getByRole('button', { name: 'Wrong only (2)' });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-question]')).toHaveCount(2);
    await expect(page.locator('[data-question] .verdict')).toHaveText(['Not right', 'Not right']);
    await toggle.click();
    await expect(page.locator('[data-question]')).toHaveCount(3);
  });

  test('Wrong only with nothing wrong says every question was right', async ({ page }) => {
    const id = await seedQuiz({ questions: [fixedQuestion('f1')], shuffle: false });
    await startQuiz(page, id, 'All Right', 1);
    await page.getByRole('radio', { name: '4', exact: true }).check();
    await finishQuizNow(page);
    await expect(page.getByText('You scored 1 of 1.')).toBeVisible();
    await page.getByRole('button', { name: 'Wrong only (0)' }).click();
    await expect(page.getByText('No wrong answers. Every question was right.')).toBeVisible();
    await expect(page.locator('[data-question]')).toHaveCount(0);
  });
});
