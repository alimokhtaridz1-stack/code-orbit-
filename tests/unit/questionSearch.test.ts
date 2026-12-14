import { describe, expect, it } from 'vitest';
import { groupBank, type BankCourse } from '../../src/data/bank';
import type { SavedQuestion } from '../../src/data/teacher';
import { builtInQuestions, type QuestionDef } from '../../src/quiz/content';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { bankCount, dedupeBuiltIns, filterBankByTitle } from '../../src/teacher/questionSearch';

function fixed(id: string, sectionId: string, title = `T ${id}`): QuestionDef {
  return {
    kind: 'fixed', id, sectionId, title,
    fixed: { answerType: 'single', prompt: 'p', explanation: 'e', options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }], correctIds: ['a'], accepted: [] },
  };
}
const saved = (q: QuestionDef, courseId: string): SavedQuestion => ({ id: q.id, teacherId: 'alice', teacherName: 'Alice', courseId, question: q });
const titles = (g: BankCourse[]) => g.flatMap((c) => c.sections.flatMap((s) => s.questions.map((q) => q.question.title)));

describe('filterBankByTitle', () => {
  const groups = groupBank(STARTER_COURSES, [saved(fixed('mine', 's3', 'Loop practice'), '221'), saved(fixed('other', 's2', 'Coordinates warm-up'), '212')]);

  it('keeps only matching titles, capitals aside, and drops empty groups', () => {
    const out = filterBankByTitle(groups, 'loop');
    expect(titles(out)).toContain('Loop practice');
    expect(titles(out)).not.toContain('Coordinates warm-up');
    expect(out.every((c) => c.sections.every((s) => s.questions.length > 0))).toBe(true);
    expect(filterBankByTitle(groups, 'no such question')).toEqual([]);
  });

  it('an empty search keeps everything, as new lists', () => {
    const out = filterBankByTitle(groups, '  ');
    expect(bankCount(out)).toBe(bankCount(groups));
    expect(out[0]).not.toBe(groups[0]);
    expect(out[0]!.sections[0]!.questions).not.toBe(groups[0]!.sections[0]!.questions);
  });
});

describe('dedupeBuiltIns', () => {
  const groups = groupBank(STARTER_COURSES, [saved(fixed('mine', 's3'), '221'), saved(fixed('mine2', 's3'), '212')]);
  const builtIns = builtInQuestions('221');

  it('shows each built-in once, in the first course, and lists both courses for it', () => {
    const { groups: out, coursesById } = dedupeBuiltIns(groups);
    const shown = out.flatMap((c) => c.sections.flatMap((s) => s.questions));
    // The 74 Blox ones once, plus the Mix ones of 312 and the Python ones of 431 (their own courses).
    const all = builtIns.length + builtInQuestions('312').length + builtInQuestions('431').length;
    expect(shown.filter((q) => q.builtIn)).toHaveLength(all);
    expect(new Set(shown.filter((q) => q.builtIn).map((q) => q.id)).size).toBe(all);
    for (const q of builtIns) expect(coursesById.get(q.id)).toEqual(['221', '212']);
    // The kept copy sits in course 221, the first course with it.
    expect(out[0]!.id).toBe('221');
    expect(out[0]!.sections.flatMap((s) => s.questions).filter((q) => q.builtIn)).toHaveLength(builtIns.length);
  });

  it('never merges saved questions, and leaves no empty groups', () => {
    const { groups: out, coursesById } = dedupeBuiltIns(groups);
    const shown = out.flatMap((c) => c.sections.flatMap((s) => s.questions));
    expect(shown.map((q) => q.id)).toContain('mine');
    expect(shown.map((q) => q.id)).toContain('mine2');
    expect(coursesById.has('mine')).toBe(false);
    expect(out.every((c) => c.sections.length > 0 && c.sections.every((s) => s.questions.length > 0))).toBe(true);
    expect(bankCount(out)).toBe(bankCount(groups) - builtIns.length);
  });

  it('does not change the input groups', () => {
    const before = bankCount(groups);
    dedupeBuiltIns(groups);
    expect(bankCount(groups)).toBe(before);
  });
});
