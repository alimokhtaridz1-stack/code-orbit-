// Right-to-left spot check (Agent 4, round 3): with the page direction set to RTL, the quiz and results
// stay usable — no sideways scrolling, the question heading keeps the keyboard, and finishing works.
// Runs at desktop and phone widths. Run: npm run test:e2e -- student-rtl
import { expect, test, type Page } from '@playwright/test';
import { finishQuizNow, fixedQuestion, seedQuiz } from './helpers';

const setRtl = (page: Page) => page.evaluate(() => document.documentElement.setAttribute('dir', 'rtl'));

/** True when the page itself scrolls sideways (code blocks may scroll inside their own region). */
const pageOverflows = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

/**
 * The ranking fold's chevron as the browser computed it: which physical sides carry its borders, and
 * its rotation in degrees (0-360). A down chevron is the bottom-right corner turned 45 degrees; an
 * up chevron is the same corner turned 225 degrees. In RTL a logical corner would sit bottom-left
 * instead, which is the bug this pins against.
 */
const chevron = (page: Page) =>
  page.locator('.ranking-fold summary').evaluate((el) => {
    const s = getComputedStyle(el, '::after');
    const m = /matrix\(([^)]+)\)/.exec(s.transform);
    const parts = m ? m[1]!.split(',').map(Number) : [];
    const degrees = parts.length >= 2 ? ((Math.atan2(parts[1]!, parts[0]!) * 180) / Math.PI + 360) % 360 : -1;
    return { right: s.borderRightWidth, left: s.borderLeftWidth, bottom: s.borderBottomWidth, degrees: Math.round(degrees) };
  });

test('the quiz and results work right-to-left', async ({ page }) => {
  test.setTimeout(120_000);
  const id = await seedQuiz({ label: 'rtl-quiz', questions: [fixedQuestion('r1'), fixedQuestion('r2'), fixedQuestion('r3', 's2')] });
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await setRtl(page);
  await page.getByLabel('Logiscool username').fill('user.7');
  await page.getByLabel('Nickname').fill('Rtl Rana');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible();
  expect(await pageOverflows(page)).toBe(false);

  // Keyboard flow: 1 chooses the first answer, the arrow keys move between questions, and the
  // keyboard lands on each new question heading.
  await page.keyboard.press('1');
  await expect(page.locator('.answer-saved')).toContainText('Answer saved');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Question 2 of 3' })).toBeVisible();
  await expect(page.locator('.question-heading')).toBeFocused();
  expect(await pageOverflows(page)).toBe(false);

  await page.getByRole('radio', { name: '4', exact: true }).check();
  await finishQuizNow(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
  await expect(page.getByText(/^You got \d of 3 right.$/)).toBeVisible();
  expect(await pageOverflows(page)).toBe(false);

  // The ranking fold (shown below the wide layout) keeps its chevron pointing down when closed and
  // up when open, in RTL too: the corner stays bottom-right, never mirrored to bottom-left.
  await page.setViewportSize({ width: 800, height: 900 });
  const fold = page.locator('.ranking-fold');
  await expect(fold).toBeVisible();
  if (await fold.evaluate((el) => (el as HTMLDetailsElement).open)) {
    await fold.locator('summary').click();
    await expect.poll(async () => (await chevron(page)).degrees).toBe(45);
  }
  expect(await chevron(page)).toEqual({ right: '2px', left: '0px', bottom: '2px', degrees: 45 });
  await fold.locator('summary').click();
  await expect.poll(async () => (await chevron(page)).degrees).toBe(225);
  expect(await chevron(page)).toEqual({ right: '2px', left: '0px', bottom: '2px', degrees: 225 });
  expect(await pageOverflows(page)).toBe(false);
});
