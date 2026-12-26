import { STAR_PERCENTS } from './stars';
import { bestStreak } from './streak';

/** A score as a rounded percent, from 0 to 100. No questions means 0. */
export function scorePercent(total: number, count: number): number {
  if (!Number.isFinite(total) || !Number.isFinite(count) || count <= 0) return 0;
  const exact = Math.min(100, Math.max(0, 100 * total / count));
  const rounded = Math.round(exact);
  // Do not display a star threshold that the exact fraction missed.
  if (exact < rounded && (rounded === STAR_PERCENTS.one || rounded === STAR_PERCENTS.two || rounded === 100)) {
    return Math.floor(exact * 10) / 10;
  }
  return rounded;
}

/** The longest run of right answers in question order. A question not in `right` counts as wrong. */
export function bestStreakFor(questions: readonly { questionId: string }[], right: Record<string, boolean>): number {
  return bestStreak(questions.map((q) => right[q.questionId] === true));
}
