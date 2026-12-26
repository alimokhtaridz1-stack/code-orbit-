import { describe, expect, it } from 'vitest';
import { bestStreakFor, scorePercent } from '../../src/quiz/score';

describe('scorePercent', () => {
  it('keeps a score below the star threshold it has not reached', () => {
    expect(scorePercent(38,51)).toBe(74.5);
    expect(scorePercent(50,101)).toBe(49.5);
    expect(scorePercent(3,4)).toBe(75);
  });

  it('is the rounded percent of the score', () => {
    expect(scorePercent(0, 10)).toBe(0);
    expect(scorePercent(10, 10)).toBe(100);
    expect(scorePercent(1, 3)).toBe(33);
    expect(scorePercent(2, 3)).toBe(67);
    expect(scorePercent(7, 20)).toBe(35);
  });

  it('stays between 0 and 100, and is 0 with no questions', () => {
    expect(scorePercent(12, 10)).toBe(100);
    expect(scorePercent(-1, 10)).toBe(0);
    expect(scorePercent(0, 0)).toBe(0);
    expect(scorePercent(3, -2)).toBe(0);
    expect(scorePercent(Number.NaN, 10)).toBe(0);
  });
});

describe('bestStreakFor', () => {
  const qs = ['q1', 'q2', 'q3', 'q4', 'q5'].map((questionId) => ({ questionId }));

  it('is the longest run of right answers in question order', () => {
    expect(bestStreakFor(qs, { q1: true, q2: true, q3: false, q4: true, q5: true })).toBe(2);
    expect(bestStreakFor(qs, { q1: true, q2: true, q3: true, q4: true, q5: true })).toBe(5);
    expect(bestStreakFor(qs, {})).toBe(0);
  });

  it('counts a question missing from the results as wrong', () => {
    expect(bestStreakFor(qs, { q1: true, q3: true, q4: true })).toBe(2);
  });
});
