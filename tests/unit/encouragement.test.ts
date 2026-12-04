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

describe('the star rules in plain words', () => {
  it('states the exam thresholds and the daily limit', () => {
    expect(STAR_RULE_EXAM).toContain('70% or more earns 1 star');
    expect(STAR_RULE_EXAM).toContain('90% or more earns 2 stars');
    expect(STAR_RULE_EXAM).toContain('every question right earns 3 stars');
    expect(STAR_RULE_EXAM).toContain('6 stars a day');
  });

  it('states the practice rule', () => {
    expect(STAR_RULE_PRACTICE).toContain('checking every question with at least half right earns 1 star');
    expect(STAR_RULE_PRACTICE).toContain('6 stars a day');
  });
});
