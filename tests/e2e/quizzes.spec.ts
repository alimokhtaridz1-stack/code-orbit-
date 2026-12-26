// The teacher's Create link page and quiz actions (npm run test:e2e -- quizzes): the question picker from the shared
// bank, the settings, saving a link exactly once, copying it, and rename, close, reopen, settings, duplicate and
// delete. Every test uses its own made-up Google account and, where it changes courses, its own course.
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { collection, deleteDoc, doc, getDocs, query, setDoc, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { builtInQuestions, type QuestionDef } from '../../src/quiz/content';
import { STARTER_COURSES, type Course } from '../../src/quiz/courses';
import { admin, fixedQuestion, readDoc, readTries, seedFinishedTry, seedQuiz, seedTeacher, signInAs, type TestTeacher } from './helpers';

const LABEL_HINT = "Don't use students' names.";
const NOT_AVAILABLE = 'This quiz is not available. Ask your teacher for a new link.';
const COUNT_RANGE = 'Choose 1-120 questions.';
const LINK = /^http:\/\/127\.0\.0\.1:4173\/\?quiz=[a-z0-9-]+-[2-9a-hjkmnp-z]{16}$/;
const WRITE = '**/google.firestore.v1.Firestore/Write/channel**';
const COUNT = '**/*:runAggregationQuery*';

const mail = (info: TestInfo, who: string) => `${who}-${info.project.name}-${info.testId}@example.com`;
const tag = (info: TestInfo) => `${info.project.name}${info.testId.replace(/[^a-z0-9]/gi, "").slice(-12)}`;
const picker = (page: Page) => page.getByRole('group', { name: 'Questions', exact: true });
const newLink = (page: Page) => page.getByRole('region', { name: 'New quiz link' });
const links = (page: Page) => page.getByRole('region', { name: 'Your quiz links' });
const quizCard = (page: Page, name: string) => links(page).getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
const linkBox = (page: Page) => page.getByRole('textbox', { name: 'Quiz link' });
const selected = (page: Page) => picker(page).getByRole('checkbox', { checked: true });
const create = (page: Page) => newLink(page).getByRole('button', { name: 'Create link' });

async function seedCourses(...extra: Course[]): Promise<void> {
  await admin(async (d) => {
    for (const c of [...STARTER_COURSES, ...extra]) {
      await setDoc(doc(d, 'courses', c.id), {
        name: c.name, active: c.active, sections: c.sections.map((s) => ({ id: s.id, title: s.title })),
        createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
      });
    }
  });
}

/** A course only this test uses, so it can be renamed and filled without changing other tests. */
const ownCourse = (info: TestInfo, name = 'Own course'): Course => ({
  id: `c${tag(info)}`, name: `${name} ${tag(info)}`, active: true,
  sections: [{ id: 'sa', title: 'Section A' }, { id: 'sb', title: 'Section B' }],
});

async function signInTeacher(page: Page, info: TestInfo, courses: Course[] = [], name = 'Tara Teacher'): Promise<TestTeacher> {
  await seedCourses(...courses);
  const p = await signInAs(page, { email: mail(info, 'tara'), name }, 'teacher.html#create');
  await seedTeacher({ ...p, name });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz links');
  await expect(page.getByRole('link', { name: 'Create link' })).toHaveAttribute('aria-current', 'page');
  return { ...p, name };
}

/** Saves a question to the shared bank as this teacher, with the rules off. */
async function seedBankQuestion(t: TestTeacher, courseId: string, q: QuestionDef | Record<string, unknown>): Promise<void> {
  const def = q as { id: string; sectionId: string };
  await admin((d) => setDoc(doc(d, 'questions', def.id), {
    teacherId: t.uid, teacherName: t.name, courseId, sectionId: def.sectionId, contentVersion: 1, contentJson: JSON.stringify(q),
    createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
  }));
}

/** Saves many questions to the shared bank as this teacher in one write, with the rules off. */
async function seedBankQuestions(t: TestTeacher, courseId: string, qs: QuestionDef[]): Promise<void> {
  await admin(async (d) => {
    const b = writeBatch(d);
    for (const q of qs) {
      b.set(doc(d, 'questions', q.id), {
        teacherId: t.uid, teacherName: t.name, courseId, sectionId: q.sectionId, contentVersion: 1, contentJson: JSON.stringify(q),
        createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
      });
    }
    await b.commit();
  });
}

/** This teacher's saved quizzes and summaries, read with the rules off. */
async function savedQuizzes(uid: string) {
  return admin(async (d) => {
    const quizzes = await getDocs(query(collection(d, 'quizzes'), where('teacherId', '==', uid)));
    const summaries = await getDocs(query(collection(d, 'quizSummaries'), where('teacherId', '==', uid)));
    return { quizzes: quizzes.docs.map((s) => ({ id: s.id, ...s.data() })), summaries: summaries.docs.map((s) => s.id) };
  });
}

/** A fixed question with this title and prompt. */
function titled(id: string, sectionId: string, title: string, prompt: string) {
  const q = fixedQuestion(id, sectionId, { prompt });
  if (q.kind !== 'fixed') throw new Error('not fixed');
  return { ...q, title };
}

const savedCopy = async (id: string): Promise<string> => (await readDoc(`quizzes/${id}/private/content`))?.contentJson as string;

async function chooseCourse(page: Page, name: string) {
  await newLink(page).getByLabel('Course', { exact: true }).selectOption({ label: name });
}

async function startAsStudent(page: Page, link: string, nickname: string, total: number) {
  await page.goto(link);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByRole('heading', { name: `Question 1 of ${total}` })).toBeVisible({ timeout: 30_000 });
}

test.describe('the new link form', () => {
  test('221 and 212 start with the same 74 built-in questions in section order, 20 per try and 40 minutes; other courses start empty', async ({ page }, info) => {
    const own = ownCourse(info, 'Future course');
    await signInTeacher(page, info, [own]);
    const form = newLink(page);
    await expect(form.getByText(LABEL_HINT, { exact: true })).toBeVisible();
    // No lines that explain what students see: the settings speak for themselves.
    await expect(form.getByText(/Students see/)).toHaveCount(0);
    await expect(form.getByRole('checkbox', { name: 'Ranking' })).toBeChecked();
    await expect(form.getByRole('checkbox', { name: /^Practice mode/ })).not.toBeChecked();
    await expect(form.getByRole('checkbox', { name: 'Shuffle questions and choices' })).toBeChecked();
    await expect(form.getByRole('checkbox', { name: 'Show answers after finishing' })).toBeChecked();
    await expect(form.getByLabel('Try limit')).toHaveValue('0');

    // The built-in questions in course section order.
    const inOrder = STARTER_COURSES[0]!.sections.flatMap((s) => builtInQuestions('221').filter((q) => q.sectionId === s.id).map((q) => q.title));
    expect(inOrder).toHaveLength(74);
    for (const course of ['221 - Blox Advanced fast', '212 - Blox Advanced normal 2']) {
      await chooseCourse(page, course);
      await expect(selected(page)).toHaveCount(74);
      const names = await selected(page).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).labels?.[0]?.querySelector('.pick-title')?.textContent ?? ''));
      expect(names).toEqual(inOrder);
      await expect(form.getByText('74 questions selected', { exact: true })).toBeVisible();
      await expect(form.getByLabel('Questions per try')).toHaveValue('20');
      await expect(form.getByLabel('Questions per try')).toHaveAccessibleDescription('Each try draws this many from the selected questions.');
      await expect(form.getByLabel('Time limit (minutes)')).toHaveValue('40');
    }

    await form.getByLabel('Quiz name').fill('Week 1');
    await chooseCourse(page, '221 - Blox Advanced fast');
    // Round 3: new labels are neutral — course and quiz name only, never the teacher's name.
    await expect(form.getByLabel('Link label')).toHaveValue('221-week-1');

    await chooseCourse(page, own.name);
    await expect(selected(page)).toHaveCount(0);
    await expect(form.getByText('0 questions selected', { exact: true })).toBeVisible();
    await expect(form.getByText('There are no questions for this course yet. Add some in the question bank.')).toBeVisible();
  });

  test('selections and totals update, questions can be previewed, and 0 or 121 questions cannot be used', async ({ page }, info) => {
    const own = ownCourse(info, 'Big course');
    const t = await signInTeacher(page, info, [own]);
    const mine = titled(`mine${tag(info)}`, 's9', `My text question ${tag(info)}`, 'My own prompt about text');
    await seedBankQuestion(t, '221', mine);
    const many = Array.from({ length: 121 }, (_, i) => fixedQuestion(`big${tag(info)}x${i}`, i < 61 ? 'sa' : 'sb'));
    // One write for all 121: one at a time took most of the test's time late in a full run.
    await seedBankQuestions(t, own.id, many);
    await page.reload();
    const form = newLink(page);
    await form.getByLabel('Quiz name').fill('Totals');
    await chooseCourse(page, '221 - Blox Advanced fast');
    await expect(selected(page)).toHaveCount(74);

    // My question is listed with "Added by you", unselected; choosing it updates the totals.
    const row = picker(page).getByRole('listitem').filter({ hasText: mine.title });
    await expect(row.getByText('Added by you')).toBeVisible();
    await row.getByRole('checkbox').check();
    await expect(form.getByText('75 questions selected', { exact: true })).toBeVisible();
    await row.getByRole('button', { name: `Preview: ${mine.title}` }).click();
    await expect(row.getByText('My own prompt about text')).toBeVisible();

    // Searching by title narrows the picker without changing the selection.
    await form.getByLabel('Search questions').fill(mine.title);
    await expect(picker(page).getByRole('checkbox')).toHaveCount(1);
    await expect(picker(page).getByRole('listitem').filter({ hasText: mine.title }).first()).toBeVisible();
    await expect(form.getByText('75 questions selected', { exact: true })).toBeVisible();
    await form.getByLabel('Search questions').fill('');
    await expect(form.getByText('Suggested', { exact: true })).toBeVisible();
    // Typing a label of your own removes the Suggested tag.
    await form.getByLabel('Link label').fill('my-own-label');
    await expect(form.getByText('Suggested', { exact: true })).toHaveCount(0);
    await form.getByLabel('Link label').fill('221-week-1');
    await expect(row.getByRole('region', { name: 'Answer' })).toContainText('4');

    // A built-in question can be previewed too.
    const first = builtInQuestions('221')[0]!;
    const builtRow = picker(page).getByRole('listitem').filter({ hasText: first.title }).filter({ hasText: 'Built-in' });
    await expect(builtRow.getByText('Built-in')).toBeVisible();
    // Teachers see the level of a built-in question; their own questions have none.
    await expect(builtRow.getByLabel(/^Level: (Easy|Medium|Hard)$/)).toBeVisible();
    await expect(row.getByLabel(/^Level: /)).toHaveCount(0);
    await builtRow.getByRole('button', { name: `Preview: ${first.title}` }).click();
    await expect(builtRow.getByRole('region', { name: 'Answer' })).toBeVisible();
    await builtRow.getByRole('checkbox').uncheck();
    await expect(form.getByText('74 questions selected', { exact: true })).toBeVisible();

    // None selected: nothing is saved.
    await form.getByRole('button', { name: 'Clear all' }).click();
    await expect(form.getByText('0 questions selected', { exact: true })).toBeVisible();
    await create(page).click();
    await expect(form.getByText(COUNT_RANGE)).toBeVisible();

    const before = await selected(page).count();
    page.once('dialog', dialog => dialog.dismiss());
    await chooseCourse(page, own.name);
    await expect(selected(page)).toHaveCount(before);
    await expect(form.getByLabel('Course', { exact: true })).toHaveValue('221');
    page.once('dialog', dialog => dialog.accept());
    // 121 selected: too many.
    await chooseCourse(page, own.name);
    await form.getByRole('button', { name: 'Select all: Section A' }).click();
    await form.getByRole('button', { name: 'Select all: Section B' }).click();
    await expect(form.getByText('121 questions selected', { exact: true })).toBeVisible();
    await create(page).click();
    await expect(form.getByText(COUNT_RANGE)).toBeVisible();
    await form.getByRole('button', { name: 'Clear: Section B' }).click();
    await expect(form.getByText('61 questions selected', { exact: true })).toBeVisible();

    // Questions per try must be 1 to the selected count.
    await form.getByLabel('Questions per try').fill('62');
    await create(page).click();
    await expect(form.getByText('Questions per try must be a whole number from 1 to 61.')).toBeVisible();
    await page.waitForTimeout(500);
    expect((await savedQuizzes(t.uid)).quizzes).toHaveLength(0);
  });

  test('course 312: all 114 built-in questions in 9 sections make a link, and a student can start a try', async ({ page }, info) => {
    await signInTeacher(page, info);
    const form = newLink(page);
    await form.getByLabel('Quiz name').fill(`Mix ${tag(info)}`);
    await chooseCourse(page, '312 - Mix Advanced');
    await expect(form.getByText('114 questions selected', { exact: true })).toBeVisible();
    await create(page).click();
    await expect(linkBox(page)).toBeVisible({ timeout: 30_000 });
    const link = await linkBox(page).inputValue();
    expect(link).toContain('?quiz=312-');
    const id = link.slice(link.indexOf('?quiz=') + 6);
    const quiz = await readDoc(`quizzes/${id}`) as Record<string, unknown>;
    expect(quiz).toMatchObject({ questionCount: 114, questionsPerTry: 20 });
    expect((quiz.sectionIds as string[])).toHaveLength(9);

    // A student opens it and starts.
    const student = await (await page.context().browser()!.newContext()).newPage();
    await student.goto(`./?quiz=${encodeURIComponent(id)}`);
    await student.getByLabel('Nickname').fill('Mia Mix');
    await student.getByRole('button', { name: 'Start quiz' }).click();
    await expect(student.getByRole('heading', { name: 'Question 1 of 20' })).toBeVisible({ timeout: 30_000 });
    await student.context().close();
  });

  test('a second teacher (not the owner), with 312 not saved yet as on the live site: opening the page adds it, and a 312 link works', async ({ page }, info) => {
    await seedCourses();
    await admin((d) => deleteDoc(doc(d, 'courses', '312')));
    const p = await signInAs(page, { email: mail(info, 'second'), name: 'Sam Second' }, 'teacher.html#create');
    await seedTeacher({ ...p, name: 'Sam Second' });
    const added = page.waitForResponse((r) => r.url().endsWith('/addStarterCourses'));
    await page.reload();
    expect((await added).status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz links');
    expect(await readDoc('courses/312')).toMatchObject({ name: '312 - Mix Advanced', active: true });

    const form = newLink(page);
    await form.getByLabel('Quiz name').fill(`Second mix ${tag(info)}`);
    await chooseCourse(page, '312 - Mix Advanced');
    await expect(form.getByText('114 questions selected', { exact: true })).toBeVisible();
    await create(page).click();
    await expect(linkBox(page)).toBeVisible({ timeout: 30_000 });
    expect(await linkBox(page).inputValue()).toContain('?quiz=312-');
  });

  test('a second teacher (not the owner), with 431 not saved yet: opening the page adds it, and a 431 link works for a student on a phone', async ({ page }, info) => {
    await seedCourses();
    await admin((d) => deleteDoc(doc(d, 'courses', '431')));
    const p = await signInAs(page, { email: mail(info, 'python'), name: 'Pia Python' }, 'teacher.html#create');
    await seedTeacher({ ...p, name: 'Pia Python' });
    const added = page.waitForResponse((r) => r.url().endsWith('/addStarterCourses'));
    await page.reload();
    expect((await added).status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quiz links');
    expect(await readDoc('courses/431')).toMatchObject({ name: '431 - Python Basic', active: true });

    const form = newLink(page);
    await form.getByLabel('Quiz name').fill(`Python ${tag(info)}`);
    await chooseCourse(page, '431 - Python Basic');
    await expect(form.getByText('105 questions selected', { exact: true })).toBeVisible();
    await create(page).click();
    await expect(linkBox(page)).toBeVisible({ timeout: 30_000 });
    const link = await linkBox(page).inputValue();
    expect(link).toContain('?quiz=431-');
    const id = link.slice(link.indexOf('?quiz=') + 6);
    const quiz = await readDoc(`quizzes/${id}`) as Record<string, unknown>;
    expect(quiz).toMatchObject({ questionCount: 105, questionsPerTry: 20 });
    expect((quiz.sectionIds as string[])).toHaveLength(8);

    // A student on a phone opens it, starts, and sees Python code without the page scrolling sideways.
    const phone = await page.context().browser()!.newContext({ viewport: { width: 360, height: 740 } });
    const student = await phone.newPage();
    await student.goto(`./?quiz=${encodeURIComponent(id)}`);
    await student.getByLabel('Nickname').fill('Pia Phone');
    await student.getByRole('button', { name: 'Start quiz' }).click();
    await expect(student.getByRole('heading', { name: 'Question 1 of 20' })).toBeVisible({ timeout: 30_000 });
    expect(await student.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    // Python questions never speak of blocks, and the tab title fits every course.
    let pythonGuide = false;
    for (let n = 1; n <= 20 && !pythonGuide; n++) {
      await expect(student.getByRole('heading', { name: `Question ${n} of 20` })).toBeVisible();
      await expect(student.getByRole('button', { name: /block guide/i })).toHaveCount(0);
      pythonGuide = (await student.getByRole('button', { name: /^(Show|Hide) Python guide$/ }).count()) > 0;
      if (!pythonGuide && n < 20) await student.getByRole('button', { name: 'Next', exact: true }).click();
    }
    expect(pythonGuide).toBe(true);
    await expect(student).toHaveTitle(/Free coding practice/);
    await phone.close();
  });

  test('a slow reply and a double click make exactly one quiz and one summary; the link is at the site root and opens for students', async ({ page, context }, info) => {
    const t = await signInTeacher(page, info);
    const mine = titled(`pick${tag(info)}`, 's9', `Pick me ${tag(info)}`, 'Pick me prompt');
    await seedBankQuestion(t, '221', mine);
    await page.reload();
    const form = newLink(page);
    await form.getByLabel('Quiz name').fill('Once only');
    await chooseCourse(page, '221 - Blox Advanced fast');
    await form.getByRole('button', { name: 'Clear all' }).click();
    await picker(page).getByRole('listitem').filter({ hasText: mine.title }).getByRole('checkbox').check();
    const built = builtInQuestions('221')[0]!;
    await picker(page).getByRole('listitem').filter({ hasText: built.title }).filter({ hasText: 'Built-in' }).getByRole('checkbox').check();
    await expect(form.getByText('2 questions selected', { exact: true })).toBeVisible();
    await expect(form.getByLabel('Questions per try')).toHaveValue('2');
    await expect(form.getByLabel('Time limit (minutes)')).toHaveValue('5');

    // Every write waits 2.5 s: the page stays locked and saves once.
    await page.route(WRITE, async (route) => {
      if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 2500));
      await route.continue().catch(() => undefined);
    });
    await create(page).dblclick();
    await expect(form.getByText('Creating the link…')).toBeVisible();
    await expect(form.getByLabel('Quiz name')).toBeDisabled();
    await expect(create(page)).toBeDisabled();
    await expect(linkBox(page)).toBeVisible({ timeout: 30_000 });
    await page.unroute(WRITE);
    const link = await linkBox(page).inputValue();
    expect(link).toMatch(LINK);
    // Round 3: the label is neutral (course and name only), so the teacher's name is not in the link.
    expect(link).toContain('?quiz=221-once-only-');
    expect(link).not.toContain('tara');

    const saved = await savedQuizzes(t.uid);
    expect(saved.quizzes).toHaveLength(1);
    expect(saved.summaries).toHaveLength(1);
    const quiz = saved.quizzes[0]! as Record<string, unknown> & { id: string };
    expect(link.endsWith(`?quiz=${quiz.id}`)).toBe(true);
    expect(quiz).toMatchObject({ name: 'Once only', questionCount: 2, questionsPerTry: 2, timeLimitMinutes: 5, practiceMode: false, ranking: true, tryLimit: 0 });
    expect(await savedCopy(quiz.id)).toContain('Pick me prompt');

    // Copy link: the clipboard gets the link.
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Copy link' }).first().click();
    await expect(page.getByText('Link copied.')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
    // When copying fails, the link text is selected for copying by hand.
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')); });
    await page.getByRole('button', { name: 'Copy link' }).first().click();
    await expect(page.getByText('Could not copy the link. It is selected: copy it with your keyboard or menu.')).toBeVisible();
    expect(await page.evaluate(() => {
      const el = document.activeElement as HTMLInputElement;
      return el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0);
    })).toBe(link);

    // The new link is in the list, and a student can open it with any selected question.
    await expect(quizCard(page, 'Once only')).toBeVisible();
    const student = await context.newPage();
    await startAsStudent(student, link, 'Sam Student', 2);
    const prompts = student.locator('.quiz-panel');
    await expect(prompts).toBeVisible();

    // Create another link starts a new, empty form with a new ID.
    await page.getByRole('button', { name: 'Create another link' }).click();
    await expect(newLink(page).getByLabel('Quiz name')).toHaveValue('');
    await expect(newLink(page).getByLabel('Quiz name')).toBeFocused();
  });

  test('later changes to a question, course or section do not change an existing link', async ({ page, context }, info) => {
    const own = ownCourse(info, 'Fixed course');
    const t = await signInTeacher(page, info, [own]);
    const q = titled(`keep${tag(info)}`, 'sa', 'Keep me', 'Original prompt');
    await seedBankQuestion(t, own.id, q);
    await page.reload();
    const form = newLink(page);
    await form.getByLabel('Quiz name').fill('Stable link');
    await chooseCourse(page, own.name);
    await picker(page).getByRole('listitem').filter({ hasText: 'Keep me' }).getByRole('checkbox').check();
    await create(page).click();
    await expect(linkBox(page)).toBeVisible({ timeout: 30_000 });
    const link = await linkBox(page).inputValue();
    const id = new URL(link).searchParams.get('quiz')!;
    const before = await savedCopy(id);

    await admin(async (d) => {
      await updateDoc(doc(d, 'questions', q.id), { contentJson: JSON.stringify({ ...q, fixed: { ...q.fixed, prompt: 'Changed prompt' } }), updatedAt: Timestamp.now() });
      await updateDoc(doc(d, 'courses', own.id), { name: 'Renamed course', sections: [{ id: 'sa', title: 'Renamed section' }, { id: 'sb', title: 'Section B' }] });
    });
    expect(await savedCopy(id)).toBe(before);
    expect((await readDoc(`quizzes/${id}`))?.courseName).toBe(own.name);
    const student = await context.newPage();
    await startAsStudent(student, link, 'Kim Keeper', 1);
    await expect(student.getByText('Original prompt')).toBeVisible();
    await expect(student.getByText('Changed prompt')).toHaveCount(0);
  });

  test('a question of a type this site does not support is shown with a warning and cannot be chosen', async ({ page }, info) => {
    const own = ownCourse(info, 'Newer course');
    const t = await signInTeacher(page, info, [own]);
    await seedBankQuestion(t, own.id, {
      kind: 'generated', id: `future${tag(info)}`, sectionId: 'sa', title: 'From a newer site', templateId: 'z99', templateVersion: 1, parameters: { ranges: {} },
    });
    await seedBankQuestion(t, own.id, fixedQuestion(`ok${tag(info)}`, 'sa'));
    await page.reload();
    await chooseCourse(page, own.name);
    const row = picker(page).getByRole('listitem').filter({ hasText: 'From a newer site' });
    await expect(row.getByText('Not available for new links.')).toBeVisible();
    await expect(row.getByRole('checkbox')).toBeDisabled();
    await newLink(page).getByRole('button', { name: 'Select all: Section A' }).click();
    await expect(newLink(page).getByText('1 question selected', { exact: true })).toBeVisible();
  });
});

test.describe('quiz actions', () => {
  test('rename, close, reopen and change settings; closing asks first', async ({ page, context }, info) => {
    const t = await signInTeacher(page, info);
    const id = await seedQuiz({ teacherId: t.uid, name: 'Action quiz', label: 'tara-actions' });
    await page.reload();
    const card = quizCard(page, 'Action quiz');
    await expect(card.getByText('Open', { exact: true })).toBeVisible();
    await expect(card.getByText(`?quiz=${id}`)).toBeVisible();

    // Rename keeps the link.
    await card.getByRole('button', { name: 'Rename: Action quiz' }).click();
    await expect(page.getByLabel('New name')).toBeFocused();
    await page.getByLabel('New name').fill('Renamed quiz');
    await page.getByRole('button', { name: 'Save name' }).click();
    await expect(page.getByText('The quiz was renamed.')).toBeVisible();
    const renamed = quizCard(page, 'Renamed quiz');
    await expect(renamed).toBeVisible();
    expect((await readDoc(`quizzes/${id}`))?.name).toBe('Renamed quiz');
    expect((await readDoc(`quizSummaries/${id}`))?.name).toBe('Renamed quiz');

    // Close asks first; Cancel changes nothing.
    await renamed.getByRole('button', { name: 'Close link: Renamed quiz' }).click();
    const dialog = page.getByRole('dialog', { name: 'Close this link?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    expect((await readDoc(`quizzes/${id}`))?.status).toBe('open');
    await renamed.getByRole('button', { name: 'Close link: Renamed quiz' }).click();
    await page.getByRole('dialog', { name: 'Close this link?' }).getByRole('button', { name: 'Close link' }).click();
    await expect(page.getByText('The link was closed. Students cannot start it now.')).toBeVisible();
    await expect(renamed.getByText('Closed', { exact: true })).toBeVisible();
    expect((await readDoc(`quizzes/${id}`))?.status).toBe('closed');
    expect((await readDoc(`quizSummaries/${id}`))?.status).toBe('closed');
    const student = await context.newPage();
    await student.goto(`./?quiz=${id}`);
    await expect(student.getByText(NOT_AVAILABLE)).toBeVisible({ timeout: 30_000 });

    // Reopen needs no confirmation.
    await renamed.getByRole('button', { name: 'Reopen link: Renamed quiz' }).click();
    await expect(page.getByText('The link was opened again.')).toBeVisible();
    await expect(renamed.getByText('Open', { exact: true })).toBeVisible();
    expect((await readDoc(`quizzes/${id}`))?.status).toBe('open');

    // Settings that can change later.
    await renamed.getByRole('button', { name: 'Settings: Renamed quiz' }).click();
    await expect(renamed.getByRole('form', { name: 'Link settings: Renamed quiz' })).toBeFocused();
    const settings = renamed.getByRole('group', { name: 'Link settings' });
    await expect(settings.getByText('Questions per try: 3 (fixed when the link was made)')).toBeVisible();
    await expect(settings.getByRole('button', { name: 'Save settings' })).toBeDisabled();
    await expect(settings.getByText('No changes')).toBeVisible();
    await settings.getByLabel('Try limit').selectOption({ label: '2 tries' });
    await expect(settings.getByRole('button', { name: 'Save settings' })).toBeEnabled();
    await settings.getByRole('checkbox', { name: /^Practice mode/ }).check();
    await settings.getByRole('checkbox', { name: 'Ranking' }).uncheck();
    await settings.getByRole('checkbox', { name: 'Show answers after finishing' }).uncheck();
    await settings.getByRole('button', { name: 'Save settings' }).click();
    await expect(page.getByText('The settings were saved.')).toBeVisible();
    expect(await readDoc(`quizzes/${id}`)).toMatchObject({ tryLimit: 2, practiceMode: true, ranking: false, showAnswers: false, shuffle: true });
  });

  test('delete asks first and deletes the quiz with its results', async ({ page }, info) => {
    const t = await signInTeacher(page, info);
    const id = await seedQuiz({ teacherId: t.uid, name: 'Delete me' });
    await seedFinishedTry(id, { nickname: 'Del Kid', total: 1, questionResults: [1, 0, 0] });
    await page.reload();
    const card = quizCard(page, 'Delete me');
    await card.getByRole('button', { name: 'Delete: Delete me' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete this quiz link?' });
    await expect(dialog).toContainText('The link stops working, and all its student results are deleted. This cannot be undone.');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(card).toBeVisible();
    expect(await readDoc(`quizzes/${id}`)).toBeDefined();
    await card.getByRole('button', { name: 'Delete: Delete me' }).click();
    await page.getByRole('dialog', { name: 'Delete this quiz link?' }).getByRole('button', { name: 'Delete quiz link' }).click();
    await expect(page.getByText('The quiz and its results were deleted.')).toBeVisible({ timeout: 30_000 });
    await expect(quizCard(page, 'Delete me')).toHaveCount(0);
    expect(await readDoc(`quizzes/${id}`)).toBeUndefined();
    expect(await readDoc(`quizSummaries/${id}`)).toBeUndefined();
    expect(await readDoc(`quizzes/${id}/private/content`)).toBeUndefined();
    expect(await readTries(id)).toHaveLength(0);
  });

  test('if deleting stops partway, the quiz stays closed, says deleting is incomplete and can continue', async ({ page }, info) => {
    const t = await signInTeacher(page, info);
    const id = await seedQuiz({ teacherId: t.uid, name: 'Half deleted' });
    for (const n of ['Ann', 'Ben', 'Cat']) await seedFinishedTry(id, { nickname: `${n} Kid`, total: 1, questionResults: [1, 0, 0] });
    await page.reload();
    await page.route(COUNT, (route) => route.abort());
    await quizCard(page, 'Half deleted').getByRole('button', { name: 'Delete: Half deleted' }).click();
    await page.getByRole('dialog', { name: 'Delete this quiz link?' }).getByRole('button', { name: 'Delete quiz link' }).click();
    const card = quizCard(page, 'Half deleted');
    await expect(card.getByText('Deleting stopped partway. The link is closed, but some results are not deleted yet.', { exact: false })).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText('Closed', { exact: true })).toBeVisible();
    expect((await readDoc(`quizzes/${id}`))?.status).toBe('closed');
    expect(await readTries(id)).toHaveLength(3);
    await page.unroute(COUNT);
    await card.getByRole('button', { name: 'Continue deleting: Half deleted' }).click();
    await expect(page.getByText('The quiz and its results were deleted.')).toBeVisible({ timeout: 30_000 });
    expect(await readDoc(`quizzes/${id}`)).toBeUndefined();
    expect(await readTries(id)).toHaveLength(0);
  });

  test('if the link cannot be closed, deleting says the link is still open and nothing was deleted', async ({ page }, info) => {
    const t = await signInTeacher(page, info);
    const id = await seedQuiz({ teacherId: t.uid, name: 'Not closable' });
    await seedFinishedTry(id, { nickname: 'Kim Kid', total: 1, questionResults: [1, 0, 0] });
    await page.reload();
    // The quiz now belongs to someone else, so this teacher cannot close it.
    await admin((d) => updateDoc(doc(d, 'quizzes', id), { teacherId: 'someone-else' }));
    const card = quizCard(page, 'Not closable');
    await card.getByRole('button', { name: 'Delete: Not closable' }).click();
    await page.getByRole('dialog', { name: 'Delete this quiz link?' }).getByRole('button', { name: 'Delete quiz link' }).click();
    await expect(card.getByText('Deleting did not start. The link is still open. Nothing was deleted.', { exact: false })).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText('The link is closed', { exact: false })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Continue deleting: Not closable' })).toHaveCount(0);
    expect((await readDoc(`quizzes/${id}`))?.status).toBe('open');
    expect(await readTries(id)).toHaveLength(1);
  });

  test('duplicating uses the saved question until the teacher previews and chooses the newer one', async ({ page }, info) => {
    const t = await signInTeacher(page, info);
    const q = titled(`dup${tag(info)}`, 's9', `Dup question ${tag(info)}`, 'Old saved prompt');
    await seedBankQuestion(t, '221', q);
    const builtIn = builtInQuestions('221')[0]!;
    await seedQuiz({ teacherId: t.uid, name: 'Original', label: 'tara-221-original', questions: [builtIn, q], questionsPerTry: 2, practiceMode: true, ranking: false, tryLimit: 3 });
    await seedBankQuestion(t, '221', { ...q, fixed: { ...q.fixed, prompt: 'Newer bank prompt' } });
    await page.reload();

    await quizCard(page, 'Original').getByRole('button', { name: 'Duplicate: Original' }).click();
    const form = newLink(page);
    await expect(form.getByLabel('Quiz name')).toHaveValue('Original (copy)');
    await expect(form.getByLabel('Quiz name')).toBeFocused();
    // A copy is a new link: its label is suggested afresh (course and name only), not the old label.
    await expect(form.getByLabel('Link label')).toHaveValue('221-original-copy');
    await expect(form.getByLabel('Course', { exact: true })).toHaveValue('221');
    await expect(form.getByText('2 questions selected', { exact: true })).toBeVisible();
    await expect(form.getByRole('checkbox', { name: /^Practice mode/ })).toBeChecked();
    await expect(form.getByRole('checkbox', { name: 'Ranking' })).not.toBeChecked();
    await expect(form.getByLabel('Try limit')).toHaveValue('3');
    const row = picker(page).getByRole('listitem').filter({ hasText: q.title });
    await expect(row.getByText('Uses the copy saved in the old link. The question bank has a newer version.')).toBeVisible();
    const useNewer = row.getByRole('button', { name: `Use the newer version: ${q.title}` });
    await expect(useNewer).toBeDisabled();

    // Created as it is: the old saved question.
    await create(page).click();
    await expect(linkBox(page)).toBeVisible({ timeout: 30_000 });
    const first = new URL(await linkBox(page).inputValue()).searchParams.get('quiz')!;
    expect(await savedCopy(first)).toContain('Old saved prompt');
    expect(await readDoc(`quizzes/${first}`)).toMatchObject({ practiceMode: true, ranking: false, tryLimit: 3, questionsPerTry: 2 });

    // Again, choosing the newer version after checking its preview.
    await quizCard(page, 'Original').getByRole('button', { name: 'Duplicate: Original' }).click();
    const again = picker(page).getByRole('listitem').filter({ hasText: q.title });
    await again.getByRole('button', { name: `Preview the newer version: ${q.title}` }).click();
    await expect(again.getByText('Newer bank prompt')).toBeVisible();
    await again.getByRole('button', { name: `Use the newer version: ${q.title}` }).click();
    await expect(again.getByText('Uses the copy saved in the old link.', { exact: false })).toHaveCount(0);
    await create(page).click();
    await expect(linkBox(page)).toBeVisible({ timeout: 30_000 });
    const second = new URL(await linkBox(page).inputValue()).searchParams.get('quiz')!;
    expect(second).not.toBe(first);
    expect(await savedCopy(second)).toContain('Newer bank prompt');
    await admin((d) => deleteDoc(doc(d, 'questions', q.id)));
  });

  test('the list shows loading, empty and error messages', async ({ page }, info) => {
    await signInTeacher(page, info);
    await expect(links(page).getByText('You have no quiz links yet. Create one above.')).toBeVisible();
    await page.route('**/google.firestore.v1.Firestore/**', (route) => route.abort().catch(() => undefined));
    await links(page).getByRole('button', { name: 'Refresh' }).click();
    await expect(links(page).getByText('Could not connect. Check your internet and try again.')).toBeVisible({ timeout: 30_000 });
    await page.unroute('**/google.firestore.v1.Firestore/**');
    await links(page).getByRole('button', { name: 'Try again' }).click();
    await expect(links(page).getByText('You have no quiz links yet. Create one above.')).toBeVisible({ timeout: 30_000 });
  });
});

test('Show link opens the big projector view with the full link, its code and the open state', async ({ page }, info) => {
  const t = await signInTeacher(page, info);
  const id = await seedQuiz({ teacherId: t.uid, name: 'Projector quiz', label: 'tara-projector' });
  const closed = await seedQuiz({ teacherId: t.uid, name: 'Closed projector quiz', label: 'tara-closed', status: 'closed' });
  await page.goto('teacher.html#create');
  const card = quizCard(page, 'Projector quiz');
  await card.getByRole('button', { name: 'Show link: Projector quiz' }).click();
  const view = card.locator('.show-link');
  await expect(view.getByRole('heading', { name: 'Projector quiz' })).toBeFocused();
  await expect(view).toContainText('Open — students can start this quiz.');
  await expect(view.locator('.show-link-url')).toContainText(`?quiz=${id}`);
  await expect(view.getByText(/Link code/)).toHaveCount(0);
  await expect(view.getByRole('link', { name: 'Open link: Projector quiz' })).toHaveAttribute('href', new RegExp(`\\?quiz=${id}$`));
  await view.getByRole('button', { name: 'Hide' }).click();
  await expect(view).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Show link: Projector quiz' })).toBeFocused();

  const closedCard = quizCard(page, 'Closed projector quiz');
  await closedCard.getByRole('button', { name: 'Show link: Closed projector quiz' }).click();
  await expect(closedCard.locator('.show-link')).toContainText('Closed — students cannot start this quiz.');
  await expect(closedCard.locator('.show-link-url')).toContainText(`?quiz=${closed}`);

  // Home's quick list has the same big view.
  await page.goto('teacher.html#home');
  const row = page.getByRole('listitem').filter({ hasText: 'Projector quiz' });
  await row.getByRole('button', { name: 'Show link: Projector quiz' }).click();
  await expect(row.locator('.show-link-url')).toContainText(`?quiz=${id}`);
});
