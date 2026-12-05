// The teacher's Questions pages (Question bank, Add question) against the emulator build (npm run test:e2e -- questions).
// Every test uses its own made-up Google account, because tests run in parallel. Pictures are served by
// route interception, so no picture files are needed in the site.
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { deleteDoc, doc, setDoc, Timestamp } from 'firebase/firestore';
import type { QuestionDef } from '../../src/quiz/content';
import { STARTER_COURSES, type Course } from '../../src/quiz/courses';
import { TEMPLATES } from '../../src/quiz/templates/registry';
import { admin, fixedQuestion, readDoc, seedTeacher, signInAs, type TestTeacher } from './helpers';

const ACCESS_ENDED = 'Your teacher access has ended. Ask the site owner if you think this is a mistake.';
const SAVED = 'The question was saved.';
const VALUES_CHANGE = 'Values change for each student.';
const FUTURE: Course = {
  id: 'future-e2e', name: 'Future course', active: true,
  sections: [{ id: 'fa', title: 'Getting started' }, { id: 'fb', title: 'Text and words' }],
};

const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Teacher menu' });
const form = (page: Page) => page.locator('form.question-form');
const mine = (page: Page) => page.getByRole('region', { name: 'My questions' });
const all = (page: Page) => page.getByRole('region', { name: 'All questions' });
const card = (page: Page, title: string) => mine(page).getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const allCard = (page: Page, title: string) => all(page).getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const bankLink = (page: Page) => page.getByRole('link', { name: 'Question bank' });
/** The bank opens on All questions, where other tests' questions appear too; this shows only the teacher's own. */
const showMine = (page: Page) => page.getByLabel('Show', { exact: true }).selectOption({ label: 'My questions' });

async function seedCourses(): Promise<void> {
  await admin(async (d) => {
    for (const c of [...STARTER_COURSES, FUTURE]) {
      await setDoc(doc(d, 'courses', c.id), {
        name: c.name, active: c.active, sections: c.sections.map((s) => ({ id: s.id, title: s.title })),
        createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
      });
    }
  });
}

async function signInTeacher(page: Page, info: TestInfo, who = 'quinn', path = 'teacher.html#add', name = 'Quinn Questions'): Promise<TestTeacher> {
  await seedCourses();
  const p = await signInAs(page, { email: mail(info, who), name }, path);
  await seedTeacher({ ...p, name });
  await page.reload();
  await expect(menu(page).getByRole('link', { name: 'Questions' })).toHaveAttribute('aria-current', 'page');
  return p;
}

/** The saved question documents of this teacher, read with the rules off. */
async function savedQuestions(uid: string): Promise<{ id: string; courseId: string; sectionId: string; q: Record<string, any> }[]> {
  return admin(async (d) => {
    const { collection, getDocs, query, where } = await import('firebase/firestore');
    const snap = await getDocs(query(collection(d, 'questions'), where('teacherId', '==', uid)));
    return snap.docs.map((s) => ({ id: s.id, courseId: s.get('courseId'), sectionId: s.get('sectionId'), q: JSON.parse(s.get('contentJson')) }));
  });
}

async function startFixed(page: Page, type: 'Choose one' | 'Choose all' | 'Type an answer' | 'Put in order', title: string) {
  const f = form(page);
  await f.getByLabel('Course').selectOption({ label: '221 - Blox Advanced fast' });
  await f.getByLabel('Section').selectOption({ label: 'Mix' });
  await f.getByLabel('Title', { exact: true }).fill(title);
  await f.getByRole('radio', { name: 'Fixed question' }).check();
  await f.getByRole('radio', { name: type }).check();
  await f.getByLabel('Question', { exact: true }).fill(`Prompt for ${title}`);
  await f.getByLabel('Explanation').fill(`Because of ${title}.`);
}

const save = (page: Page) => form(page).getByRole('button', { name: 'Save question' }).click();
const savedNote = (page: Page) => form(page).getByRole('status').filter({ hasText: SAVED });

async function fillChoices(f: Locator, texts: string[], kind: 'Choice' | 'Item') {
  for (let i = 0; i < texts.length; i++) {
    if (await f.getByLabel(`${kind} ${i + 1}`, { exact: true }).count() === 0) {
      await f.getByRole('button', { name: kind === 'Choice' ? 'Add choice' : 'Add item' }).click();
    }
    await f.getByLabel(`${kind} ${i + 1}`, { exact: true }).fill(texts[i]!);
  }
}

test.describe('fixed questions', () => {
  const cases = [
    {
      type: 'Choose one' as const, answerType: 'single',
      fill: async (f: Locator) => {
        await fillChoices(f, ['Red', 'Green', 'Blue'], 'Choice');
        await f.getByRole('radio', { name: 'Choice 2 is correct' }).check();
      },
      check: async (preview: Locator) => {
        await expect(preview.getByRole('radio')).toHaveCount(3);
        await expect(preview.getByRole('region', { name: 'Answer' })).toContainText('Green');
      },
    },
    {
      type: 'Choose all' as const, answerType: 'multiple',
      fill: async (f: Locator) => {
        await fillChoices(f, ['Cat', 'Dog', 'Rock'], 'Choice');
        await f.getByRole('checkbox', { name: 'Choice 1 is correct' }).check();
        await f.getByRole('checkbox', { name: 'Choice 2 is correct' }).check();
      },
      check: async (preview: Locator) => {
        await expect(preview.getByRole('checkbox')).toHaveCount(3);
        await expect(preview.getByRole('region', { name: 'Answer' })).toContainText('Cat');
        await expect(preview.getByRole('region', { name: 'Answer' })).toContainText('Dog');
      },
    },
    {
      type: 'Type an answer' as const, answerType: 'text',
      fill: async (f: Locator) => {
        await f.getByLabel('Accepted answer 1', { exact: true }).fill('ten');
        await f.getByRole('button', { name: 'Add accepted answer' }).click();
        await f.getByLabel('Accepted answer 2', { exact: true }).fill('10');
      },
      check: async (preview: Locator) => {
        await expect(preview.getByRole('textbox')).toBeVisible();
        await expect(preview.getByRole('region', { name: 'Answer' })).toContainText('ten');
      },
    },
    {
      type: 'Put in order' as const, answerType: 'order',
      fill: async (f: Locator) => {
        await fillChoices(f, ['Third', 'First', 'Second'], 'Item');
        // Moves "Third" to the end, so the saved order is First, Second, Third.
        await f.getByRole('button', { name: 'Move item 1 down' }).click();
        await f.getByRole('button', { name: 'Move item 2 down' }).click();
        await expect(f.getByLabel('Item 1', { exact: true })).toHaveValue('First');
        await expect(f.getByLabel('Item 3', { exact: true })).toHaveValue('Third');
      },
      check: async (preview: Locator) => {
        await expect(preview.getByRole('region', { name: 'Answer' })).toContainText(/First.*Second.*Third/s);
      },
    },
  ];

  for (const c of cases) {
    test(`${c.type}: create, save twice, preview, edit, duplicate and delete`, async ({ page }, info) => {
      const t = await signInTeacher(page, info);
      const f = form(page);
      await expect(f.getByRole('heading', { name: 'New question' })).toBeVisible();
      await startFixed(page, c.type, `${c.type} question`);
      await c.fill(f);
      // No sideways scrolling, also at phone width.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

      await f.getByRole('button', { name: 'Preview' }).click();
      const preview = f.locator('.preview');
      await expect(preview.getByText(`Prompt for ${c.type} question`)).toBeVisible();
      await c.check(preview);
      await expect(preview.getByText(VALUES_CHANGE)).toHaveCount(0);

      await save(page);
      await expect(savedNote(page)).toBeVisible();
      // A second click updates the same question.
      await f.getByLabel('Title', { exact: true }).fill(`${c.type} question v2`);
      await save(page);
      await expect(savedNote(page)).toBeVisible();
      await expect.poll(async () => (await savedQuestions(t.uid)).map((s) => s.q.title)).toEqual([`${c.type} question v2`]);
      const [first] = await savedQuestions(t.uid);
      expect(first!.courseId).toBe('221');
      expect(first!.sectionId).toBe('s9');
      expect(first!.q.kind).toBe('fixed');
      expect(first!.q.fixed.answerType).toBe(c.answerType);

      // My questions: preview, edit, duplicate, delete.
      await bankLink(page).click();
      await showMine(page);
      const item = card(page, `${c.type} question v2`);
      await expect(item).toBeVisible();
      await item.getByRole('button', { name: 'Preview' }).click();
      await expect(item.getByText(`Prompt for ${c.type} question`)).toBeVisible();
      await c.check(item.locator('.preview'));

      await item.getByRole('button', { name: 'Edit' }).click();
      await expect(f.getByRole('heading', { name: 'Edit question' })).toBeVisible();
      await expect(f.getByLabel('Question', { exact: true })).toHaveValue(`Prompt for ${c.type} question`);
      await f.getByLabel('Title', { exact: true }).fill(`${c.type} edited`);
      await save(page);
      await expect(savedNote(page)).toBeVisible();
      await expect(card(page, `${c.type} edited`)).toBeVisible();
      const afterEdit = await savedQuestions(t.uid);
      expect(afterEdit.map((s) => s.id)).toEqual([first!.id]);
      await f.getByRole('button', { name: 'Close' }).click();
      await expect(f).toHaveCount(0);

      await card(page, `${c.type} edited`).getByRole('button', { name: 'Duplicate' }).click();
      await expect(f.getByLabel('Title', { exact: true })).toHaveValue(`Copy of ${c.type} edited`);
      await save(page);
      await expect(savedNote(page)).toBeVisible();
      await expect(card(page, `Copy of ${c.type} edited`)).toBeVisible();
      const both = await savedQuestions(t.uid);
      expect(both).toHaveLength(2);
      const copy = both.find((s) => s.id !== first!.id)!;
      expect(copy.q.fixed).toEqual(afterEdit[0]!.q.fixed);
      await f.getByRole('button', { name: 'Close' }).click();

      await card(page, `Copy of ${c.type} edited`).getByRole('button', { name: 'Delete' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toContainText(`Copy of ${c.type} edited`);
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      expect(await savedQuestions(t.uid)).toHaveLength(2);
      await card(page, `Copy of ${c.type} edited`).getByRole('button', { name: 'Delete' }).click();
      await dialog.getByRole('button', { name: 'Delete question' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'The question was deleted.' })).toBeVisible();
      await expect(card(page, `Copy of ${c.type} edited`)).toHaveCount(0);
      expect((await savedQuestions(t.uid)).map((s) => s.id)).toEqual([first!.id]);
    });
  }
});

test('errors appear next to the fields, focus moves to the first one, and incomplete questions are not saved', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const f = form(page);
  await f.getByRole('radio', { name: 'Fixed question' }).check();
  await f.getByRole('radio', { name: 'Choose one' }).check();
  // Save is disabled until something changes; type and clear so it can be pressed.
  await f.getByLabel('Title', { exact: true }).fill('x');
  await f.getByLabel('Title', { exact: true }).fill('');
  await save(page);
  const title = f.getByLabel('Title', { exact: true });
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await expect(title).toHaveAccessibleDescription(/The title cannot be empty\./);
  await expect(f.getByLabel('Question', { exact: true })).toHaveAccessibleDescription(/The question cannot be empty\./);
  await expect(f.getByLabel('Explanation')).toHaveAccessibleDescription(/The explanation cannot be empty\./);
  await expect(f.getByLabel('Choice 1', { exact: true })).toHaveAccessibleDescription(/Choices cannot be empty\./);
  await expect(f.getByRole('radio', { name: 'Choice 1 is correct' })).toHaveAccessibleDescription(/Choose exactly one correct answer\./);
  await expect(f.getByRole('status').filter({ hasText: SAVED })).toHaveCount(0);

  await title.fill('Half done');
  await f.getByLabel('Question', { exact: true }).fill('Which?');
  await f.getByLabel('Explanation').fill('Because.');
  await fillChoices(f, ['Same', ' same '], 'Choice');
  await f.getByRole('radio', { name: 'Choice 1 is correct' }).check();
  await save(page);
  await expect(f.getByLabel('Choice 2', { exact: true })).toBeFocused();
  await expect(f.getByLabel('Choice 2', { exact: true })).toHaveAccessibleDescription(/Choices must be different/);
  await expect(title).not.toHaveAttribute('aria-invalid', 'true');

  // Preview is shown only for a valid question.
  await f.getByRole('button', { name: 'Preview' }).click();
  await expect(f.getByLabel('Choice 2', { exact: true })).toBeFocused();
  await expect(f.locator('.preview')).toHaveCount(0);
  expect(await savedQuestions(t.uid)).toHaveLength(0);

  // Too long text.
  await f.getByLabel('Choice 2', { exact: true }).fill('Other');
  await title.fill('x'.repeat(81));
  await save(page);
  await expect(title).toBeFocused();
  await expect(title).toHaveAccessibleDescription(/at most 80 characters/);
  expect(await savedQuestions(t.uid)).toHaveLength(0);
  await title.fill('Now complete');
  await save(page);
  await expect(savedNote(page)).toBeVisible();
  expect(await savedQuestions(t.uid)).toHaveLength(1);
});

test('every changing-value type works in a future course; ranges, custom words and New values work', async ({ page }, info) => {
  test.slow();
  const t = await signInTeacher(page, info);
  const f = form(page);
  await f.getByLabel('Course').selectOption({ label: 'Future course' });
  await f.getByLabel('Section').selectOption({ label: 'Getting started' });
  await f.getByRole('radio', { name: 'Changing values' }).check();
  const type = f.getByLabel('Question type');
  for (const tpl of TEMPLATES) {
    await type.selectOption({ value: tpl.id });
    await expect(f.getByLabel('Title', { exact: true })).toHaveValue(tpl.title);
    for (const r of Object.values(tpl.ranges)) {
      await expect(f.getByLabel(`${r.label} Min`, { exact: true })).toHaveValue(String(r.min));
      await expect(f.getByLabel(`${r.label} Max`, { exact: true })).toHaveValue(String(r.max));
    }
    await f.getByRole('button', { name: 'Preview' }).click();
    const preview = f.locator('.preview');
    await expect(preview.getByText(VALUES_CHANGE)).toBeVisible();
    await expect(preview.getByRole('region', { name: 'Answer' })).toBeVisible();
    const before = await preview.locator('.question').innerText();
    let changed = false;
    for (let i = 0; i < 5 && !changed; i++) {
      await preview.getByRole('button', { name: 'New values' }).click();
      changed = (await preview.locator('.question').innerText()) !== before;
    }
    expect(changed, `New values changes question ${tpl.id}`).toBe(true);
  }

  // A narrower range saves; a wider one, a min above max, or too few values show errors.
  await type.selectOption({ value: '2B' });
  await f.getByLabel('Side length S Min', { exact: true }).fill('20');
  await save(page);
  await expect(f.getByLabel('Side length S Min', { exact: true })).toBeFocused();
  await expect(f.getByLabel('Side length S Min', { exact: true })).toHaveAccessibleDescription(/Use values from 30 to 70/);
  await f.getByLabel('Side length S Min', { exact: true }).fill('50');
  await f.getByLabel('Side length S Max', { exact: true }).fill('40');
  await save(page);
  await expect(f.getByLabel('Side length S Min', { exact: true })).toHaveAccessibleDescription(/Min cannot be more than max/);
  await f.getByLabel('Side length S Max', { exact: true }).fill('abc');
  await save(page);
  await expect(f.getByLabel('Side length S Max', { exact: true })).toBeFocused();
  await expect(f.getByLabel('Side length S Max', { exact: true })).toHaveAccessibleDescription(/Max must be a number/);
  await f.getByLabel('Side length S Min', { exact: true }).fill('40');
  await f.getByLabel('Side length S Max', { exact: true }).fill('50');
  await save(page);
  await expect(savedNote(page)).toBeVisible();
  let saved = await savedQuestions(t.uid);
  expect(saved).toHaveLength(1);
  expect(saved[0]!.courseId).toBe(FUTURE.id);
  expect(saved[0]!.sectionId).toBe('fa');
  expect(saved[0]!.q.templateId).toBe('2B');
  expect(saved[0]!.q.parameters.ranges.S).toEqual({ min: 40, max: 50 });

  // Custom words for a section 9 type, saved in lowercase.
  await page.getByRole('button', { name: 'Add another question' }).click();
  await f.getByLabel('Course').selectOption({ label: 'Future course' });
  await f.getByLabel('Section').selectOption({ label: 'Text and words' });
  await f.getByRole('radio', { name: 'Changing values' }).check();
  await type.selectOption({ value: '9A' });
  await f.getByRole('checkbox', { name: 'Use my own word list' }).check();
  await f.getByLabel('Words', { exact: true }).fill('Planet');
  await save(page);
  await expect(f.getByLabel('Words', { exact: true })).toBeFocused();
  await expect(f.getByLabel('Words', { exact: true })).toHaveAccessibleDescription(/Use 2-100 words/);
  await f.getByLabel('Words', { exact: true }).fill('Planet hello');
  await save(page);
  await expect(f.getByLabel('Words', { exact: true })).toHaveAccessibleDescription(/uses a letter twice/);
  await f.getByLabel('Words', { exact: true }).fill('PLANET, Rocket');
  await f.getByRole('button', { name: 'Preview' }).click();
  await expect(f.locator('.preview')).toContainText(/planet|rocket/i);
  await save(page);
  await expect(savedNote(page)).toBeVisible();
  saved = await savedQuestions(t.uid);
  expect(saved.find((s) => s.q.templateId === '9A')!.q.parameters.words).toEqual(['planet', 'rocket']);
});

test('a saved changing-value question can be edited, duplicated and deleted; ranges and words reload', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const f = form(page);
  await f.getByLabel('Course').selectOption({ label: '221 - Blox Advanced fast' });
  await f.getByLabel('Section').selectOption({ label: 'Mix' });
  await f.getByRole('radio', { name: 'Changing values' }).check();
  await f.getByLabel('Question type').selectOption({ value: '9A' });
  await f.getByLabel('Title', { exact: true }).fill('My letters');
  await f.getByLabel('Letter number I Min', { exact: true }).fill('3');
  await f.getByLabel('Letter number I Max', { exact: true }).fill('4');
  await f.getByRole('checkbox', { name: 'Use my own word list' }).check();
  await f.getByLabel('Words', { exact: true }).fill('planet rocket garden');
  await save(page);
  await expect(savedNote(page)).toBeVisible();
  const [first] = await savedQuestions(t.uid);
  expect(first!.q.parameters).toEqual({ ranges: { I: { min: 3, max: 4 } }, words: ['planet', 'rocket', 'garden'] });

  // Edit: everything reloads into the form, and saving keeps the same ID.
  await bankLink(page).click();
  await showMine(page);
  await expect(card(page, 'My letters')).toContainText('Changing values · Find a letter');
  await card(page, 'My letters').getByRole('button', { name: 'Edit' }).click();
  await expect(f.getByRole('heading', { name: 'Edit question' })).toBeVisible();
  await expect(f.getByRole('radio', { name: 'Changing values' })).toBeChecked();
  await expect(f.getByLabel('Question type')).toHaveValue('9A');
  await expect(f.getByLabel('Section')).toHaveValue('s9');
  await expect(f.getByLabel('Letter number I Min', { exact: true })).toHaveValue('3');
  await expect(f.getByLabel('Letter number I Max', { exact: true })).toHaveValue('4');
  await expect(f.getByRole('checkbox', { name: 'Use my own word list' })).toBeChecked();
  await expect(f.getByLabel('Words', { exact: true })).toHaveValue('planet rocket garden');
  await f.getByLabel('Letter number I Max', { exact: true }).fill('5');
  await save(page);
  await expect(savedNote(page)).toBeVisible();
  let saved = await savedQuestions(t.uid);
  expect(saved.map((x) => x.id)).toEqual([first!.id]);
  expect(saved[0]!.q.parameters.ranges.I).toEqual({ min: 3, max: 5 });

  // Changes that are not saved need a confirmation before the form closes.
  await f.getByLabel('Title', { exact: true }).fill('My letters, not saved');
  await f.getByRole('button', { name: 'Close' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Discard your changes?');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(f.getByLabel('Title', { exact: true })).toHaveValue('My letters, not saved');
  await card(page, 'My letters').getByRole('button', { name: 'Duplicate' }).click();
  await dialog.getByRole('button', { name: 'Discard changes' }).click();

  // Duplicate: a new ID that can be changed.
  await expect(f.getByLabel('Title', { exact: true })).toHaveValue('Copy of My letters');
  await expect(f.getByLabel('Words', { exact: true })).toHaveValue('planet rocket garden');
  await f.getByLabel('Words', { exact: true }).fill('planet rocket');
  await save(page);
  await expect(savedNote(page)).toBeVisible();
  saved = await savedQuestions(t.uid);
  expect(saved).toHaveLength(2);
  const copy = saved.find((x) => x.id !== first!.id)!;
  expect(copy.q.parameters).toEqual({ ranges: { I: { min: 3, max: 5 } }, words: ['planet', 'rocket'] });
  expect(saved.find((x) => x.id === first!.id)!.q.title).toBe('My letters');
  await f.getByRole('button', { name: 'Close' }).click();
  await expect(f).toHaveCount(0);

  // Delete the copy, with a confirmation.
  await card(page, 'Copy of My letters').getByRole('button', { name: 'Delete' }).click();
  await dialog.getByRole('button', { name: 'Delete question' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'The question was deleted.' })).toBeVisible();
  await expect(card(page, 'Copy of My letters')).toHaveCount(0);
  expect((await savedQuestions(t.uid)).map((x) => x.id)).toEqual([first!.id]);
});

test('range numbers are parsed strictly with one message, and removing a row keeps the keyboard in the list', async ({ page }, info) => {
  await signInTeacher(page, info);
  const f = form(page);
  await f.getByRole('radio', { name: 'Changing values' }).check();
  await f.getByLabel('Question type').selectOption({ value: '2B' });
  const min = f.getByLabel('Side length S Min', { exact: true });
  const max = f.getByLabel('Side length S Max', { exact: true });
  for (const bad of ['1,000', '0x10', '1e2', '', '4.']) {
    await min.fill(bad);
    await save(page);
    await expect(min).toBeFocused();
    await expect(min).toHaveAccessibleDescription(/Min must be a number/);
    await expect(f.getByText('Min must be a number, such as 20 or 2.5.')).toHaveCount(1);
  }
  await max.fill('abc');
  await save(page);
  await expect(f.getByText('Min and max must be numbers, such as 20 or 2.5.')).toHaveCount(1);
  await expect(max).toHaveAccessibleDescription(/Min and max must be numbers/);
  await min.fill('40');
  await max.fill('60,0');
  await f.getByRole('button', { name: 'Preview' }).click();
  await expect(f.locator('.preview')).toBeVisible();

  await f.getByRole('radio', { name: 'Fixed question' }).check();
  await fillChoices(f, ['One', 'Two', 'Three', 'Four'], 'Choice');
  await f.getByRole('button', { name: 'Remove choice 2' }).click();
  await expect(f.getByLabel('Choice 2', { exact: true })).toBeFocused();
  await expect(f.getByLabel('Choice 2', { exact: true })).toHaveValue('Three');
  // Removing the last row: the keyboard goes to the row before.
  await f.getByRole('button', { name: 'Remove choice 3' }).click();
  await expect(f.getByLabel('Choice 2', { exact: true })).toBeFocused();
  await f.getByRole('radio', { name: 'Type an answer' }).check();
  await f.getByRole('button', { name: 'Add accepted answer' }).click();
  await f.getByRole('button', { name: 'Remove accepted answer 2' }).click();
  await expect(f.getByLabel('Accepted answer 1', { exact: true })).toBeFocused();
  await expect(f.getByLabel('Course').locator('option').first()).toHaveAttribute('dir', 'auto');
});

test('a built-in question can be previewed and duplicated without changes; the original stays', async ({ page }, info) => {
  const t = await signInTeacher(page, info, 'quinn', 'teacher.html#questions');
  // The bank opens on All questions.
  await expect(page.getByLabel('Show', { exact: true })).toHaveValue('all');
  await expect(all(page)).toBeVisible();
  await showMine(page);
  await expect(mine(page).getByText('You have no questions yet.')).toBeVisible();
  await page.getByLabel('Show', { exact: true }).selectOption({ label: 'All questions' });
  await page.getByLabel('Course', { exact: true }).selectOption({ label: '221 - Blox Advanced fast' });
  const builtIn = allCard(page, 'Square with gaps');
  await expect(builtIn).toHaveCount(1);
  await expect(builtIn.getByText('Built-in', { exact: true })).toBeVisible();
  await builtIn.getByRole('button', { name: 'Preview' }).click();
  await expect(builtIn.getByText(VALUES_CHANGE)).toBeVisible();
  await expect(builtIn.getByRole('button', { name: 'New values' })).toBeVisible();
  await expect(builtIn.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(builtIn.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await builtIn.getByRole('button', { name: 'Duplicate' }).click();
  await expect(form(page).getByLabel('Title', { exact: true })).toHaveValue('Copy of Square with gaps');
  await save(page);
  await expect(savedNote(page)).toBeVisible();
  const saved = await savedQuestions(t.uid);
  expect(saved).toHaveLength(1);
  expect(saved[0]!.q).toMatchObject({ kind: 'generated', templateId: '1A', templateVersion: 1, sectionId: 's3' }); // Loops
  expect(saved[0]!.q.parameters.ranges).toEqual({ L: { min: 30, max: 60 }, G: { min: 10, max: 20 } });
  expect(saved[0]!.id).not.toContain('builtin');
  await expect(allCard(page, 'Square with gaps')).toHaveCount(1);
  // Other tests may make the same copy at the same time, so the copy is checked in My questions.
  await page.getByLabel('Show', { exact: true }).selectOption({ label: 'My questions' });
  await expect(card(page, 'Copy of Square with gaps').getByText('Added by you')).toBeVisible();
  await expect(card(page, 'Copy of Square with gaps').getByRole('button', { name: 'Edit' })).toBeVisible();
});

test.describe('pictures', () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

  test('need an existing file, the correct type, 2 MB or less, a description and a permission tick', async ({ page }, info) => {
    const t = await signInTeacher(page, info);
    await page.route('**/images/good-pic.png', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
    await page.route('**/images/fake-pic.png', (r) => r.fulfill({ contentType: 'image/png', body: 'not really a picture' }));
    await page.route('**/images/photo.jpg', (r) => r.fulfill({ contentType: 'image/jpeg', body: PNG }));
    await page.route('**/images/big-pic.png', (r) => r.fulfill({
      contentType: 'image/png', body: Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024 + 1 - PNG.length)]),
    }));
    const f = form(page);
    await startFixed(page, 'Type an answer', 'Picture question');
    await f.getByLabel('Accepted answer 1', { exact: true }).fill('3');
    await f.getByRole('checkbox', { name: 'Add a picture' }).check();
    const file = f.getByLabel('Picture file name');
    const alt = f.getByLabel('Picture description');
    const allowed = f.getByRole('checkbox', { name: /I have permission to use this picture/ });

    await save(page);
    await expect(file).toBeFocused();
    await expect(alt).toHaveAccessibleDescription(/The picture description cannot be empty/);
    await expect(allowed).toHaveAccessibleDescription(/Tick this box/);

    await alt.fill('Three stars in a row');
    await allowed.check();
    const attempts: [string, RegExp][] = [
      ['Bad Name.gif', /Use a simple file name/],
      ['missing-pic.png', /could not be found\. Check the name/],
      ['fake-pic.png', /The file name does not match the picture type/],
      ['photo.jpg', /The file name does not match the picture type/],
      ['big-pic.png', /larger than 2 MB/],
    ];
    for (const [name, message] of attempts) {
      await file.fill(name);
      await save(page);
      await expect(file).toHaveAccessibleDescription(message);
      await expect(file).toBeFocused();
    }
    expect(await savedQuestions(t.uid)).toHaveLength(0);

    await allowed.uncheck();
    await file.fill('good-pic.png');
    await save(page);
    await expect(allowed).toBeFocused();
    expect(await savedQuestions(t.uid)).toHaveLength(0);

    await allowed.check();
    await f.getByRole('button', { name: 'Check picture' }).click();
    await expect(f.getByRole('img', { name: 'Three stars in a row' })).toBeVisible();
    await save(page);
    await expect(savedNote(page)).toBeVisible();
    const saved = await savedQuestions(t.uid);
    expect(saved[0]!.q.fixed.picture).toEqual({ file: 'good-pic.png', alt: 'Three stars in a row' });
    await f.getByRole('button', { name: 'Preview' }).click();
    await expect(f.locator('.preview').getByRole('img', { name: 'Three stars in a row' })).toBeVisible();
  });
});

test("HTML stays text, Arabic text has the right direction, and the question is not in another teacher's My questions", async ({ page, browser }, info) => {
  const t = await signInTeacher(page, info);
  const f = form(page);
  const title = '<b>Bold</b> سؤال';
  const prompt = 'ما هو ناتج 2 + 3؟';
  await startFixed(page, 'Choose one', title);
  await f.getByLabel('Question', { exact: true }).fill(prompt);
  await fillChoices(f, ['<img src=x onerror=alert(1)>', 'خمسة'], 'Choice');
  await f.getByRole('radio', { name: 'Choice 2 is correct' }).check();
  await expect(f.getByLabel('Question', { exact: true })).toHaveAttribute('dir', 'auto');
  expect(await f.getByLabel('Question', { exact: true }).evaluate((e) => e.matches(':dir(rtl)'))).toBe(true);
  await f.getByRole('button', { name: 'Preview' }).click();
  const preview = f.locator('.preview');
  await expect(preview.getByText('<img src=x onerror=alert(1)>')).toBeVisible();
  await expect(preview.locator('img')).toHaveCount(0);
  expect(await preview.getByText(prompt).evaluate((e) => e.matches(':dir(rtl)'))).toBe(true);
  await save(page);
  await expect(savedNote(page)).toBeVisible();

  await bankLink(page).click();
  await showMine(page);
  const heading = mine(page).getByRole('heading', { name: title });
  await expect(heading).toBeVisible();
  await expect(mine(page).locator('b')).toHaveCount(0);
  expect(await heading.evaluate((e) => e.matches(':dir(rtl)'))).toBe(false); // starts with Latin "<b>Bold</b>"
  expect(await savedQuestions(t.uid)).toHaveLength(1);

  const other = await (await browser.newContext()).newPage();
  await signInTeacher(other, info, 'olga', 'teacher.html#questions');
  await showMine(other);
  await expect(mine(other).getByText('You have no questions yet.')).toBeVisible();
  await expect(other.getByText(title)).toHaveCount(0);
});

test('the bank is shared: another teacher sees who added a question, cannot change it, can duplicate it, and filters by course and section', async ({ page, browser }, info) => {
  // Anna's questions are seeded; titles carry this test's ID, because other tests add to the same bank at the same time.
  const tag = `${info.project.name} ${info.testId}`;
  const annaName = 'Anna <i>Author</i>';
  const anna = await signInTeacher(page, info, 'anna', 'teacher.html#questions', annaName);
  const seedQuestion = (id: string, courseId: string, sectionId: string, title: string) => {
    const q: QuestionDef = { ...fixedQuestion(id, sectionId), title };
    return admin((d) => setDoc(doc(d, 'questions', id), {
      teacherId: anna.uid, teacherName: annaName, courseId, sectionId, contentVersion: 1, contentJson: JSON.stringify(q),
      createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
    }));
  };
  const id = (s: string) => `${s}${info.project.name}${info.testId}`.replace(/[^A-Za-z0-9_-]/g, '');
  const fa = `Anna fa ${tag}`;
  const fb = `Anna fb ${tag}`;
  await seedQuestion(id('fa'), FUTURE.id, 'fa', fa);
  await seedQuestion(id('fb'), FUTURE.id, 'fb', fb);
  await page.reload();
  await showMine(page);
  await expect(card(page, fa).getByText('Added by you')).toBeVisible();
  await expect(card(page, fa).getByRole('button', { name: 'Edit' })).toBeVisible();

  // Ben reads the sign-in page note, then signs in.
  const other = await (await browser.newContext()).newPage();
  await other.goto('teacher.html');
  await expect(other.getByText('Your name is shown to other teachers next to questions you add. With Google, it is your Google name.')).toBeVisible();
  const ben = await signInTeacher(other, info, 'ben', 'teacher.html#questions', 'Ben Borrower');
  await showMine(other);
  await expect(mine(other).getByText('You have no questions yet.')).toBeVisible();
  await other.getByLabel('Show', { exact: true }).selectOption({ label: 'All questions' });
  const row = allCard(other, fa);
  await expect(row).toContainText(`Added by ${annaName}`);
  await expect(row.locator('bdi')).toHaveText(annaName);
  await expect(all(other).locator('i')).toHaveCount(0); // the name is plain text
  await expect(row.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await row.getByRole('button', { name: 'Preview' }).click();
  await expect(row.locator('.preview')).toContainText(`Added by ${annaName}`);
  await expect(row.locator('.preview bdi')).toHaveText(annaName);
  await other.getByLabel('Course', { exact: true }).selectOption({ label: 'Future course' });
  await expect(allCard(other, fa).locator('.preview')).toHaveCount(0); // a filter change closes the preview
  await allCard(other, fa).getByRole('button', { name: 'Preview' }).click();
  await other.getByLabel('Section', { exact: true }).selectOption({ label: 'Getting started' });
  await expect(allCard(other, fa).locator('.preview')).toHaveCount(0);
  await expect(allCard(other, fa).getByRole('button', { name: 'Preview' })).toHaveAttribute('aria-expanded', 'false');
  await other.getByLabel('Course', { exact: true }).selectOption({ label: 'All courses' });

  // Filters: by course, then by section. Groups are by course, then section.
  const course = other.getByLabel('Course', { exact: true });
  const section = other.getByLabel('Section', { exact: true });
  await expect(section).toBeDisabled();
  await course.selectOption({ label: 'Future course' });
  await expect(allCard(other, fa)).toBeVisible();
  await expect(allCard(other, fb)).toBeVisible();
  await expect(all(other).getByRole('list', { name: 'Future course: Getting started' }).getByRole('heading', { name: fa })).toBeVisible();
  await expect(all(other).getByRole('list', { name: 'Future course: Text and words' }).getByRole('heading', { name: fb })).toBeVisible();
  await expect(allCard(other, 'Square with gaps')).toHaveCount(0);
  await expect(all(other).getByRole('heading', { name: '221 - Blox Advanced fast' })).toHaveCount(0);
  await section.selectOption({ label: 'Text and words' });
  await expect(allCard(other, fb)).toBeVisible();
  await expect(allCard(other, fa)).toHaveCount(0);
  await course.selectOption({ label: '221 - Blox Advanced fast' });
  await expect(section).toHaveValue('');
  await expect(allCard(other, fb)).toHaveCount(0);
  await expect(allCard(other, 'Square with gaps').getByText('Built-in', { exact: true })).toBeVisible();
  await course.selectOption({ label: 'Future course' });

  // Ben duplicates Anna's question: the copy is his, with his name, and he can change it.
  await allCard(other, fb).getByRole('button', { name: 'Duplicate' }).click();
  const f = form(other);
  await expect(f.getByLabel('Title', { exact: true })).toHaveValue(`Copy of ${fb}`);
  await expect(f.getByLabel('Course')).toHaveValue(FUTURE.id);
  await expect(f.getByLabel('Section')).toHaveValue('fb');
  await f.getByRole('button', { name: 'Save question' }).click();
  await expect(savedNote(other)).toBeVisible();
  const copies = await savedQuestions(ben.uid);
  expect(copies.map((c) => [c.courseId, c.sectionId, c.q.title])).toEqual([[FUTURE.id, 'fb', `Copy of ${fb}`]]);
  expect((await readDoc(`questions/${copies[0]!.id}`))?.teacherName).toBe('Ben Borrower');
  await expect(allCard(other, `Copy of ${fb}`).getByText('Added by you')).toBeVisible();
  await expect(allCard(other, `Copy of ${fb}`).getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(allCard(other, `Copy of ${fb}`).getByRole('button', { name: 'Delete' })).toBeVisible();
  await other.getByLabel('Show', { exact: true }).selectOption({ label: 'My questions' });
  await expect(card(other, `Copy of ${fb}`)).toBeVisible();
  await expect(card(other, fb)).toHaveCount(0);
  // Anna's question is unchanged, and she sees Ben's copy with his name.
  expect((await readDoc(`questions/${id('fb')}`))?.teacherName).toBe(annaName);
  await page.reload();
  await expect(page.getByLabel('Show', { exact: true })).toHaveValue('all');
  await expect(allCard(page, `Copy of ${fb}`)).toContainText('Added by Ben Borrower');
  await expect(allCard(page, `Copy of ${fb}`).getByRole('button', { name: 'Edit' })).toHaveCount(0);
});

test('if access ends while the form is open, saving shows an error and all typed text stays on screen', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const f = form(page);
  await startFixed(page, 'Choose all', 'Lost access question');
  await fillChoices(f, ['Alpha', 'Beta'], 'Choice');
  await f.getByRole('checkbox', { name: 'Choice 1 is correct' }).check();
  await admin((d) => deleteDoc(doc(d, 'teachers', t.uid)));
  await save(page);
  await expect(page.getByText(ACCESS_ENDED)).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'You are not allowed to do this. Ask the site owner if you need access.' })).toBeVisible();
  await expect(menu(page)).toHaveCount(0);
  const locked = form(page);
  const kept: [Locator, string][] = [
    [locked.getByLabel('Title', { exact: true }), 'Lost access question'],
    [locked.getByLabel('Question', { exact: true }), 'Prompt for Lost access question'],
    [locked.getByLabel('Explanation'), 'Because of Lost access question.'],
    [locked.getByLabel('Choice 1', { exact: true }), 'Alpha'],
    [locked.getByLabel('Choice 2', { exact: true }), 'Beta'],
  ];
  for (const [field, value] of kept) {
    await expect(field).toHaveValue(value);
    await expect(field).toHaveAttribute('readonly', '');
  }
  await expect(locked.getByRole('checkbox', { name: 'Choice 1 is correct' })).toBeChecked();
  await expect(locked.getByRole('button', { name: 'Save question' })).toHaveCount(0);
  // The text can be selected for copying.
  const selected = await locked.getByLabel('Question', { exact: true }).evaluate((e: HTMLTextAreaElement) => {
    e.focus();
    e.select();
    return e.value.slice(e.selectionStart, e.selectionEnd);
  });
  expect(selected).toBe('Prompt for Lost access question');
  expect(await readDoc(`teachers/${t.uid}`)).toBeUndefined();
  expect(await savedQuestions(t.uid)).toHaveLength(0);
});
