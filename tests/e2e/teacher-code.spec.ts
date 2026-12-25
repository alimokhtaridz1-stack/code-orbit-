// The teacher code form on the waiting screen, against the emulator build and the Functions emulator
// (npm run test:e2e -- teacher-code). The code is the made-up test value in functions/.secret.local (CI writes it;
// see docs/DEVELOPMENT.md), never a real code. Each test uses its own made-up Google account.
import { existsSync, readFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readDoc, seedOwner, signInAs } from './helpers';

function testCode(): string {
  const file = new URL('../../functions/.secret.local', import.meta.url);
  if (!existsSync(file)) throw new Error('Create functions/.secret.local with a made-up TEACHER_INVITE_CODE (see docs/DEVELOPMENT.md).');
  return (/^TEACHER_INVITE_CODE=(.*)$/m.exec(readFileSync(file, 'utf8'))?.[1] ?? '').trim().replace(/^["']|["']$/g, '');
}
const CODE = testCode();
const REQUEST_SENT = "Your account is waiting for the site owner's approval. Check back later.";
const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Teacher menu' });
const form = (page: Page) => page.getByRole('region', { name: 'Have a teacher code?' });

test('the waiting screen has the code form: a wrong code says how many tries are left, the right one opens the teacher pages', async ({ page }, info) => {
  const me = await signInAs(page, { email: mail(info, 'coder'), name: 'Cody Coder' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ask for access');
  await expect(form(page)).toBeVisible();
  await page.getByRole('button', { name: 'Ask for access' }).click();
  await expect(page.getByText(REQUEST_SENT)).toBeVisible();
  await expect(form(page).getByText('Enter your teacher code to start now.')).toBeVisible();

  const box = form(page).getByLabel('Teacher code');
  await expect(box).toHaveAttribute('type', 'password');
  await expect(box).toHaveAttribute('autocomplete', 'off');
  const eye = form(page).getByRole('button', { name: 'Show code' });
  await eye.click();
  await expect(box).toHaveAttribute('type', 'text');
  await form(page).getByRole('button', { name: 'Hide code' }).click();
  await expect(box).toHaveAttribute('type', 'password');

  await box.fill(`${CODE}-wrong`);
  await form(page).getByRole('button', { name: 'Use code' }).click();
  // Every browser test calls from 127.0.0.1, so the desktop and phone runs share one network counter (5 tries).
  // In CI the Functions emulator can take over 15 s to start this call while it works through the triggers of other
  // tests' tries (the page shows "Checking…" meanwhile), so the wait is longer than the default.
  await expect(form(page).getByRole('alert')).toHaveText(/^That code is not right\. You have [1-4] (try|tries) left\.$/, { timeout: 45_000 });
  await expect(box).toHaveValue('');
  await expect(menu(page)).toHaveCount(0);
  // The code never reaches the page.
  expect(await page.content()).not.toContain(CODE);

  await box.fill(CODE);
  await form(page).getByRole('button', { name: 'Use code' }).click();
  await expect(menu(page).getByRole('link', { name: 'Home', exact: true })).toBeVisible({ timeout: 45_000 });
  expect(new URL(page.url()).hash).toBe('#home');
  const saved = await readDoc(`teachers/${me.uid}`);
  expect(saved?.approvedBy).toBe('invite-code');
  expect(saved?.name).toBe('Cody Coder');
  expect(await readDoc(`teacherRequests/${me.uid}`)).toBeUndefined();
  await page.reload();
  await expect(menu(page).getByRole('link', { name: 'Home', exact: true })).toBeVisible();
});

test('the owner sees who was approved with the code', async ({ browser }, info) => {
  const teacher = await (await browser.newContext()).newPage();
  const t = await signInAs(teacher, { email: mail(info, 'codeteacher'), name: 'Tia Code' });
  await form(teacher).getByLabel('Teacher code').fill(CODE);
  await form(teacher).getByRole('button', { name: 'Use code' }).click();
  await expect(menu(teacher).getByRole('link', { name: 'Home', exact: true })).toBeVisible();
  expect((await readDoc(`teachers/${t.uid}`))?.approvedBy).toBe('invite-code');

  const owner = await (await browser.newContext()).newPage();
  const o = await signInAs(owner, { email: mail(info, 'owner'), name: 'Olive Owner' }, 'teacher.html#teachers');
  await seedOwner(o.uid);
  await owner.reload();
  const card = owner.getByRole('listitem').filter({ hasText: t.email });
  await expect(card.getByText(/^Approved with the code /)).toBeVisible();
});
