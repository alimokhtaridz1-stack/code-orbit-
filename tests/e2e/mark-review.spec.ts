// Mark for review and the finish check (npm run test:e2e -- mark-review): marks live on the device,
// survive a reload, and the Finish dialog lists unanswered and marked questions with buttons back to them.
import { expect, test, type Page } from '@playwright/test';
import { openQuestionNav, seedQuiz } from './helpers';

async function startQuiz(page: Page, id: string, nickname: string) {
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await page.getByLabel('Logiscool username').fill('user.7');
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });
}

test('a mark survives a reload, and the finish check jumps back to marked and unanswered questions', async ({ page }) => {
  const id = await seedQuiz({ shuffle: false });
  await startQuiz(page, id, 'Mark Marta');
  await page.getByRole('radio', { name: '4', exact: true }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  const mark = page.getByRole('button', { name: 'Mark for review', exact: true });
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
  await mark.click();
  await expect(page.getByRole('button', { name: 'Marked for review', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await openQuestionNav(page);
  await expect(page.getByRole('button', { name: 'Question 2, not answered, marked for review' })).toBeVisible();

  // The mark is on this device only: a reload keeps it, and nothing about it is in the saved try on the server.
  await page.reload();
  await page.getByRole('button', { name: 'Continue your try' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('button', { name: 'Marked for review', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Finish quiz shows on the last question. The finish check lists the marked question and the unanswered ones, and jumps to them.
  await expect(page.getByRole('button', { name: 'Finish quiz' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Finish quiz' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Not answered yet:');
  await expect(dialog).toContainText('Marked for review:');
  await expect(dialog.getByRole('button', { name: 'Question 3' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Go to question 2' }).last().click(); // the marked list's button
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Question 2 of 3' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Question 2 of 3' })).toBeFocused();

  // Unmarking takes it out of the check. Finish stays shown once the last question was reached.
  await page.getByRole('button', { name: 'Marked for review', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mark for review', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Finish quiz' }).click();
  await expect(dialog).toContainText('Not answered yet:');
  await expect(dialog).not.toContainText('Marked for review:');
  await dialog.getByRole('button', { name: 'Yes' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
});

test('the finish check says every question is answered when none is missing or marked', async ({ page }) => {
  const id = await seedQuiz({ shuffle: false });
  await startQuiz(page, id, 'Done Dana');
  for (let n = 0; n < 3; n++) {
    await page.getByRole('radio', { name: '4', exact: true }).check();
    if (n < 2) await page.getByRole('button', { name: 'Next' }).click();
  }
  await page.getByRole('button', { name: 'Finish quiz' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('You have answered every question.');
  await expect(dialog).toContainText('You cannot change your answers after this.');
  await dialog.getByRole('button', { name: 'No' }).click();
  await expect(dialog).toHaveCount(0);
});
