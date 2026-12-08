import { describe, expect, it } from 'vitest';
import { createAttempt } from '../../../src/quiz/attempt';
import { conceptOf, MIX_CONCEPTS } from '../../../src/quiz/concepts';
import { builtInQuestions, buildContent, encodeContent, decodeContent } from '../../../src/quiz/content';
import { MIX_SECTIONS, STARTER_COURSES, updatedStarterSections } from '../../../src/quiz/courses';
import { levelIdOf, MIX_LEVEL } from '../../../src/quiz/levels';
import { seeded } from '../../../src/quiz/random';
import { toStudentQuestion } from '../../../src/quiz/studentView';
import { findTemplate, MIX_TEMPLATES, TEMPLATES, templatesForCourse } from '../../../src/quiz/templates/registry';
import type { MixTemplateId } from '../../../src/quiz/types';
import { validateCourse } from '../../../src/quiz/validate';

const course312 = STARTER_COURSES.find((c) => c.id === '312')!;

describe('course 312 (Mix Advanced)', () => {
  it('has the 114 approved types: 62 Easy, 43 Medium, 9 Hard, each with a level', () => {
    expect(MIX_TEMPLATES).toHaveLength(114);
    expect(Object.keys(MIX_LEVEL).sort()).toEqual(MIX_TEMPLATES.map((t) => t.id).sort());
    const count = (l: string) => MIX_TEMPLATES.filter((t) => levelIdOf(t.id) === l).length;
    expect([count('easy'), count('medium'), count('hard')]).toEqual([62, 43, 9]);
  });

  it('is a starter course with 9 sections m1-m9 in the Mix concept order', () => {
    expect(course312.name).toBe('312 - Mix Advanced');
    expect(course312.sections.map((s) => s.id)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9']);
    expect(course312.sections.map((s) => s.title)).toEqual(MIX_CONCEPTS.map((c) => c.title));
    expect(MIX_SECTIONS).toEqual(course312.sections);
    expect(validateCourse(course312)).toEqual([]);
    expect(updatedStarterSections(course312.sections)).toBeNull();
  });

  it('gives 312 only Mix questions, and 221/212 only Blox ones', () => {
    const mix = builtInQuestions('312');
    expect(mix).toHaveLength(114);
    for (const q of mix) {
      if (q.kind !== 'generated') throw new Error('built-in questions are generated');
      expect(q.templateId).toMatch(/^M\d[A-R]$/);
      expect(q.sectionId).toBe(`m${q.templateId[1]}`);
      expect(conceptOf(q.templateId)).toBe(MIX_CONCEPTS[Number(q.templateId[1]) - 1]!.id);
    }
    for (const c of ['221', '212']) {
      expect(builtInQuestions(c)).toHaveLength(74);
      expect(builtInQuestions(c).every((q) => q.kind === 'generated' && !q.templateId.startsWith('M'))).toBe(true);
    }
    expect(templatesForCourse('312')).toBe(MIX_TEMPLATES);
    expect(templatesForCourse('221')).toBe(TEMPLATES);
    expect(findTemplate('M5D')?.id).toBe('M5D');
    expect(findTemplate('3A')?.id).toBe('3A');
  });

  it('saves and reads back a 312 quiz of up to 100 questions, and starts tries with new values', () => {
    const chosen = builtInQuestions('312').slice(0, 100);
    const content = decodeContent(encodeContent(buildContent(course312, chosen)));
    expect(content.sections.map((s) => s.id)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8']);
    let previous;
    for (let i = 1; i <= 15; i++) {
      const attempt = createAttempt(content, seeded(i), previous);
      expect(attempt.questions).toHaveLength(100);
      previous = attempt;
    }
  });

  it('sends students no answer, explanation or level: only the safe fields', () => {
    const content = buildContent(course312, builtInQuestions('312').slice(14, 114));
    const attempt = createAttempt(content, seeded(42));
    for (const q of attempt.questions) {
      const def = content.sections.flatMap((s) => s.questions).find((d) => d.id === q.questionId)!;
      const id = def.kind === 'generated' ? (def.templateId as MixTemplateId) : undefined;
      const shown = toStudentQuestion(q, id);
      const json = JSON.stringify(shown);
      expect(Object.keys(shown).sort()).toEqual(expect.arrayContaining(['answerType', 'choices', 'notes', 'prompt', 'questionId', 'sectionId']));
      expect(shown).not.toHaveProperty('key');
      expect(shown).not.toHaveProperty('explanation');
      expect(shown).not.toHaveProperty('valueKey');
      expect(json).not.toMatch(/"(easy|medium|hard)"/i);
      if (q.key.type === 'text') {
        expect(shown.choices).toEqual([]);
        // A typed answer is not in what the student gets, unless the number is also part of the question.
        expect(json).not.toContain('accepted');
      }
    }
  });
});
