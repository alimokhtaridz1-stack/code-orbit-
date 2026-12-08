// Round 3 scale behaviour (npm run test:e2e -- teacher-scale): a link with 2,100 finished tries.
// Results must stop at 2,000 with the incomplete banner (no totals), then load the next 500 and show
// exact totals. Home must mark its numbers Not final while recent activity stays exact (bounded query).
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { doc, Timestamp, writeBatch } from 'firebase/firestore';
import { admin, seedQuiz, seedTeacher, signInAs, type TestTeacher } from './helpers';

const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Teacher menu' });
const TRIES = 2100;
const NICKS = 30;

async function signInTeacher(page: Page, info: TestInfo): Promise<TestTeacher> {
  const p = await signInAs(page, { email: mail(info, 'scale'), name: 'Sana Scale' });
  await seedTeacher({ ...p, name: 'Sana Scale' });
  return p;
}

/** 2,100 finished tries over 30 nicknames, written in batches of 400 as the quiz server would save them. */
async function seedManyTries(quizId: string): Promise<void> {
  const now = Date.now();
  await admin(async (d) => {
    for (let from = 0; from < TRIES; from += 400) {
      const batch = writeBatch(d);
      for (let i = from; i < Math.min(from + 400, TRIES); i++) {
        const nickname = i === TRIES - 1 ? 'LatestKid' : `Kid${String(i % NICKS).padStart(2, '0')}`;
        const start = now - (TRIES - i) * 60_000;
        batch.set(doc(d, 'quizzes', quizId, 'attempts', `scale${String(i).padStart(28, '0')}`), {
          nickname, nicknameKey: nickname.toLowerCase(), status: 'finished',
          startedAt: Timestamp.fromMillis(start), finishedAt: Timestamp.fromMillis(start + 30_000),
          questionCount: 3, sectionCounts: {}, sectionScores: {}, totalScore: i % 4,
          secondsUsed: 30, endedBy: 'student', questionResults: [1, i % 2, 0], questionIndexes: [0, 1, 2], stars: 0,
        });
      }
      await batch.commit();
    }
  });
}

test('2,100 tries: Results pages honestly, then totals are exact; Home recent stays exact at the cap', async ({ page }, info) => {
  test.setTimeout(240_000);
  const t = await signInTeacher(page, info);
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Big class quiz' });
  await seedManyTries(quiz);

  let firestoreRequests = 0;
  page.on('request', (r) => {
    if (r.url().includes('google.firestore')) firestoreRequests += 1;
  });

  const t0 = Date.now();
  await page.goto('teacher.html#results');
  await page.reload();
  await expect(menu(page).getByRole('link', { name: 'Quiz links' })).toHaveAttribute('aria-current', 'page');
  // Stops at 2,000: banner shows, totals and snapshot stay hidden.
  await expect(page.getByText(/Results are incomplete\. 2000 tries are loaded\./)).toBeVisible({ timeout: 120_000 });
  const firstLoadMs = Date.now() - t0;
  await expect(page.getByRole('heading', { name: 'Class snapshot' })).toHaveCount(0);
  const requestsAtCap = firestoreRequests;

  const t1 = Date.now();
  await page.getByRole('button', { name: 'Load the next 500 tries' }).click();
  await expect(page.getByRole('heading', { name: 'Class snapshot' })).toBeVisible({ timeout: 120_000 });
  const nextPageMs = Date.now() - t1;
  const stat = (label: string) => page.locator('.snapshot-grid div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd').first();
  await expect(stat('Finished tries')).toHaveText(String(TRIES));
  await expect(stat('Nicknames')).toHaveText(String(NICKS + 1)); // 30 Kid nicknames + LatestKid
  console.log(`SCALE-EVIDENCE results first 2000 tries: ${firstLoadMs}ms, ${requestsAtCap} Firestore requests; next 500: ${nextPageMs}ms, ${firestoreRequests} requests total`);

  // Home reads at most 2,000 tries, marks numbers Not final, and recent activity still shows the newest try.
  const t2 = Date.now();
  await page.goto('teacher.html#home');
  await expect(page.getByText('Some results could not be loaded. Press Refresh to load them again.')).toBeVisible({ timeout: 120_000 });
  const recent = page.getByRole('region', { name: 'Recent tries' });
  await expect(recent.getByRole('row').nth(1)).toContainText('LatestKid');
  console.log(`SCALE-EVIDENCE home at cap: ${Date.now() - t2}ms`);
  await page.screenshot({ path: 'agent2-shots/home-at-cap.png', fullPage: true });
});
