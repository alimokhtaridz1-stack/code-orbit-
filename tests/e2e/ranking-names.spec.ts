// Round 3 ranking names (npm run test:e2e -- ranking-names): a 16-character nickname (the longest
// allowed) shows in full in the ranking at 360px and on desktop, with the star rule explained.
import { expect, test, type Page } from '@playwright/test';
import { finishQuizNow, seedPlayers, seedQuiz, waitForBoard } from './helpers';

const LONG = 'WWWWWWWWWWWWWWWW'; // 16 characters: the longest nickname allowed

async function startQuiz(page: Page, id: string, nickname: string) {
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await page.getByLabel('Logiscool username').fill('user.7');
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });
}

async function playAndFinish(page: Page) {
  for (let i = 0; i < 3; i++) {
    await page.getByRole('radio', { name: '4', exact: true }).check();
    if (i < 2) await page.getByRole('button', { name: 'Next' }).click();
  }
  await finishQuizNow(page);
  // Saving the finish can take a while when the test machine is busy; the ranking is the point here.
  await expect(page.getByText('You got 3 of 3 right.')).toBeVisible({ timeout: 90_000 });
}

test('a 16-character nickname shows in full in the ranking, with the star rule', async ({ page }, info) => {
  const id = await seedQuiz({ shuffle: false });
  await seedPlayers(id, [[LONG, 3], ['Nova Fox', 2]]);
  await waitForBoard(id, 2);
  await startQuiz(page, id, LONG);
  await playAndFinish(page);

  const name = page.locator('.ranking-name').filter({ hasText: LONG }).first();
  await expect(name).toBeVisible();
  await expect(name).toHaveText(LONG);
  await expect(name).toHaveAttribute('title', LONG);
  await expect(page.getByText(/70% or more earns 1 star, 90% or more earns 2 stars/)).toBeVisible();
  // The full name fits the page: its box stays inside the viewport and the page never scrolls sideways.
  const box = await name.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  await page.screenshot({ path: `agent2-shots/ranking-long-name-${info.project.name}.png`, fullPage: true });
});
