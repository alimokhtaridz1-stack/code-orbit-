// Round 3 teacher Home overview (npm run test:e2e -- teacher-overview): at-a-glance cards, nicknames
// needing help, link search and filters, the per-quiz detail view, and stars in recent activity.
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { fixedQuestion, seedFinishedTry, seedQuiz, seedTeacher, signInAs, type TestTeacher } from './helpers';

const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Teacher menu' });
const overviewStat = (page: Page, label: string) =>
  page.locator('.overview-grid div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd').first();

async function signInTeacher(page: Page, info: TestInfo): Promise<TestTeacher> {
  const p = await signInAs(page, { email: mail(info, 'overview'), name: 'Omar Overview' });
  await seedTeacher({ ...p, name: 'Omar Overview' });
  await page.reload();
  await expect(menu(page).getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('aria-current', 'page');
  return p;
}

test('overview cards, needing help, search, filters and quiz details', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const questions = [fixedQuestion('o1'), fixedQuestion('o2'), fixedQuestion('o3', 's2'), fixedQuestion('o4', 's2')];
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Loops practice', questions, timeLimitMinutes: 15 });
  await seedQuiz({ teacherId: t.uid, name: 'Lists practice' });
  await seedQuiz({ teacherId: t.uid, name: 'Old loops', status: 'closed' });
  // Sam needs help (best 1 of 4 = 25%); Kim is fine (4 of 4). Both tries started today.
  await seedFinishedTry(quiz, { nickname: 'Sam', total: 1, questionResults: [1, 0, 0, 0], stars: 0 });
  await seedFinishedTry(quiz, { nickname: 'Kim', total: 4, questionResults: [1, 1, 1, 1], stars: 3 });
  await page.reload();

  const overview = page.getByRole('region', { name: 'At a glance' });
  await expect(overviewStat(page, 'Active links')).toHaveText('2');
  await expect(overviewStat(page, 'Tries today')).toHaveText('2');
  await expect(overviewStat(page, 'Average best score')).toHaveText('63%'); // (25 + 100) / 2 = 62.5 -> 63
  await expect(overviewStat(page, 'Nicknames needing help')).toHaveText('1');
  await expect(overview.getByRole('heading', { name: 'Nicknames needing help' })).toBeVisible();
  // The rule sits behind a small help control, not as always-visible text.
  await expect(overview.getByText(/Only finished tries count\./)).toBeHidden();
  await overview.getByText('Who needs help?').click();
  await expect(overview.getByText(/Best score under 50%, or a concept under 50% over 3 or more questions\./)).toBeVisible();
  await expect(overview.getByText(/Started today on open links \(your local time\)/)).toBeVisible();
  const help = overview.locator('.help-list');
  await expect(help.getByText('Sam')).toBeVisible();
  await expect(help.getByText(/Best score 25%/)).toBeVisible();
  await expect(help.getByText('Kim')).toHaveCount(0);

  // Recent activity shows stars and the star rule.
  const recent = page.getByRole('region', { name: 'Recent tries' });
  await expect(recent.getByText(/70% or more earns 1 star/)).toBeVisible();
  await expect(recent.getByRole('row').filter({ hasText: 'Kim' })).toContainText('3');

  // Search narrows the link list; a search with no match offers Clear search.
  const links = page.getByRole('region', { name: 'Your open quiz links' });
  await links.getByLabel('Search links').fill('loops');
  await expect(links.getByText('Showing 1 of 3 links.')).toBeVisible();
  await expect(links.locator('.quiz-card')).toHaveCount(1);
  await links.getByLabel('Search links').fill('zzz');
  await expect(links.getByText(/No link matches/)).toBeVisible();
  await links.getByRole('button', { name: 'Clear search' }).click();
  await expect(links.locator('.quiz-card')).toHaveCount(2);

  // The status filter shows closed links as cards.
  await links.getByLabel('Show', { exact: true }).selectOption('closed');
  await expect(links.locator('.quiz-card')).toHaveCount(1);
  await expect(links.getByText('Old loops')).toBeVisible();
  await expect(links.getByText('Closed', { exact: true })).toBeVisible();
  await links.getByLabel('Show', { exact: true }).selectOption('open');

  // Quiz details: settings, class numbers and Teach next, then back with focus restored.
  const card = links.locator('.quiz-card').filter({ hasText: 'Loops practice' });
  await card.getByRole('button', { name: 'Quiz details: Loops practice' }).click();
  const detail = page.getByRole('region', { name: 'Loops practice' });
  await expect(detail.getByText('Link settings')).toBeVisible();
  await expect(detail.getByText('15 minutes')).toBeVisible();
  await expect(detail.getByText('4 per try, 4 in the link')).toBeVisible();
  await expect(detail.getByText('Class so far')).toBeVisible();
  await expect(detail.getByText('Teach next')).toBeVisible();
  await expect(detail.getByText(/Other questions — 63%/)).toBeVisible();
  await expect(detail.getByText('Latest finished tries')).toBeVisible();
  await page.screenshot({ path: 'agent2-shots/home-overview.png', fullPage: true });
  await detail.getByRole('button', { name: 'Back to links' }).click();
  await expect(card.getByRole('button', { name: 'Quiz details: Loops practice' })).toBeFocused();

  // From needing help, See results opens Results with that quiz chosen.
  await help.getByRole('link', { name: 'See results: Loops practice' }).click();
  await expect(page.getByLabel('Quiz', { exact: true })).toHaveValue(quiz);
});

test('phone: overview and link cards fit 360px without sideways scrolling', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone layout check');
  const t = await signInTeacher(page, info);
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Phone loops practice with a long name' });
  await seedFinishedTry(quiz, { nickname: 'SixteenCharsNick', total: 1, questionResults: [1, 0, 0], stars: 0 });
  await page.reload();
  await expect(overviewStat(page, 'Nicknames needing help')).toHaveText('1');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'agent2-shots/home-overview-phone.png', fullPage: true });
});
