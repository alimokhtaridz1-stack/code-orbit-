import { describe, expect, it } from 'vitest';
import { buildContent, builtInQuestions } from '../../src/quiz/content';
import { LEVELS, levelOf, TEMPLATE_LEVEL } from '../../src/quiz/levels';
import { createAttempt } from '../../src/quiz/attempt';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { toStudentQuestion } from '../../src/quiz/studentView';
import { TEMPLATES } from '../../src/quiz/templates/registry';
import { seeded } from '../../src/quiz/random';

describe('teacher-only levels', () => {
  it('names three levels, easiest first', () => {
    expect(LEVELS.map((l) => l.title)).toEqual(['Easy', 'Medium', 'Hard']);
  });

  it('gives every built-in type exactly one level', () => {
    expect(Object.keys(TEMPLATE_LEVEL).sort()).toEqual(TEMPLATES.map((t) => t.id).sort());
  });

  it('has a real mix: every level is used by at least 15 types, and every concept has an Easy type', () => {
    const count = (id: string) => Object.values(TEMPLATE_LEVEL).filter((l) => l === id).length;
    for (const l of LEVELS) expect(count(l.id)).toBeGreaterThanOrEqual(15);
    const concepts = new Set(TEMPLATES.map((t) => t.sectionId));
    for (const s of concepts) {
      expect(TEMPLATES.some((t) => t.sectionId === s && TEMPLATE_LEVEL[t.id] === 'easy'), s).toBe(true);
    }
  });

  it('finds the level of a built-in question and none for a teacher-written one', () => {
    const q = builtInQuestions('221').find((d) => d.id === 'builtin-1D-v1')!;
    expect(levelOf(q)?.title).toBe('Easy');
    expect(levelOf({ kind: 'fixed', id: 'mine', sectionId: 's1', title: 'Mine', fixed: {} as never })).toBeUndefined();
  });

  it('is never part of what a student receives', () => {
    for (const course of STARTER_COURSES.filter((c) => c.id === '221' || c.id === '212')) {
      const content = buildContent(course, builtInQuestions(course.id));
      for (let seed = 1; seed <= 3; seed++) {
        for (const q of createAttempt(content, seeded(seed)).questions) {
          const shown = JSON.stringify(toStudentQuestion(q, q.questionId.split('-')[1] as never));
          expect(shown, q.questionId).not.toMatch(/"level"|\b(Easy|Medium|Hard)\b/);
        }
      }
    }
  });
});
