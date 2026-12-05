// Student load and question-change timings (Agent 4, round 3). Measures with the emulator stack and
// prints medians; assertions are deliberately loose so a slow test machine does not fail the suite.
// This is a measurement tool, not a regression pin, so it runs only when PERF=1
// (`PERF=1 npm run test:e2e -- student-perf --trace off`).
import { expect, test, type Page } from '@playwright/test';
import { builtIn, seedQuiz } from './helpers';

test.skip(process.env.PERF !== '1', 'Timings are measured only with PERF=1.');

const RUNS = 5;
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

type Marks = { toStartMs: number; toFirstQuestionMs: number; nextMs: number[]; nextInPageMs: number[]; commitMs: number[]; resources: { name: string; ms: number; bytes: number }[] };

async function measureOnce(page: Page, id: string, run: number): Promise<Marks> {
  const t0 = Date.now();
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await page.getByLabel('Nickname').waitFor({ state: 'visible' });
  const toStartMs = Date.now() - t0;
  await page.getByLabel('Logiscool username').fill('user.7');
  await page.getByLabel('Nickname').fill(`Perf${run}`);
  const tClick = Date.now();
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: /Question 1 of/ })).toBeVisible();
  const toFirstQuestionMs = Date.now() - tClick;

  // Question changes: click Next and wait until the new heading is painted (two animation frames).
  const nextMs: number[] = [];
  const total = 8;
  for (let q = 2; q <= total; q++) {
    const start = await page.evaluate(() => performance.now());
    await page.getByRole('button', { name: 'Next' }).click();
    await page.waitForFunction(
      (want) => document.querySelector('.question-heading')?.textContent === want,
      `Question ${q} of ${total}`,
    );
    const end = await page.evaluate(
      () => new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now())))),
    );
    nextMs.push(Math.round(end - start));
  }
  // In-page question changes: Previous/Next dispatched in the page. commitMs is click -> the new
  // heading in the DOM (render cost); nextInPageMs is click -> painted (two animation frames later).
  const nextInPageMs: number[] = [];
  const commitMs: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { commit, paint } = await page.evaluate(async () => {
      const before = document.querySelector('.question-heading')!.textContent;
      const btn = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Previous')!;
      const t0 = performance.now();
      const changed = new Promise<number>((resolve) => {
        const obs = new MutationObserver(() => {
          if (document.querySelector('.question-heading')?.textContent !== before) {
            obs.disconnect();
            resolve(performance.now());
          }
        });
        obs.observe(document.body, { subtree: true, childList: true, characterData: true });
      });
      btn.click();
      const commitAt = await changed;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      return { commit: Math.round(commitAt - t0), paint: Math.round(performance.now() - t0) };
    });
    commitMs.push(commit);
    nextInPageMs.push(paint);
    await page.evaluate(() => {
      [...document.querySelectorAll('button')].find((b) => b.textContent === 'Next')!.click();
    });
    await page.waitForTimeout(50);
  }
  const resources = await page.evaluate(() =>
    performance.getEntriesByType('resource')
      .filter((r) => /\.(js|css)(\?|$)/.test(r.name))
      .map((r) => {
        const e = r as PerformanceResourceTiming;
        return { name: e.name.split('/').pop() ?? e.name, ms: Math.round(e.duration), bytes: e.transferSize };
      }),
  );
  return { toStartMs, toFirstQuestionMs, nextMs, nextInPageMs, commitMs, resources };
}

test('quiz load and question changes stay within loose bounds (timings printed)', async ({ page }) => {
  test.setTimeout(300_000);
  const id = await seedQuiz({
    label: 'perf-quiz',
    questions: builtIn('1A', '2A', '3A', '4A', '5A', '7A', '8A', '9A'),
    shuffle: false,
  });
  const runs: Marks[] = [];
  for (let i = 0; i < RUNS; i++) {
    runs.push(await measureOnce(page, id, i));
    // Leave the try behind: a fresh page state for the next run.
    await page.evaluate(() => localStorage.clear());
  }
  const toStart = median(runs.map((r) => r.toStartMs));
  const toFirst = median(runs.map((r) => r.toFirstQuestionMs));
  const nextAll = runs.flatMap((r) => r.nextMs);
  const nextMedian = median(nextAll);
  const nextSlowest = Math.max(...nextAll);
  console.log(`PERF toStartMs median=${toStart} runs=${runs.map((r) => r.toStartMs).join(',')}`);
  console.log(`PERF toFirstQuestionMs median=${toFirst} runs=${runs.map((r) => r.toFirstQuestionMs).join(',')}`);
  console.log(`PERF nextMs median=${nextMedian} slowest=${nextSlowest} all=${nextAll.join(',')}`);
  const inPage = runs.flatMap((r) => r.nextInPageMs);
  console.log(`PERF nextInPageMs median=${median(inPage)} slowest=${Math.max(...inPage)} all=${inPage.join(',')}`);
  const commits = runs.flatMap((r) => r.commitMs);
  console.log(`PERF commitMs median=${median(commits)} slowest=${Math.max(...commits)} all=${commits.join(',')}`);
  console.log(`PERF resources run0=${JSON.stringify(runs[0]!.resources)}`);
  expect(toStart).toBeLessThan(20_000);
  expect(toFirst).toBeLessThan(20_000);
  expect(nextMedian).toBeLessThan(2_000);
});
