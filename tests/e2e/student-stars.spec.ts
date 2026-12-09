// Blue stars and the link's ranking (npm run test:e2e -- student-stars): the quiz server awards stars at the finish,
// the results show them, and the ranking sits on the left on wide screens and folds below the score on narrow
// ones. Also the Task F follow-ups: Finish waits for a Check, Continue always restores checks, the badge placement.
import { expect, test, type Page } from '@playwright/test';
import { finishQuizNow, goToLastQuestion, fixedQuestion, readTries, seedPlayers, seedQuiz, waitForBoard } from './helpers';

const RANKING_HINT = 'Your nickname may appear in the ranking.'; // removed from Start: no who-sees-what lines
const NO_STAR = "No star this time, and that's OK. Practise the concepts above and try again!";
const FIRST_STAR = 'Earn your first star to join the ranking.';
const STAR_LIMIT = "You reached today's star limit. Come back tomorrow for more stars!";

async function startQuiz(page: Page, id: string, nickname: string, total = 3) {
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: `Question 1 of ${total}` })).toBeVisible({ timeout: 30_000 });
}

/** Answers every question: `right` of them with 4, the rest with 5, then finishes. */
async function playAndFinish(page: Page, right: number, total = 3) {
  for (let i = 0; i < total; i++) {
    await page.getByRole('radio', { name: i < right ? '4' : '5', exact: true }).check();
    if (i < total - 1) await page.getByRole('button', { name: 'Next' }).click();
  }
  await finishQuizNow(page);
  await expect(page.getByText(`You scored ${right} of ${total}.`)).toBeVisible({ timeout: 30_000 });
}

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} is not shown`);
  return b;
};

test.describe('blue stars', () => {
  test('all right earns 3 stars; the ranking is on the left at 1280 px with your row and medals', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const id = await seedQuiz({ shuffle: false });
    await seedPlayers(id, [['Nova Fox', 5], ['Pixel Pip', 2]]);
    await waitForBoard(id, 2);
    await page.goto(`./?quiz=${encodeURIComponent(id)}`);
    // The Start page has no who-sees-what line about the ranking; the privacy page explains it.
    await expect(page.getByText(RANKING_HINT)).toHaveCount(0);
    await expect(page.getByText('other students using the same link can see your nickname and star count')).toHaveCount(0);
    await page.getByLabel('Nickname').fill('Comet Kid');
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });

    // The quiz page: the ranking on the left of the questions.
    const aside = page.getByRole('complementary', { name: 'Ranking' });
    await expect(aside).toBeVisible();
    await expect(aside.locator('.ranking-row')).toHaveCount(2);
    expect((await box(page, '.ranking')).x).toBeLessThan((await box(page, '.quiz-panel')).x);
    await expect(aside.getByText(FIRST_STAR)).toBeVisible();
    // An exam-style link explains only the exam stars: the practice rule is for practice links.
    await expect(aside.locator('.ranking-stars-rule')).toContainText('70% or more earns 1 star');
    await expect(aside.locator('.ranking-stars-rule')).not.toContainText('practice');

    await playAndFinish(page, 3);
    await expect(page.locator('.stars-won')).toHaveText('You earned ★★★ 3 stars!');
    await expect(page.locator('.stars-won .star-signs')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('.stars-total')).toContainText('Your stars on this link:');
    await expect(page.locator('.stars-total')).toContainText('· 2nd of 3');
    const results = page.getByRole('complementary', { name: 'Ranking' });
    await expect(results.locator('.ranking-row')).toHaveCount(3);
    const you = results.locator('.ranking-row.you');
    await expect(you).toHaveAttribute('aria-current', 'true');
    await expect(you.locator('bdi')).toHaveText('Comet Kid');
    await expect(you).toContainText('2nd');
    await expect(you.locator('.visually-hidden')).toHaveText('3 stars');
    await expect(results.locator('.ranking-row').first()).toContainText('1st');
    await expect(results.locator('.ranking-row').first().locator('.medal')).toHaveCount(1);
    expect((await box(page, '.ranking')).x).toBeLessThan((await box(page, '.ranked-main')).x);
    // The board was read when the page opened and after the finish only.
    const tries = await readTries(id);
    expect(tries.find((t) => t.nickname === 'Comet Kid')?.stars).toBe(3);
  });

  test('at 360 px the ranking folds below the score as "Ranking"; the quiz page has none', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const id = await seedQuiz({ shuffle: false });
    await seedPlayers(id, [['Luna Bot', 4]]);
    await waitForBoard(id, 1);
    await startQuiz(page, id, 'Tiny Tara');
    await expect(page.locator('.ranking, .ranking-fold')).toHaveCount(0);
    await playAndFinish(page, 3);
    const fold = page.locator('details.ranking-fold');
    await expect(fold).toBeVisible();
    await expect(fold.locator('summary')).toHaveText('Ranking');
    // The board has players, so the fold starts open: "Ranking" never reads as an empty heading.
    expect(await fold.evaluate((d) => (d as HTMLDetailsElement).open)).toBe(true);
    expect((await box(page, 'details.ranking-fold')).y).toBeGreaterThan((await box(page, '.score')).y);
    await expect(fold.locator('.ranking-row.you')).toContainText('Tiny Tara');
    await fold.locator('summary').focus();
    await page.keyboard.press('Enter');
    expect(await fold.evaluate((d) => (d as HTMLDetailsElement).open)).toBe(false);
    await page.keyboard.press('Enter');
    await expect(fold.locator('.ranking-row.you')).toContainText('Tiny Tara');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test('outside the top 10, your place shows on its own line', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const id = await seedQuiz({ shuffle: false });
    const names = ['Rocket Ray', 'Byte Bee', 'Orbit Owl', 'Zip Zebra', 'Mint Moth', 'Star Sprout', 'Echo Elk', 'Turbo Tam', 'Jolly Jet', 'Nova Fox'];
    await seedPlayers(id, [...names.map((n, i): [string, number] => [n, 13 - i]), ['Pixel Pip', 1], ['Luna Bot', 1]]);
    await waitForBoard(id, 12);
    await startQuiz(page, id, 'Comet Kid');
    await playAndFinish(page, 3);
    const aside = page.getByRole('complementary', { name: 'Ranking' });
    await expect(aside.locator('.ranking-row')).toHaveCount(10);
    await expect(aside.locator('.ranking-row.you')).toHaveCount(0);
    await expect(aside.locator('.ranking-me')).toContainText('You: 11th of 13 ·');
    await expect(aside.locator('.ranking-me .visually-hidden')).toHaveText('3 stars');
    await expect(aside.locator('.ranking-row').nth(2)).toContainText('3rd');
    await expect(aside.locator('.ranking-row').nth(3).locator('.medal')).toHaveCount(0);
  });

  test('no star gives the encouraging line; the daily limit says so kindly', async ({ page }) => {
    const id = await seedQuiz({ shuffle: false });
    await startQuiz(page, id, 'Sunny Sam');
    await playAndFinish(page, 1);
    await expect(page.locator('.stars-none')).toHaveText(NO_STAR);
    await expect(page.locator('.stars-won')).toHaveCount(0);
    await expect(page.locator('.stars-total')).toHaveText(FIRST_STAR);

    for (let n = 0; n < 2; n++) {
      await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
      await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });
      await playAndFinish(page, 3);
      await expect(page.locator('.stars-won')).toHaveText('You earned ★★★ 3 stars!');
    }
    await page.getByRole('button', { name: 'Try the quiz again' }).first().click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });
    await playAndFinish(page, 3);
    await expect(page.locator('.stars-limit')).toHaveText(STAR_LIMIT);
    await expect(page.locator('.stars-won, .stars-none')).toHaveCount(0);
  });

  test('the stars pop after the score shows; with reduced motion they are static', async ({ page }) => {
    const id = await seedQuiz({ shuffle: false });
    await startQuiz(page, id, 'Pop Pia');
    await playAndFinish(page, 3);
    const won = page.locator('.stars-won');
    expect(await won.evaluate((e) => [getComputedStyle(e).animationName, getComputedStyle(e).animationDelay])).toEqual(['stars-pop', '0.6s']);
    await expect(page.getByRole('heading', { name: 'Practice quiz', level: 2 })).toBeFocused();

    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await won.evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
    await expect(won).toBeVisible();
  });

  test('with the ranking off there is no panel, no hint, and no board', async ({ page }) => {
    const id = await seedQuiz({ shuffle: false, ranking: false });
    await page.goto(`./?quiz=${encodeURIComponent(id)}`);
    await expect(page.getByLabel('Nickname')).toBeVisible();
    await expect(page.getByText(RANKING_HINT)).toHaveCount(0);
    let boardReads = 0;
    page.on('request', (r) => { if (r.url().includes('public%2Fboard') || r.url().includes('public/board')) boardReads++; });
    await page.getByLabel('Nickname').fill('Quiet Quinn');
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.ranking, .ranking-fold')).toHaveCount(0);
    await playAndFinish(page, 3);
    await expect(page.locator('.stars-won')).toHaveText('You earned ★★★ 3 stars!');
    await expect(page.locator('.stars-total')).not.toContainText(' of ');
    await expect(page.locator('.ranking, .ranking-fold')).toHaveCount(0);
    expect(boardReads).toBe(0);
  });
});

test.describe('practice follow-ups', () => {
  const five = () => ['f1', 'f2', 'f3', 'f4', 'f5'].map((id) => fixedQuestion(id));

  test('Finish waits while a Check is with the quiz server, so the results include that check', async ({ page }) => {
    const id = await seedQuiz({ questions: five(), practiceMode: true, shuffle: false });
    await startQuiz(page, id, 'Wait Wren', 5);
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    await page.route('**/checkAnswer', async (route) => {
      await held;
      await route.continue();
    });
    await goToLastQuestion(page);
    await page.getByRole('radio', { name: '4', exact: true }).check();
    await page.getByRole('button', { name: 'Check', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Checking…' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Finish quiz' })).toBeDisabled();
    release();
    await expect(page.locator('.quiz-panel .verdict')).toHaveText('Right! Nice work.', { timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Finish quiz' })).toBeEnabled();
    await finishQuizNow(page);
    await expect(page.getByText('You scored 1 of 5.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Best streak:/)).toHaveCount(0);
  });

  test('Continue restores checks from the quiz server even when the device has none', async ({ page }) => {
    const id = await seedQuiz({ questions: five(), practiceMode: true, shuffle: false });
    await startQuiz(page, id, 'Lost Lou', 5);
    // The check reaches the server, but its reply never reaches the page.
    await page.route('**/checkAnswer', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      await route.fetch();
      return route.abort();
    });
    await page.getByRole('radio', { name: '4', exact: true }).check();
    await page.getByRole('button', { name: 'Check', exact: true }).click();
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 30_000 });
    await page.unroute('**/checkAnswer');
    const stored = await page.evaluate(() => Object.entries(localStorage).find(([k]) => k.startsWith('code-orbit:quiz:'))?.[1] ?? '');
    expect(JSON.parse(stored).current.checks).toEqual({});
    let resumes = 0;
    page.on('request', (r) => { if (r.url().endsWith('/resumeTry')) resumes++; });
    await page.reload();
    await page.getByRole('button', { name: 'Continue your try' }).click();
    await expect(page.locator('.quiz-panel .verdict')).toHaveText('Right! Nice work.', { timeout: 30_000 });
    await expect(page.locator('.quiz-panel .correct-answer')).toContainText('4');
    await expect(page.getByText('In a row: 1')).toBeVisible();
    expect(resumes).toBe(1);
  });

  test('the streak badge sits just above the "In a row" chip, and on the results just above the best streak, not over the score', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const id = await seedQuiz({ questions: five(), practiceMode: true, shuffle: false, ranking: false });
    await startQuiz(page, id, 'Badge Bo', 5);
    for (let i = 0; i < 3; i++) {
      if (i > 0) await page.getByRole('button', { name: 'Next' }).click();
      await page.getByRole('radio', { name: '4', exact: true }).check();
      await page.getByRole('button', { name: 'Check', exact: true }).click();
      await expect(page.locator('.quiz-panel .verdict')).toHaveText('Right! Nice work.', { timeout: 30_000 });
    }
    const badge = page.locator('.streak-badge');
    await expect(badge).toHaveText('3 in a row!');
    // The badge pops (scales), so its place is measured on its live region, which does not move.
    const chip = await box(page, '.streak-count');
    const b = await box(page, '.celebration');
    // Just above the chip, lined up with its end: it covers neither the chip nor the "Answered" text.
    expect(b.y + b.height).toBeLessThanOrEqual(chip.y + 1);
    expect(Math.abs((b.x + b.width) - (chip.x + chip.width))).toBeLessThan(2);
    const answered = await box(page, '.progress-caption');
    expect(b.y + b.height).toBeLessThanOrEqual(answered.y + 1);
    // Out of the page flow: the question below does not move.
    expect(await page.locator('.celebration').evaluate((e) => getComputedStyle(e).position)).toBe('absolute');

    await finishQuizNow(page);
    await expect(page.getByText('You scored 3 of 5.')).toBeVisible({ timeout: 30_000 });
    await expect(badge).toHaveText('3 in a row!');
    const score = await box(page, '.score');
    const rb = await box(page, '.rewards .celebration');
    const pill = await box(page, '.best-streak');
    // Just above the best-streak pill, never over it or the score.
    expect(rb.y + rb.height).toBeLessThanOrEqual(pill.y + 1);
    expect(Math.abs(rb.x - pill.x)).toBeLessThan(2);
    expect(rb.y).toBeGreaterThan(score.y + score.height);
    await expect(page.getByRole('heading', { name: 'Practice quiz', level: 2 })).toBeFocused();
  });
});
