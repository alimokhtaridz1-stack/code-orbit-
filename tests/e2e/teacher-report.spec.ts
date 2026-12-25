// Round 3 Results additions (npm run test:e2e -- teacher-report): the printable/downloadable class
// report and the same-nickname history across the teacher's other links.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { seedFinishedTry, seedQuiz, seedTeacher, signInAs, type TestTeacher } from './helpers';

const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Teacher menu' });

async function signInTeacher(page: Page, info: TestInfo): Promise<TestTeacher> {
  const p = await signInAs(page, { email: mail(info, 'report'), name: 'Ruth Report' });
  await seedTeacher({ ...p, name: 'Ruth Report' });
  await page.goto('teacher.html#results');
  await page.reload();
  await expect(menu(page).getByRole('link', { name: 'Quiz links' })).toHaveAttribute('aria-current', 'page');
  return p;
}

test('class report downloads and prints with the Results numbers; CSV stays separate', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const quiz = await seedQuiz({ teacherId: t.uid, name: 'Report <b>quiz</b>' });
  for (let i = 0; i < 5; i++) {
    await seedFinishedTry(quiz, { nickname: `Kid${i}`, total: 1 + (i % 2), questionResults: [1, 0, (i % 2) as 0 | 1], stars: 0 });
  }
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Class snapshot' })).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download class report' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/class-report-\d{4}-\d{2}-\d{2}\.html$/);
  const html = await readFile((await download.path())!, 'utf8');
  expect(html).toContain('Class snapshot');
  expect(html).toContain('Teach next');
  expect(html).toContain('Concept scores');
  expect(html).toContain('Hardest questions');
  expect(html).toContain('teach again');
  expect(html).not.toContain('Unofficial practice quiz. Not made or approved by Logiscool.');
  expect(html).not.toContain('Report <b>quiz</b>');
  expect(html).toContain('Report &lt;b&gt;quiz&lt;/b&gt;');

  // The CSV downloads are still there, unchanged in name and kind.
  const csvPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download tries CSV' }).click();
  const csv = await csvPromise;
  expect(csv.suggestedFilename()).toMatch(/\.csv$/);
  const csvText = await readFile((await csv.path())!, 'utf8');
  expect(csvText).toContain('Nickname');
  expect(csvText).toContain('Kid0');

  // Print opens the report in a new window with the same content.
  const popupPromise = page.context().waitForEvent('page');
  await page.getByRole('button', { name: 'Print class report' }).click();
  const popup = await popupPromise;
  await expect(popup.getByRole('heading', { name: /Class report:/ })).toBeVisible();
  await expect(popup.getByText('Concept scores')).toBeVisible();
  await popup.screenshot({ path: 'agent2-shots/class-report.png', fullPage: true });
  await popup.close();
});

test('student details show the same nickname on other links, without claiming it is the same student', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const first = await seedQuiz({ teacherId: t.uid, name: 'First link' });
  const second = await seedQuiz({ teacherId: t.uid, name: 'Second link' });
  await seedFinishedTry(first, { nickname: 'Sam', total: 3, questionResults: [1, 1, 1] });
  await seedFinishedTry(second, { nickname: 'Sam', total: 1, questionResults: [1, 0, 0] });
  await seedFinishedTry(second, { nickname: 'Sam', total: 2, questionResults: [1, 1, 0] });
  await page.reload();
  await page.getByLabel('Quiz', { exact: true }).selectOption(first);
  await expect(page.getByRole('heading', { name: 'Class snapshot' })).toBeVisible();

  await page.getByRole('tab', { name: 'Students' }).click();
  await page.getByRole('button', { name: 'Show tries: Sam' }).click();
  const details = page.getByRole('region', { name: 'Tries of Sam' });
  await expect(details.getByText('Same nickname on your other links')).toBeVisible();
  await expect(details.getByText(/may not be the same student/)).toBeVisible();
  await expect(details.getByText('Second link')).toBeVisible();
  await expect(details.getByText(/2 finished tries of 2/)).toBeVisible();
  await expect(details.getByText(/Best 67%/)).toBeVisible();
  await page.screenshot({ path: 'agent2-shots/nickname-history.png', fullPage: true });

  await details.getByRole('button', { name: 'Open results: Second link' }).click();
  await expect(page.getByLabel('Quiz', { exact: true })).toHaveValue(second);
  await expect(page.getByRole('heading', { name: 'Class snapshot' })).toBeVisible();
});
