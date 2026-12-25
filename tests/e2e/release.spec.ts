// Release checks against the emulator build (npm run test:e2e -- release): the privacy page, the notice and page
// refreshes at the clean addresses Hosting serves, what a student page contacts and stores, and one whole flow from owner to deletion.
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { doc, setDoc, Timestamp } from 'firebase/firestore';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { admin, finishQuizNow, readTries, seedOwner, seedQuiz, signInAs } from './helpers';

const NOTICE = 'Unofficial practice quiz. Not made or approved by Logiscool.';
const NOT_READY = 'Not ready for real students.';
const SITE = 'http://127.0.0.1:4173';
/** The emulators the emulator build uses (firebase.json): Firestore and the quiz server (Functions). */
const ALLOWED = new Set([SITE, 'http://127.0.0.1:8080', 'http://127.0.0.1:5001']);

const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Teacher menu' });
const notice = (page: Page) => page.getByText(NOTICE, { exact: true });

async function seedCourses(): Promise<void> {
  await admin(async (d) => {
    for (const c of STARTER_COURSES) {
      await setDoc(doc(d, 'courses', c.id), {
        name: c.name, active: c.active, sections: c.sections.map((s) => ({ id: s.id, title: s.title })),
        createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
      });
    }
  });
}

test.describe('the privacy page', () => {
  test('explains what is saved, who sees it, where, how long and how to ask for deletion; test builds are not ready', async ({ page }) => {
    await page.goto('privacy.html');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText(NOT_READY);
    // The error style: the --bad border and background of the theme, not a plain panel.
    const style = await alert.evaluate((el) => {
      const css = getComputedStyle(el);
      const probe = document.createElement('div');
      probe.style.color = 'var(--bad)';
      probe.style.backgroundColor = 'var(--bad-bg)';
      document.body.append(probe);
      const want = getComputedStyle(probe);
      const out = { border: css.borderInlineStartColor, background: css.backgroundColor, bad: want.color, badBg: want.backgroundColor };
      probe.remove();
      return out;
    });
    expect(style.border).toBe(style.bad);
    expect(style.background).toBe(style.badBg);
    for (const heading of [
      'In short', 'What is saved', 'What is not saved', 'Why it is saved', 'Who can see it', 'The ranking', 'Teachers',
      'On this device', 'Where it is kept', 'How long it is kept', 'Asking for deletion', 'Other services',
    ]) {
      await expect(page.getByRole('heading', { level: 2, name: heading, exact: true })).toBeVisible();
    }
    // Missing details are named, never made up.
    await expect(page.getByText('The site owner has not added this yet.').first()).toBeVisible();
    await expect(page.getByText('the ranking shows your nickname with your star count', { exact: false })).toBeVisible();
    await expect(page.getByText('Added by', { exact: false })).toBeVisible();
    await expect(page.getByText('MyLogiBoard saves your questions and answers so you can continue a try and get your score. After you finish, the teacher who made the quiz can review your answers with you.', { exact: false })).toBeVisible();
    await expect(page.getByText('a small technical note on this device', { exact: false })).toBeVisible();
    await expect(page.getByText('This device remembers your nickname and how many tries you started.', { exact: false })).toBeVisible();
    await expect(page.getByText('It holds only dates and the names of the Firebase parts in use. It does not hold your nickname or answers.', { exact: false })).toBeVisible();
    await expect(page.getByText('Not you?', { exact: false }).first()).toBeVisible();
    // The host: Firebase Hosting, run by Google (no other host is named), said once.
    await expect(page.getByText('Google provides the website hosting, Firebase and teacher sign-in', { exact: false })).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText('GitHub');
    await expect(notice(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('is linked from the student Start page and the teacher sign-in page', async ({ page }) => {
    const id = await seedQuiz();
    await page.goto(`./?quiz=${encodeURIComponent(id)}`);
    await page.getByRole('link', { name: 'Privacy', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy');
    await page.goto('teacher.html');
    await page.getByRole('link', { name: 'Privacy notice' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy');
  });
});

test('every page omits the old footer and works after a refresh, at the clean addresses Hosting serves', async ({ page }) => {
  const id = await seedQuiz();
  const pages: [string, string, string][] = [
    ['./', '/', 'Open your quiz link'],
    [`./?quiz=${encodeURIComponent(id)}`, '/', 'Start'],
    ['teacher.html', '/teacher', 'Teacher sign-in'],
    ['teacher.html#results', '/teacher', 'Teacher sign-in'],
    ['privacy.html', '/privacy', 'Privacy'],
  ];
  for (const [path, at, title] of pages) {
    await page.goto(path);
    expect(new URL(page.url()).pathname, path).toBe(at);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(notice(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(notice(page)).toHaveCount(0);
  }
});

test('a whole student quiz contacts only the site and the emulators, and stores only its own key', async ({ browser }) => {
  const id = await seedQuiz({ showAnswers: true });
  const context = await browser.newContext();
  const contacted = new Set<string>();
  context.on('request', (r) => {
    const url = r.url();
    if (!url.startsWith('data:') && !url.startsWith('blob:')) contacted.add(new URL(url).origin);
  });
  const page = await context.newPage();
  await page.goto(`./?quiz=${encodeURIComponent(id)}`);
  await page.getByLabel('Nickname').fill('Quiet Fox');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1 of 3' })).toBeVisible({ timeout: 30_000 });
  for (let i = 0; i < 3; i++) {
    await page.getByRole('radio', { name: '4' }).check();
    if (i < 2) await page.getByRole('button', { name: 'Next' }).click();
  }
  await finishQuizNow(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
  await expect(page.locator('.save-state')).toHaveText('Saved', { timeout: 30_000 });

  expect([...contacted].filter((o) => !ALLOWED.has(o))).toEqual([]);
  expect(contacted.has(SITE)).toBe(true);
  const stored = await page.evaluate(async () => ({
    keys: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    databases: (await indexedDB.databases()).map((d) => d.name),
    cookie: document.cookie,
  }));
  expect(stored.keys).toEqual([`code-orbit:quiz:${id}`]);
  expect(stored.session).toEqual([]);
  expect(stored.cookie).toBe('');
  // Firebase's own small record of the days it was used (named on the privacy page). Nothing else.
  expect(stored.databases.filter((name) => name !== 'firebase-heartbeat-database')).toEqual([]);
  expect(await context.cookies()).toEqual([]);
  await context.close();
});

test('the whole flow: owner approves a teacher, who adds a question and a link; a student tries 3 times; the teacher sees and deletes the tries', async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  await seedCourses();
  const title = `Release ${info.project.name} ${info.testId.replace(/[^a-z0-9]/gi, '').slice(-8)}`;

  // A new teacher asks for access.
  const teacherContext = await browser.newContext();
  const teacher = await teacherContext.newPage();
  await signInAs(teacher, { email: mail(info, 'tess'), name: 'Tess Teacher' });
  await teacher.getByRole('button', { name: 'Ask for access' }).click();
  await expect(teacher.getByText("Your account is waiting for the site owner's approval. Check back later.")).toBeVisible();

  // The owner (made an owner in the Firebase console) approves the request.
  const owner = await signInAs(page, { email: mail(info, 'olive'), name: 'Olive Owner' }, 'teacher.html#teachers');
  await seedOwner(owner.uid);
  await page.reload();
  const request = page.getByRole('listitem').filter({ hasText: mail(info, 'tess') });
  await request.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('dialog', { name: 'Approve this teacher?' }).getByRole('button', { name: 'Approve' }).click();
  await expect(page.locator('[role="status"]:not(:empty)').first()).toHaveText('Tess Teacher can now use the teacher pages.');

  // The teacher adds a question.
  await teacher.getByRole('button', { name: 'Check again' }).click();
  await expect(menu(teacher).getByRole('link', { name: 'Home', exact: true })).toBeVisible();
  await teacher.goto('teacher.html#add');
  await teacher.reload();
  const form = teacher.locator('form.question-form');
  await form.getByLabel('Course').selectOption({ label: '221 - Blox Advanced fast' });
  await form.getByLabel('Section').selectOption({ label: 'Mix' });
  await form.getByLabel('Title', { exact: true }).fill(title);
  await form.getByRole('radio', { name: 'Fixed question' }).check();
  await form.getByRole('radio', { name: 'Choose one' }).check();
  await form.getByLabel('Question', { exact: true }).fill('Which word is a colour?');
  await form.getByLabel('Explanation').fill('Blue is a colour.');
  await form.getByLabel('Choice 1', { exact: true }).fill('Blue');
  await form.getByLabel('Choice 2', { exact: true }).fill('Table');
  await form.getByRole('radio', { name: 'Choice 1 is correct' }).check();
  await form.getByRole('button', { name: 'Save question' }).click();
  await expect(form.getByRole('status').filter({ hasText: 'The question was saved.' })).toBeVisible();

  // The teacher makes a link with only that question.
  await teacher.goto('teacher.html#create');
  await teacher.reload();
  const newLink = teacher.getByRole('region', { name: 'New quiz link' });
  await newLink.getByLabel('Quiz name').fill('Release quiz');
  await newLink.getByLabel('Course', { exact: true }).selectOption({ label: '221 - Blox Advanced fast' });
  await newLink.getByRole('button', { name: 'Clear all' }).click();
  await teacher.getByRole('group', { name: 'Questions', exact: true }).getByRole('listitem').filter({ hasText: title }).getByRole('checkbox').check();
  await expect(newLink.getByText('1 question selected', { exact: true })).toBeVisible();
  await newLink.getByRole('button', { name: 'Create link' }).click();
  const linkBox = teacher.getByRole('textbox', { name: 'Quiz link' });
  await expect(linkBox).toBeVisible({ timeout: 30_000 });
  const link = await linkBox.inputValue();
  expect(link).toMatch(/^http:\/\/127\.0\.0\.1:4173\/\?quiz=/);
  const quizId = new URL(link).searchParams.get('quiz')!;

  // A student finishes the quiz, then retries twice.
  const studentContext = await browser.newContext();
  const student = await studentContext.newPage();
  await student.goto(link);
  await student.getByLabel('Nickname').fill('Rocket Kid');
  await student.getByRole('button', { name: 'Start quiz' }).click();
  for (let round = 0; round < 3; round++) {
    await expect(student.getByRole('heading', { name: 'Question 1 of 1' })).toBeVisible({ timeout: 30_000 });
    await expect(student.getByText('Which word is a colour?')).toBeVisible();
    if (round !== 1) await student.getByRole('radio', { name: 'Blue' }).check();
    await finishQuizNow(student);
    await expect(student.getByRole('heading', { level: 1 })).toHaveText('Quiz finished');
    await expect(student.locator('.save-state')).toHaveText('Saved', { timeout: 30_000 });
    if (round < 2) await student.getByRole('button', { name: 'Try the quiz again' }).first().click();
  }
  await expect.poll(async () => (await readTries(quizId)).filter((t) => t.status === 'finished').length).toBe(3);

  // The teacher sees 3 tries, then deletes them.
  await teacher.goto('teacher.html#results');
  await teacher.reload();
  await teacher.getByLabel('Quiz', { exact: true }).selectOption({ label: 'Release quiz' });
  const stat = (label: string) => teacher.locator('.snapshot-grid div').filter({ has: teacher.getByText(label, { exact: true }) }).locator('dd').first();
  await expect(stat('Finished tries')).toHaveText('3');
  await teacher.getByRole('tab', { name: 'Students' }).click();
  const row = teacher.getByRole('region', { name: 'Nicknames' }).getByRole('row').filter({ has: teacher.getByRole('cell', { name: 'Rocket Kid', exact: true }) });
  await expect(row.getByRole('cell').nth(1)).toHaveText('3');
  await row.getByRole('button', { name: 'Show tries: Rocket Kid' }).click();
  await teacher.getByRole('region', { name: 'Tries of Rocket Kid' }).getByRole('button', { name: 'Delete all tries of Rocket Kid' }).click();
  await teacher.getByRole('dialog', { name: 'Delete this nickname\'s tries?' }).getByRole('button', { name: 'Delete tries' }).click();
  await expect(teacher.getByText('The tries of Rocket Kid were deleted.')).toBeVisible({ timeout: 30_000 });
  await expect(row).toHaveCount(0);
  expect(await readTries(quizId)).toHaveLength(0);

  await studentContext.close();
  await teacherContext.close();
});
