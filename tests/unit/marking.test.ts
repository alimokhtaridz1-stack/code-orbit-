import { describe, expect, it } from 'vitest';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, builtInQuestions, contentSummary, type QuestionDef, type QuizContent } from '../../src/quiz/content';
import { validateContent } from '../../src/quiz/validate';
import { summarizeResults } from '../../src/data/results';
import { createAttempt } from '../../src/quiz/attempt';
import { isCorrect, scoreAttempt } from '../../src/quiz/marking';
import { seeded } from '../../src/quiz/random';
import { runPen, sameDrawing } from '../../src/quiz/pen';
import type { Answer, QuestionInstance } from '../../src/data/schema';
import type { PenCommand } from '../../src/quiz/types';

const base = { prompt: 'p', notes: [], explanation: [], questionId: 'q', sectionId: 's1' };
const ch = (...ids: string[]) => ids.map((id) => ({ id, text: id }));
const single: QuestionInstance = { ...base, choices: ch('c1', 'c2', 'c3'), key: { type: 'single', choiceId: 'c2' } };
const multiple: QuestionInstance = { ...base, choices: ch('c1', 'c2', 'c3', 'c4'), key: { type: 'multiple', choiceIds: ['c1', 'c3'] } };
const text: QuestionInstance = { ...base, choices: [], key: { type: 'text', accepted: ['Hello World', ' yes '] } };
const order: QuestionInstance = { ...base, choices: ch('c1', 'c2', 'c3'), key: { type: 'order', itemIds: ['c2', 'c3', 'c1'] } };

describe('isCorrect', () => {
  it('single', () => {
    expect(isCorrect(single, { type: 'single', choiceId: 'c2' })).toBe(true);
    expect(isCorrect(single, { type: 'single', choiceId: 'c1' })).toBe(false);
    expect(isCorrect(single, { type: 'single', choiceId: '' })).toBe(false);
    expect(isCorrect(single, undefined)).toBe(false);
  });
  it('multiple needs exactly the right set, in any order, with no duplicates', () => {
    expect(isCorrect(multiple, { type: 'multiple', choiceIds: ['c3', 'c1'] })).toBe(true);
    expect(isCorrect(multiple, { type: 'multiple', choiceIds: ['c1'] })).toBe(false);
    expect(isCorrect(multiple, { type: 'multiple', choiceIds: ['c1', 'c3', 'c4'] })).toBe(false);
    expect(isCorrect(multiple, { type: 'multiple', choiceIds: ['c1', 'c1'] })).toBe(false);
    expect(isCorrect(multiple, { type: 'multiple', choiceIds: ['c1', 'c3', 'c3'] })).toBe(false);
    expect(isCorrect(multiple, { type: 'multiple', choiceIds: [] })).toBe(false);
    expect(isCorrect(multiple, { type: 'multiple', choiceIds: ['c1', 'zz'] })).toBe(false);
  });
  it('text ignores case and outside spaces on both sides; blank is always wrong', () => {
    expect(isCorrect(text, { type: 'text', value: '  HELLO world ' })).toBe(true);
    expect(isCorrect(text, { type: 'text', value: 'YES' })).toBe(true);
    expect(isCorrect(text, { type: 'text', value: 'hello  world' })).toBe(false);
    expect(isCorrect(text, { type: 'text', value: '' })).toBe(false);
    expect(isCorrect(text, { type: 'text', value: '   ' })).toBe(false);
    const blankAccepted: QuestionInstance = { ...text, key: { type: 'text', accepted: ['', '  ', 'ok'] } };
    expect(isCorrect(blankAccepted, { type: 'text', value: '' })).toBe(false);
    expect(isCorrect(blankAccepted, { type: 'text', value: '  ' })).toBe(false);
    expect(isCorrect(blankAccepted, { type: 'text', value: 'OK' })).toBe(true);
  });
  it('order (no pen) needs the exact order; missing, repeated or unknown ids are wrong', () => {
    expect(isCorrect(order, { type: 'order', itemIds: ['c2', 'c3', 'c1'] })).toBe(true);
    expect(isCorrect(order, { type: 'order', itemIds: ['c1', 'c2', 'c3'] })).toBe(false);
    expect(isCorrect(order, { type: 'order', itemIds: ['c2', 'c3'] })).toBe(false);
    expect(isCorrect(order, { type: 'order', itemIds: ['c2', 'c3', 'c1', 'c1'] })).toBe(false);
    expect(isCorrect(order, { type: 'order', itemIds: ['c2', 'c2', 'c1'] })).toBe(false);
    expect(isCorrect(order, { type: 'order', itemIds: ['c2', 'c3', 'zz'] })).toBe(false);
    expect(isCorrect(order, { type: 'order', itemIds: [] })).toBe(false);
  });
  it('a wrong type is wrong and does not throw', () => {
    const answers: Answer[] = [
      { type: 'text', value: 'c2' }, { type: 'multiple', choiceIds: ['c2'] },
      { type: 'order', itemIds: ['c2'] }, { type: 'single', choiceId: 'c2' },
    ];
    for (const a of answers.slice(0, 3)) expect(isCorrect(single, a)).toBe(false);
    expect(isCorrect(text, answers[3]!)).toBe(false);
    expect(isCorrect(order, answers[3]!)).toBe(false);
    expect(isCorrect(multiple, answers[0]!)).toBe(false);
    for (const bad of [null, 5, 'x', {}, { type: 'single' }, { type: 'multiple', choiceIds: 'c1' }, { type: 'order', itemIds: null }, { type: 'text', value: 5 }]) {
      for (const q of [single, multiple, text, order]) expect(isCorrect(q, bad as never)).toBe(false);
    }
  });
});

describe('pen ordering', () => {
  const cmds: Record<string, PenCommand> = {
    a: { op: 'down' }, b: { op: 'move', amount: 10 }, c: { op: 'right', amount: 90 }, d: { op: 'up' },
  };
  const pen: QuestionInstance = {
    ...base, choices: ch('a', 'b', 'c', 'd'),
    key: { type: 'order', itemIds: ['a', 'b', 'c', 'd'], pen: { rounds: 2, commands: cmds } },
  };
  it('accepts every order that draws the same picture and rejects other drawings', () => {
    const perms = (xs: string[]): string[][] =>
      xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
    const draw = (o: string[]) => runPen(Array.from({ length: 2 }, () => o.map((i) => cmds[i]!)).flat());
    const target = draw(['a', 'b', 'c', 'd']);
    let same = 0;
    let diff = 0;
    for (const p of perms(['a', 'b', 'c', 'd'])) {
      const expected = sameDrawing(draw(p), target);
      expect(isCorrect(pen, { type: 'order', itemIds: p })).toBe(expected);
      if (expected) same++; else diff++;
    }
    expect(same).toBeGreaterThan(0);
    expect(diff).toBeGreaterThan(0);
    expect(isCorrect(pen, { type: 'order', itemIds: ['a', 'b', 'c'] })).toBe(false);
    expect(isCorrect(pen, { type: 'order', itemIds: ['a', 'b', 'c', 'c'] })).toBe(false);
    expect(isCorrect(pen, { type: 'order', itemIds: ['a', 'b', 'c', 'zz'] })).toBe(false);
  });
  it('built-in pen questions: the key order is correct and uses the shown ids', () => {
    const content = buildContent(STARTER_COURSES[0]!, builtInQuestions('221'));
    for (let seed = 0; seed < 20; seed++) {
      const pen = createAttempt(content, seeded(seed)).questions.filter((x) => /^builtin-1[A-Z]-/.test(x.questionId));
      expect(pen).toHaveLength(6);
      for (const q of pen) {
        if (q.key.type !== 'order' || !q.key.pen) throw new Error('expected a pen question');
        expect(isCorrect(q, { type: 'order', itemIds: q.key.itemIds })).toBe(true);
        const shown = q.choices.map((c) => c.id).sort();
        expect(Object.keys(q.key.pen.commands).sort()).toEqual(shown);
      }
    }
  });
});

describe('scoreAttempt', () => {
  const content = buildContent(STARTER_COURSES[0]!, builtInQuestions('221'));
  const attempt = createAttempt(content, seeded(11));
  const right = (q: QuestionInstance): Answer => {
    const k = q.key;
    if (k.type === 'single') return { type: 'single', choiceId: k.choiceId };
    if (k.type === 'multiple') return { type: 'multiple', choiceIds: [...k.choiceIds].reverse() };
    if (k.type === 'text') return { type: 'text', value: ` ${k.accepted[0]!.toUpperCase()} ` };
    return { type: 'order', itemIds: k.itemIds };
  };
  it('blank answers score 0 with an entry for every section', () => {
    const s = scoreAttempt(attempt, {});
    expect(s.total).toBe(0);
    expect(Object.keys(s.bySection).sort()).toEqual(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']);
    expect(Object.values(s.bySection).every((n) => n === 0)).toBe(true);
    expect(Object.keys(s.correct)).toHaveLength(74);
    expect(Object.values(s.correct).every((b) => !b)).toBe(true);
  });
  it('all right scores 74 with the right count in each section', () => {
    const answers = Object.fromEntries(attempt.questions.map((q) => [q.questionId, right(q)]));
    const s = scoreAttempt(attempt, answers);
    expect(s.total).toBe(74);
    expect(s.bySection).toEqual({ s1: 5, s2: 8, s3: 12, s4: 6, s5: 7, s6: 8, s7: 4, s8: 14, s9: 10 });
  });
  it('counts only the right ones and ignores answers for unknown questions', () => {
    const [q1, q2, q3] = attempt.questions;
    const s = scoreAttempt(attempt, {
      [q1!.questionId]: right(q1!), [q2!.questionId]: right(q2!),
      [q3!.questionId]: { type: 'text', value: '' }, nope: { type: 'text', value: 'x' },
    });
    expect(s.total).toBe(2);
    expect(s.bySection[q1!.sectionId]).toBe(q1!.sectionId === q2!.sectionId ? 2 : 1);
    expect(s.correct[q3!.questionId]).toBe(false);
    expect(s.correct.nope).toBeUndefined();
  });
  it('an empty attempt scores 0', () => {
    expect(scoreAttempt({ questions: [] }, {})).toEqual({ total: 0, bySection: {}, correct: {} });
  });
});

describe('typed answers that look the same', () => {
  const q = (accepted: string[]): QuestionInstance => ({ ...base, choices: [], key: { type: 'text', accepted } });
  const forms: [string, string][] = [['é', 'é'], ['أ', 'أ']];
  for (const [a, b] of forms) {
    it(`${JSON.stringify(a)} and ${JSON.stringify(b)} match in both directions`, () => {
      expect(isCorrect(q([a]), { type: 'text', value: ` ${b} ` })).toBe(true);
      expect(isCorrect(q([b]), { type: 'text', value: a })).toBe(true);
      expect(isCorrect(q([`  ${a.toUpperCase()}`]), { type: 'text', value: b })).toBe(true);
    });
  }
});

describe('IDs that are also object property names', () => {
  const names = ['constructor', 'toString', 'hasOwnProperty'];
  const mk = (id: string, sectionId: string, optionId: string): QuestionDef => ({
    kind: 'fixed', id, sectionId, title: id,
    fixed: {
      answerType: 'single', prompt: 'P', explanation: 'E', accepted: [], correctIds: [optionId],
      options: [{ id: optionId, text: 'Right' }, { id: 'other', text: 'Wrong' }],
    },
  });
  const content: QuizContent = {
    version: 1, courseId: 'constructor', courseName: 'C',
    sections: names.map((n) => ({ id: n, title: n, questions: [mk(n, n, n), mk(`${n}2`, n, n)] })),
  };
  it('work from validation through a try, scoring and the teacher summary', () => {
    expect(validateContent(content)).toEqual([]);
    const summary = contentSummary(content);
    expect(summary.sectionCounts).toEqual({ constructor: 2, toString: 2, hasOwnProperty: 2 });
    const attempt = createAttempt(content, seeded(4));
    expect(attempt.questions).toHaveLength(6);
    const answers: Record<string, Answer> = {};
    for (const x of attempt.questions) {
      if (x.key.type !== 'single') throw new Error('expected single');
      answers[x.questionId] = { type: 'single', choiceId: x.key.choiceId };
    }
    delete answers.toString2;
    const score = scoreAttempt(attempt, answers);
    expect(score.total).toBe(5);
    expect(Object.hasOwn(score.bySection, 'constructor') && score.bySection.constructor).toBe(2);
    expect(score.bySection.toString).toBe(1);
    expect(score.bySection.hasOwnProperty).toBe(2);
    expect(Object.keys(score.correct).sort()).toEqual(attempt.questions.map((x) => x.questionId).sort());
    expect(score.correct.constructor).toBe(true);
    expect(score.correct.toString2).toBe(false);
    // a section with no answers still has its own 0 entry
    expect(scoreAttempt(attempt, {}).bySection).toEqual({ constructor: 0, toString: 0, hasOwnProperty: 0 });
    const record = {
      id: 'r1', nickname: 'Amy', nicknameKey: 'constructor', status: 'finished' as const,
      startedAt: new Date(1000), finishedAt: new Date(2000), questionCount: 6, sectionCounts: summary.sectionCounts,
      totalScore: score.total, sectionScores: score.bySection,
    };
    const r = summarizeResults([record], summary.sectionIds, 10, new Date(5000));
    expect(r.groups[0]).toMatchObject({ key: 'constructor', best: 5, needsPractice: 'toString' });
    // a record that lacks a section score treats it as 0, never NaN or an inherited function
    const sparse = { ...record, sectionScores: { constructor: 2 } };
    expect(summarizeResults([sparse], summary.sectionIds, 10, new Date(5000)).groups[0]!.needsPractice).toBe('toString');
  });
});

describe('typed whole numbers may have a unit of seconds', () => {
  const q = { questionId: 'q', sectionId: 's', prompt: 'p', notes: [], choices: [], explanation: [], key: { type: 'text', accepted: ['6'] } } as never;
  const word = { questionId: 'w', sectionId: 's', prompt: 'p', notes: [], choices: [], explanation: [], key: { type: 'text', accepted: ['cat'] } } as never;
  it('accepts 6, 6 s, 6s, 6 sec, 6 seconds, in any case', async () => {
    const { isCorrect } = await import('../../src/quiz/marking');
    for (const typed of ['6', ' 6 ', '6 s', '6s', '6 sec', '6 secs', '6 second', '6 seconds', '6 Seconds', '6 s.']) {
      expect(isCorrect(q, { type: 'text', value: typed }), typed).toBe(true);
    }
  });
  it('refuses other numbers, other units and units on words', async () => {
    const { isCorrect } = await import('../../src/quiz/marking');
    for (const typed of ['7 s', '6 m', '6 minutes', '66', 's', '6 s s']) expect(isCorrect(q, { type: 'text', value: typed }), typed).toBe(false);
    expect(isCorrect(word, { type: 'text', value: 'cat s' })).toBe(false);
  });
});
