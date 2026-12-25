import { expect, it } from 'vitest';
import { buildTry, teacherReview } from '../../functions/src/core';
import { isTryReview } from '../../src/data/tryReview';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, builtInQuestions } from '../../src/quiz/content';
import { seeded } from '../../src/quiz/random';

it.each(['221', '312', '431'])('keeps shuffled questions, scores and explanations aligned for %s', id => {
  const course = STARTER_COURSES.find(c => c.id === id)!;
  const pool = builtInQuestions(id);
  const content = buildContent(course, pool);
  const { built } = buildTry(content, pool.length, true, 'orbit', seeded(41));
  built.finalAnswers = {};
  const rows = teacherReview(built, true);
  expect(rows.length).toBe(pool.length);
  expect(isTryReview(JSON.parse(JSON.stringify(rows)), built.questionIndexes)).toBe(true);
  for (const [i, row] of rows.entries()) {
    const original = built.attempt.questions[i]!;
    expect(built.questionIds[row.index]).toBe(original.questionId);
    expect(row.question.choices).toEqual(original.choices);
    expect(row.question.explanation).toEqual(original.explanation);
    expect(row.answer).toBeNull();
  }
  expect(isTryReview(rows.slice(1), built.questionIndexes)).toBe(false);
  rows[0]!.question.choices.push({ id: 'bad', drawing: [{ x1: NaN, x2: 0, y1: 0, y2: 0 }] });
  expect(isTryReview(rows, built.questionIndexes)).toBe(false);
});
