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
    expect(encouragementFor(0)).toContain('Good start');
    expect(encouragementFor(70)).toContain('Good work');
  });

  it('uses British spelling', () => {
    expect(encouragementFor(10)).toBe('Good try! Every try helps you learn.');
    expect(encouragementFor(0)).toContain('Practise');
  });

  it('uses no dashes, only short sentences', () => {
    for (const p of [0, 10, 50, 70, 90, 100]) expect(encouragementFor(p)).not.toMatch(/[—–]/);
  });
});

describe('the star rules in plain words', () => {
  it('states the exam thresholds and the daily limit', () => {
    expect(STAR_RULE_EXAM).toBe('Stars: 70% or more = 1 star, 90% or more = 2 stars, all right = 3 stars. Up to 6 a day.');
  });

  it('states the practice rule', () => {
    expect(STAR_RULE_PRACTICE).toBe('Stars: check every question and get at least half right = 1 star. Up to 6 a day.');
  });
});
