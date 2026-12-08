import { describe, expect, it } from 'vitest';
import { BAD_QUIZ, buildForClient, isLateFinish, LATE_FINISH_MS } from '../../functions/src/core';

describe('buildForClient (quiz server)', () => {
  it('returns what the engine built', () => {
    expect(buildForClient(() => 42, () => undefined)).toEqual({ ok: true, value: 42 });
  });

  it('an engine error gives the client the plain bad-quiz message and logs the original on the server', () => {
    const logged: unknown[] = [];
    const boom = new Error('Question type 1A version 1 is not available at builtin-1A-v1 (internal detail).');
    const r = buildForClient(() => { throw boom; }, (e) => logged.push(e));
    expect(r).toEqual({ ok: false, message: BAD_QUIZ });
    expect(BAD_QUIZ).toBe("This quiz cannot open because some saved information is broken. Ask your teacher for a new link.");
    expect(logged).toEqual([boom]);
  });
});

describe('isLateFinish (quiz server)', () => {
  const endsAt = 1_000_000;
  it('a finish up to 5 minutes after the end is on time; later is late', () => {
    expect(LATE_FINISH_MS).toBe(5 * 60_000);
    expect(isLateFinish(endsAt, endsAt - 1)).toBe(false);
    expect(isLateFinish(endsAt, endsAt + LATE_FINISH_MS)).toBe(false);
    expect(isLateFinish(endsAt, endsAt + LATE_FINISH_MS + 1)).toBe(true);
  });
});
