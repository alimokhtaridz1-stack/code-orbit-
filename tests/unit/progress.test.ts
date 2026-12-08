import { describe, expect, it } from 'vitest';
import {
  addProgress, boundProgressHistories, conceptTrends, entryFromResult, entryPercent, parseProgress,
  PROGRESS_CAP, PROGRESS_MAX_AGE_MS, PROGRESS_NICKNAMES_CAP, recentEntries,
  type ProgressEntry,
} from '../../src/student/progress';

const entry = (tryId: string, at: number, score: number, total = 10, concepts: ProgressEntry['concepts'] = []): ProgressEntry =>
  ({ tryId, at, score, total, concepts });

describe('parseProgress: stored history is untrusted', () => {
  it('keeps good entries, oldest first', () => {
    const h = parseProgress([entry('b', 2000, 5), entry('a', 1000, 3)]);
    expect(h.map((e) => e.tryId)).toEqual(['a', 'b']);
  });

  it('drops damaged entries and keeps the rest', () => {
    const h = parseProgress([
      entry('good', 1000, 4),
      { tryId: 'bad-score', at: 1000, score: 11, total: 10, concepts: [] },
      { tryId: 'bad-time', at: 'yesterday', score: 1, total: 10, concepts: [] },
      { tryId: '', at: 1000, score: 1, total: 10, concepts: [] },
      { tryId: 'no-total', at: 1000, score: 0, total: 0, concepts: [] },
      'not an entry',
      null,
    ]);
    expect(h.map((e) => e.tryId)).toEqual(['good']);
  });

  it('gives an empty history for anything that is not a list', () => {
    expect(parseProgress(undefined)).toEqual([]);
    expect(parseProgress({})).toEqual([]);
    expect(parseProgress('history')).toEqual([]);
  });

  it('keeps each try once and caps the length to the newest tries', () => {
    const many = Array.from({ length: PROGRESS_CAP + 5 }, (_, i) => entry(`t${i}`, 1000 + i, 5));
    const h = parseProgress([...many, entry('t0', 500, 9)]);
    expect(h).toHaveLength(PROGRESS_CAP);
    expect(h[0]!.tryId).toBe('t5');
    expect(h.filter((e) => e.tryId === 't0')).toHaveLength(0);
  });

  it('drops entries older than 30 days when the time is known, keeping the boundary and the future', () => {
    const now = 100 * PROGRESS_MAX_AGE_MS;
    const h = parseProgress([
      entry('too-old', now - PROGRESS_MAX_AGE_MS - 1, 5),
      entry('exactly-30-days', now - PROGRESS_MAX_AGE_MS, 5),
      entry('yesterday', now - 24 * 60 * 60 * 1000, 5),
      entry('future', now + 1000, 5),
    ], now);
    expect(h.map((e) => e.tryId)).toEqual(['exactly-30-days', 'yesterday', 'future']);
    // Without a known time nothing is aged out (the device store always passes its clock).
    expect(parseProgress([entry('ancient', 1000, 5)]).map((e) => e.tryId)).toEqual(['ancient']);
  });

  it('drops concept shares that are not real, and repeats of one concept', () => {
    const h = parseProgress([{
      tryId: 'x', at: 1000, score: 5, total: 10,
      concepts: [
        { id: 'loops', right: 2, total: 3 },
        { id: 'loops', right: 3, total: 3 },
        { id: 'not-a-concept', right: 1, total: 1 },
        { id: 'lists', right: 4, total: 3 },
        { id: 'mix', right: 0, total: 0 },
      ],
    }]);
    expect(h[0]!.concepts).toEqual([{ id: 'loops', right: 2, total: 3 }]);
  });
});

describe('addProgress', () => {
  it('adds a try and keeps the list oldest first', () => {
    const h = addProgress([entry('a', 1000, 3)], entry('b', 2000, 6));
    expect(h.map((e) => e.tryId)).toEqual(['a', 'b']);
  });

  it('records the same try once, even when its finish is sent again', () => {
    const h = addProgress([entry('a', 1000, 3)], entry('a', 1500, 3));
    expect(h).toHaveLength(1);
    expect(h[0]!.at).toBe(1500);
  });

  it('drops the oldest tries past the cap', () => {
    let h: ProgressEntry[] = [];
    for (let i = 0; i < PROGRESS_CAP + 3; i++) h = addProgress(h, entry(`t${i}`, 1000 + i, 5));
    expect(h).toHaveLength(PROGRESS_CAP);
    expect(h[0]!.tryId).toBe('t3');
  });

  it('changes nothing for an entry that is not a real result', () => {
    const before = [entry('a', 1000, 3)];
    expect(addProgress(before, entry('b', 2000, 99))).toEqual(before);
  });

  it('does not change the history it was given', () => {
    const before = [entry('a', 1000, 3)];
    addProgress(before, entry('b', 2000, 6));
    expect(before).toHaveLength(1);
  });

  it('drops entries more than 30 days older than the try being added', () => {
    const h = addProgress(
      [entry('old', 1000, 3), entry('recent', 1000 + PROGRESS_MAX_AGE_MS, 4)],
      entry('new', 1000 + PROGRESS_MAX_AGE_MS + 1, 6),
    );
    expect(h.map((e) => e.tryId)).toEqual(['recent', 'new']);
  });
});

describe('boundProgressHistories', () => {
  const NOW = 100 * PROGRESS_MAX_AGE_MS;
  const histories = (count: number, at: (i: number) => number) =>
    Object.fromEntries(Array.from({ length: count }, (_, i) => [`nick${i}`, [entry(`t${i}`, at(i), 5)]]));

  it('keeps at most 20 nickname histories, the most recently updated ones', () => {
    const bounded = boundProgressHistories(histories(PROGRESS_NICKNAMES_CAP + 5, (i) => NOW + i * 1000), NOW + 100_000);
    expect(Object.keys(bounded)).toHaveLength(PROGRESS_NICKNAMES_CAP);
    expect(bounded.nick0).toBeUndefined();
    expect(bounded.nick4).toBeUndefined();
    expect(bounded.nick5!.map((e) => e.tryId)).toEqual(['t5']);
    expect(bounded[`nick${PROGRESS_NICKNAMES_CAP + 4}`]!.map((e) => e.tryId)).toEqual([`t${PROGRESS_NICKNAMES_CAP + 4}`]);
  });

  it('ranks a nickname by its newest entry, not its oldest', () => {
    const bounded = boundProgressHistories({
      stale: [entry('s1', NOW - 5000, 5)],
      active: [entry('a1', NOW - 90_000, 5), entry('a2', NOW + 5000, 5)],
    }, NOW);
    expect(Object.keys(bounded).sort()).toEqual(['active', 'stale']);
    const capped = boundProgressHistories(
      { ...histories(PROGRESS_NICKNAMES_CAP, (i) => NOW + i), active: [entry('a1', NOW - 90_000, 5), entry('a2', NOW + 5000, 5)] },
      NOW + 10_000,
    );
    expect(capped.active).toHaveLength(2);
    expect(capped.nick0).toBeUndefined();
  });

  it('drops entries older than 30 days in every history, and histories left empty', () => {
    const bounded = boundProgressHistories({
      gone: [entry('g1', NOW - PROGRESS_MAX_AGE_MS - 1, 5)],
      mixed: [entry('m1', NOW - PROGRESS_MAX_AGE_MS - 1, 5), entry('m2', NOW - 1000, 5)],
      damaged: 'not a history',
    }, NOW);
    expect(Object.keys(bounded)).toEqual(['mixed']);
    expect(bounded.mixed!.map((e) => e.tryId)).toEqual(['m2']);
  });

  it('always keeps the nickname just saved, even when every history ties', () => {
    const all = histories(PROGRESS_NICKNAMES_CAP + 1, () => NOW);
    const bounded = boundProgressHistories(all, NOW, 'nick0');
    expect(Object.keys(bounded)).toHaveLength(PROGRESS_NICKNAMES_CAP);
    expect(bounded.nick0!.map((e) => e.tryId)).toEqual(['t0']);
  });

  it('gives an empty record for anything that is not a record of histories', () => {
    expect(boundProgressHistories(undefined, NOW)).toEqual({});
    expect(boundProgressHistories([], NOW)).toEqual({});
    expect(boundProgressHistories('histories', NOW)).toEqual({});
  });
});

describe('entryFromResult and entryPercent', () => {
  it('builds an entry from a result and its concept scores', () => {
    const e = entryFromResult('try-1', 1234, 7, 10, [
      { id: 'loops', right: 3, total: 4 },
      { id: 'lists', right: 0, total: 0 },
    ]);
    expect(e).toEqual({ tryId: 'try-1', at: 1234, score: 7, total: 10, concepts: [{ id: 'loops', right: 3, total: 4 }] });
    expect(entryPercent(e!)).toBe(70);
  });

  it('refuses numbers that cannot be a result', () => {
    expect(entryFromResult('try-1', 1234, 11, 10, [])).toBeNull();
    expect(entryFromResult('try-1', 1234, 5, 0, [])).toBeNull();
    expect(entryFromResult('', 1234, 5, 10, [])).toBeNull();
  });
});

describe('recentEntries and conceptTrends', () => {
  const history = [
    entry('a', 1000, 4, 10, [{ id: 'loops', right: 1, total: 4 }, { id: 'lists', right: 2, total: 2 }]),
    entry('b', 2000, 6, 10, [{ id: 'loops', right: 2, total: 4 }]),
    entry('c', 3000, 8, 10, [{ id: 'loops', right: 4, total: 4 }, { id: 'lists', right: 1, total: 2 }]),
  ];

  it('lists the newest tries first', () => {
    expect(recentEntries(history, 2).map((e) => e.tryId)).toEqual(['c', 'b']);
    expect(recentEntries(history).map((e) => e.tryId)).toEqual(['c', 'b', 'a']);
  });

  it('compares each concept with the try before it that asked it', () => {
    const trends = conceptTrends(history);
    expect(trends).toEqual([
      { id: 'loops', title: 'Loops', latest: 100, previous: 50, change: 50, tries: 3 },
      { id: 'lists', title: 'Lists', latest: 50, previous: 100, change: -50, tries: 2 },
    ]);
  });

  it('has no change to report for a concept asked once', () => {
    const trends = conceptTrends([entry('a', 1000, 4, 10, [{ id: 'mix', right: 1, total: 2 }])]);
    expect(trends).toEqual([{ id: 'mix', title: 'Mix', latest: 50, previous: null, change: null, tries: 1 }]);
  });

  it('gives no trends for an empty history', () => {
    expect(conceptTrends([])).toEqual([]);
  });
});
