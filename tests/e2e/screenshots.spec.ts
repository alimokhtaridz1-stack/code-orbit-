// Pictures of the main pages for the owner to look at, made only when SHOTS=1
// (`SHOTS=1 npm run test:e2e -- screenshots --trace off`). Made-up data on the emulators only. The PNGs go to shots/
// (not saved in git); the GitHub workflow keeps them as the "screenshots" artifact for 7 days.
import { mkdirSync } from 'node:fs';
import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { doc, setDoc, Timestamp } from 'firebase/firestore';
import { STARTER_COURSES } from '../../src/quiz/courses';
import type { QuestionDef } from '../../src/quiz/content';
import { admin, builtIn, finishQuizNow, fixedQuestion, seedFinishedTry, seedPlayers, seedQuiz, seedTeacher, signInAs, waitForBoard } from './helpers';

const DIR = 'shots';
const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 360, height: 800 };

test.skip(process.env.SHOTS !== '1', 'Screenshots are made only with SHOTS=1.');
test.describe.configure({ mode: 'serial' });

/** A new page at this size, at twice the pixel density, with calm motion. */
async function newPage(browser: Browser, info: TestInfo, size: { width: number; height: number }): Promise<Page> {
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL, viewport: size, deviceScaleFactor: 2, hasTouch: size.width < 600, reducedMotion: 'reduce',
  });
  return context.newPage();
}

async function shot(page: Page, name: string, fullPage = false) {
  mkdirSync(DIR, { recursive: true });
  await page.screenshot({ path: `${DIR}/${name}.png`, fullPage, animations: 'disabled' });
}

function titled(id: string, sectionId: string, title: string, prompt: string): QuestionDef {
  const q = fixedQuestion(id, sectionId, { prompt });
  return { ...q, title };
}

async function seedCourses() {
  await admin(async (d) => {
    for (const c of STARTER_COURSES) {
      await setDoc(doc(d, 'courses', c.id), {
        name: c.name, active: c.active, sections: c.sections.map((s) => ({ id: s.id, title: s.title })), createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
      });
    }
  });
}

async function seedBankQuestion(uid: string, name: string, q: QuestionDef) {
  await admin((d) => setDoc(doc(d, 'questions', q.id), {
    teacherId: uid, teacherName: name, courseId: '221', sectionId: q.sectionId, contentVersion: 1, contentJson: JSON.stringify(q),
    createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
  }));
}

async function signInTeacher(page: Page, hash: string) {
  await seedCourses();
  const p = await signInAs(page, { email: `shots-${Date.now()}@example.com`, name: 'Sara Teacher' }, `teacher.html${hash}`);
  await seedTeacher({ ...p, name: 'Sara Teacher' });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return p;
}

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'desktop', 'Each picture is made once, at its own size.');
});

test('teacher: create link, quiz list, settings, link created, question bank', async ({ browser }, info) => {
  const page = await newPage(browser, info, DESKTOP);
  const t = await signInTeacher(page, '#create');
  await seedBankQuestion(t.uid, 'Sara Teacher', titled('shots-text-1', 's9', 'Reverse a word', 'What does the script say?'));
  await seedBankQuestion('other-teacher', 'Omar Other', titled('shots-text-2', 's9', 'Count the letters', 'How many letters are in the word?'));
  const open = await seedQuiz({ teacherId: t.uid, name: 'Week 3 practice', label: 'sara-221-week-3', practiceMode: true });
  await seedQuiz({ teacherId: t.uid, name: 'Mock exam', label: 'sara-221-mock-exam', questions: builtIn('1A', '2A', '3A') });
  await seedQuiz({ teacherId: t.uid, name: 'Old revision', label: 'sara-212-old', status: 'closed' });
  for (const [n, r] of [['Nova', 1], ['Pip', 0]] as const) await seedFinishedTry(open, { nickname: `${n} Kid`, total: r, questionResults: [r, 0, 0] });
  await page.reload();
  const form = page.getByRole('region', { name: 'New quiz link' });
  await form.getByLabel('Quiz name').fill('Week 4 exam style');
  await form.getByLabel('Course', { exact: true }).selectOption('221');
  await expect(form.getByText('28 questions selected')).toBeVisible();
  await form.locator('.pick-row').filter({ hasText: 'Reverse a word' }).getByRole('checkbox').check();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'teacher-create-link-top');
  await shot(page, 'teacher-create-link-full', true);

  const list = page.getByRole('region', { name: 'Your quiz links' });
  await list.scrollIntoViewIfNeeded();
  await list.screenshot({ path: `${DIR}/teacher-quiz-list.png` });
  const card = list.getByRole('listitem').filter({ hasText: 'Week 3 practice' });
  await card.getByRole('button', { name: 'Settings: Week 3 practice' }).click();
  await expect(card.getByRole('group', { name: 'Link settings' })).toBeVisible();
  await card.screenshot({ path: `${DIR}/teacher-quiz-settings.png` });
  await card.getByRole('button', { name: 'Close link: Week 3 practice' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shot(page, 'teacher-close-confirm');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();

  await form.getByRole('button', { name: 'Create link' }).click();
  await expect(page.getByRole('textbox', { name: 'Quiz link' })).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'teacher-link-created');

  // The same signed-in page at phone width.
  await page.setViewportSize(PHONE);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Your quiz links' }).getByRole('listitem').first()).toBeVisible({ timeout: 30_000 });
  await shot(page, 'teacher-create-link-360', true);
  await page.setViewportSize(DESKTOP);

  await page.goto('teacher.html#questions');
  await expect(page.getByRole('region', { name: 'All questions' })).toBeVisible();
  await page.getByLabel('Course', { exact: true }).selectOption('221');
  await page.getByLabel('Section', { exact: true }).selectOption('s9');
  await expect(page.getByRole('heading', { name: 'Reverse a word' })).toBeVisible();
  await page.getByRole('button', { name: 'Preview: Reverse a word' }).click();
  await shot(page, 'teacher-question-bank', true);
});

async function studentRun(page: Page, id: string, nickname: string, size: string) {
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await expect(page.getByLabel('Nickname')).toBeVisible({ timeout: 30_000 });
  await shot(page, `student-start-${size}`, true);
  await page.getByLabel('Logiscool username').fill('user.7');
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('radio', { name: '4', exact: true }).check();
  await shot(page, `student-quiz-${size}`, true);
  for (let i = 0; i < 3; i++) {
    await page.getByRole('radio', { name: '4', exact: true }).check();
    if (i < 2) await page.getByRole('button', { name: 'Next' }).click();
  }
  await finishQuizNow(page);
  await expect(page.getByText('You got 3 of 3 right.')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.stars-won')).toBeVisible();
  await shot(page, `student-results-${size}`, true);
}

test('teacher: student results with try details, desktop and 360 px', async ({ browser }, info) => {
  const page = await newPage(browser, info, DESKTOP);
  const t = await signInTeacher(page, '#results');
  const questions = [titled('w1', 's1', 'Loop count', 'How many times?'), titled('w2', 's1', 'Repeat block', 'What repeats?'),
    titled('w3', 's2', 'Variable value', 'What is x?'), titled('w4', 's2', 'Change by', 'What is y?')];
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Week 4 practice', questions, questionsPerTry: 2, timeLimitMinutes: 10 });
  const now = Date.now();
  const rows: [string, number, (0 | 1)[], number[], number][] = [
    ['Rocket Sam', 50, [1, 0], [0, 2], 1], ['Rocket Sam', 30, [1, 1], [1, 3], 3], ['Nova', 25, [0, 1], [0, 3], 1],
    ['Comet Lee', 20, [1, 1], [2, 3], 3], ['نجمة', 12, [0, 0], [1, 2], 0],
  ];
  await admin(async (d) => {
    for (const [nickname, ago, results, indexes, stars] of rows) {
      const counts: Record<string, number> = {};
      const scores: Record<string, number> = {};
      indexes.forEach((i, k) => { const s = i < 2 ? 's1' : 's2'; counts[s] = (counts[s] ?? 0) + 1; scores[s] = (scores[s] ?? 0) + results[k]!; });
      await setDoc(doc(d, 'quizzes', quiz, 'attempts', `${ago}`.padStart(32, 'a')), {
        nickname, nicknameKey: nickname.toLowerCase(), status: 'finished', startedAt: Timestamp.fromMillis(now - ago * 60_000),
        questionCount: 2, sectionCounts: counts, questionIndexes: indexes, finishedAt: Timestamp.fromMillis(now - (ago - (ago === 50 ? 30 : 4)) * 60_000),
        totalScore: results[0]! + results[1]!, sectionScores: scores, secondsUsed: 240, endedBy: ago === 50 ? 'timer' : 'student', questionResults: results, stars,
      });
    }
    await setDoc(doc(d, 'quizzes', quiz, 'attempts', 'f'.repeat(32)), {
      nickname: 'Nova', nicknameKey: 'nova', status: 'started', startedAt: Timestamp.fromMillis(now - 2 * 60_000), questionCount: 2, sectionCounts: { s1: 1, s2: 1 }, questionIndexes: [1, 2],
    });
  });
  await page.reload();
  // The nicknames table is on the Students tab of Class details.
  await page.getByRole('tab', { name: 'Students' }).click();
  await expect(page.getByRole('region', { name: 'Nicknames' })).toBeVisible();
  await page.getByRole('button', { name: 'Show tries: Rocket Sam' }).click();
  const home = () => page.locator('.table-scroll').evaluateAll((els) => els.forEach((e) => { e.scrollLeft = 0; }));
  await home();
  await shot(page, 'teacher-results-1280', true);
  // The same signed-in page at phone width.
  await page.setViewportSize(PHONE);
  await page.reload();
  // The nicknames table is on the Students tab of Class details.
  await page.getByRole('tab', { name: 'Students' }).click();
  await expect(page.getByRole('region', { name: 'Nicknames' })).toBeVisible();
  await page.getByRole('button', { name: 'Show tries: Rocket Sam' }).click();
  await home();
  await shot(page, 'teacher-results-360', true);
});

test('student: start, quiz and results with stars and ranking, desktop and 360 px', async ({ browser }, info) => {
  const id = await seedQuiz({ shuffle: false, name: 'Week 3 practice' });
  await seedPlayers(id, [['Nova Fox', 7], ['Pixel Pip', 4], ['Luna Bot', 2]]);
  await waitForBoard(id, 3);
  await studentRun(await newPage(browser, info, DESKTOP), id, 'Comet Kid', '1280');
  await studentRun(await newPage(browser, info, PHONE), id, 'Tiny Tara', '360');
});

test('student: practice check with the streak badge', async ({ browser }, info) => {
  const id = await seedQuiz({ shuffle: false, practiceMode: true, questions: ['p1', 'p2', 'p3', 'p4'].map((x) => fixedQuestion(x)) });
  for (const [size, viewport] of [['1280', DESKTOP], ['360', PHONE]] as const) {
    const page = await newPage(browser, info, viewport);
    await page.goto(`./?quiz=${encodeURIComponent(id)}`);
    await page.getByLabel('Logiscool username').fill('user.7');
    await page.getByLabel('Nickname').fill(`Pia ${size}`);
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 4' })).toBeVisible({ timeout: 30_000 });
    for (let i = 0; i < 3; i++) {
      await page.getByRole('radio', { name: '4', exact: true }).check();
      await page.getByRole('button', { name: 'Check', exact: true }).click();
      await expect(page.locator('.quiz-panel .verdict')).toHaveText('Right! Nice work.', { timeout: 30_000 });
      if (i < 2) await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.locator('.streak-badge')).toBeVisible();
    await shot(page, `student-practice-check-${size}`);
  }
});

test('teacher: sign-in with email, create account and check your email, desktop and 360 px', async ({ browser }, info) => {
  for (const [size, tag] of [[DESKTOP, 'desktop'], [PHONE, 'phone']] as const) {
    const page = await newPage(browser, info, size);
    await page.goto('teacher.html');
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await shot(page, `teacher-signin-email-${tag}`, true);
    await page.getByRole('button', { name: 'Create an account' }).click();
    await page.getByLabel('Your name', { exact: true }).fill('Sara Teacher');
    await page.getByLabel('Email', { exact: true }).fill(`shots-${tag}-${Date.now()}@example.com`);
    await page.getByLabel('Password', { exact: true }).fill('a-long-password-1');
    await shot(page, `teacher-signin-email-create-${tag}`, true);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Check your email');
    await shot(page, `teacher-signin-email-check-${tag}`, true);
    await page.context().close();
  }
});
