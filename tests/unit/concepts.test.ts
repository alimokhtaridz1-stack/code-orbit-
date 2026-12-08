import { describe, expect, it } from 'vitest';
import { CONCEPTS, conceptGroups, conceptScores, filterWrong, orderWeakFirst, TEMPLATE_CONCEPT, weakConcepts, type ConceptScore } from '../../src/quiz/concepts';
import { builtInQuestions, type QuestionDef } from '../../src/quiz/content';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { TEMPLATES } from '../../src/quiz/templates/registry';
import type { TemplateId } from '../../src/quiz/types';

const COURSE = STARTER_COURSES[0]!;
const BUILT_IN = builtInQuestions(COURSE.id);
const builtIn = (...ids: string[]): QuestionDef[] => ids.map((id) => BUILT_IN.find((q) => q.id === `builtin-${id}-v1`)!);
const fixed = (id: string, sectionId = 's1'): QuestionDef => ({
  kind: 'fixed', id, sectionId, title: id,
  fixed: { answerType: 'single', prompt: id, explanation: '', options: [{ id: 'a', text: '1' }], correctIds: ['a'], accepted: [] },
});

type Shown = { questionId: string; sectionId: string; templateId?: TemplateId };
/** The questions of a try as the quiz server sends them, in the given order: only their template IDs matter here. */
function shownOf(defs: QuestionDef[]): Shown[] {
  return defs.map((d) => ({ questionId: d.id, sectionId: d.sectionId, ...(d.kind === 'generated' ? { templateId: d.templateId } : {}) }));
}
function rightOf(right: string[]): Record<string, boolean> {
  return Object.fromEntries(right.map((id) => [id, true]));
}
const row = (s: ConceptScore) => `${s.id} ${s.right}/${s.total} ${s.percent}`;

describe('CONCEPTS', () => {
  it('lists the exam concepts in exam order', () => {
    expect(CONCEPTS).toEqual([
      { id: 'start', title: 'Start' },
      { id: 'coordinates', title: 'Coordinates' },
      { id: 'loops', title: 'Loops' },
      { id: 'nested-loops', title: 'Nested loops' },
      { id: 'signals', title: 'Signals' },
      { id: 'cloning', title: 'Cloning' },
      { id: 'signals-cloning', title: 'Signals and cloning' },
      { id: 'lists', title: 'Lists' },
      { id: 'mix', title: 'Mix' },
    ]);
  });

  it('maps all 74 built-in question types to a concept', () => {
    const ids = new Set(CONCEPTS.map((c) => c.id));
    expect(TEMPLATES).toHaveLength(74);
    for (const t of TEMPLATES) expect(ids.has(TEMPLATE_CONCEPT[t.id]), t.id).toBe(true);
    expect(Object.keys(TEMPLATE_CONCEPT).sort()).toEqual(TEMPLATES.map((t) => t.id).sort());
  });

  it('uses the agreed mapping', () => {
    const by = (c: string) => Object.entries(TEMPLATE_CONCEPT).filter(([, v]) => v === c).map(([k]) => k).sort();
    expect(by('start')).toEqual(['10A', '10B', '10C', '10D', '12G']);
    expect(by('loops')).toEqual(['1A', '1B', '1C', '1D', '1E', '1F', '2A', '2B', '2C', '2D', '2E', '2F']);
    expect(by('nested-loops')).toEqual(['3A', '3B', '3C', '3D', '3E', '3F']);
    expect(by('coordinates')).toEqual(['12A', '12B', '4A', '4B', '4C', '4D', '4E', '4F']);
    expect(by('lists')).toEqual(['12C', '12D', '5A', '5B', '5C', '5D', '5E', '5F', '6A', '6B', '6C', '6D', '6E', '6F']);
    expect(by('signals')).toEqual(['12H', '7A', '7B', '7C', '7D', '7E', '7F']);
    expect(by('cloning')).toEqual(['12E', '12F', '8A', '8B', '8C', '8D', '8E', '8F']);
    expect(by('signals-cloning')).toEqual(['11A', '11B', '11C', '11D']);
    expect(by('mix')).toEqual(['12I', '12J', '9A', '9B', '9C', '9D', '9E', '9F', '9G', '9H']);
  });
});

describe('conceptScores', () => {
  it('returns concepts in concept order, whatever the question order', () => {
    const defs = [...builtIn('9A', '7A', '1A', '4A', '5A', '3A', '8A')];
    const scores = conceptScores(shownOf(defs.reverse()), rightOf([]));
    expect(scores.map((s) => s.id)).toEqual(['coordinates', 'loops', 'nested-loops', 'signals', 'cloning', 'lists', 'mix']);
    expect(scores.map((s) => s.title)).toEqual(['Coordinates', 'Loops', 'Nested loops', 'Signals', 'Cloning', 'Lists', 'Mix']);
  });

  it('counts teacher-written questions under Other questions, last', () => {
    const defs = [fixed('f1'), ...builtIn('1A'), fixed('f2', 's9')];
    const scores = conceptScores(shownOf(defs), rightOf(['f1', 'builtin-1A-v1']));
    expect(scores.map(row)).toEqual(['loops 1/1 100', 'other 1/2 50']);
    expect(scores.at(-1)!.title).toBe('Other questions');
  });

  it('leaves out concepts with no questions in this try', () => {
    const defs = builtIn('3A', '3B');
    const scores = conceptScores(shownOf(defs), rightOf(['builtin-3A-v1']));
    expect(scores.map(row)).toEqual(['nested-loops 1/2 50']);
    expect(conceptScores([], rightOf([]))).toEqual([]);
  });

  it('rounds the percent', () => {
    const defs = builtIn('1A', '1B', '1C', '5A', '5B', '5C', '6A', '6B', '6C');
    const scores = conceptScores(shownOf(defs),
      rightOf(['builtin-1A-v1', 'builtin-1B-v1', 'builtin-5A-v1', 'builtin-5B-v1', 'builtin-5C-v1', 'builtin-6A-v1']));
    // 2 of 3 = 66.67, 4 of 6 = 66.67; and 1 of 3 below
    expect(scores.map(row)).toEqual(['loops 2/3 67', 'lists 4/6 67']);
    const one = conceptScores(shownOf(builtIn('3A', '3B', '3C')), rightOf(['builtin-3A-v1']));
    expect(one[0]!.percent).toBe(33);
  });

  it('counts a question the score does not mention as wrong', () => {
    const defs = builtIn('7A');
    expect(conceptScores(shownOf(defs), { 'builtin-7A-v1': false }).map(row)).toEqual(['signals 0/1 0']);
    expect(conceptScores(shownOf(defs), {}).map(row)).toEqual(['signals 0/1 0']);
  });
});

describe('conceptGroups', () => {
  it('groups the questions of the try by concept, keeping their order inside a group', () => {
    const defs = [fixed('f1'), ...builtIn('2A', '4A', '1A')];
    const groups = conceptGroups(shownOf(defs));
    expect(groups.map((g) => [g.id, g.questions.map((q) => q.questionId)])).toEqual([
      ['coordinates', ['builtin-4A-v1']],
      ['loops', ['builtin-2A-v1', 'builtin-1A-v1']],
      ['other', ['f1']],
    ]);
  });

  it('keeps the questions it was given, and counts an unknown template ID under Other questions', () => {
    const shown = [{ questionId: 'x', sectionId: 's1', templateId: 'ZZ' as TemplateId, extra: 1 }, { questionId: 'y', sectionId: 's1' }];
    const groups = conceptGroups(shown);
    expect(groups).toEqual([{ id: 'other', title: 'Other questions', questions: shown }]);
  });
});

describe('weakConcepts', () => {
  const s = (id: string, percent: number): ConceptScore => ({ id, title: id, right: 0, total: 1, percent } as ConceptScore);
  it('is the concepts below 70 percent, in order', () => {
    expect(weakConcepts([s('loops', 69), s('signals', 70), s('lists', 0), s('mix', 100)]).map((c) => c.id)).toEqual(['loops', 'lists']);
  });
  it('is empty when nothing is weak', () => {
    expect(weakConcepts([s('loops', 70), s('mix', 100)])).toEqual([]);
    expect(weakConcepts([])).toEqual([]);
  });
});

describe('filterWrong', () => {
  it('keeps only the questions that were not right, and drops empty groups', () => {
    const questions = shownOf(builtIn('1A', '1B', '4A', '7A'));
    const groups = conceptGroups(questions);
    const right = rightOf(['builtin-1A-v1', 'builtin-7A-v1']);
    const wrong = filterWrong(groups, right);
    expect(wrong.map((g) => `${g.id}:${g.questions.map((q) => q.questionId).join(',')}`))
      .toEqual(['coordinates:builtin-4A-v1', 'loops:builtin-1B-v1']);
  });

  it('is empty when every question was right, and keeps all when none was', () => {
    const groups = conceptGroups(shownOf(builtIn('1A', '4A')));
    const allRight = rightOf(['builtin-1A-v1', 'builtin-4A-v1']);
    expect(filterWrong(groups, allRight)).toEqual([]);
    expect(filterWrong(groups, {}).map((g) => g.id)).toEqual(['coordinates', 'loops']);
  });
});

describe('orderWeakFirst', () => {
  it('puts weak-concept questions first, keeping the order inside each part', () => {
    const questions = shownOf(builtIn('1A', '4A', '1B', '7A', '5A'));
    const ordered = orderWeakFirst(questions, ['loops', 'lists']);
    expect(ordered.map((q) => q.questionId)).toEqual([
      'builtin-1A-v1', 'builtin-1B-v1', 'builtin-5A-v1', 'builtin-4A-v1', 'builtin-7A-v1',
    ]);
  });

  it('counts teacher-written questions as Other questions', () => {
    const questions = [...shownOf(builtIn('1A')), ...shownOf([fixed('t1')])];
    expect(orderWeakFirst(questions, ['other']).map((q) => q.questionId)).toEqual(['t1', 'builtin-1A-v1']);
  });

  it('changes nothing when no concept is weak, and never changes the given list', () => {
    const questions = shownOf(builtIn('4A', '1A'));
    expect(orderWeakFirst(questions, []).map((q) => q.questionId)).toEqual(['builtin-4A-v1', 'builtin-1A-v1']);
    orderWeakFirst(questions, ['loops']);
    expect(questions.map((q) => q.questionId)).toEqual(['builtin-4A-v1', 'builtin-1A-v1']);
  });
});
