import { describe, expect, it } from 'vitest';
import { QuizTimer, timeLimitMinutes, timerWarning } from '../../src/quiz/timer';

function clocks(wall0 = 1_700_000_000_000, steady0 = 5000) {
  const c = { wall: wall0, steady: steady0 };
  return { c, wallNow: () => c.wall, steadyNow: () => c.steady };
}

describe('timeLimitMinutes', () => {
  it('follows max(5, round(n x 112.5 / 300) x 5), halves up', () => {
    expect([1, 4, 27, 28, 60].map(timeLimitMinutes)).toEqual([5, 10, 50, 55, 115]);
    expect([0, 2, 3, 5, 8, 12].map(timeLimitMinutes)).toEqual([5, 5, 5, 10, 15, 25]);
  });
});

describe('QuizTimer', () => {
  it('counts whole seconds, rounding used down', () => {
    const { c, wallNow, steadyNow } = clocks();
    const t = new QuizTimer(600, wallNow, steadyNow);
    expect([t.used(), t.remaining()]).toEqual([0, 600]);
    c.wall += 1999; c.steady += 1999;
    expect([t.used(), t.remaining()]).toEqual([1, 599]);
  });
  it('uses the larger clock: moving the wall clock back does not give time', () => {
    const { c, wallNow, steadyNow } = clocks();
    const t = new QuizTimer(3600, wallNow, steadyNow);
    c.wall += 60_000; c.steady += 60_000;
    c.wall -= 600_000;
    expect(t.used()).toBe(60);
    expect(t.remaining()).toBe(3540);
  });
  it('a wall clock moved forward counts too', () => {
    const { c, wallNow, steadyNow } = clocks();
    const t = new QuizTimer(3600, wallNow, steadyNow);
    c.wall += 120_000; c.steady += 30_000;
    expect(t.used()).toBe(120);
  });
  it('is never negative and never above the limit', () => {
    const { c, wallNow, steadyNow } = clocks();
    const t = new QuizTimer(100, wallNow, steadyNow);
    c.wall -= 5000; c.steady -= 5000;
    expect([t.used(), t.remaining()]).toEqual([0, 100]);
    c.wall += 10_000_000; c.steady += 10_000_000;
    expect([t.used(), t.remaining()]).toEqual([100, 0]);
  });
  it('saves the start values when it is made', () => {
    const { c, wallNow, steadyNow } = clocks(10_000, 3);
    const t = new QuizTimer(60, wallNow, steadyNow);
    c.wall += 5000; c.steady += 5000;
    expect(t.used()).toBe(5);
  });
  it('finishOnce is true only the first time, whatever the reason, and freezes the time', () => {
    const { c, wallNow, steadyNow } = clocks();
    const t = new QuizTimer(600, wallNow, steadyNow);
    c.wall += 42_500; c.steady += 42_500;
    expect(t.finishOnce('student')).toBe(true);
    expect(t.finishOnce('timer')).toBe(false);
    expect(t.finishOnce('student')).toBe(false);
    c.wall += 100_000; c.steady += 100_000;
    expect([t.used(), t.remaining()]).toEqual([42, 558]);
    const u = new QuizTimer(600, wallNow, steadyNow);
    expect([u.finishOnce('timer'), u.finishOnce('timer')]).toEqual([true, false]);
  });
  it('after 60 s, moving the wall clock back 10 minutes still gives 60, and finish works once', () => {
    const { c, wallNow, steadyNow } = clocks();
    const timer = new QuizTimer(3300, wallNow, steadyNow);
    c.wall += 60_000; c.steady += 60_000; c.wall -= 600_000;
    expect(timer.used()).toBe(60);
    expect([timer.finishOnce('timer'), timer.finishOnce('student')]).toEqual([true, false]);
  });
  it('a resumed try counts the time used before the page was opened', () => {
    const { c, wallNow, steadyNow } = clocks();
    const t = new QuizTimer(600, wallNow, steadyNow, 120_500);
    expect([t.used(), t.remaining()]).toEqual([120, 480]);
    c.wall += 1000; c.steady += 1000;
    expect(t.used()).toBe(121);
    c.wall += 10_000_000; c.steady += 10_000_000;
    expect([t.used(), t.remaining()]).toEqual([600, 0]);
    expect(new QuizTimer(600, wallNow, steadyNow, -5000).used()).toBe(0);
    expect(new QuizTimer(600, wallNow, steadyNow, Number.NaN).used()).toBe(0);
    expect(new QuizTimer(600, wallNow, steadyNow, 900_000).remaining()).toBe(0);
  });
});

describe('timerWarning', () => {
  it('warns at 5, 2 and 1 minutes left, and says nothing before that', () => {
    expect(timerWarning(600)).toEqual({ tier: 'none', text: '' });
    expect(timerWarning(301)).toEqual({ tier: 'none', text: '' });
    expect(timerWarning(300)).toEqual({ tier: 'five', text: '5 minutes left.' });
    expect(timerWarning(121)).toEqual({ tier: 'five', text: '5 minutes left.' });
    expect(timerWarning(120)).toEqual({ tier: 'two', text: 'Less than 2 minutes left.' });
    expect(timerWarning(61)).toEqual({ tier: 'two', text: 'Less than 2 minutes left.' });
    expect(timerWarning(60)).toEqual({ tier: 'one', text: 'Less than 1 minute left.' });
    expect(timerWarning(0)).toEqual({ tier: 'one', text: 'Less than 1 minute left.' });
  });
});
