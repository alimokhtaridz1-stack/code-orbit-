import { bestStreak } from './streak';

/** A score as a whole percent, from 0 to 100. No questions means 0. */
export function scorePercent(total: number, count: number): number {
  if (!Number.isFinite(total) || !Number.isFinite(count) || count <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((total / count) * 100)));
}

/** The longest run of right answers in question order. A question not in `right` counts as wrong. */
export function bestStreakFor(questions: readonly { questionId: string }[], right: Record<string, boolean>): number {
  return bestStreak(questions.map((q) => right[q.questionId] === true));
}
