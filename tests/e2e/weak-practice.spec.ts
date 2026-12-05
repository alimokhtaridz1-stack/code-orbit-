// Practise my weak concepts (npm run test:e2e -- weak-practice): the button starts a new try with the
// weak-concept questions first, and says so plainly. The try itself is a normal try from the quiz server.
import { expect, test, type Page } from '@playwright/test';
import { seeded } from '../../src/quiz/random';
import { getTemplate } from '../../src/quiz/templates/registry';
import { builtIn, builtQuestions, finishQuizNow, readTries, seedQuiz } from './helpers';

/** The correct choice texts of the generated questions in a started try, rebuilt from their stored values. */
async function correctTexts(quizId: string, templateIds: string[]): Promise<Record<string, string>> {
  const [row] = await readTries(quizId);
  const built = await builtQuestions(quizId, row!.id);
  const out: Record<string, string> = {};
  for (const templateId of templateIds) {
    const q = built.find((x) => x.questionId === `builtin-${templateId}-v1`)!;
    const values = Object.fromEntries(JSON.parse(q.valueKey!) as [string, string | number][]);
    const body = getTemplate(templateId, 1)!.build(values, seeded(7));
    if (body.key.type !== 'single') throw new Error(`${templateId} is not single-choice`);
    out[templateId] = body.choices.find((c) => c.id === (body.key as { choiceId: string }).choiceId)!.text!;
  }
  return out;
}

/** Answers the shown single-choice question by its keyboard number, so sticky phone bars cannot block the click. */
async function answerByKey(page: Page, text: string) {
  const names = await page.getByRole('radio').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.closest('label')?.textContent?.trim() ?? ''));
  const labels = await page.locator('.choice-label').allTextContents();
  const i = labels.findIndex((t) => t.trim() === text);
  if (i < 0 || i > 3) throw new Error(`Choice "${text}" not among ${JSON.stringify(labels)} (radios: ${JSON.stringify(names)})`);
  await page.keyboard.press(String(i + 1));
  await expect(page.getByRole('radio').nth(i)).toBeChecked();
}

async function startQuiz(page: Page, id: string, nickname: string) {
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await page.getByLabel('Logiscool username').fill('user.7');
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });
}

test('Practise my weak concepts starts a new try with the weak questions first', async ({ page }) => {
  test.setTimeout(180_000); // two full tries; the small test machine needs the room
  // Draw order (shuffle off): Coordinates (4A), Loops (1A, an order question), Lists (6A).
  const id = await seedQuiz({ questions: builtIn('4A', '1A', '6A'), shuffle: false, ranking: false });
  await startQuiz(page, id, 'Wes Weak');
  const correct = await correctTexts(id, ['4A', '6A']);
  // Coordinates right, Lists right, Loops left unanswered: only Loops is weak.
  await answerByKey(page, correct['4A']!);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Question 2 of 3' })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await answerByKey(page, correct['6A']!);
  await finishQuizNow(page);

  await expect(page.getByText('You scored 2 of 3.')).toBeVisible();
  await expect(page.getByText('Practise: Loops.')).toBeVisible();
  const practise = page.getByRole('button', { name: 'Practise my weak concepts' }).first();
  await expect(practise).toBeVisible();
  await expect(page.getByText('Starts a new try with questions from your weak concepts first.')).toBeVisible();
  await practise.click();

  // The new try opens on the Loops order question, not on Coordinates.
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Use this order' })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('radio').first()).toBeVisible(); // Coordinates is second now
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('radio').first()).toBeVisible(); // then Lists
});

test('no weak concepts, no Practise button', async ({ page }) => {
  const id = await seedQuiz({ questions: builtIn('4A'), shuffle: false, ranking: false });
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await page.getByLabel('Logiscool username').fill('user.7');
  await page.getByLabel('Nickname').fill('Strong Sue');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 1' })).toBeVisible({ timeout: 30_000 });
  await answerByKey(page, (await correctTexts(id, ['4A']))['4A']!);
  await finishQuizNow(page);
  await expect(page.getByText('You scored 1 of 1.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Practise my weak concepts' })).toHaveCount(0);
});
