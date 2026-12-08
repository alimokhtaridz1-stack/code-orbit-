import { timeLimitMinutes } from './timer';
import type { FieldError } from './validate';

export type QuizSettings = {
  opensAt: number | null;
  closesAt: number | null;
  tryLimit: 0 | 1 | 2 | 3 | 5;
  shuffle: boolean;
  showAnswers: boolean;
  timeLimitMinutes: number;
  /** Questions drawn for each try, 1 to the question count. Not given: 20, or every question when there are fewer. Fixed after creating. */
  questionsPerTry?: number;
  /** Students can check each answer once during a try (task F). Not given: off. */
  practiceMode?: boolean;
  /** Students see the link's ranking of blue stars. Not given: on. */
  ranking?: boolean;
};

/** The questions per try a new quiz gets when none is chosen. */
export const defaultQuestionsPerTry = (questionCount: number): number => Math.min(20, questionCount);

export const TRY_LIMITS: readonly QuizSettings['tryLimit'][] = [0, 1, 2, 3, 5];

/**
 * Times are milliseconds since the epoch. The time limit comes from the questions each try draws (20 per try
 * gives 40 minutes), not from all the questions of the link.
 */
export function defaultSettings(questionCount: number, _now: number): QuizSettings {
  return {
    opensAt: null, closesAt: null, tryLimit: 0, shuffle: true, showAnswers: true,
    timeLimitMinutes: timeLimitMinutes(defaultQuestionsPerTry(questionCount)),
  };
}

export function validateSettings(s: QuizSettings, now: number): FieldError[] {
  const errs: FieldError[] = [];
  if (s.opensAt !== null && !Number.isFinite(s.opensAt)) errs.push({ path: 'opensAt', message: 'Opens must be a date and time.' });
  if (s.closesAt !== null) {
    if (!Number.isFinite(s.closesAt)) errs.push({ path: 'closesAt', message: 'Closes must be a date and time.' });
    else if (s.closesAt <= now) errs.push({ path: 'closesAt', message: 'Closes must be in the future.' });
    else if (s.opensAt !== null && s.closesAt <= s.opensAt) errs.push({ path: 'closesAt', message: 'Closes must be after Opens.' });
  }
  if (!TRY_LIMITS.includes(s.tryLimit)) errs.push({ path: 'tryLimit', message: 'Try limit must be unlimited, 1, 2, 3 or 5.' });
  const t = s.timeLimitMinutes;
  if (!Number.isInteger(t) || t < 5 || t > 120 || t % 5 !== 0) {
    errs.push({ path: 'timeLimitMinutes', message: 'Time limit must be 5 to 120 minutes, in steps of 5.' });
  }
  return errs;
}

/** Opens is inclusive, Closes is exclusive. */
export function availability(s: Pick<QuizSettings, 'opensAt' | 'closesAt'>, now: number): 'notYet' | 'open' | 'closed' {
  if (s.opensAt !== null && now < s.opensAt) return 'notYet';
  if (s.closesAt !== null && now >= s.closesAt) return 'closed';
  return 'open';
}
