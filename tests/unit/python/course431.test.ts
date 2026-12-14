import { describe, expect, it } from 'vitest';
import { createAttempt } from '../../../src/quiz/attempt';
import { conceptOf, PY_CONCEPTS } from '../../../src/quiz/concepts';
import { buildContent, builtInQuestions, decodeContent, encodeContent } from '../../../src/quiz/content';
import { PY_SECTIONS, STARTER_COURSES, starterSectionOf, updatedStarterSections } from '../../../src/quiz/courses';
import { seeded } from '../../../src/quiz/random';
import { toStudentQuestion } from '../../../src/quiz/studentView';
import { findTemplate, MIX_TEMPLATES, PY_TEMPLATES, TEMPLATES, templatesForCourse } from '../../../src/quiz/templates/registry';
import type { TemplateId } from '../../../src/quiz/types';
import { validateCourse } from '../../../src/quiz/validate';
import { guideStyles } from '../../../src/student/Guide';

const course431 = STARTER_COURSES.find((c) => c.id === '431')!;

describe('course 431 (Python Basic)', () => {
  it('is a starter course with 8 sections p1-p8 in the Python concept order', () => {
    expect(course431.name).toBe('431 - Python Basic');
    expect(course431.active).toBe(true);
    expect(course431.sections.map((s) => s.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']);
    expect(course431.sections.map((s) => s.title)).toEqual(PY_CONCEPTS.map((c) => c.title));
    expect(PY_SECTIONS).toEqual(course431.sections);
    expect(validateCourse(course431)).toEqual([]);
    expect(updatedStarterSections(course431.sections)).toBeNull();
    PY_CONCEPTS.forEach((c, i) => expect(starterSectionOf(c.id)).toBe(`p${i + 1}`));
  });

  it('gives 431 only Python questions, each in the section of its concept, and leaves the other courses as they were', () => {
    const py = builtInQuestions('431');
    expect(py).toHaveLength(105);
    for (const q of py) {
      if (q.kind !== 'generated') throw new Error('built-in questions are generated');
      expect(q.templateId).toMatch(/^P[1-8][A-R]$/);
      expect(q.sectionId).toBe(`p${q.templateId[1]}`);
      expect(conceptOf(q.templateId)).toBe(PY_CONCEPTS[Number(q.templateId[1]) - 1]!.id);
    }
    expect(builtInQuestions('312')).toHaveLength(114);
    expect(builtInQuestions('312').every((q) => q.kind === 'generated' && q.templateId.startsWith('M'))).toBe(true);
    for (const c of ['221', '212']) expect(builtInQuestions(c)).toHaveLength(74);
    expect(templatesForCourse('431')).toBe(PY_TEMPLATES);
    expect(templatesForCourse('312')).toBe(MIX_TEMPLATES);
    expect(templatesForCourse('221')).toBe(TEMPLATES);
    expect(findTemplate('P6B')?.id).toBe('P6B');
  });

  it('saves and reads back a quiz with all 105 questions, and starts tries with new values', () => {
    const content = decodeContent(encodeContent(buildContent(course431, builtInQuestions('431'))));
    expect(content.sections.map((s) => s.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']);
    let previous;
    for (let i = 1; i <= 15; i++) {
      const attempt = createAttempt(content, seeded(i), previous);
      expect(attempt.questions).toHaveLength(105);
      previous = attempt;
    }
  });

  it('sends students no answer, explanation or level: only the safe fields', () => {
    const content = buildContent(course431, builtInQuestions('431'));
    for (const seed of [3, 42]) {
      const attempt = createAttempt(content, seeded(seed));
      for (const q of attempt.questions) {
        const def = content.sections.flatMap((s) => s.questions).find((d) => d.id === q.questionId)!;
        const id = def.kind === 'generated' ? (def.templateId as TemplateId) : undefined;
        const shown = toStudentQuestion(q, id);
        const json = JSON.stringify(shown);
        expect(shown).not.toHaveProperty('key');
        expect(shown).not.toHaveProperty('explanation');
        expect(shown).not.toHaveProperty('valueKey');
        expect(json).not.toMatch(/"(easy|medium|hard)"/i);
        expect(json).not.toContain('accepted');
        expect(json).not.toContain('itemIds');
      }
    }
  });

  it('shows the Python guide for 431 questions only, never for the Mix code of 312', () => {
    const code = { style: 'python' as const, scripts: [] };
    expect(guideStyles({ code, templateId: 'P4B' })).toEqual(['python']);
    expect(guideStyles({ code, templateId: 'M3A' })).toEqual([]);
    expect(guideStyles({ code })).toEqual([]);
    expect(guideStyles({ templateId: 'P1A' })).toEqual([]);
  });
});
