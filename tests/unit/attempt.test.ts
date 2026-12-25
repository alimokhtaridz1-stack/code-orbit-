import { describe, expect, it, vi } from 'vitest';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, builtInQuestions, type QuestionDef, type QuizContent } from '../../src/quiz/content';
import { createAttempt } from '../../src/quiz/attempt';
import { isCorrect } from '../../src/quiz/marking';
import { seeded } from '../../src/quiz/random';
import { getTemplate } from '../../src/quiz/templates/registry';
import { hasTwoValueSets, listValueSets } from '../../src/quiz/values';
import { validateContent, validateQuestion } from '../../src/quiz/validate';
import type { Attempt, QuestionInstance } from '../../src/data/schema';

const contentFor = (id: string): QuizContent => buildContent(STARTER_COURSES.find((c) => c.id === id)!, builtInQuestions(id));
type FixedBody = Extract<QuestionDef, { kind: 'fixed' }>['fixed'];
const fixed = (id: string, sectionId: string, f: Partial<FixedBody>): QuestionDef => ({
  kind: 'fixed', id, sectionId, title: id,
  fixed: { answerType: 'single', prompt: 'P', explanation: 'E', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], correctIds: ['a'], accepted: [], ...f },
});
const small = (questions: QuestionDef[]): QuizContent => ({
  version: 1, courseId: '221', courseName: 'C', sections: [{ id: 's1', title: 'S1', questions }],
});
/** The built-in questions of one template group, like 1 for 1A-1C (their sections follow the concepts). */
/** The built-in questions of one template group, such as 1 for 1A-1F (not 10A-10D). */
const group = (n: string) => (q: { questionId: string }) => new RegExp(`^builtin-${n}[A-Z]-`).test(q.questionId);
const ids = (a: Attempt, sectionId: string) => a.questions.filter((q) => q.sectionId === sectionId).map((q) => q.questionId);
const allIds = (c: QuizContent) => c.sections.flatMap((s) => s.questions.map((q) => q.id));
const objectsIn = (v: unknown, into = new Set<object>()): Set<object> => {
  if (v && typeof v === 'object') { into.add(v); for (const x of Object.values(v)) objectsIn(x, into); }
  return into;
};

describe('createAttempt on both built-in courses', () => {
  for (const courseId of ['221', '212']) {
    it(`course ${courseId}: 200 tries in a row follow the retry rules`, () => {
      const content = contentFor(courseId);
      const snapshot = JSON.stringify(content);
      const rng = seeded(7 + Number(courseId));
      const sectionIds = content.sections.map((s) => s.id);
      let prev: Attempt | undefined;
      for (let n = 0; n < 200; n++) {
        const prevSnapshot = prev ? JSON.stringify(prev) : '';
        const a = createAttempt(content, rng, prev);
        expect(a.questions).toHaveLength(74);
        const order = a.questions.map((q) => q.sectionId);
        expect([...new Set(order)]).toEqual(sectionIds);
        expect(order).toEqual([...order].sort((x, y) => sectionIds.indexOf(x) - sectionIds.indexOf(y)));
        expect([...a.questions.map((q) => q.questionId)].sort()).toEqual([...allIds(content)].sort());
        for (const q of a.questions) {
          expect(q.sectionId).toBe(content.sections.find((s) => s.questions.some((d) => d.id === q.questionId))!.id);
          expect(q.valueKey).toEqual(expect.any(String));
        }
        if (prev) {
          for (const s of sectionIds) {
            if (ids(a, s).length >= 2) expect(ids(a, s)).not.toEqual(ids(prev, s));
          }
          for (const q of a.questions) {
            expect(q.valueKey).not.toBe(prev.questions.find((p) => p.questionId === q.questionId)!.valueKey);
          }
          expect(JSON.stringify(prev)).toBe(prevSnapshot);
        }
        for (const q of a.questions) {
          if (q.key.type === 'order') {
            expect(isCorrect(q, { type: 'order', itemIds: q.choices.map((c) => c.id) })).toBe(false);
          }
          if (q.choices.length) expect(q.choices.map((c) => c.id)).toEqual(q.choices.map((_, i) => `c${i + 1}`));
        }
        prev = a;
      }
      expect(JSON.stringify(content)).toBe(snapshot);
    }, 240_000);
  }

  it('shares no objects with the content or the previous try', () => {
    const content = contentFor('221');
    const a = createAttempt(content, seeded(1));
    const b = createAttempt(content, seeded(2), a);
    const inA = objectsIn(a);
    for (const o of objectsIn(b)) expect(inA.has(o)).toBe(false);
    const inContent = objectsIn(content);
    for (const o of inA) expect(inContent.has(o)).toBe(false);
  });

  it('every changing-value question has at least two valid value sets', () => {
    for (const q of contentFor('221').sections.flatMap((s) => s.questions)) {
      if (q.kind !== 'generated') continue;
      expect(hasTwoValueSets(getTemplate(q.templateId, q.templateVersion)!, q.parameters)).toBe(true);
    }
  });
});

describe('createAttempt details', () => {
  it('uses only the given rng, never Math.random', () => {
    const spy = vi.spyOn(Math, 'random');
    const c = contentFor('221');
    expect(JSON.stringify(createAttempt(c, seeded(5)))).toBe(JSON.stringify(createAttempt(c, seeded(5))));
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('keeps a one-question section as it is, and fixed content the same', () => {
    const c = small([fixed('q1', 's1', { prompt: 'Same', explanation: 'Why' })]);
    let prev: Attempt | undefined;
    for (let i = 0; i < 20; i++) {
      const a = createAttempt(c, seeded(i), prev);
      expect(a.questions.map((x) => x.questionId)).toEqual(['q1']);
      expect(a.questions[0]).toMatchObject({ prompt: 'Same', explanation: ['Why'], sectionId: 's1' });
      expect(a.questions[0]!.valueKey).toBeUndefined();
      prev = a;
    }
  });

  it('rotates a section by one when the shuffle repeats the previous order', () => {
    const c = small([fixed('a', 's1', {}), fixed('b', 's1', {}), fixed('c', 's1', {})]);
    const prev = createAttempt(c, () => 0.999); // this rng never moves anything
    const next = createAttempt(c, () => 0.999, prev);
    expect(prev.questions.map((x) => x.questionId)).toEqual(['a', 'b', 'c']);
    expect(next.questions.map((x) => x.questionId)).toEqual(['b', 'c', 'a']);
    for (let seed = 0; seed < 200; seed++) {
      const first = createAttempt(c, seeded(seed));
      const second = createAttempt(c, seeded(seed + 1000), first);
      expect(ids(second, 's1')).not.toEqual(ids(first, 's1'));
    }
  });

  it('shuffles fixed single, multiple and order choices, with fresh ids and a matching key', () => {
    const opts = ['A', 'B', 'C', 'D'].map((t) => ({ id: `orig-${t}`, text: t }));
    const c = small([
      fixed('s', 's1', { answerType: 'single', options: opts, correctIds: ['orig-C'] }),
      fixed('m', 's1', { answerType: 'multiple', options: opts, correctIds: ['orig-D', 'orig-A'] }),
      fixed('o', 's1', { answerType: 'order', options: opts, correctIds: [] }),
      fixed('t', 's1', { answerType: 'text', options: [], correctIds: [], accepted: ['Yes'] }),
    ]);
    const seenOrders = new Set<string>();
    for (let seed = 0; seed < 100; seed++) {
      const a = createAttempt(c, seeded(seed));
      const by = (id: string): QuestionInstance => a.questions.find((q) => q.questionId === id)!;
      const textOf = (q: QuestionInstance, id: string) => q.choices.find((x) => x.id === id)!.text;
      const s = by('s'); const m = by('m'); const o = by('o'); const t = by('t');
      expect(s.choices.every((x) => /^c\d$/.test(x.id))).toBe(true);
      expect(s.key.type === 'single' && textOf(s, s.key.choiceId)).toBe('C');
      expect(m.key.type === 'multiple' && m.key.choiceIds.map((i) => textOf(m, i))).toEqual(
        m.choices.filter((x) => x.text === 'A' || x.text === 'D').map((x) => x.text));
      expect(o.key.type === 'order' && o.key.itemIds.map((i) => textOf(o, i))).toEqual(['A', 'B', 'C', 'D']);
      expect(o.choices.map((x) => x.text)).not.toEqual(['A', 'B', 'C', 'D']);
      expect(t.choices).toEqual([]);
      expect(t.key).toEqual({ type: 'text', accepted: ['Yes'] });
      seenOrders.add(s.choices.map((x) => x.text).join(''));
    }
    expect(seenOrders.size).toBeGreaterThan(5);
  });

  it('1A-1F keys use the new ids, and 2A-2F drawings get fresh ids', () => {
    const a = createAttempt(contentFor('221'), seeded(3));
    const pen = a.questions.filter(group('1'));
    expect(pen).toHaveLength(6);
    for (const q of pen) {
      if (q.key.type !== 'order') throw new Error('expected order');
      expect(Object.keys(q.key.pen!.commands).sort()).toEqual(q.choices.map((c) => c.id).sort());
      expect([...q.key.itemIds].sort()).toEqual(q.choices.map((c) => c.id).sort());
    }
    for (const q of a.questions.filter(group('2'))) {
      expect(q.choices.every((c) => c.drawing)).toBe(true);
      expect(q.choices.map((c) => c.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
    }
  });

  it('the correct answer lands in every position (ids give no clue)', () => {
    const content = contentFor('221');
    const positions = new Set<number>();
    for (let seed = 0; seed < 40; seed++) {
      const q = createAttempt(content, seeded(seed)).questions.find(group('2'))!;
      if (q.key.type === 'single') positions.add(q.choices.findIndex((c) => c.id === (q.key as { choiceId: string }).choiceId));
    }
    expect(positions.size).toBe(4);
  });

  it('throws a clear error for a template or version that is missing', () => {
    const c = small([{ kind: 'generated', id: 'g', sectionId: 's1', title: 'g', templateId: '1A', templateVersion: 99, parameters: { ranges: {} } }]);
    expect(() => createAttempt(c, seeded(1))).toThrow(/1A/);
  });

  it('throws when an ordering question has no incorrect order', () => {
    const c = small([fixed('o', 's1', { answerType: 'order', options: [{ id: 'x', text: 'only' }], correctIds: [] })]);
    expect(() => createAttempt(c, seeded(1))).toThrow(/order/i);
  });

  it('never starts a pen question in any order that draws the same picture', () => {
    const content = contentFor('221');
    for (let seed = 0; seed < 25; seed++) {
      for (const q of createAttempt(content, seeded(seed)).questions.filter(group('1'))) {
        expect(isCorrect(q, { type: 'order', itemIds: q.choices.map((c) => c.id) })).toBe(false);
      }
    }
  });
});

describe('a changing-value question with exactly two value sets', () => {
  it('3D with A = 2 and B from 2 to 3 validates, has exactly two sets, and alternates on every try', () => {
    const parameters = { ranges: { A: { min: 2, max: 2 }, B: { min: 2, max: 3 } } };
    const def: QuestionDef = { kind: 'generated', id: 'two', sectionId: 's9', title: 'Two', templateId: '3D', templateVersion: 1, parameters };
    expect(validateQuestion(def)).toEqual([]);
    const t = getTemplate('3D', 1)!;
    expect(listValueSets(t, parameters)).toHaveLength(2);
    const content: QuizContent = { version: 1, courseId: '221', courseName: 'C', sections: [{ id: 's9', title: 'S9', questions: [def] }] };
    expect(validateContent(content)).toEqual([]);
    let prev: Attempt | undefined;
    const keys: string[] = [];
    for (let i = 0; i < 40; i++) {
      const a = createAttempt(content, seeded(i), prev);
      keys.push(a.questions[0]!.valueKey!);
      if (prev) expect(a.questions[0]!.valueKey).not.toBe(prev.questions[0]!.valueKey);
      prev = a;
    }
    expect(new Set(keys).size).toBe(2);
  });
});

describe('createAttempt with shuffle off', () => {
  const noShuffle = { shuffle: false };
  it('keeps content question order and choice order over 50 retries', () => {
    const c = small([fixed('a', 's1', {}), fixed('b', 's1', {}), fixed('c', 's1', { answerType: 'multiple', options: [{ id: 'x', text: 'X' }, { id: 'y', text: 'Y' }, { id: 'z', text: 'Z' }], correctIds: ['x', 'z'] })]);
    let prev: Attempt | undefined;
    for (let i = 0; i < 50; i++) {
      const a = createAttempt(c, seeded(i), prev, noShuffle);
      expect(a.questions.map((q) => q.questionId)).toEqual(['a', 'b', 'c']);
      expect(a.questions[2]!.choices.map((x) => x.text)).toEqual(['X', 'Y', 'Z']);
      prev = a;
    }
  });
  it('still changes values of changing-value questions', () => {
    const c = contentFor('221');
    const changing = c.sections.flatMap((s) => s.questions).filter((q) => q.kind !== 'fixed' && hasTwoValueSets(getTemplate(q.templateId, q.templateVersion)!, q.parameters));
    expect(changing.length).toBeGreaterThan(0);
    const a1 = createAttempt(c, seeded(1), undefined, noShuffle);
    const a2 = createAttempt(c, seeded(2), a1, noShuffle);
    const differs = changing.some((q) => a1.questions.find((x) => x.questionId === q.id)!.valueKey !== a2.questions.find((x) => x.questionId === q.id)!.valueKey);
    expect(differs).toBe(true);
    expect(a2.questions.map((q) => q.questionId)).toEqual(allIds(c));
  });
  it('ordering questions still start in an incorrect order', () => {
    const c = small([fixed('o', 's1', { answerType: 'order', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }], correctIds: [] })]);
    const q = createAttempt(c, seeded(1), undefined, noShuffle).questions[0]!;
    if (q.key.type !== 'order') throw new Error('expected order');
    expect(q.choices.map((x) => x.id)).not.toEqual(q.key.itemIds);
  });
});

describe('createAttempt with shuffle off on the quiz server', () => {
  // With shuffle off, an ordering question would start as the first wrong order (the last two items swapped),
  // which tells a student the answer. The server shuffles ordering items always.
  const orderQuestion = fixed('o', 's1', {
    answerType: 'order', correctIds: [],
    options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }, { id: 'd', text: 'D' }],
  });
  const c = small([fixed('q1', 's1', {}), orderQuestion]);
  const options = { shuffle: false, shuffleOrderItems: true };

  it('shuffles ordering items, never starts correct, and keeps everything else in the saved order', () => {
    const shown = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const a = createAttempt(c, seeded(seed), undefined, options);
      expect(a.questions.map((q) => q.questionId)).toEqual(['q1', 'o']);
      expect(a.questions[0]!.choices.map((x) => x.text)).toEqual(['A', 'B']);
      const o = a.questions[1]!;
      if (o.key.type !== 'order') throw new Error('expected order');
      expect(isCorrect(o, { type: 'order', itemIds: o.choices.map((x) => x.id) })).toBe(false);
      shown.add(o.choices.map((x) => x.text).join(''));
    }
    expect(shown.size).toBeGreaterThan(5);
  });

  it('without the option, shuffle off keeps the old order', () => {
    const a = createAttempt(c, seeded(1), undefined, { shuffle: false });
    const b = createAttempt(c, seeded(2), undefined, { shuffle: false });
    expect(a.questions[1]!.choices.map((x) => x.text)).toEqual(b.questions[1]!.choices.map((x) => x.text));
  });
});

describe('an ordering question whose shuffle lands on the correct order', () => {
  // The first calls return 0.999..., which makes the shuffle keep every item in place (the correct order).
  const identityFirst = (calls: number, seed: number) => {
    const rest = seeded(seed);
    let n = 0;
    return () => (n++ < calls ? 0.9999999 : rest());
  };
  const orderOf = (count: number) => fixed('o', 's1', {
    answerType: 'order', correctIds: [],
    options: Array.from({ length: count }, (_, i) => ({ id: `i${i}`, text: String.fromCharCode(65 + i) })),
  });

  it('shuffles again with the rng, so the shown order is not always the same wrong order', () => {
    const c = small([orderOf(4)]);
    const shown = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const q = createAttempt(c, identityFirst(3, seed)).questions[0]!;
      if (q.key.type !== 'order') throw new Error('expected order');
      expect(isCorrect(q, { type: 'order', itemIds: q.choices.map((x) => x.id) })).toBe(false);
      shown.add(q.choices.map((x) => x.text).join(''));
    }
    // 23 wrong orders exist; the old fallback always showed ABDC.
    expect(shown.size).toBeGreaterThan(10);
  });

  it('a 2-item list is rotated', () => {
    const q = createAttempt(small([orderOf(2)]), identityFirst(1, 1)).questions[0]!;
    expect(q.choices.map((x) => x.text)).toEqual(['B', 'A']);
  });

  it('a list that keeps shuffling correct still ends in a wrong order', () => {
    const always = () => 0.9999999; // every shuffle keeps the correct order
    const q = createAttempt(small([orderOf(5)]), always).questions[0]!;
    if (q.key.type !== 'order') throw new Error('expected order');
    expect(isCorrect(q, { type: 'order', itemIds: q.choices.map((x) => x.id) })).toBe(false);
  });
});

it('P2H retries change the printed expression even when a hidden operand changes', () => {
  const question = contentFor('431').sections.flatMap(s => s.questions).find(q => q.id === 'builtin-P2H-v1')!;
  const content = small([question]);
  const rng = seeded(42);
  let before = createAttempt(content, rng);
  for (let i = 0; i < 3000; i++) {
    const after = createAttempt(content, rng, before);
    expect(after.questions[0]!.code).not.toEqual(before.questions[0]!.code);
    before = after;
  }
});
