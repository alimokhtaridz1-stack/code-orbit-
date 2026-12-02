// The parts of the Create link form that need no page or Firebase: the link address, the default selection, the
// question picker's sections, and saving with one retry when the link ID is taken. Tested in tests/unit/linkForm.test.ts.
import { groupBank, type BankQuestion, type UnsupportedQuestion } from '../data/bank';
import type { SavedQuestion } from '../data/teacher';
import { builtInQuestions, type QuestionDef } from '../quiz/content';
import type { Course } from '../quiz/courses';
import { normalizeQuestion } from '../quiz/validate';

/** The student link: the site folder of this page (so a site in a subfolder keeps it), then `?quiz=<id>`. */
export function quizLink(id: string, pageHref: string): string {
  const url = new URL('./', pageHref);
  url.search = `?quiz=${id}`;
  url.hash = '';
  return url.href;
}

/** The questions a new link starts with: the 28 built-in questions for 221 and 212, none for other courses. */
export const defaultPick = (courseId: string): Set<string> => new Set(builtInQuestions(courseId).map((q) => q.id));

/**
 * Saves a new link with `id`. `takenBy` says who has the ID when saving fails because it is taken: `'mine'` means
 * this teacher saved it already (a reply was lost, then the form changed), so that link is kept and no second link
 * is made (`alreadySaved`). `'other'` means a different quiz has it: one new ID is made and saving is tried once
 * more. Nothing is ever overwritten. Returns the ID of the saved link.
 */
export async function createOnce(
  id: string, freshId: () => string, create: (id: string) => Promise<void>, takenBy: (e: unknown) => 'mine' | 'other' | false,
): Promise<{ id: string; alreadySaved: boolean }> {
  try {
    await create(id);
    return { id, alreadySaved: false };
  } catch (e) {
    const who = takenBy(e);
    if (who === 'mine') return { id, alreadySaved: true };
    if (who !== 'other') throw e;
  }
  const next = freshId();
  await create(next);
  return { id: next, alreadySaved: false };
}

/** True when the bank question differs from the copy saved in an old link. */
export const isNewerVersion = (saved: QuestionDef, bank: QuestionDef): boolean =>
  JSON.stringify(normalizeQuestion(saved)) !== JSON.stringify(normalizeQuestion(bank));

/**
 * One row of the picker. `question` is what the link gets if the row is selected: the copy from the old link when
 * duplicating (`kept` says how it compares with the bank: the same, a newer one in `newer`, or gone from the bank),
 * otherwise the bank question. `unsupported` rows can never be selected.
 */
export type PickEntry = {
  id: string;
  question: QuestionDef;
  bank?: BankQuestion;
  kept?: 'same' | 'newer' | 'gone';
  newer?: QuestionDef;
  unsupported?: undefined;
} | { id: string; unsupported: UnsupportedQuestion; question?: undefined; bank?: undefined; kept?: undefined; newer?: undefined };
export type PickSection = { id: string; title: string; entries: PickEntry[] };

/**
 * The picker for one course: its sections in course order, each with the copies kept from an old link that the
 * bank no longer has, then the bank's questions (saved ones newest first, then built-in), then the unsupported
 * ones. Sections without questions, and questions in sections the course does not have, are left out. A kept copy
 * of a question the bank has in another section of the course is shown once, in the bank's section.
 */
export function pickerSections(
  course: Course, saved: readonly SavedQuestion[], unsupported: readonly UnsupportedQuestion[], kept: ReadonlyMap<string, QuestionDef>,
): PickSection[] {
  const bank = groupBank([course], saved, { courseId: course.id })[0];
  const inCourse = new Set(bank?.sections.flatMap((b) => b.questions.map((q) => q.id)) ?? []);
  return course.sections.map((s) => {
    const fromBank = bank?.sections.find((b) => b.id === s.id)?.questions ?? [];
    const inBank = new Set(fromBank.map((q) => q.id));
    const entries: PickEntry[] = [];
    for (const q of kept.values()) {
      if (q.sectionId === s.id && !inCourse.has(q.id)) entries.push({ id: q.id, question: q, kept: 'gone' });
    }
    for (const bq of fromBank) {
      const old = kept.get(bq.id);
      // The question may be in another section now (the starter sections followed the exam concepts): the copy goes
      // where the bank has it, once.
      const copy = old && { ...old, sectionId: bq.question.sectionId };
      if (!copy) entries.push({ id: bq.id, question: bq.question, bank: bq });
      else if (isNewerVersion(copy, bq.question)) entries.push({ id: bq.id, question: copy, bank: bq, kept: 'newer', newer: bq.question });
      else entries.push({ id: bq.id, question: copy, bank: bq, kept: 'same' });
    }
    for (const u of unsupported) {
      if (u.courseId === course.id && u.sectionId === s.id && !inBank.has(u.id)) {
        entries.push({ id: u.id, unsupported: u });
      }
    }
    return { id: s.id, title: s.title, entries };
  }).filter((s) => s.entries.length > 0);
}

/** The selected questions in the order shown (course section order), without unsupported ones. */
export function chosenQuestions(sections: readonly PickSection[], picked: ReadonlySet<string>): QuestionDef[] {
  return sections.flatMap((s) => s.entries.flatMap((e) => (e.question && picked.has(e.id) ? [e.question] : [])));
}
