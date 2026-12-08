import { describe, expect, it } from 'vitest';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, builtInQuestions, type QuestionDef, type QuizContent } from '../../src/quiz/content';
import { createAttempt } from '../../src/quiz/attempt';
import { seeded } from '../../src/quiz/random';
import { correctOf, toStudentQuestion } from '../../src/quiz/studentView';
import type { QuestionInstance } from '../../src/data/schema';

/** Field names that would give the answer away, anywhere in a student question. */
const FORBIDDEN = ['key', 'explanation', 'accepted', 'itemIds', 'choiceId', 'choiceIds', 'correct', 'correctIds', 'isCorrect', 'right', 'valueKey', 'pen', 'commands', 'rounds'];

function fieldNames(v: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(v)) for (const x of v) fieldNames(x, into);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { into.add(k); fieldNames(x, into); }
  return into;
}

type FixedBody = Extract<QuestionDef, { kind: 'fixed' }>['fixed'];
const fixed = (id: string, f: Partial<FixedBody>): QuestionDef => ({
  kind: 'fixed', id, sectionId: 's1', title: id,
  fixed: {
    answerType: 'single', prompt: `Prompt ${id}`, explanation: 'Because.', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }],
    correctIds: ['a'], accepted: [], ...f,
  },
});
const FIXED: QuizContent = {
  version: 1, courseId: 'c', courseName: 'C',
  sections: [{
    id: 's1', title: 'S1',
    questions: [
      fixed('single', { picture: { file: 'robot.png', alt: 'A robot' } }),
      fixed('multiple', { answerType: 'multiple', correctIds: ['a', 'c'] }),
      fixed('text', { answerType: 'text', options: [], correctIds: [], accepted: ['ten', '10'] }),
      fixed('order', { answerType: 'order', correctIds: [] }),
    ],
  }],
};

function allQuestions(): { q: QuestionInstance; templateId?: string }[] {
  const out: { q: QuestionInstance; templateId?: string }[] = [];
  for (const course of STARTER_COURSES.filter((c) => c.id === '221' || c.id === '212')) {
    const content = buildContent(course, builtInQuestions(course.id));
    for (let seed = 1; seed <= 5; seed++) {
      for (const q of createAttempt(content, seeded(seed)).questions) {
        out.push({ q, templateId: q.questionId.split('-')[1] });
      }
    }
  }
  for (const shuffle of [true, false]) for (const q of createAttempt(FIXED, seeded(3), undefined, { shuffle }).questions) out.push({ q });
  return out;
}

describe('toStudentQuestion', () => {
  const questions = allQuestions();

  it('covers all 74 built-in types and the 4 fixed types', () => {
    expect(new Set(questions.flatMap((x) => (x.templateId ? [x.templateId] : []))).size).toBe(74);
    expect(new Set(questions.filter((x) => !x.templateId).map((x) => x.q.key.type))).toEqual(new Set(['single', 'multiple', 'text', 'order']));
  });

  it('has no answer key, explanation, accepted answers, correct order, correct flag or value key at any depth', () => {
    for (const { q, templateId } of questions) {
      const s = toStudentQuestion(q, templateId as never);
      const names = fieldNames(s);
      for (const bad of FORBIDDEN) expect(names.has(bad), `${q.questionId} has "${bad}"`).toBe(false);
      const json = JSON.stringify(s);
      expect(json).not.toContain('"key"');
      expect(json).not.toContain('"explanation"');
      // A typed answer may look like a block the question shows (the answer "1 s" and the LEGO block "1 s"):
      // that is part of the question, not a leak.
      const shown = new Set<string>();
      const walk = (nodes: { text: string; body?: unknown[] }[]): void => {
        for (const n of nodes) { shown.add(n.text); if (n.body) walk(n.body as never); }
      };
      for (const script of q.code?.scripts ?? []) walk(script as never);
      if (q.key.type === 'text') for (const a of q.key.accepted) if (!shown.has(a)) expect(json).not.toContain(JSON.stringify(a));
      for (const e of q.explanation) if (e.length > 0) expect(json).not.toContain(JSON.stringify(e).slice(1, -1));
    }
  });

  it('keeps what the student needs to answer: prompt, notes, code, target drawing, picture, choices and the answer type', () => {
    for (const { q, templateId } of questions) {
      const s = toStudentQuestion(q, templateId as never);
      expect(s.questionId).toBe(q.questionId);
      expect(s.sectionId).toBe(q.sectionId);
      expect(s.answerType).toBe(q.key.type);
      expect(s.prompt).toBe(q.prompt);
      expect(s.notes).toEqual(q.notes);
      expect(s.code).toEqual(q.code);
      expect(s.target).toEqual(q.target);
      expect(s.picture).toEqual(q.picture);
      expect(s.choices).toEqual(q.choices);
      if (templateId) expect(s.templateId).toBe(templateId);
      else expect('templateId' in s).toBe(false);
    }
  });

  it('copies, so changing the student question does not change the try', () => {
    const { q } = questions[0]!;
    const before = JSON.stringify(q);
    const s = toStudentQuestion(q);
    s.choices[0]!.id = 'changed';
    s.notes.push('x');
    expect(JSON.stringify(q)).toBe(before);
  });
});

describe('correctOf', () => {
  it('gives the key in the shown choice IDs, without the pen commands', () => {
    for (const { q } of allQuestions()) {
      const c = correctOf(q);
      expect(c.type).toBe(q.key.type);
      expect('pen' in c).toBe(false);
      if (q.key.type === 'order') expect(c).toEqual({ type: 'order', itemIds: q.key.itemIds });
      else expect(c).toEqual(q.key);
    }
  });
});
