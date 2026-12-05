import { describe, expect, it } from 'vitest';
import { unsupportedQuestion, type UnsupportedQuestion } from '../../src/data/bank';
import type { SavedQuestion } from '../../src/data/teacher';
import { buildContent, builtInQuestions, type QuestionDef } from '../../src/quiz/content';
import { STARTER_COURSES, type Course } from '../../src/quiz/courses';
import { chosenQuestions, createOnce, linkParts, defaultPick, filterPickSections, filterQuestionsByTitle, isNewerVersion, pickerSections, quizLink, titleMatches } from '../../src/teacher/linkForm';

const C221: Course = STARTER_COURSES[0]!;
const OWN: Course = { id: 'own', name: 'Own', active: true, sections: [{ id: 'sb', title: 'B' }, { id: 'sa', title: 'A' }] };

function fixed(id: string, sectionId: string, prompt = 'p'): QuestionDef {
  return {
    kind: 'fixed', id, sectionId, title: `T ${id}`,
    fixed: { answerType: 'single', prompt, explanation: 'e', options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }], correctIds: ['a'], accepted: [] },
  };
}
const saved = (q: QuestionDef, courseId = 'own'): SavedQuestion => ({ id: q.id, teacherId: 'alice', teacherName: 'Alice', courseId, question: q });

describe('quizLink', () => {
  it('keeps the site folder and adds ?quiz=', () => {
    expect(quizLink('ali-221-wk3-23456789abcdefgh', 'http://127.0.0.1:4173/code-orbit/teacher.html#create'))
      .toBe('http://127.0.0.1:4173/code-orbit/?quiz=ali-221-wk3-23456789abcdefgh');
    // Firebase Hosting with cleanUrls: the teacher page is /teacher, the link is at the site root.
    expect(quizLink('ali-221-wk3-23456789abcdefgh', 'https://code-practice-uae-2027.web.app/teacher#create'))
      .toBe('https://code-practice-uae-2027.web.app/?quiz=ali-221-wk3-23456789abcdefgh');
    expect(quizLink('abc-23456789abcdefgh', 'https://x.github.io/teacher.html?x=1#home')).toBe('https://x.github.io/?quiz=abc-23456789abcdefgh');
  });
});

describe('defaultPick', () => {
  it('selects the 28 built-in questions for 221 and 212, none for other courses', () => {
    expect([...defaultPick('221')]).toEqual(builtInQuestions('221').map((q) => q.id));
    expect([...defaultPick('212')]).toEqual([...defaultPick('221')]);
    expect(defaultPick('221').size).toBe(28);
    expect(defaultPick('own').size).toBe(0);
  });
});

describe('createOnce', () => {
  const taken = new Error('taken');
  const mine = new Error('mine');
  const takenBy = (e: unknown) => (e === taken ? 'other' : e === mine ? 'mine' : false) as 'other' | 'mine' | false;

  it('saves with the given ID', async () => {
    const calls: string[] = [];
    expect(await createOnce('id1', () => 'id2', async (id) => { calls.push(id); }, takenBy)).toEqual({ id: 'id1', alreadySaved: false });
    expect(calls).toEqual(['id1']);
  });

  it('makes a new ID once when another quiz has the ID, and stops after a second clash', async () => {
    const calls: string[] = [];
    let n = 0;
    const fresh = () => `new${++n}`;
    expect(await createOnce('id1', fresh, async (id) => { calls.push(id); if (id === 'id1') throw taken; }, takenBy)).toEqual({ id: 'new1', alreadySaved: false });
    expect(calls).toEqual(['id1', 'new1']);
    calls.length = 0;
    await expect(createOnce('id1', fresh, async (id) => { calls.push(id); throw taken; }, takenBy)).rejects.toBe(taken);
    expect(calls).toEqual(['id1', 'new2']);
  });

  it('keeps the link already saved by this teacher (a lost reply, then changes) and makes no second link', async () => {
    const calls: string[] = [];
    expect(await createOnce('id1', () => 'id2', async (id) => { calls.push(id); throw mine; }, takenBy)).toEqual({ id: 'id1', alreadySaved: true });
    expect(calls).toEqual(['id1']);
  });

  it('does not retry other errors', async () => {
    const calls: string[] = [];
    const other = new Error('offline');
    await expect(createOnce('id1', () => 'x', async (id) => { calls.push(id); throw other; }, takenBy)).rejects.toBe(other);
    expect(calls).toEqual(['id1']);
  });
});

describe('isNewerVersion', () => {
  it('compares the saved copy with the bank question', () => {
    expect(isNewerVersion(fixed('q', 's1'), fixed('q', 's1'))).toBe(false);
    expect(isNewerVersion(fixed('q', 's1', 'p'), fixed('q', 's1', ' p '))).toBe(false);
    expect(isNewerVersion(fixed('q', 's1', 'old'), fixed('q', 's1', 'new'))).toBe(true);
  });
});

describe('unsupportedQuestion', () => {
  it('finds questions of a type or version this site does not have', () => {
    const future = { kind: 'generated', id: 'f', sectionId: 'sa', title: ' Future ', templateId: 'z99', templateVersion: 1, parameters: { ranges: {} } };
    expect(unsupportedQuestion(future)).toEqual({ title: 'Future' });
    expect(unsupportedQuestion({ ...future, templateId: builtInQuestions('221')[0]!.kind === 'generated' ? (builtInQuestions('221')[0] as { templateId: string }).templateId : '', templateVersion: 99 })).toEqual({ title: 'Future' });
    expect(unsupportedQuestion({ kind: 'drawing', id: 'd', sectionId: 'sa', title: 'Draw' })).toEqual({ title: 'Draw' });
    expect(unsupportedQuestion({ ...fixed('x', 'sa'), fixed: { ...(fixed('x', 'sa') as { fixed: object }).fixed, answerType: 'match' } })).toEqual({ title: 'T x' });
  });
  it('leaves out valid and broken questions', () => {
    expect(unsupportedQuestion(fixed('x', 'sa'))).toBeNull();
    expect(unsupportedQuestion({ ...fixed('x', 'sa'), title: '' })).toBeNull();
    expect(unsupportedQuestion({ ...fixed('x', 'sa'), fixed: { ...(fixed('x', 'sa') as { fixed: object }).fixed, prompt: '' } })).toBeNull();
    expect(unsupportedQuestion('nope')).toBeNull();
    expect(unsupportedQuestion(null)).toBeNull();
  });
});

describe('pickerSections', () => {
  const none = new Map<string, QuestionDef>();
  it('lists the course sections in order with the bank questions, built-ins after, and leaves out empty sections', () => {
    const s = pickerSections(C221, [saved(fixed('mine', 's9'), '221'), saved(fixed('other', 's1'), '212')], [], none);
    // Start (s1) and Signals and cloning (s7) have no questions yet, so the picker does not offer them.
    expect(s.map((x) => x.id)).toEqual(['s2', 's3', 's4', 's5', 's6', 's8', 's9']);
    expect(s.every((x) => x.entries.length > 0)).toBe(true);
    const s9 = s.find((x) => x.id === 's9')!;
    expect(s9.entries.map((e) => e.id)).toEqual(['mine', ...builtInQuestions('221').filter((q) => q.sectionId === 's9').map((q) => q.id)]);
    expect(s.flatMap((x) => x.entries).some((e) => e.id === 'other')).toBe(false);
    expect(pickerSections(OWN, [], [], none)).toEqual([]);
  });

  it('shows unsupported questions last in their section, and skips sections the course does not have', () => {
    const u: UnsupportedQuestion = { id: 'u', teacherId: 'alice', teacherName: 'Alice', courseId: 'own', sectionId: 'sa', title: 'Future' };
    const s = pickerSections(OWN, [saved(fixed('a1', 'sa')), saved(fixed('z', 'zz'))], [u, { ...u, id: 'u2', courseId: 'x' }], none);
    expect(s.map((x) => [x.id, x.entries.map((e) => [e.id, e.unsupported !== undefined])])).toEqual([['sa', [['a1', false], ['u', true]]]]);
  });

  it('uses the saved copy of a duplicated link, says when the bank has a newer one or not at all', () => {
    const kept = new Map([['a1', fixed('a1', 'sa', 'old')], ['b1', fixed('b1', 'sb')], ['gone', fixed('gone', 'sa', 'gone')]]);
    const s = pickerSections(OWN, [saved(fixed('a1', 'sa', 'new')), saved(fixed('b1', 'sb'))], [], kept);
    const all = s.flatMap((x) => x.entries);
    const a1 = all.find((e) => e.id === 'a1')!;
    expect(a1.kept).toBe('newer');
    expect(a1.question?.kind === 'fixed' && a1.question.fixed.prompt).toBe('old');
    expect(a1.newer?.kind === 'fixed' && a1.newer.fixed.prompt).toBe('new');
    expect(all.find((e) => e.id === 'b1')!.kept).toBe('same');
    const gone = all.find((e) => e.id === 'gone')!;
    expect([gone.kept, gone.bank]).toEqual(['gone', undefined]);
    // A copy only in the old link comes first in its section.
    expect(s.find((x) => x.id === 'sa')!.entries.map((e) => e.id)).toEqual(['gone', 'a1']);
  });

  it('puts a duplicated built-in copy in the section its question is in now, once (sections followed the concepts)', () => {
    // An old link saved 3A (nested loops) in s3, the old "Variables and nested loops". 3A is now in s4, Nested loops.
    const now = builtInQuestions('221').find((q) => q.id === 'builtin-3A-v1')!;
    expect(now.sectionId).toBe('s4');
    const old = { ...now, sectionId: 's3' };
    const s = pickerSections(C221, [], [], new Map([[old.id, old]]));
    const entries = s.flatMap((x) => x.entries.map((e) => ({ section: x.id, ...e }))).filter((e) => e.id === old.id);
    expect(entries.map((e) => [e.section, e.kept, e.question?.sectionId])).toEqual([['s4', 'same', 's4']]);
    const chosen = chosenQuestions(s, new Set([old.id]));
    expect(chosen.map((q) => q.sectionId)).toEqual(['s4']);
    expect(() => buildContent(C221, chosen)).not.toThrow();
  });

  it('chosenQuestions keeps the shown order and never includes unsupported ones', () => {
    const u: UnsupportedQuestion = { id: 'u', teacherId: 'alice', teacherName: 'Alice', courseId: 'own', sectionId: 'sa', title: 'Future' };
    const s = pickerSections(OWN, [saved(fixed('a2', 'sa')), saved(fixed('a1', 'sa')), saved(fixed('b1', 'sb'))], [u], none);
    expect(chosenQuestions(s, new Set(['a1', 'b1', 'a2', 'u', 'missing'])).map((q) => q.id)).toEqual(['b1', 'a2', 'a1']);
  });
});

describe('title search', () => {
  it('matches part of a title, capitals and outside spaces aside', () => {
    expect(titleMatches('Loop practice', 'loop')).toBe(true);
    expect(titleMatches('Loop practice', '  PRACTICE ')).toBe(true);
    expect(titleMatches('Loop practice', 'list')).toBe(false);
    expect(titleMatches('Loop practice', '')).toBe(true);
    expect(titleMatches('Loop practice', '   ')).toBe(true);
  });

  it('filterQuestionsByTitle keeps matching items in order, as a new list', () => {
    const items = [{ title: 'Loops one' }, { title: 'Lists' }, { title: 'Nested loops' }];
    expect(filterQuestionsByTitle(items, 'loop')).toEqual([{ title: 'Loops one' }, { title: 'Nested loops' }]);
    expect(filterQuestionsByTitle(items, '')).toEqual(items);
    expect(filterQuestionsByTitle(items, '')).not.toBe(items);
    expect(filterQuestionsByTitle(items, 'zzz')).toEqual([]);
  });

  it('filterPickSections hides non-matching rows and empty sections, keeping selection data', () => {
    const sections = pickerSections(OWN, [saved(fixed('a1', 'sa')), saved(fixed('b1', 'sb'))], [], new Map());
    const out = filterPickSections(sections, 'T b1');
    expect(out.map((s) => [s.id, s.entries.map((e) => e.id)])).toEqual([['sb', ['b1']]]);
    expect(filterPickSections(sections, '')).toEqual(sections);
    expect(filterPickSections(sections, 'no match')).toEqual([]);
    // Filtering only changes what is shown: chosenQuestions still reads the full sections.
    expect(chosenQuestions(sections, new Set(['a1'])).map((q) => q.id)).toEqual(['a1']);
  });
});

describe('linkParts', () => {
  it('splits a quiz link ID into its label and code', () => {
    expect(linkParts('anna-221-loops-23456789abcdefgh')).toEqual({ label: 'anna-221-loops', code: '23456789abcdefgh' });
    expect(linkParts('quiz-23456789abcdefgh')).toEqual({ label: 'quiz', code: '23456789abcdefgh' });
  });

  it('keeps an ID without the code shape whole, with an empty code', () => {
    expect(linkParts('e2e-quiz')).toEqual({ label: 'e2e-quiz', code: '' });
    expect(linkParts('')).toEqual({ label: '', code: '' });
  });
});
