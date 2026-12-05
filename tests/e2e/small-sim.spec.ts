// Round 3 small simulation check (npm run test:e2e -- small-sim): a realistic small school in the
// emulator — 5 trainers, 20 quiz links, under 300 tries — checked end to end for correctness.
// Every teacher-visible number is compared with an independent recomputation from the seed data
// in this file (plain arithmetic, not app code). Load times and Firestore request counts are
// logged as SIM-EVIDENCE. This is the shrunk scalability check the owner asked for on 2026-12-04:
// correctness at small scale, no scale optimisation.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { doc, setDoc, Timestamp, writeBatch } from 'firebase/firestore';
import { admin, builtIn, seedQuiz, seedTeacher, signInAs, type TestTeacher } from './helpers';

const MIN = 60_000;
const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Teacher menu' });
const stat = (page: Page, label: string) => page.locator('.snapshot-grid div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd').first();
const students = (page: Page) => page.getByRole('tabpanel', { name: 'Students' });

// Content order of the main class quiz: Coordinates x2, Loops x2, Nested loops x2, Lists x2.
const CONCEPT_OF_Q = ['Coordinates', 'Coordinates', 'Loops', 'Loops', 'Nested loops', 'Nested loops', 'Lists', 'Lists'];
const QUESTIONS = () => builtIn('1A', '1B', '3A', '3B', '4A', '4B', '5A', '5B');

type SeedTry = { nickname: string; start: number; results: (0 | 1)[] | null; studentId?: string };

/** Deterministic results: varied by student, try and question, so every concept differs. */
const resultsFor = (n: number, k: number): (0 | 1)[] =>
  Array.from({ length: 8 }, (_, q): 0 | 1 => ((n * 7 + k * 3 + q * 5) % 4 === 0 ? 0 : 1));

/** The main class: 24 nicknames x 4 finished tries, 2 in progress, 2 unfinished. IDs on most tries. */
function mainClassTries(now: number): SeedTry[] {
  const tries: SeedTry[] = [];
  for (let n = 0; n < 24; n++) {
    const nickname = `Sim${String(n).padStart(2, '0')}`;
    for (let k = 0; k < 4; k++) {
      const start = now - (200 - n * 4 - k) * MIN;
      // One nickname corrects a typo'd ID on later tries: two IDs, newest first in the UI.
      const studentId = n === 5 ? (k < 2 ? '7B-105' : '7B-150') : n % 3 === 2 ? undefined : `7B-${100 + n}`;
      tries.push({ nickname, start, results: resultsFor(n, k), studentId });
    }
  }
  tries.push({ nickname: 'SimNew1', start: now - 2 * MIN, results: null, studentId: '7B-201' });
  tries.push({ nickname: 'SimNew2', start: now - 3 * MIN, results: null });
  tries.push({ nickname: 'SimOld1', start: now - 90 * MIN, results: null });
  tries.push({ nickname: 'SimOld2', start: now - 120 * MIN, results: null, studentId: '7B-202' });
  return tries;
}

/** Independent recomputation of what the teacher should see for the main class. */
function expected(tries: SeedTry[]) {
  const finished = tries.filter((t) => t.results);
  const byNick = new Map<string, SeedTry[]>();
  for (const t of tries) byNick.set(t.nickname, [...(byNick.get(t.nickname) ?? []), t]);
  const bests: number[] = [];
  for (const list of byNick.values()) {
    const shares = list.filter((t) => t.results).map((t) => t.results!.reduce<number>((a, b) => a + b, 0) / 8);
    if (shares.length) bests.push(Math.max(...shares));
  }
  const averageBest = Math.round((bests.reduce((a, b) => a + b, 0) / bests.length) * 100 + 1e-9);
  const pooled = new Map<string, { right: number; seen: number }>();
  for (const t of finished) {
    t.results!.forEach((r, q) => {
      const c = pooled.get(CONCEPT_OF_Q[q]!) ?? { right: 0, seen: 0 };
      c.right += r; c.seen += 1; pooled.set(CONCEPT_OF_Q[q]!, c);
    });
  }
  const weakest = [...pooled.entries()]
    .map(([title, c]) => ({ title, percent: Math.round((c.right / c.seen) * 100), right: c.right, seen: c.seen }))
    .sort((a, b) => a.percent - b.percent)[0]!;
  return { nicknames: byNick.size, finished: finished.length, averageBest, weakest };
}

let seq = 0;
async function seedTries(quizId: string, tries: SeedTry[]): Promise<void> {
  await admin(async (d) => {
    for (let from = 0; from < tries.length; from += 200) {
      const batch = writeBatch(d);
      for (const t of tries.slice(from, from + 200)) {
        const id = `sim${String(++seq).padStart(29, '0')}`;
        const total = (t.results ?? []).reduce<number>((a, b) => a + b, 0);
        batch.set(doc(d, 'quizzes', quizId, 'attempts', id), {
          nickname: t.nickname, nicknameKey: t.nickname.toLowerCase(), status: t.results ? 'finished' : 'started',
          startedAt: Timestamp.fromMillis(t.start), questionCount: 8, sectionCounts: {}, questionIndexes: [0, 1, 2, 3, 4, 5, 6, 7],
          ...(t.results ? {
            finishedAt: Timestamp.fromMillis(t.start + 5 * MIN), totalScore: total, sectionScores: {},
            secondsUsed: 300, endedBy: 'student', questionResults: t.results, stars: 0,
          } : {}),
        });
        if (t.studentId) batch.set(doc(d, 'quizzes', quizId, 'attemptIdentities', id), { studentId: t.studentId });
      }
      await batch.commit();
    }
  });
}

async function signInTeacher(page: Page, info: TestInfo): Promise<TestTeacher> {
  const p = await signInAs(page, { email: mail(info, 'sim'), name: 'Sim Trainer' });
  await seedTeacher({ ...p, name: 'Sim Trainer' });
  return p;
}

test('small school: 5 trainers, 20 links, under 300 tries — teacher numbers match the seed', async ({ page }, info) => {
  test.setTimeout(300_000);
  const now = Date.now();
  const t1 = await signInTeacher(page, info);
  const others: TestTeacher[] = [];
  for (let i = 2; i <= 5; i++) {
    others.push(await seedTeacher({ uid: `sim-teacher-${i}-${info.testId}`, name: `Trainer ${i}`, email: mail(info, `t${i}`) }));
  }

  // 20 links: trainer 1 has 6 (one closed, one answers-off, one practice, one empty), the rest share 14.
  const main = await seedQuiz({ teacherId: t1.uid, name: 'Sim main class', questions: QUESTIONS(), questionsPerTry: 8, timeLimitMinutes: 10 });
  const second = await seedQuiz({ teacherId: t1.uid, name: 'Sim second class', questions: QUESTIONS(), questionsPerTry: 8, timeLimitMinutes: 10 });
  await seedQuiz({ teacherId: t1.uid, name: 'Sim answers off', questions: QUESTIONS(), questionsPerTry: 8, showAnswers: false });
  await seedQuiz({ teacherId: t1.uid, name: 'Sim practice', questions: QUESTIONS(), questionsPerTry: 8, practiceMode: true });
  await seedQuiz({ teacherId: t1.uid, name: 'Sim closed', questions: QUESTIONS(), questionsPerTry: 8, status: 'closed' });
  await seedQuiz({ teacherId: t1.uid, name: 'Sim empty', questions: QUESTIONS(), questionsPerTry: 8 });
  const otherQuizzes: string[] = [];
  for (const [i, t] of others.entries()) {
    for (let j = 0; j < (i < 2 ? 4 : 3); j++) {
      otherQuizzes.push(await seedQuiz({ teacherId: t.uid, name: `Trainer ${i + 2} quiz ${j + 1}`, questions: QUESTIONS(), questionsPerTry: 8 }));
    }
  }
  expect(otherQuizzes).toHaveLength(14);

  const mainTries = mainClassTries(now);
  await seedTries(main, mainTries);
  // Second class: 12 nicknames (8 shared with main, for cross-quiz history) x 3 tries.
  const secondTries: SeedTry[] = [];
  for (let n = 0; n < 12; n++) {
    const nickname = n < 8 ? `Sim${String(n).padStart(2, '0')}` : `Other${n}`;
    for (let k = 0; k < 3; k++) secondTries.push({ nickname, start: now - (60 - n * 3 - k) * MIN, results: resultsFor(n + 30, k), studentId: n < 8 && n % 3 !== 2 ? `7B-${100 + n}` : undefined });
  }
  await seedTries(second, secondTries);
  // The other trainers' classes: 10 tries per link, 140 tries.
  let otherTryCount = 0;
  for (const [qi, q] of otherQuizzes.entries()) {
    const list: SeedTry[] = [];
    for (let i = 0; i < 10; i++) {
      list.push({ nickname: `Kid${qi}-${i % 5}`, start: now - (50 - i) * MIN, results: resultsFor(qi + i, i % 3), studentId: i % 2 ? `8A-${qi}${i}` : undefined });
    }
    otherTryCount += list.length;
    await seedTries(q, list);
  }
  const totalTries = mainTries.length + secondTries.length + otherTryCount;
  expect(totalTries).toBeLessThan(300);
  const want = expected(mainTries);
  console.log(`SIM-EVIDENCE seeded: 5 trainers, 20 links, ${totalTries} tries; main class expects nicknames=${want.nicknames} finished=${want.finished} averageBest=${want.averageBest}% weakest=${want.weakest.title} ${want.weakest.percent}% (${want.weakest.right}/${want.weakest.seen})`);

  let firestoreRequests = 0;
  page.on('request', (r) => { if (r.url().includes('google.firestore')) firestoreRequests += 1; });

  // Home: overview loads and the open-link cards are there.
  const t0 = Date.now();
  await page.goto('teacher.html#home');
  await expect(page.getByRole('region', { name: 'At a glance' })).toBeVisible({ timeout: 60_000 });
  const homeMs = Date.now() - t0;
  const homeRequests = firestoreRequests;
  console.log(`SIM-EVIDENCE home: ${homeMs}ms, ${homeRequests} Firestore requests`);

  // Results on the main class: snapshot and Teach next match the recomputation.
  const t1s = Date.now();
  await page.goto('teacher.html#results');
  await page.reload();
  await expect(menu(page).getByRole('link', { name: 'Quiz links' })).toHaveAttribute('aria-current', 'page');
  await page.locator('#results-choose').selectOption(main);
  await expect(stat(page, 'Nicknames')).toHaveText(String(want.nicknames), { timeout: 60_000 });
  await expect(stat(page, 'Finished tries')).toHaveText(String(want.finished));
  await expect(stat(page, 'Average best score')).toHaveText(`${want.averageBest}%`);
  await expect(stat(page, 'In progress')).toHaveText('2');
  const teach0 = page.locator('.teach-row').first();
  await expect(teach0).toContainText(want.weakest.title);
  await expect(teach0).toContainText(`${want.weakest.percent}%`);
  console.log(`SIM-EVIDENCE results main class: ${Date.now() - t1s}ms, ${firestoreRequests - homeRequests} Firestore requests`);

  // Students tab: searching a student ID finds its nickname; the two-ID nickname shows both.
  await page.getByRole('tab', { name: 'Students' }).click();
  await page.getByLabel('Search nicknames or usernames').fill('7B-150');
  await expect(students(page).getByRole('row').filter({ hasText: 'Sim05' })).toHaveCount(1);
  await page.getByLabel('Search nicknames or usernames').fill('Sim05');
  await students(page).getByRole('button', { name: 'Show tries: Sim05' }).click();
  const details = page.locator('section.panel').filter({ has: page.getByRole('heading', { name: /Tries of Sim05/ }) });
  await expect(details.getByRole('heading', { name: /Tries of Sim05/ })).toContainText('Usernames: 7B-150; 7B-105');
  // Cross-quiz history names the second class and carries no student ID.
  const historyItem = details.getByRole('listitem').filter({ hasText: 'Sim second class' });
  await expect(historyItem).toContainText('3 finished tries of 3');
  expect(await historyItem.innerText()).not.toContain('7B-');

  // CSV: has the Student ID column and the right ID; sorting/searching never changes the bytes.
  const downloadCsv = async (): Promise<string> => {
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download nicknames CSV' }).click(),
    ]);
    return readFile(await dl.path(), 'utf8');
  };
  await page.getByLabel('Search nicknames or usernames').fill('');
  const csv1 = await downloadCsv();
  expect(csv1).toContain('Logiscool username');
  expect(csv1).toContain('7B-150');
  await page.getByLabel('Search nicknames or usernames').fill('Sim1');
  const csv2 = await downloadCsv();
  expect(csv2).toBe(csv1);

  // Printable class report: numbers present, student IDs absent.
  const popupPromise = page.context().waitForEvent('page', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Print class report' }).click();
  const popup = await popupPromise;
  await expect(popup.getByRole('heading', { name: /Class report:/ })).toBeVisible();
  const report = await popup.content();
  expect(report).not.toContain('7B-');
  expect(report).toContain('Sim05');
  await popup.close();

  // Student view: the ID field is labelled exactly, with the password note; no ID leaks to students.
  const studentPage = await page.context().newPage();
  await studentPage.goto(`./?quiz=${encodeURIComponent(main)}`);
  await expect(studentPage.getByLabel('Logiscool username')).toBeVisible({ timeout: 60_000 });
  await expect(studentPage.getByText('Do not enter your Logiscool password')).toBeVisible();
  await expect(studentPage.getByText('Only your teacher can see this')).toBeVisible();
  const startText = await studentPage.locator('body').innerText();
  expect(startText).not.toContain('7B-');
  console.log('SIM-EVIDENCE student start page: ID field labelled, no seeded ID visible to students');
});
