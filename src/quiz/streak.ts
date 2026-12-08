// Streaks of right answers: practice checks in the order they were made, or a finished try's results in
// question order. Celebrations play at the milestones.

/** How many right answers in a row at the end. A wrong answer resets it to 0. */
export function currentStreak(results: readonly boolean[]): number {
  let n = 0;
  for (const right of results) n = right ? n + 1 : 0;
  return n;
}

/** The longest run of right answers. */
export function bestStreak(results: readonly boolean[]): number {
  let n = 0;
  let best = 0;
  for (const right of results) {
    n = right ? n + 1 : 0;
    best = Math.max(best, n);
  }
  return best;
}

/** A streak worth a celebration: 3, 5, 10, and every further 5. */
export const isMilestone = (n: number): boolean => n === 3 || n === 5 || (n >= 10 && n % 5 === 0);

/** The milestone the last answer reached, or null when it reached none. */
export function milestoneReached(results: readonly boolean[]): number | null {
  if (results.length === 0 || !results[results.length - 1]) return null;
  const n = currentStreak(results);
  return isMilestone(n) ? n : null;
}

export const streakBadge = (n: number): string => `${n} in a row!`;
