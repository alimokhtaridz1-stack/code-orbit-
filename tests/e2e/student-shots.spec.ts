// Screenshots for the round 3 report (Agent 4): the loading skeleton, a quiz question, and the results
// page with progress on this device. Made only when SHOTS=1, like screenshots.spec.ts
// (`SHOTS=1 npm run test:e2e -- student-shots --trace off`). The PNGs go to shots/ (not saved in
// git), or to SHOTS_DIR when that is set.
import { mkdirSync } from 'node:fs';
import { expect, test, type Page, type Route } from '@playwright/test';
import { builtIn, finishQuizNow, seedQuiz } from './helpers';

const DIR = process.env.SHOTS_DIR ?? 'shots';

test.skip(process.env.SHOTS !== '1', 'Screenshots are made only with SHOTS=1.');

async function startQuiz(page: Page, id: string, nickname: string) {
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await page.getByLabel('Logiscool username').fill('user.7');
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: /Question 1 of/ })).toBeVisible();
}

test('report screenshots: skeleton, question, results with progress', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  mkdirSync(DIR, { recursive: true });
  const id = await seedQuiz({ label: 'shots-quiz', questions: builtIn('1A', '4A', '3A'), shuffle: false });

  // Hold the quiz load so the skeleton can be photographed.
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  await page.route('**/google.firestore.v1.Firestore/**', async (route: Route) => {
    await gate;
    await route.continue().catch(() => undefined);
  });
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await expect(page.getByText('Loading the quiz…')).toBeVisible();
  await page.screenshot({ path: `${DIR}/loading-skeleton-${testInfo.project.name}.png` });
  release();
  await page.unroute('**/google.firestore.v1.Firestore/**');

  await page.getByLabel('Logiscool username').fill('user.7');
  await page.getByLabel('Nickname').fill('Shot Sue');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
  await page.screenshot({ path: `${DIR}/quiz-question-${testInfo.project.name}.png` });

  // Two tries, so the progress view has a trend to show.
  for (let t = 0; t < 2; t++) {
    await finishQuizNow(page);
    await expect(page.locator('.save-state')).toHaveText('Saved', { timeout: 30_000 });
    if (t === 0) {
      await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
      await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
    }
  }
  await expect(page.getByRole('heading', { name: 'Your progress on this device' })).toBeVisible();
  await page.locator('.results-progress').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${DIR}/results-progress-${testInfo.project.name}.png` });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${DIR}/results-top-${testInfo.project.name}.png` });
});
