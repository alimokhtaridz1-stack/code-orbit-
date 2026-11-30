import { describe, expect, it } from 'vitest';
import { contentVersion, fitsContent } from '../../src/student/tryCheck';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, builtInQuestions } from '../../src/quiz/content';
import { createAttempt } from '../../src/quiz/attempt';
import { seeded } from '../../src/quiz/random';

const course = STARTER_COURSES[0]!;
const all = builtInQuestions('221');
const content = buildContent(course, all.slice(0, 6));
const other = buildContent(course, all.slice(0, 5));
const ID = 'class-a-23456789abcdefgh';

describe('contentVersion', () => {
  it('is the same for the same quiz and content, and different otherwise', () => {
    expect(contentVersion({ id: ID, content })).toBe(contentVersion({ id: ID, content: structuredClone(content) }));
    expect(contentVersion({ id: ID, content })).not.toBe(contentVersion({ id: ID, content: other }));
    expect(contentVersion({ id: ID, content })).not.toBe(contentVersion({ id: 'class-b-23456789abcdefgh', content }));
    const renamed = { ...content, courseName: `${content.courseName} x` };
    expect(contentVersion({ id: ID, content })).not.toBe(contentVersion({ id: ID, content: renamed }));
  });
});

describe('fitsContent', () => {
  const attempt = createAttempt(content, seeded(1));
  it('accepts an attempt made from the content', () => {
    expect(fitsContent(attempt, content)).toBe(true);
  });
  it('refuses missing, extra, repeated or moved questions', () => {
    expect(fitsContent(attempt, other)).toBe(false);
    expect(fitsContent({ questions: attempt.questions.slice(1) }, content)).toBe(false);
    expect(fitsContent({ questions: [...attempt.questions, attempt.questions[0]!] }, content)).toBe(false);
    const repeated = [...attempt.questions.slice(0, -1), attempt.questions[0]!];
    expect(fitsContent({ questions: repeated }, content)).toBe(false);
    const moved = attempt.questions.map((q, i) => (i === 0 ? { ...q, sectionId: 's9' } : q));
    expect(fitsContent({ questions: moved }, content)).toBe(false);
  });
});
