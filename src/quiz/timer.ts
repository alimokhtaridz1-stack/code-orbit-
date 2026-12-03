/** Time limit in minutes: max(5, round(n x 112.5 / 300) x 5). Halves round up. */
export function timeLimitMinutes(questionCount: number): number {
  return Math.max(5, Math.round((questionCount * 112.5) / 300) * 5);
}

const finite = (n: number): number => (Number.isFinite(n) ? n : 0);

/** How urgent the time left is: the last minute, the last 2 minutes, the last 5 minutes, or none of those. */
export type TimerWarningTier = 'none' | 'five' | 'two' | 'one';

/** The warning for a time left: its tier for the timer's look, and the words to announce. */
export function timerWarning(secondsLeft: number): { tier: TimerWarningTier; text: string } {
  if (secondsLeft <= 60) return { tier: 'one', text: 'Less than 1 minute left.' };
  if (secondsLeft <= 120) return { tier: 'two', text: 'Less than 2 minutes left.' };
  if (secondsLeft <= 300) return { tier: 'five', text: '5 minutes left.' };
  return { tier: 'none', text: '' };
}

/**
 * Counts time on two clocks (both in milliseconds) and trusts the one that has run longer,
 * so changing the computer's date or time cannot give extra time.
 */
export class QuizTimer {
  private readonly limit: number;
  private readonly wallStart: number;
  private readonly steadyStart: number;
  private readonly usedBefore: number;
  private frozenUsed: number | undefined;

  /**
   * `usedBeforeMs`: time already used when the timer is made, for a try that continues after the page was
   * reopened. The page works it out from the saved start time (see DeviceStore.resumable).
   */
  constructor(limitSeconds: number, private readonly wallNow: () => number, private readonly steadyNow: () => number, usedBeforeMs = 0) {
    this.limit = Math.max(0, Math.floor(finite(limitSeconds)));
    this.usedBefore = Math.max(0, finite(usedBeforeMs));
    this.wallStart = wallNow();
    this.steadyStart = steadyNow();
  }

  /** Whole seconds used, from 0 to the limit. */
  used(): number {
    if (this.frozenUsed !== undefined) return this.frozenUsed;
    const ms = Math.max(0, finite(this.wallNow() - this.wallStart), finite(this.steadyNow() - this.steadyStart));
    return Math.min(this.limit, Math.floor((this.usedBefore + ms) / 1000));
  }

  /** Whole seconds left, from 0 to the limit. */
  remaining(): number {
    return this.limit - this.used();
  }

  /** True only the first time. After that the time stays frozen. */
  finishOnce(_reason: 'student' | 'timer'): boolean {
    if (this.frozenUsed !== undefined) return false;
    this.frozenUsed = this.used();
    return true;
  }
}
