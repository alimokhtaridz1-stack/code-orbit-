import { describe, expect, it } from 'vitest';
import { bestStreak, currentStreak, isMilestone, milestoneReached, streakBadge } from '../../src/quiz/streak';

describe('streaks', () => {
  it('counts the current streak of right answers at the end', () => {
    expect(currentStreak([])).toBe(0);
    expect(currentStreak([true])).toBe(1);
    expect(currentStreak([true, true, true])).toBe(3);
    expect(currentStreak([true, false, true, true])).toBe(2);
  });
  it('a wrong answer resets the streak to 0', () => {
    expect(currentStreak([true, true, true, false])).toBe(0);
    expect(currentStreak([false])).toBe(0);
  });
  it('milestones are 3, 5, 10 and every further 5', () => {
    const hits = Array.from({ length: 31 }, (_, n) => n).filter(isMilestone);
    expect(hits).toEqual([3, 5, 10, 15, 20, 25, 30]);
  });
  it('a milestone is reached only by the answer that makes it', () => {
    expect(milestoneReached([true, true])).toBeNull();
    expect(milestoneReached([true, true, true])).toBe(3);
    expect(milestoneReached([true, true, true, true])).toBeNull();
    expect(milestoneReached([true, true, true, true, true])).toBe(5);
    expect(milestoneReached(Array(10).fill(true))).toBe(10);
    expect(milestoneReached(Array(15).fill(true))).toBe(15);
    expect(milestoneReached([true, true, false, true])).toBeNull();
    expect(milestoneReached([true, true, true, false])).toBeNull();
    expect(milestoneReached([false, true, true, true])).toBe(3);
  });
  it('the best streak is the longest run of right answers', () => {
    expect(bestStreak([])).toBe(0);
    expect(bestStreak([false, false])).toBe(0);
    expect(bestStreak([true, true, false, true, true, true, false, true])).toBe(3);
    expect(bestStreak([true, true, true, true])).toBe(4);
  });
  it('the badge says how many in a row', () => {
    expect(streakBadge(3)).toBe('3 in a row!');
    expect(streakBadge(10)).toBe('10 in a row!');
  });
});
