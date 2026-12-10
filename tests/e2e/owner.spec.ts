// Teacher sign-in, access requests and the owner's Settings pages against the emulator build
// (npm run test:e2e -- owner). Every test uses its own made-up Google accounts, because tests run in parallel.
import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { STARTER_SECTIONS, type Course } from '../../src/quiz/courses';
import { fixedQuestion, readDoc, seedFinishedTry, seedOwner, seedQuiz, seedTeacher, signInAs, type TestTeacher } from './helpers';

const NOTICE = 'Unofficial practice quiz. Not made or approved by Logiscool.';
const NOT_LOGISCOOL = 'Not a Logiscool login. Never use your Logiscool password here.';
const POPUPS = 'If no Google window opened, your browser may have blocked pop-ups. Allow pop-ups for this site, then try again.';
const REQUEST_SENT = "Your account is waiting for the site owner's approval. Check back later.";
const ACCESS_ENDED = 'Your teacher access has ended. Ask the site owner if you think this is a mistake.';
const OWNER_ONLY = 'Only the site owner can open Settings.';
const REMOVE_WARNING = 'Their access ends now and their open quiz links close. Their questions, quizzes and results are kept. If they know the teacher code, change it.';
const FIRESTORE = '**/google.firestore.v1.Firestore/**';

const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Teacher menu' });
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Page tabs' });
const status = (page: Page) => page.locator('[role="status"]:not(:empty)').first();

async function newPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

/** Signs in and makes this person an owner, as the trainer does in the Firebase console. */
async function signInOwner(page: Page, info: TestInfo, path = 'teacher.html'): Promise<TestTeacher> {
  const p = await signInAs(page, { email: mail(info, 'owner'), name: 'Olive Owner' }, path);
  await seedOwner(p.uid);
  await page.reload();
  await expect(menu(page).getByRole('link', { name: 'Settings' })).toBeVisible();
  return p;
}

async function signInTeacher(page: Page, info: TestInfo, who: string, name: string, path = 'teacher.html'): Promise<TestTeacher> {
  const p = await signInAs(page, { email: mail(info, who), name }, path);
  await seedTeacher({ ...p, name });
  await page.reload();
  await expect(menu(page).getByRole('link', { name: 'Home' })).toBeVisible();
  return { ...p, name };
}

/** The card or row on a Settings page that shows this email. */
const card = (page: Page, text: string) => page.getByRole('listitem').filter({ hasText: text });

test.describe('sign-in', () => {
  test('warns that it is not a Logiscool login, explains pop-ups only after a failure and links to privacy; Sign out works', async ({ page }, info) => {
    await page.goto('teacher.html');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Teacher sign-in');
    await expect(page.getByText(NOT_LOGISCOOL)).toBeVisible();
    await expect(page.getByText(POPUPS)).toHaveCount(0); // shown only after the Google window fails (signin-page.spec.ts)
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Privacy notice' })).toHaveAttribute('href', 'privacy.html');
    await expect(page.getByText(NOTICE, { exact: true })).toBeVisible();

    await signInAs(page, { email: mail(info, 'new'), name: 'Nora New' });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ask for access');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Teacher sign-in');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Teacher sign-in');
  });

  test('a new user copies their user ID, asks for access, cancels and sees their status; no teacher data', async ({ page, context }, info) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const p = await signInAs(page, { email: mail(info, 'new'), name: 'Nora New' });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ask for access');
    await expect(page.getByText("You don't have teacher access yet.")).toBeVisible();
    await expect(page.locator('main')).not.toContainText(/Firebase|console|setup|setting up/i);
    await expect(page.getByTestId('user-id')).toHaveText(p.uid);
    await page.getByRole('button', { name: 'Copy user ID' }).click();
    await expect(page.getByText('User ID copied.')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(p.uid);
    await expect(menu(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Ask for access' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Waiting for approval');
    await expect(page.getByText(REQUEST_SENT)).toBeVisible();
    await expect(page.getByText(`You are signed in as ${mail(info, 'new')}.`)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(page.getByTestId('user-id')).toHaveText(p.uid); // small, without instructions
    await expect(page.locator('main')).not.toContainText(/Firebase|console|setup|setting up/i);
    expect((await readDoc(`teacherRequests/${p.uid}`))?.email).toBe(mail(info, 'new'));
    await page.reload();
    await expect(page.getByText(REQUEST_SENT)).toBeVisible();

    // Teacher pages stay closed while waiting.
    for (const hash of ['#home', '#teachers', '#courses', '#create']) {
      await page.goto(`teacher.html${hash}`);
      await expect(page.getByText(REQUEST_SENT)).toBeVisible();
      await expect(menu(page)).toHaveCount(0);
    }

    await page.getByRole('button', { name: 'Cancel request' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ask for access');
    await expect(page.getByRole('button', { name: 'Ask for access' })).toBeVisible();
    expect(await readDoc(`teacherRequests/${p.uid}`)).toBeUndefined();
  });
});

test.describe('owner', () => {
  test('approves and rejects requests; a removed teacher loses access but their data stays', async ({ page, browser }, info) => {
    const applicant = await newPage(browser);
    const a = await signInAs(applicant, { email: mail(info, 'amal'), name: 'Amal Applicant' });
    await applicant.getByRole('button', { name: 'Ask for access' }).click();
    await expect(applicant.getByText(REQUEST_SENT)).toBeVisible();
    const rejected = await newPage(browser);
    const r = await signInAs(rejected, { email: mail(info, 'rex'), name: 'Rex Rejected' });
    await rejected.getByRole('button', { name: 'Ask for access' }).click();
    await expect(rejected.getByText(REQUEST_SENT)).toBeVisible();

    const me = await signInOwner(page, info, 'teacher.html#teachers');
    await expect(tabs(page).getByRole('link', { name: 'Teachers' })).toHaveAttribute('aria-current', 'page');
    const request = card(page, mail(info, 'amal'));
    await expect(request).toContainText('Amal Applicant');
    await request.getByRole('button', { name: 'Approve' }).click();
    const approveDialog = page.getByRole('dialog', { name: 'Approve this teacher?' });
    await expect(approveDialog).toContainText('Amal Applicant');
    await expect(approveDialog).toContainText(mail(info, 'amal'));
    await approveDialog.getByRole('button', { name: 'Approve' }).click();
    await expect(status(page)).toHaveText('Amal Applicant can now use the teacher pages.');
    expect((await readDoc(`teachers/${a.uid}`))?.approvedBy).toBe(me.uid);

    const reject = card(page, mail(info, 'rex'));
    await reject.getByRole('button', { name: 'Reject' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Rex Rejected');
    await dialog.getByRole('button', { name: 'Reject request' }).click();
    await expect(status(page)).toHaveText('The request was rejected.');
    await expect(page.locator('.live-messages')).toBeFocused(); // the Reject button is gone
    await expect(card(page, mail(info, 'rex'))).toHaveCount(0);
    expect(await readDoc(`teacherRequests/${r.uid}`)).toBeUndefined();

    await applicant.getByRole('button', { name: 'Check again' }).click();
    await expect(menu(applicant).getByRole('link', { name: 'Home' })).toBeVisible();
    await expect(menu(applicant).getByRole('link', { name: 'Settings' })).toHaveCount(0);
    await rejected.getByRole('button', { name: 'Check again' }).click();
    await expect(rejected.getByRole('button', { name: 'Ask for access' })).toBeVisible();

    const quizId = await seedQuiz({ teacherId: a.uid, name: 'Amal quiz' });
    await page.getByRole('button', { name: 'Refresh' }).click();
    const teacher = card(page, mail(info, 'amal'));
    await expect(teacher).toContainText('Amal quiz');
    await teacher.getByRole('button', { name: 'Remove teacher' }).click();
    await expect(dialog).toContainText(REMOVE_WARNING);
    await dialog.getByRole('button', { name: 'Remove teacher' }).click();
    await expect(status(page)).toHaveText('Amal Applicant was removed.');
    expect(await readDoc(`teachers/${a.uid}`)).toBeUndefined();
    // The marker stops the teacher code from adding them back (only the owner can).
    expect((await readDoc(`removedTeachers/${a.uid}`))?.removedBy).toBe(me.uid);
    // Their open link was closed with the removal; it is still listed.
    const removedCard = page.getByRole('region', { name: 'Quizzes of removed teachers' }).getByRole('listitem').filter({ hasText: a.uid });
    await expect(removedCard).toContainText('1 quiz · 0 open');
    await removedCard.locator('summary').click();
    await expect(removedCard.getByRole('listitem').filter({ hasText: 'Amal quiz' })).toContainText('Closed');
    await expect(page.getByText('Their links stay open until you close them.')).toHaveCount(0);

    // The teacher's page checks access again when the tab becomes active.
    await applicant.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(applicant.getByText(ACCESS_ENDED)).toBeVisible();
    await expect(applicant.getByText('Ask the site owner for access.')).toHaveCount(0);
    // No teacher code form on the access-ended screen.
    await expect(applicant.getByRole('region', { name: 'Have a teacher code?' })).toHaveCount(0);
    await expect(menu(applicant)).toHaveCount(0);
    expect(await readDoc(`quizzes/${quizId}`)).toMatchObject({ name: 'Amal quiz', status: 'closed' });
    expect((await readDoc(`quizSummaries/${quizId}`))?.status).toBe('closed');
    // A student opening the link is told it is not available.
    const student = await newPage(browser);
    await student.goto(`./?quiz=${encodeURIComponent(quizId)}`);
    await expect(student.getByText('This quiz is not available. Ask your teacher for a new link.')).toBeVisible();
    await student.context().close();
  });

  test('a removed teacher sees the access message after a refused load', async ({ page, browser }, info) => {
    const t = await signInTeacher(page, info, 'tara', 'Tara Teacher');
    const owner = await newPage(browser);
    await signInOwner(owner, info, 'teacher.html#teachers');
    await card(owner, t.email).getByRole('button', { name: 'Remove teacher' }).click();
    await owner.getByRole('dialog').getByRole('button', { name: 'Remove teacher' }).click();
    await expect(status(owner)).toHaveText('Tara Teacher was removed.');
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.getByText(ACCESS_ENDED)).toBeVisible();
  });

  test('teachers do not see Settings and cannot use its links', async ({ page }, info) => {
    await signInTeacher(page, info, 'tom', 'Tom Teacher');
    await expect(menu(page).getByRole('link')).toHaveText(['Home', 'Quiz links', 'Questions']);
    for (const hash of ['#teachers', '#courses']) {
      await page.goto(`teacher.html${hash}`);
      await expect(page.getByText(OWNER_ONLY)).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Access requests' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Add starter courses' })).toHaveCount(0);
    }
  });

  test('before removing, the owner sees the warning and the quiz names and status, and can close links; no questions or results', async ({ page, browser }, info) => {
    const other = await newPage(browser);
    const t = await signInTeacher(other, info, 'tess', 'Tess Teacher');
    const open = await seedQuiz({ teacherId: t.uid, name: 'Tess open quiz', questions: [fixedQuestion('secretq', 's1', { prompt: 'Secret prompt text' })] });
    await seedQuiz({ teacherId: t.uid, name: 'Tess closed quiz', status: 'closed' });
    await seedFinishedTry(open, { nickname: 'Zed9', total: 1, questionResults: [1] });

    await signInOwner(page, info, 'teacher.html#teachers');
    const teacher = card(page, t.email);
    await teacher.locator('summary').click();
    await expect(teacher).toContainText('Tess open quiz');
    await expect(teacher.getByRole('listitem').filter({ hasText: 'Tess open quiz' })).toContainText('Open');
    await expect(teacher.getByRole('listitem').filter({ hasText: 'Tess closed quiz' })).toContainText('Closed');
    await expect(teacher.getByRole('link')).toHaveCount(0);
    await expect(page.getByText('Zed9')).toHaveCount(0);
    await expect(page.getByText('Secret prompt text')).toHaveCount(0);

    await teacher.getByRole('button', { name: 'Remove teacher' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(REMOVE_WARNING);
    await expect(dialog).toContainText('Tess open quiz');
    await expect(dialog).toContainText('Tess closed quiz');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await readDoc(`teachers/${t.uid}`)).toBeDefined();

    await teacher.getByRole('button', { name: 'Close link: Tess open quiz' }).click();
    await expect(dialog).toContainText('Students cannot start new tries. Tries already started can still be finished.');
    await dialog.getByRole('button', { name: 'Close link' }).click();
    await expect(status(page)).toHaveText('The link was closed.');
    expect((await readDoc(`quizzes/${open}`))?.status).toBe('closed');
    expect((await readDoc(`quizSummaries/${open}`))?.status).toBe('closed');
    await expect(teacher.getByRole('button', { name: /Close link/ })).toHaveCount(0);

    // The owner's own Home has only the owner's quizzes.
    await menu(page).getByRole('link', { name: 'Home' }).click();
    await expect(page.getByText('You have no quiz links yet.')).toBeVisible();
    await expect(page.getByText('Zed9')).toHaveCount(0);
  });
});

test.describe('courses', () => {
  test('starter courses can be added more than once', async ({ page }, info) => {
    await signInOwner(page, info, 'teacher.html#courses');
    // Signing in as the owner adds a starter course that is new in the code (312) by itself, with no click.
    await expect(page.getByRole('heading', { name: '312 - Mix Advanced' })).toBeVisible();
    for (let i = 0; i < 2; i++) {
      await page.getByRole('button', { name: 'Add starter courses' }).click();
      await expect(status(page)).toHaveText('The starter courses are ready.');
    }
    await expect(page.getByRole('heading', { name: '221 - Blox Advanced fast' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '212 - Blox Advanced normal 2' })).toBeVisible();
    // The sections follow the exam concepts, without their IDs.
    const c221 = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: '221 - Blox Advanced fast' }) });
    await expect(c221.locator('.course-sections li')).toHaveText(STARTER_SECTIONS.map((x) => x.title));
  });

  test('the owner adds, renames, reorders and hides a course; IDs stay; nothing can be deleted; quizzes do not change', async ({ page }, info) => {
    const id = `future-${info.project.name}`;
    const name = `Future ${info.project.name}`; // tests in both projects share the course list
    await signInOwner(page, info, 'teacher.html#courses');
    await expect(page.getByRole('button', { name: /delete/i })).toHaveCount(0);

    await page.getByRole('button', { name: 'Add a course' }).click();
    const form = page.getByRole('form', { name: 'New course' });
    // Errors appear next to the fields, and the first one gets focus.
    await form.getByRole('button', { name: 'Save course' }).click();
    await expect(form.getByLabel('Course ID')).toBeFocused();
    await expect(form.getByText(/^The course ID: use 1-\d+ letters, numbers, hyphens or underscores/)).toBeVisible();
    await expect(form.getByText('The course name cannot be empty.')).toBeVisible();
    await expect(form.getByText('The section name cannot be empty.')).toBeVisible();
    await form.getByLabel('Course ID').fill(id);
    await form.getByLabel('Course name').fill(name);
    await form.getByLabel('Section 1 name').fill('Intro');
    await form.getByRole('button', { name: 'Add section' }).click();
    await form.getByLabel('Section 2 name').fill('Loops');
    await form.getByRole('button', { name: 'Save course' }).click();
    await expect(status(page)).toHaveText('The course was saved.');
    const saved = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
    await expect(saved).toContainText(`ID: ${id}`);

    // The same ID cannot be used again.
    await page.getByRole('button', { name: 'Add a course' }).click();
    await form.getByLabel('Course ID').fill(id);
    await form.getByLabel('Course name').fill('Copy');
    await form.getByLabel('Section 1 name').fill('One');
    await form.getByRole('button', { name: 'Save course' }).click();
    await expect(form.getByText('A course with this ID already exists.')).toBeVisible();
    await form.getByRole('button', { name: 'Cancel' }).click();
    // Unsaved changes: cancelling asks first.
    await page.getByRole('dialog', { name: 'Cancel without saving?' }).getByRole('button', { name: 'Discard changes' }).click();

    const course: Course = { id, name, active: true, sections: [{ id: 's1', title: 'Intro' }, { id: 's2', title: 'Loops' }] };
    const quizId = await seedQuiz({ course, questions: [fixedQuestion('fa', 's1'), fixedQuestion('fb', 's2')] });
    const before = await readDoc(`quizzes/${quizId}`);

    await saved.getByRole('button', { name: 'Edit course' }).click();
    const edit = page.getByRole('form', { name: `Edit ${name}` });
    await expect(edit.getByLabel('Course ID')).toHaveCount(0);
    await expect(edit).toContainText(`ID: ${id}`);
    await edit.getByLabel('Course name').fill(`${name} 2`);
    await edit.getByLabel('Section 1 name').fill('Introduction');
    await edit.getByRole('button', { name: 'Move section 2 up' }).click();
    await expect(edit.getByLabel('Section 1 name')).toHaveValue('Loops');
    // Up is now turned off, so the keyboard moves to Down of the same section, and the new order is announced.
    await expect(edit.getByRole('button', { name: 'Move section 1 down' })).toBeFocused();
    await expect(edit.locator('[aria-live="polite"]')).toHaveText('Loops is now section 1 of 2.');
    await edit.getByLabel('Show this course for new quizzes and questions').uncheck();
    await expect(edit.getByRole('button', { name: /remove|delete/i })).toHaveCount(0);
    await edit.getByRole('button', { name: 'Save course' }).click();
    await expect(status(page)).toHaveText('The course was saved.');
    await expect(page.locator('.live-messages')).toBeFocused();

    await page.reload();
    const renamed = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: `${name} 2` }) });
    await expect(renamed.getByText('Hidden', { exact: true })).toBeVisible();
    // Section IDs are not shown: only the titles.
    await expect(renamed.locator('.course-sections li')).toHaveText(['Loops', 'Introduction']);
    await renamed.getByRole('button', { name: 'Edit course' }).click();
    const again = page.getByRole('form', { name: `Edit ${name} 2` });
    await expect(again.getByLabel('Section 1 name')).toHaveValue('Loops');
    await expect(again.getByText(/\bs[12]\b/)).toHaveCount(0);
    await again.getByRole('button', { name: 'Cancel' }).click();
    const doc = await readDoc(`courses/${id}`);
    expect(doc?.sections).toEqual([{ id: 's2', title: 'Loops' }, { id: 's1', title: 'Introduction' }]);
    expect(doc?.active).toBe(false);
    expect(await readDoc(`quizzes/${quizId}`)).toEqual(before);
  });
});

test.describe('pages', () => {
  test('loading and error messages work, and a refresh returns to the same tab', async ({ page }, info) => {
    await signInOwner(page, info, 'teacher.html#courses');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
    await page.reload();
    await expect(tabs(page).getByRole('link', { name: 'Courses' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('button', { name: 'Add starter courses' })).toBeVisible();

    await tabs(page).getByRole('link', { name: 'Teachers' }).click();
    await expect(page.getByRole('heading', { name: 'Access requests' })).toBeVisible();
    // Holds the next load, so the loading message shows.
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    await page.route(FIRESTORE, async (route) => {
      await gate;
      await route.abort().catch(() => undefined);
    });
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.getByText('Loading teachers…')).toBeVisible();
    release();
    await expect(page.getByText('Could not connect. Check your internet and try again.')).toBeVisible({ timeout: 30_000 });
    await page.unroute(FIRESTORE);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Access requests' })).toBeVisible({ timeout: 30_000 });
    await page.reload();
    await expect(tabs(page).getByRole('link', { name: 'Teachers' })).toHaveAttribute('aria-current', 'page');
  });
});
