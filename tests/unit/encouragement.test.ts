import { describe, expect, it } from 'vitest';
import { encouragementFor, STAR_RULE_EXAM, STAR_RULE_PRACTICE } from '../../src/student/Results';

describe('encouragementFor', () => {
  it('celebrates a perfect score', () => {
    expect(encouragementFor(100)).toContain('Perfect');
  });

  it('has warm words at every level, including zero', () => {
    for (const p of [0, 1, 25, 49, 50, 69, 70, 89, 90, 99]) {
      expect(encouragementFor(p).length).toBeGreaterThan(10);
    }
    expect(encouragementFor(0)).toContain('Good try');
    expect(encouragementFor(70)).toContain('Good work');
  });

  it('uses British spelling', () => {
    expect(encouragementFor(10)).toBe('Good try — every try helps you learn. A little practice and you will climb!');
    expect(encouragementFor(0)).toContain('Practise');
  });
});

it('shows the same thresholds for practice and regular quizzes', () => {
  expect(STAR_RULE_EXAM).toBe('50% earns 1 star, 75% earns 2, and 100% earns 3.');
  expect(STAR_RULE_PRACTICE).toBe(STAR_RULE_EXAM);
});
