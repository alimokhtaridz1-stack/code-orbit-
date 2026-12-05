// Design round pictures of the review page (development server only), at 360, 768 and 1280 px.
// Run with: SHOTS=1 SHOTS_DIR=<folder> npx playwright test tests/e2e/design-review-shots.spec.ts
import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const DIR = process.env.SHOTS_DIR ?? 'shots-design';
const WIDTHS = [
  { name: '360', width: 360, height: 800 },
  { name: '768', width: 768, height: 1024 },
  { name: '1280', width: 1280, height: 900 },
] as const;

test.skip(process.env.SHOTS !== '1', 'Design pictures are made only with SHOTS=1.');
test.describe.configure({ mode: 'serial' });

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'desktop', 'Each picture is made once, at its own size.');
});

test('review page at three widths', async ({ browser }, info) => {
  mkdirSync(DIR, { recursive: true });
  for (const w of WIDTHS) {
    const context = await browser.newContext({
      baseURL: info.project.use.baseURL,
      viewport: { width: w.width, height: w.height },
      deviceScaleFactor: 2,
      hasTouch: w.width < 600,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto('review.html');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.screenshot({ path: `${DIR}/review-top-${w.name}.png`, animations: 'disabled' });
    const card = page.locator('.type-card').first();
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: `${DIR}/review-card-${w.name}.png` });
    const toggle = page.getByRole('button', { name: 'Show results view' }).first();
    await toggle.click();
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: `${DIR}/review-results-view-${w.name}.png` });
    await context.close();
  }
});
