// Design round pictures: every student and teacher page at 360, 768 and 1280 px, made only when SHOTS=1
// (`SHOTS=1 SHOTS_DIR=<folder> npm run test:e2e -- design-shots --trace off`). Made-up data on the emulators
// only. The same spec makes the before and after sets, so the pictures can be compared page by page.
// Shots for controls that do not exist yet are skipped quietly, so the before set shows their absence.
import { mkdirSync } from 'node:fs';
import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { doc, setDoc, Timestamp } from 'firebase/firestore';
import { STARTER_COURSES } from '../../src/quiz/courses';
import type { QuestionDef } from '../../src/quiz/content';
import { admin, builtIn, finishQuizNow, fixedQuestion, seedFinishedTry, seedOwner, seedPlayers, seedQuiz, seedTeacher, signInAs, waitForBoard } from './helpers';

const DIR = process.env.SHOTS_DIR ?? 'shots-design';
const WIDTHS = [
  { name: '360', width: 360, height: 800 },
  { name: '768', width: 768, height: 1024 },
  { name: '1280', width: 1280, height: 900 },
] as const;

test.skip(process.env.SHOTS !== '1', 'Design pictures are made only with SHOTS=1.');
test.describe.configure({ mode: 'serial' });

async function newPage(browser: Browser, info: TestInfo, w: (typeof WIDTHS)[number]): Promise<Page> {
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: { width: w.width, height: w.height },
    deviceScaleFactor: 2,
    hasTouch: w.width < 600,
    reducedMotion: 'reduce',
  });
  return context.newPage();
}

async function shot(page: Page, name: string, fullPage = true) {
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

async function signInTeacher(page: Page, hash: string, owner = false) {
  await seedCourses();
  const p = await signInAs(page, { email: `design-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`, name: 'Sara Teacher' }, `teacher.html${hash}`);
  await seedTeacher({ ...p, name: 'Sara Teacher' });
  if (owner) await seedOwner(p.uid);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return p;
}

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'desktop', 'Each picture is made once, at its own size.');
});

test('student: no link, not available, not open yet, privacy', async ({ browser }, info) => {
  const future = await seedQuiz({ name: 'Opens later', opensAt: new Date(Date.now() + 2 * 3_600_000) });
  for (const w of WIDTHS) {
    const page = await newPage(browser, info, w);
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1, name: 'Open your quiz link' })).toBeVisible();
    await shot(page, `student-nolink-${w.name}`);
    await page.goto('./?quiz=no-such-quiz-0000000000000000');
    await expect(page.getByRole('heading', { name: 'Quiz not available' })).toBeVisible({ timeout: 30_000 });
    await shot(page, `student-notavailable-${w.name}`);
    await page.goto(`./?quiz=${encodeURIComponent(future)}`);
    await expect(page.getByRole('heading', { name: 'Not open yet' })).toBeVisible({ timeout: 30_000 });
    await shot(page, `student-notyet-${w.name}`);
    await page.goto('privacy.html');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await shot(page, `privacy-${w.name}`);
    await page.context().close();
  }
});

test('student: start, quiz, finish check, results', async ({ browser }, info) => {
  const id = await seedQuiz({ shuffle: false, name: 'Week 3 practice' });
  await seedPlayers(id, [['Nova Fox', 7], ['Pixel Pip', 4], ['Luna Bot', 2]]);
  await waitForBoard(id, 3);
  for (const w of WIDTHS) {
    const page = await newPage(browser, info, w);
    await page.goto(`./?quiz=${encodeURIComponent(id)}`);
    await expect(page.getByLabel('Nickname')).toBeVisible({ timeout: 30_000 });
    await shot(page, `student-start-${w.name}`);
    await page.getByLabel('Logiscool username').fill('user.7');
    await page.getByLabel('Nickname').fill(`Comet ${w.name}`);
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('radio', { name: '4', exact: true }).check();
    await shot(page, `student-quiz-${w.name}`);
    // Mark question 2 for review when the control exists, then leave it unanswered.
    await page.getByRole('button', { name: 'Next' }).click();
    const mark = page.getByRole('button', { name: /Mark.*review|Review later/i });
    if (await mark.count()) await mark.first().click();
    // On narrow screens the question numbers fold away; open them first.
    const q3 = page.getByRole('button', { name: /^Question 3,/ });
    if (!(await q3.isVisible())) await page.locator('.nav-toggle').click();
    await q3.click();
    await page.getByRole('button', { name: 'Finish quiz' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await shot(page, `student-finish-dialog-${w.name}`, false);
    await page.getByRole('dialog').getByRole('button', { name: /Keep answering|No/ }).click();
    await page.getByRole('radio', { name: '5', exact: true }).check(); // wrong on purpose
    await page.getByRole('button', { name: /^Question 2,/ }).click();
    await page.getByRole('radio', { name: '4', exact: true }).check();
    await finishQuizNow(page);
    await expect(page.getByText('You got 2 of 3 right.')).toBeVisible({ timeout: 30_000 });
    await shot(page, `student-results-${w.name}`);
    const wrongOnly = page.getByRole('button', { name: /Wrong only/i });
    if (await wrongOnly.count()) {
      await wrongOnly.first().click();
      await shot(page, `student-results-wrongonly-${w.name}`);
    }
    await page.context().close();
  }
});

test('student: block guide, practice check, timer warnings', async ({ browser }, info) => {
  const guideQuiz = await seedQuiz({ shuffle: false, name: 'Block styles', questions: builtIn('7A', '1A', '3A') });
  const practiceQuiz = await seedQuiz({ shuffle: false, practiceMode: true, name: 'Practice checks', questions: ['p1', 'p2', 'p3', 'p4'].map((x) => fixedQuestion(x)) });
  for (const w of WIDTHS) {
    const page = await newPage(browser, info, w);
    await page.goto(`./?quiz=${encodeURIComponent(guideQuiz)}`);
    await page.getByLabel('Logiscool username').fill('user.7');
    await page.getByLabel('Nickname').fill(`Guide ${w.name}`);
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });
    const guide = page.getByRole('region', { name: 'How to read LEGO-style code' });
    for (let i = 0; i < 3 && !(await guide.count()); i++) {
      await page.getByRole('button', { name: 'Next' }).click();
      await expect(page.getByRole('heading', { name: `Question ${i + 2} of 3` })).toBeVisible({ timeout: 15_000 });
    }
    await expect(guide).toBeVisible({ timeout: 15_000 });
    await shot(page, `student-quiz-guide-${w.name}`);
    await page.context().close();

    const practice = await newPage(browser, info, w);
    await practice.goto(`./?quiz=${encodeURIComponent(practiceQuiz)}`);
    await practice.getByLabel('Logiscool username').fill('user.7');
    await practice.getByLabel('Nickname').fill(`Pia ${w.name}`);
    await practice.getByRole('button', { name: 'Start quiz' }).click();
    await expect(practice.getByRole('heading', { name: 'Question 1 of 4' })).toBeVisible({ timeout: 30_000 });
    for (let i = 0; i < 3; i++) {
      await practice.getByRole('radio', { name: '4', exact: true }).check();
      await practice.getByRole('button', { name: 'Check', exact: true }).click();
      await expect(practice.locator('.quiz-panel .verdict')).toHaveText('Right! Nice work.', { timeout: 30_000 });
      if (i < 2) await practice.getByRole('button', { name: 'Next' }).click();
    }
    await shot(practice, `student-practice-check-${w.name}`, false);
    await practice.context().close();

    const timed = await newPage(browser, info, w);
    await timed.clock.install();
    await timed.goto(`./?quiz=${encodeURIComponent(guideQuiz)}`);
    await timed.getByLabel('Logiscool username').fill('user.7');
    await timed.getByLabel('Nickname').fill(`Timer ${w.name}`);
    await timed.getByRole('button', { name: 'Start quiz' }).click();
    await expect(timed.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });
    await timed.clock.fastForward('08:30'); // 1:30 left of 10:00
    await shot(timed, `student-timer-warning-${w.name}`, false);
    await timed.clock.fastForward('01:00'); // 0:30 left
    await shot(timed, `student-timer-low-${w.name}`, false);
    await timed.context().close();
  }
});

test('teacher: sign-in states', async ({ browser }, info) => {
  for (const w of WIDTHS) {
    const page = await newPage(browser, info, w);
    await page.goto('teacher.html');
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await shot(page, `teacher-signin-${w.name}`);
    await page.getByRole('button', { name: 'Create an account' }).click();
    await page.getByLabel('Your name', { exact: true }).fill('Sara Teacher');
    await page.getByLabel('Email', { exact: true }).fill(`design-${w.name}-${Date.now()}@example.com`);
    await page.getByLabel('Password', { exact: true }).fill('a-long-password-1');
    await shot(page, `teacher-signin-create-${w.name}`);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Check your email');
    await shot(page, `teacher-signin-check-${w.name}`);
    await page.context().close();
  }
});

test('teacher: home, create link, settings, link created, show link', async ({ browser }, info) => {
  for (const w of WIDTHS) {
    const page = await newPage(browser, info, w);
    const t = await signInTeacher(page, '#create');
    await seedBankQuestion(t.uid, 'Sara Teacher', titled(`design-text-${w.name}`, 's9', 'Reverse a word', 'What does the script say?'));
    const open = await seedQuiz({ teacherId: t.uid, name: 'Week 3 practice', label: `sara-221-week-3-${w.name}`, practiceMode: true });
    await seedQuiz({ teacherId: t.uid, name: 'Mock exam', label: `sara-221-mock-${w.name}`, questions: builtIn('1A', '2A', '3A') });
    await seedQuiz({ teacherId: t.uid, name: 'Old revision', label: `sara-212-old-${w.name}`, status: 'closed' });
    for (const [n, r] of [['Nova', 1], ['Pip', 0]] as const) await seedFinishedTry(open, { nickname: `${n} Kid`, total: r, questionResults: [r, 0, 0] });
    await page.goto('teacher.html#home');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await shot(page, `teacher-home-${w.name}`);
    await page.goto('teacher.html#create');
    await page.reload();
    const form = page.getByRole('region', { name: 'New quiz link' });
    await form.getByLabel('Quiz name').fill('Week 4 exam style');
    await form.getByLabel('Course', { exact: true }).selectOption('221');
    await expect(form.getByText('28 questions selected')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, `teacher-create-${w.name}`);
    const list = page.getByRole('region', { name: 'Your quiz links' });
    const card = list.getByRole('listitem').filter({ hasText: 'Week 3 practice' });
    await card.getByRole('button', { name: 'Settings: Week 3 practice' }).click();
    await expect(card.getByRole('group', { name: 'Link settings' })).toBeVisible();
    await card.screenshot({ path: `${DIR}/teacher-quiz-settings-${w.name}.png` });
    const showLink = card.getByRole('button', { name: /Show link/i });
    if (await showLink.count()) {
      await showLink.first().click();
      await shot(page, `teacher-show-link-${w.name}`, false);
      // The Show link view replaced the settings panel; close it and reopen settings.
      await showLink.first().click();
      await card.getByRole('button', { name: 'Settings: Week 3 practice' }).click();
      await expect(card.getByRole('group', { name: 'Link settings' })).toBeVisible();
    }
    await card.getByRole('button', { name: 'Close link: Week 3 practice' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await shot(page, `teacher-close-dialog-${w.name}`, false);
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await form.getByRole('button', { name: 'Create link' }).click();
    await expect(page.getByRole('textbox', { name: 'Quiz link' })).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, `teacher-link-created-${w.name}`);
    await page.context().close();
  }
});

test('teacher: question bank and add question', async ({ browser }, info) => {
  for (const w of WIDTHS) {
    const page = await newPage(browser, info, w);
    const t = await signInTeacher(page, '#questions');
    await seedBankQuestion(t.uid, 'Sara Teacher', titled(`design-bank-${w.name}`, 's9', 'Reverse a word', 'What does the script say?'));
    await seedBankQuestion('other-teacher', 'Omar Other', titled(`design-bank2-${w.name}`, 's9', 'Count the letters', 'How many letters are in the word?'));
    await page.reload();
    await expect(page.getByRole('region', { name: 'All questions' })).toBeVisible();
    await page.getByLabel('Course', { exact: true }).selectOption('221');
    await page.getByLabel('Section', { exact: true }).selectOption('s9');
    await expect(page.getByRole('heading', { name: 'Reverse a word' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Preview: Reverse a word' }).first().click();
    await shot(page, `teacher-questions-${w.name}`);
    await page.goto('teacher.html#add');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const title = page.getByLabel(/Title/);
    if (await title.count()) await title.first().fill('Loop count');
    await shot(page, `teacher-add-question-${w.name}`);
    await page.context().close();
  }
});

test('teacher: student results with concept data', async ({ browser }, info) => {
  for (const w of WIDTHS) {
    const page = await newPage(browser, info, w);
    const t = await signInTeacher(page, '#results');
    const quiz = await seedQuiz({
      teacherId: t.uid, name: 'Week 4 practice', questions: builtIn('1A', '1B', '3A', '5A'), questionsPerTry: 4, timeLimitMinutes: 10,
    });
    const rows: [string, number, (0 | 1)[], number][] = [
      ['Rocket Sam', 50, [1, 0, 1, 0], 1], ['Rocket Sam', 30, [1, 1, 0, 0], 2], ['Nova', 25, [0, 1, 1, 1], 2],
      ['Comet Lee', 20, [1, 1, 1, 0], 3], ['نجمة', 12, [0, 0, 0, 1], 0],
    ];
    await admin(async (d) => {
      for (const [nickname, ago, results, stars] of rows) {
        // Content order: 1A, 1B in s3 (Loops), 3A in s4 (Nested loops), 5A in s8 (Lists).
        const counts: Record<string, number> = { s3: 2, s4: 1, s8: 1 };
        const scores: Record<string, number> = { s3: results[0]! + results[1]!, s4: results[2]!, s8: results[3]! };
        await setDoc(doc(d, 'quizzes', quiz, 'attempts', `${ago}`.padStart(32, 'a')), {
          nickname, nicknameKey: nickname.toLowerCase(), status: 'finished', startedAt: Timestamp.fromMillis(Date.now() - ago * 60_000),
          questionCount: 4, sectionCounts: counts, questionIndexes: [0, 1, 2, 3], finishedAt: Timestamp.fromMillis(Date.now() - (ago - 4) * 60_000),
          totalScore: results.reduce<number>((a, b) => a + b, 0), sectionScores: scores, secondsUsed: 240, endedBy: 'student', questionResults: results, stars,
        });
      }
    });
    await page.reload();
    // The nicknames table is on the Students tab of Class details.
    await page.getByRole('tab', { name: 'Students' }).click();
    await expect(page.getByRole('region', { name: 'Nicknames' })).toBeVisible();
    await page.getByRole('button', { name: 'Show tries: Rocket Sam' }).click();
    await shot(page, `teacher-results-${w.name}`);
    await page.context().close();
  }
});

test('teacher: courses and teachers (owner)', async ({ browser }, info) => {
  for (const w of WIDTHS) {
    const page = await newPage(browser, info, w);
    const t = await signInTeacher(page, '#courses', true);
    await seedTeacher({ uid: 'omar-e2e', name: 'Omar Other', email: 'omar@example.com' });
    await seedQuiz({ teacherId: 'omar-e2e', name: 'Omar quiz', label: `omar-221-${w.name}` });
    void t;
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await shot(page, `teacher-courses-${w.name}`);
    await page.goto('teacher.html#teachers');
    await expect(page.getByRole('heading', { name: 'Access requests' })).toBeVisible();
    await shot(page, `teacher-teachers-${w.name}`);
    await page.context().close();
  }
});
