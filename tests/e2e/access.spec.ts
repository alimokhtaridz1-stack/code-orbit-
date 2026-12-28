// Where each kind of account lands on the teacher page, Sign out on every teacher view, and how long a sign-in
// lasts, against the emulator build (npm run test:e2e -- access). Made-up Google accounts only.
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { admin, seedOwner, seedTeacher, signInAs } from './helpers';
import { deleteDoc, doc } from 'firebase/firestore';

const OWNER_ONLY = 'Only the site owner can open Settings.';
const REQUEST_SENT = "Your account is waiting for the site owner's approval. Check back later.";
const TEACHER_PAGES = ['#home', '#create', '#results', '#questions', '#add'];

const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Teacher menu' });
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });

test.describe('landing and sign-out', () => {
  test('the owner lands on Home with Settings, and has Sign out on every teacher and Settings view', async ({ page }, info) => {
    const p = await signInAs(page, { email: mail(info, 'owner'), name: 'Olive Owner' });
    await seedOwner(p.uid);
    await page.reload();
    await expect(h1(page)).toHaveText('Home');
    await expect(menu(page).getByRole('link')).toHaveText(['Home', 'Quiz links', 'Questions', 'My classes', 'Homework', 'Settings']);
    for (const hash of [...TEACHER_PAGES, '#teachers', '#courses']) {
      await page.goto(`teacher.html${hash}`);
      await expect(menu(page)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    }
    await expect(page.getByRole('heading', { name: 'Courses', level: 2 })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(h1(page)).toHaveText('Teacher sign-in');
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  });

  test('an approved teacher lands on Home without Settings; Settings links show nothing privileged', async ({ page }, info) => {
    const p = await signInAs(page, { email: mail(info, 'tess'), name: 'Tess Teacher' });
    await seedTeacher({ ...p, name: 'Tess Teacher' });
    await page.reload();
    await expect(h1(page)).toHaveText('Home');
    await expect(menu(page).getByRole('link')).toHaveText(['Home', 'Quiz links', 'Questions', 'My classes', 'Homework']);
    for (const hash of TEACHER_PAGES) {
      await page.goto(`teacher.html${hash}`);
      await expect(menu(page)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    }
    for (const hash of ['#teachers', '#courses']) {
      await page.goto(`teacher.html${hash}`);
      await expect(page.getByText(OWNER_ONLY)).toBeVisible();
      await expect(menu(page).getByRole('link', { name: 'Settings' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: /Access requests|Teachers|Courses/, level: 2 })).toHaveCount(0);
      await expect(page.getByRole('button', { name: /Approve|Reject|Remove teacher|Add starter courses/ })).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(h1(page)).toHaveText('Teacher sign-in');
  });

  test('signing out with unsaved changes asks first; Stay keeps the work', async ({ page }, info) => {
    const p = await signInAs(page, { email: mail(info, 'uma'), name: 'Uma Unsaved' });
    await seedOwner(p.uid);
    await page.reload();
    await page.goto('teacher.html#courses');
    await page.getByRole('button', { name: 'Add a course' }).click();
    await page.getByLabel('Course name').fill('Unsaved course');
    await page.getByRole('button', { name: 'Sign out' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sign out?' });
    await expect(dialog).toContainText('You have unsaved changes. They will be lost.');
    await dialog.getByRole('button', { name: 'Stay' }).click();
    await expect(page.getByLabel('Course name')).toHaveValue('Unsaved course');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('dialog', { name: 'Sign out?' }).getByRole('button', { name: 'Sign out' }).click();
    await expect(h1(page)).toHaveText('Teacher sign-in');
  });

  test('pending, rejected and removed accounts land on the right screen, also on a fresh page', async ({ page }, info) => {
    const p = await signInAs(page, { email: mail(info, 'pia'), name: 'Pia Pending' });
    await expect(h1(page)).toHaveText('Ask for access');
    await page.getByRole('button', { name: 'Ask for access' }).click();
    await expect(h1(page)).toHaveText('Waiting for approval');
    await expect(page.getByText(REQUEST_SENT)).toBeVisible();
    await page.goto('teacher.html#teachers');
    await expect(h1(page)).toHaveText('Waiting for approval');
    await expect(menu(page)).toHaveCount(0);

    // Rejected (the owner deletes the request): back to asking for access.
    await admin((d) => deleteDoc(doc(d, 'teacherRequests', p.uid)));
    await page.reload();
    await expect(h1(page)).toHaveText('Ask for access');
    await expect(menu(page)).toHaveCount(0);

    // Approved, then removed: a fresh page asks for access again, with no teacher menu.
    await seedTeacher({ ...p, name: 'Pia Pending' });
    await page.goto('teacher.html#home');
    await expect(h1(page)).toHaveText('Home');
    await admin((d) => deleteDoc(doc(d, 'teachers', p.uid)));
    await page.reload();
    await expect(h1(page)).toHaveText('Ask for access');
    await expect(menu(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  });

  test('signed out: the sign-in card on every teacher address', async ({ page }) => {
    for (const hash of ['', ...TEACHER_PAGES, '#teachers', '#courses']) {
      await page.goto(`teacher.html${hash}`);
      await expect(h1(page)).toHaveText('Teacher sign-in');
      await expect(page.getByRole('region', { name: 'Sign in' })).toBeVisible();
      await expect(menu(page)).toHaveCount(0);
    }
  });
});

test.describe('how long a sign-in lasts', () => {
  test('a reload and a new tab keep the sign-in; Sign out in one tab signs out the others; another browser starts signed out', async ({ page, context, browser }, info) => {
    const p = await signInAs(page, { email: mail(info, 'rhea'), name: 'Rhea Reload' });
    await seedTeacher({ ...p, name: 'Rhea Reload' });
    await page.reload();
    await expect(h1(page)).toHaveText('Home');
    await page.reload();
    await expect(h1(page)).toHaveText('Home');

    // The sign-in is kept on this browser, so a new tab opens signed in.
    const tab = await context.newPage();
    await tab.goto('teacher.html');
    await expect(h1(tab)).toHaveText('Home');

    // Sign out in the new tab: the first tab is signed out too, and stays so after a reload.
    await tab.getByRole('button', { name: 'Sign out' }).click();
    await expect(h1(tab)).toHaveText('Teacher sign-in');
    await expect(h1(page)).toHaveText('Teacher sign-in');
    await page.reload();
    await expect(h1(page)).toHaveText('Teacher sign-in');
    await tab.close();

    // Another browser (a new profile) is signed out.
    const other = await (await browser.newContext()).newPage();
    await other.goto('teacher.html');
    await expect(h1(other)).toHaveText('Teacher sign-in');
    await other.context().close();
  });
});
