// The teacher's Home page (dashboard) against the emulator build (npm run test:e2e -- home).
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { fixedQuestion, seedFinishedTry, seedQuiz, seedTeacher, signInAs, type TestTeacher } from './helpers';

const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Teacher menu' });
const stat = (page: Page, label: string) => page.locator('.stats div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd').first();

async function signInTeacher(page: Page, info: TestInfo): Promise<TestTeacher> {
  const p = await signInAs(page, { email: mail(info, 'home'), name: 'Hana Home' });
  await seedTeacher({ ...p, name: 'Hana Home' });
  await page.reload();
  await expect(menu(page).getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('aria-current', 'page');
  return p;
}

test('a new teacher sees the menu, the empty message and the quick actions', async ({ page }, info) => {
  await signInTeacher(page, info);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Home');
  await expect(menu(page).getByRole('link')).toHaveText(['Home', 'Quiz links', 'Questions', 'My classes', 'Homework']);
  await expect(page.getByText('You have no quiz links yet.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create link' }).first()).toHaveAttribute('href', '#create');
  await expect(page.getByRole('link', { name: 'Add question' })).toHaveAttribute('href', '#add');
  await page.getByRole('link', { name: 'Create link' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz links');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz links');
});

test('shows counts, recent tries and hardest questions with a preview; Refresh loads new tries', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const questions = [fixedQuestion('h1'), fixedQuestion('h2', 's1', { prompt: 'Hardest prompt here' }), fixedQuestion('h3', 's2'), fixedQuestion('h4', 's2')];
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Week 3 quiz', questions });
  await seedQuiz({ teacherId: t.uid, name: 'Other open quiz' });
  await seedQuiz({ teacherId: t.uid, name: 'Old quiz', status: 'closed' });
  for (let i = 0; i < 5; i++) {
    await seedFinishedTry(quiz, { nickname: `Kid${i}`, total: 3, questionResults: [1, 0, i < 2 ? 0 : 1, 1], finishedAt: new Date(Date.now() - (5 - i) * 60_000) });
  }
  await page.reload();
  const overviewStat = (label: string) => page.locator('.overview-grid div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd').first();
  await expect(overviewStat('Active links')).toHaveText('2');
  await expect(stat(page, 'Closed links')).toHaveText('1');
  await expect(stat(page, 'Finished tries')).toHaveText('5');
  await expect(stat(page, 'Tries (last 7 days)')).toHaveText('5');
  await expect(overviewStat('Average best score')).toHaveText('75%'); // 3 of 4 for every nickname
  await expect(page.getByText('Some results could not be loaded.', { exact: false })).toHaveCount(0);

  const recent = page.getByRole('region', { name: 'Recent tries' });
  await expect(recent.getByRole('row').nth(1)).toContainText('Kid4');
  await expect(recent.getByRole('row').nth(1)).toContainText('Week 3 quiz');
  await expect(recent.getByRole('row').nth(1)).toContainText('3 / 4');

  const hardest = page.getByRole('region', { name: 'Hardest questions' });
  await expect(hardest.getByRole('listitem')).toHaveCount(3);
  await expect(hardest.getByRole('listitem').first()).toContainText('Fixed h2');
  await expect(hardest.getByRole('listitem').first()).toContainText('0% correct');
  await expect(hardest.getByRole('listitem').first()).toContainText('0/5 correct');
  await expect(hardest.getByRole('listitem').nth(1)).toContainText('60% correct');
  await hardest.getByRole('button', { name: 'Preview question 2: Fixed h2' }).click();
  await expect(hardest.getByText('Hardest prompt here')).toBeVisible();
  await expect(hardest.getByText('Correct answer', { exact: true })).toBeVisible();
  // A fixed question's values do not change, so the changing-values note stays away.
  await expect(hardest.getByText('Values change for each student.')).toHaveCount(0);

  // The link cards show per-link numbers; See results and a recent try both open Results with this quiz chosen.
  const cards = page.getByRole('region', { name: 'Your open quiz links' });
  const week3 = cards.locator('.quiz-card').filter({ hasText: 'Week 3 quiz' });
  await expect(week3).toContainText('5 students · 5 finished tries');
  await expect(week3).toContainText('Average best score 75%');
  await expect(week3).toContainText('Weakest concept: Other questions (65%)');
  await expect(week3).toContainText('Last try finished');
  await expect(week3.getByRole('button', { name: 'Copy link: Week 3 quiz' })).toBeVisible();
  const other = cards.locator('.quiz-card').filter({ hasText: 'Other open quiz' });
  await expect(other).toContainText('No tries yet.');
  await expect(cards.getByText('1 closed link. See it on the Create link page.')).toBeVisible();
  await week3.getByRole('button', { name: 'Show link: Week 3 quiz' }).click();
  await expect(week3.getByText('Open — students can start this quiz.')).toBeVisible();
  await week3.getByRole('button', { name: 'Hide' }).click();
  await recent.getByRole('link', { name: 'Results: Week 3 quiz' }).first().click();
  await expect(page.getByRole('link', { name: 'Student results' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByLabel('Quiz', { exact: true })).toHaveValue(quiz);
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(stat(page, 'Finished tries')).toHaveText('5');

  await seedFinishedTry(quiz, { nickname: 'Late1', total: 4, questionResults: [1, 1, 1, 1] });
  await expect(stat(page, 'Finished tries')).toHaveText('5');
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(stat(page, 'Finished tries')).toHaveText('6');
  await expect(recent.getByRole('row').nth(1)).toContainText('Late1');
});

test('a failed first load offers Try again, which recovers', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  await seedQuiz({ teacherId: t.uid, name: 'Retry quiz' });
  await page.route('**/google.firestore.v1.Firestore/**', (route) => route.abort());
  await page.reload();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 30_000 });
  await page.unroute('**/google.firestore.v1.Firestore/**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('region', { name: 'Your open quiz links' }).getByText('Retry quiz')).toBeVisible({ timeout: 30_000 });
});

test('says the numbers are incomplete when a quiz cannot be read', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  await seedQuiz({ teacherId: t.uid, name: 'Damaged quiz', contentJson: () => '{"version":1' });
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText('Some results could not be loaded. Press Refresh to load them again.')).toBeVisible();
  await expect(page.locator('.stats dd').first()).toContainText('Not final');
});

test('an open link closing within a week is marked Closes soon', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  await seedQuiz({ teacherId: t.uid, name: 'Closing this week', closesAt: new Date(Date.now() + 3 * 24 * 3_600_000) });
  await seedQuiz({ teacherId: t.uid, name: 'Open all term', closesAt: new Date(Date.now() + 30 * 24 * 3_600_000) });
  await page.reload();
  const links = page.getByRole('region', { name: 'Your open quiz links' });
  await expect(links.getByRole('listitem').filter({ hasText: 'Closing this week' })).toContainText('Closes soon');
  await expect(links.getByRole('listitem').filter({ hasText: 'Open all term' })).not.toContainText('Closes soon');
});
