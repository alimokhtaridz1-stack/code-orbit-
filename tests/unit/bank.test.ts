import { describe, expect, it } from 'vitest';
import { authorName, bankAuthor, BUILT_IN_LABEL, groupBank, NO_NAME, UNKNOWN_SECTION, type BankQuestion } from '../../src/data/bank';
import type { SavedQuestion } from '../../src/data/teacher';
import { builtInQuestions, type QuestionDef } from '../../src/quiz/content';
import { STARTER_COURSES, type Course } from '../../src/quiz/courses';

const C221: Course = STARTER_COURSES[0]!;
const FUT: Course = { id: 'fut', name: 'Future', active: true, sections: [{ id: 'fb', title: 'B' }, { id: 'fa', title: 'A' }] };
const OLD: Course = { id: 'old', name: 'Old', active: false, sections: [{ id: 'o1', title: 'Only' }] };

function fixed(id: string, sectionId: string): QuestionDef {
  return {
    kind: 'fixed', id, sectionId, title: `T ${id}`,
    fixed: { answerType: 'single', prompt: 'p', explanation: 'e', options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }], correctIds: ['a'], accepted: [] },
  };
}
const saved = (id: string, courseId: string, sectionId: string, teacherId = 'alice', teacherName = 'Alice'): SavedQuestion =>
  ({ id, teacherId, teacherName, courseId, question: fixed(id, sectionId) });

const ids = (g: ReturnType<typeof groupBank>) => g.map((c) => [c.id, c.sections.map((s) => [s.id, s.questions.map((q) => q.id)])]);

describe('authorName', () => {
  it('trims and joins spaces, and uses "A teacher" for an empty name', () => {
    expect(authorName('  Sam   Rivers \n')).toBe('Sam Rivers');
    expect(authorName('')).toBe(NO_NAME);
    expect(authorName('   ')).toBe(NO_NAME);
    expect(NO_NAME).toBe('A teacher');
  });

  it('cuts to 80 UTF-16 code units without splitting a character', () => {
    expect(authorName('x'.repeat(100))).toBe('x'.repeat(80));
    const emoji = 'x'.repeat(79) + '😀'; // 81 code units
    expect(authorName(emoji)).toBe('x'.repeat(79));
    const arabic = 'علي'.repeat(30);
    expect(authorName(arabic)).toBe(arabic.slice(0, 80));
  });

  it('turns control characters into spaces', () => {
    expect(authorName('Sam\u0000\u0007Rivers\u007f')).toBe('Sam Rivers');
    expect(authorName('\u0001\u001f')).toBe(NO_NAME);
  });

  it('turns a value that is not a string into "A teacher"', () => {
    expect(authorName(undefined)).toBe(NO_NAME);
    expect(authorName(7)).toBe(NO_NAME);
  });
});

describe('groupBank', () => {
  const bank = [
    saved('a1', '221', 's2'),
    saved('b1', '221', 's3', 'bob', 'Bob'),
    saved('a2', 'fut', 'fa'),
    saved('b2', 'fut', 'fb', 'bob', 'Bob'),
    saved('x1', 'old', 'o1', 'bob', 'Bob'),
    saved('lost', 'gone', 's1', 'bob', 'Bob'),
    saved('odd', '221', 'zz'),
  ];

  it('groups by course in course order, then by section in course order, with built-in questions after', () => {
    const g = groupBank([C221, FUT, OLD], bank);
    expect(g.map((c) => c.id)).toEqual(['221', 'fut', 'old', 'gone']);
    // Start (s1) and Signals and cloning (s7) have no built-in questions and no saved ones here, so they are left out.
    expect(g[0]!.sections.map((s) => s.id)).toEqual(['s2', 's3', 's4', 's5', 's6', 's8', 's9', 'zz']);
    expect(g[1]!.sections.map((s) => [s.id, s.title])).toEqual([['fb', 'B'], ['fa', 'A']]);
    // Unknown courses keep their ID as the name, after the known ones. Unknown sections never show their ID.
    expect([g[3]!.name, g[3]!.sections[0]!.title, g[0]!.sections.at(-1)!.title]).toEqual(['gone', UNKNOWN_SECTION, UNKNOWN_SECTION]);
    expect(UNKNOWN_SECTION).toBe('Section not in this course');
    const s1 = g[0]!.sections.find((s) => s.id === 's3')!.questions;
    const builtIn = builtInQuestions('221').filter((q) => q.sectionId === 's3');
    expect(builtIn.length).toBeGreaterThan(0);
    expect(s1.map((q) => q.id)).toEqual(['b1', ...builtIn.map((q) => q.id)]);
    expect(s1.slice(1).every((q) => q.builtIn && q.teacherId === null && q.teacherName === BUILT_IN_LABEL && q.courseId === '221')).toBe(true);
    expect(s1[0]).toMatchObject({ builtIn: false, teacherId: 'bob', teacherName: 'Bob', courseId: '221' });
    // Built-in questions only in courses 221 and 212.
    expect(g[1]!.sections.flatMap((s) => s.questions).every((q) => !q.builtIn)).toBe(true);
  });

  it('filters by course, section and author; empty groups are left out', () => {
    expect(ids(groupBank([C221, FUT, OLD], bank, { courseId: 'fut' }))).toEqual([['fut', [['fb', ['b2']], ['fa', ['a2']]]]]);
    expect(ids(groupBank([C221, FUT, OLD], bank, { courseId: 'fut', sectionId: 'fa' }))).toEqual([['fut', [['fa', ['a2']]]]]);
    expect(ids(groupBank([C221, FUT, OLD], bank, { teacherId: 'alice' }))).toEqual([
      ['221', [['s2', ['a1']], ['zz', ['odd']]]],
      ['fut', [['fa', ['a2']]]],
    ]);
    expect(groupBank([C221, FUT], bank, { courseId: 'fut', teacherId: 'carol' })).toEqual([]);
    // A section filter alone applies in every course.
    expect(ids(groupBank([FUT, OLD], bank, { sectionId: 'fa' }))).toEqual([['fut', [['fa', ['a2']]]]]);
  });

  it('each section lists its questions in the order given', () => {
    const g = groupBank([FUT], [saved('n2', 'fut', 'fa'), saved('n1', 'fut', 'fa'), saved('n3', 'fut', 'fa')]);
    expect(g[0]!.sections[0]!.questions.map((q) => q.id)).toEqual(['n2', 'n1', 'n3']);
  });
});

describe('bankAuthor', () => {
  const q = (o: Partial<BankQuestion>): BankQuestion => ({ id: 'q', teacherId: 'alice', teacherName: 'Alice', courseId: '221', question: fixed('q', 's1'), builtIn: false, ...o });
  it('says who added a question', () => {
    expect(bankAuthor(q({}), 'alice')).toEqual({ kind: 'you' });
    expect(bankAuthor(q({}), 'bob')).toEqual({ kind: 'teacher', name: 'Alice' });
    expect(bankAuthor(q({ builtIn: true, teacherId: null, teacherName: BUILT_IN_LABEL }), 'alice')).toEqual({ kind: 'builtIn' });
  });
});
