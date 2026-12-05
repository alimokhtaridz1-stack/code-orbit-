import { describe, expect, it } from 'vitest';
import { nicknamesCsv, triesCsv } from '../../src/data/csv';
import { conceptStats, filterGroups, finishedLate, historyWindow, loadAllPages, needsPracticeDetail, nicknameHistorySummary, questionStats, sortGroups, summarizeResults, tryStatus } from '../../src/data/results';
import type { AttemptRecord } from '../../src/data/schema';

const SECTIONS = ['s1', 's2', 's3'];
const MIN = 60_000;
const T0 = Date.UTC(2026, 0, 1, 10, 0, 0);
const at = (min: number) => new Date(T0 + min * MIN);
const counts = { s1: 2, s2: 2, s3: 2 };
let n = 0;
function rec(over: Partial<AttemptRecord> & { nickname?: string; start?: number }): AttemptRecord {
  const nickname = over.nickname ?? 'Star';
  n++;
  const { start, ...rest } = over;
  return {
    id: `r${String(n).padStart(3, '0')}`, nickname, nicknameKey: nickname.trim().toLowerCase(), status: 'started',
    startedAt: at(start ?? 0), questionCount: 6, sectionCounts: counts, ...rest,
  };
}
const fin = (start: number, sec: Record<string, number>, over: Partial<AttemptRecord> = {}): Partial<AttemptRecord> & { start: number } => ({
  start, status: 'finished', finishedAt: at(start + 5), sectionScores: sec,
  totalScore: Object.values(sec).reduce((a, b) => a + b, 0), secondsUsed: 300, endedBy: 'student', ...over,
});
const sum = (records: AttemptRecord[], now = at(1000), limit = 10) => summarizeResults(records, SECTIONS, limit, now);

describe('summarizeResults', () => {
  it('handles no records', () => {
    expect(sum([])).toEqual({ nicknames: 0, finishedTries: 0, unfinishedTries: 0, inProgressTries: 0, averageBest: null, groups: [] });
  });

  it('groups by nickname key and shows the latest spelling, ties broken by id', () => {
    const a = rec({ nickname: 'star', start: 0 });
    const b = rec({ nickname: 'STAR', start: 10 });
    const c = rec({ nickname: 'Star ', start: 5 });
    const s = sum([b, a, c]);
    expect(s.nicknames).toBe(1);
    expect(s.groups[0]!.nickname).toBe('STAR');
    expect(s.groups[0]!.records.map((r) => r.id)).toEqual([a.id, c.id, b.id]);
    const x = { ...rec({ nickname: 'Moon', start: 3 }), id: 'a1' };
    const y = { ...rec({ nickname: 'MOON', start: 3 }), id: 'b1' };
    expect(sum([x, y]).groups[0]!.nickname).toBe('MOON');
    expect(sum([y, x]).groups[0]!.records.map((r) => r.id)).toEqual(['a1', 'b1']);
  });

  it('counts finished, unfinished and in-progress; exactly limit + 5 minutes is still in progress', () => {
    const limit = 10;
    const edge = new Date(at(0).getTime() + (limit + 5) * MIN);
    const r = rec({ start: 0 });
    expect(sum([r], edge, limit).groups[0]).toMatchObject({ inProgress: 1, unfinished: 0 });
    expect(sum([r], new Date(edge.getTime() + 1), limit).groups[0]).toMatchObject({ inProgress: 0, unfinished: 1 });
    expect(sum([r], new Date(edge.getTime() - 1), limit).groups[0]).toMatchObject({ inProgress: 1 });
    const late = rec(fin(0, { s1: 1, s2: 0, s3: 0 }, { finishedAt: at(300) }));
    expect(sum([late], at(1000), limit).groups[0]).toMatchObject({ finished: 1, unfinished: 0, inProgress: 0, tries: 1 });
    const s = sum([r, rec({ start: 0 }), late, rec({ start: -100 })], new Date(edge.getTime() + 1), limit);
    expect([s.finishedTries, s.unfinishedTries, s.inProgressTries]).toEqual([1, 3, 0]);
  });

  it('only status finished counts as finished, and missing scores are safe', () => {
    const noScore = rec({ start: 0, status: 'finished' });
    const startedWithScore = rec({ start: 1, totalScore: 5, sectionScores: { s1: 2 } });
    const s = sum([noScore, startedWithScore], at(2));
    const g = s.groups[0]!;
    expect(g).toMatchObject({ finished: 1, inProgress: 1, best: 0, latest: 0, needsPractice: 's1' });
    expect(s.averageBest).toBe(0);
  });

  it('best, latest (most recently started finished try), and null without finished tries', () => {
    const records = [
      rec(fin(0, { s1: 2, s2: 2, s3: 2 })), rec(fin(20, { s1: 1, s2: 1, s3: 0 })),
      rec({ start: 30 }), rec(fin(10, { s1: 2, s2: 2, s3: 1 }, { finishedAt: at(500) })),
    ];
    expect(sum(records).groups[0]).toMatchObject({ best: 6, latest: 2, tries: 4, finished: 3 });
    const none = sum([rec({ start: 0 })]).groups[0]!;
    expect([none.best, none.latest, none.needsPractice]).toEqual([null, null, null]);
    expect(sum([rec({ start: 0 })]).averageBest).toBeNull();
  });

  it('needs practice: lowest total percentage, ties to the earlier section, none when perfect', () => {
    const lowS2 = [rec(fin(0, { s1: 2, s2: 1, s3: 2 })), rec(fin(1, { s1: 1, s2: 1, s3: 2 }))];
    expect(sum(lowS2).groups[0]!.needsPractice).toBe('s2'); // s1 3/4, s2 2/4, s3 4/4
    expect(sum([rec(fin(0, { s1: 2, s2: 1, s3: 1 }))]).groups[0]!.needsPractice).toBe('s2');
    expect(sum([rec(fin(0, { s1: 1, s2: 2, s3: 1 }))]).groups[0]!.needsPractice).toBe('s1');
    expect(sum([rec(fin(0, { s1: 2, s2: 2, s3: 2 }))]).groups[0]!.needsPractice).toBe('none');
    expect(sum([rec(fin(0, { s1: 0, s2: 0, s3: 0 }))]).groups[0]!.needsPractice).toBe('s1');
  });

  it('compares exactly, not by rounded decimals', () => {
    const big = { s1: 3, s2: 1_000_000, s3: 1 };
    const low = rec({ ...fin(0, { s1: 1, s2: 333_333, s3: 1 }), sectionCounts: big });
    expect(sum([low]).groups[0]!.needsPractice).toBe('s2'); // 0.333333 < 1/3
    const high = rec({ ...fin(0, { s1: 1, s2: 333_334, s3: 1 }), sectionCounts: big });
    expect(sum([high]).groups[0]!.needsPractice).toBe('s1');
    const equal = rec({ ...fin(0, { s1: 1, s2: 1, s3: 3 }), sectionCounts: { s1: 3, s2: 3, s3: 3 } });
    expect(sum([equal]).groups[0]!.needsPractice).toBe('s1');
  });

  it('skips sections with no possible points', () => {
    const r = rec({ ...fin(0, { s1: 0, s2: 2, s3: 2 }), sectionCounts: { s2: 2, s3: 2 } });
    expect(sum([r]).groups[0]!.needsPractice).toBe('none');
    const r2 = rec({ ...fin(0, { s1: 0, s2: 1, s3: 2 }), sectionCounts: { s1: 0, s2: 2, s3: 2 } });
    expect(sum([r2]).groups[0]!.needsPractice).toBe('s2');
  });

  it('lastActive uses start and finish times; groups sort newest first, then by key', () => {
    const a = rec({ nickname: 'amy', ...fin(0, { s1: 1, s2: 1, s3: 1 }, { finishedAt: at(90) }) });
    const b = rec({ nickname: 'bob', start: 50 });
    const c = rec({ nickname: 'cat', start: 50 });
    const s = sum([c, b, a]);
    expect(s.groups.map((g) => g.key)).toEqual(['amy', 'bob', 'cat']);
    expect(s.groups[0]!.lastActive.getTime()).toBe(at(90).getTime());
    expect(s.groups[1]!.lastActive.getTime()).toBe(at(50).getTime());
  });

  it('averageBest is the unrounded mean over nicknames with a finished try', () => {
    const records = [
      rec({ nickname: 'amy', ...fin(0, { s1: 2, s2: 2, s3: 1 }) }),
      rec({ nickname: 'bob', ...fin(0, { s1: 1, s2: 0, s3: 0 }) }),
      rec({ nickname: 'cat', ...fin(0, { s1: 0, s2: 1, s3: 1 }) }),
      rec({ nickname: 'dan', start: 0 }),
    ];
    const s = sum(records);
    expect(s.nicknames).toBe(4);
    expect(s.averageBest).toBe((5 + 1 + 2) / 3);
    expect(s.finishedTries).toBe(3);
  });

  it('regrouping after a merge counts records in the other group', () => {
    const a = rec({ nickname: 'Amy', ...fin(0, { s1: 2, s2: 2, s3: 2 }) });
    const b = rec({ nickname: 'Amy2', ...fin(10, { s1: 0, s2: 0, s3: 0 }) });
    expect(sum([a, b]).nicknames).toBe(2);
    const merged = { ...b, nickname: 'Amy', nicknameKey: 'amy' };
    const s = sum([a, merged]);
    expect(s.nicknames).toBe(1);
    expect(s.groups[0]).toMatchObject({ tries: 2, finished: 2, best: 6, latest: 0 });
  });

  it('does not change the records it is given', () => {
    const records = [rec({ start: 5 }), rec({ start: 1 })];
    const before = JSON.stringify(records);
    sum(records);
    expect(JSON.stringify(records)).toBe(before);
    expect(records.map((r) => r.startedAt.getTime())).toEqual([at(5).getTime(), at(1).getTime()]);
  });
});

describe('loadAllPages', () => {
  it('threads cursors until a page has no next cursor', async () => {
    const seen: unknown[] = [];
    const pages = new Map<unknown, { items: number[]; next?: unknown }>([
      [undefined, { items: [1, 2], next: 'a' }],
      ['a', { items: [3], next: 'b' }],
      ['b', { items: [4, 5] }],
    ]);
    const out = await loadAllPages(async (cursor) => {
      seen.push(cursor);
      return pages.get(cursor)!;
    });
    expect(out).toEqual([1, 2, 3, 4, 5]);
    expect(seen).toEqual([undefined, 'a', 'b']);
  });
  it('a single page and an empty list both finish at once', async () => {
    expect(await loadAllPages(async () => ({ items: ['x'] }))).toEqual(['x']);
    expect(await loadAllPages(async () => ({ items: [] as string[] }))).toEqual([]);
  });
  it('an exact page multiple ends on the empty page after it', async () => {
    let calls = 0;
    const out = await loadAllPages(async () => {
      calls += 1;
      return calls < 3 ? { items: [calls], next: calls } : { items: [] as number[] };
    });
    expect(out).toEqual([1, 2]);
    expect(calls).toBe(3);
  });
  it('stops with an error when cursors never end', async () => {
    await expect(loadAllPages(async () => ({ items: [1], next: 'forever' }), 5)).rejects.toThrow(/too many pages/);
  });
});

describe('nicknameHistorySummary', () => {
  it('sums one nickname on one link, percents out of each try length', () => {
    const records = [
      rec(fin(0, { s1: 1 }, { questionCount: 4, totalScore: 1 })), // 25%
      rec(fin(10, { s1: 3 }, { questionCount: 4, totalScore: 3 })), // 75%, latest
      rec({ start: 20 }), // started only
    ];
    expect(nicknameHistorySummary(records)).toEqual({
      tries: 3, finished: 2, bestPercent: 75, latestPercent: 75, lastActive: at(20).getTime(),
    });
  });
  it('no finished try gives null percents', () => {
    expect(nicknameHistorySummary([rec({ start: 5 })])).toMatchObject({ finished: 0, bestPercent: null, latestPercent: null });
    expect(nicknameHistorySummary([])).toEqual({ tries: 0, finished: 0, bestPercent: null, latestPercent: null, lastActive: 0 });
  });
});

describe('historyWindow', () => {
  it('exactly the limit is complete; one more try proves truncation and is left out', () => {
    const tries = Array.from({ length: 21 }, (_, i) => i);
    expect(historyWindow(tries.slice(0, 20), 20)).toEqual({ window: tries.slice(0, 20), truncated: false });
    const over = historyWindow(tries, 20);
    expect(over.truncated).toBe(true);
    expect(over.window).toEqual(tries.slice(0, 20));
    expect(historyWindow([], 20)).toEqual({ window: [], truncated: false });
  });
});

describe('summarizeResults with drawn questions', () => {
  it('needs practice counts a section only for the tries that drew it', () => {
    // Try 1 drew s1 and s2 only and got s2 wrong; try 2 drew s2 and s3 and got s3 wrong.
    const r = sum([
      rec(fin(0, { s1: 2, s2: 0 }, { sectionCounts: { s1: 2, s2: 1 }, questionCount: 3 })),
      rec(fin(10, { s2: 1, s3: 0 }, { sectionCounts: { s2: 1, s3: 2 }, questionCount: 3 })),
    ]);
    // s1 2/2, s2 1/2, s3 0/2: s3 is the weakest, not s1 (never drawn by try 2).
    expect(r.groups[0]!.needsPractice).toBe('s3');
  });
});

describe('stars, lateness and status of tries', () => {
  it('a nickname\'s stars are the sum over its finished tries; missing or odd values count 0', () => {
    const r = [
      rec(fin(0, { s1: 2 }, { stars: 3 })),
      rec(fin(10, { s1: 1 }, { stars: 2 })),
      rec(fin(20, { s1: 1 }, { stars: 1.5 })),
      rec(fin(30, { s1: 1 })),
      rec({ start: 40, stars: 3 }),
      rec({ nickname: 'Moon', ...fin(0, { s1: 1 }) }),
    ];
    const s = sum(r);
    expect(s.groups.find((g) => g.key === 'star')!.stars).toBe(5);
    expect(s.groups.find((g) => g.key === 'moon')!.stars).toBe(0);
  });

  it('a finished try is late when it took more than the time limit + 5 minutes', () => {
    const t = (minutes: number) => rec({ ...fin(0, { s1: 1 }), finishedAt: new Date(T0 + minutes * MIN) });
    expect(finishedLate(t(15), 10)).toBe(false);
    expect(finishedLate(rec({ ...fin(0, { s1: 1 }), finishedAt: new Date(T0 + 15 * MIN + 1) }), 10)).toBe(true);
    expect(finishedLate(t(40), 10)).toBe(true);
    expect(finishedLate(rec({ start: 0 }), 10)).toBe(false);
    expect(finishedLate(rec({ ...fin(0, { s1: 1 }), finishedAt: undefined }), 10)).toBe(false);
  });

  it('status: finished, in progress until the limit + 5 minutes, then unfinished', () => {
    const open = rec({ start: 0 });
    expect(tryStatus(open, 10, at(15))).toBe('inProgress');
    expect(tryStatus(open, 10, new Date(T0 + 15 * MIN + 1))).toBe('unfinished');
    expect(tryStatus(rec(fin(0, { s1: 1 })), 10, at(100))).toBe('finished');
  });
});

describe('questionStats', () => {
  it('counts only finished tries that drew each question', () => {
    const a = rec({ ...fin(0, { s1: 1 }), questionIndexes: [0, 2], questionResults: [1, 0] });
    const b = rec({ ...fin(5, { s1: 1 }), questionIndexes: [1, 2], questionResults: [0, 1] });
    const c = rec({ ...fin(9, { s1: 1 }), questionIndexes: [0, 1], questionResults: [1, 1] });
    const open = rec({ start: 3, questionIndexes: [0, 1] });
    const old = rec({ ...fin(7, { s1: 1 }), questionResults: [0, 0, 0, 1] }); // saved before draws: every question
    expect(questionStats([a, b, c, open, old], 5)).toEqual([
      { seen: 3, right: 2, percent: 67 },
      { seen: 3, right: 1, percent: 33 },
      { seen: 3, right: 1, percent: 33 },
      { seen: 1, right: 1, percent: 100 },
      { seen: 0, right: 0, percent: null },
    ]);
  });
});

describe('needsPracticeDetail', () => {
  it('ranks sections weakest first with pooled fractions and percents', () => {
    const records = [rec(fin(0, { s1: 2, s2: 1, s3: 2 })), rec(fin(1, { s1: 1, s2: 1, s3: 2 }))];
    expect(needsPracticeDetail(records, SECTIONS)).toEqual([
      { id: 's2', earned: 2, possible: 4, percent: 50 },
      { id: 's1', earned: 3, possible: 4, percent: 75 },
      { id: 's3', earned: 4, possible: 4, percent: 100 },
    ]);
    // The weakest entry is the group's needsPractice section.
    expect(sum(records).groups[0]!.needsPractice).toBe('s2');
  });

  it('ties keep the earlier section first, and exact fractions rank before rounded percents', () => {
    const tie = [rec(fin(0, { s1: 1, s2: 1, s3: 2 }))];
    expect(needsPracticeDetail(tie, SECTIONS).map((x) => x.id)).toEqual(['s1', 's2', 's3']);
    const big = { s1: 3, s2: 1_000_000, s3: 1 };
    const exact = [rec({ ...fin(0, { s1: 1, s2: 333_333, s3: 1 }), sectionCounts: big })];
    // Both round to 33%, but 333333/1000000 is below 1/3.
    expect(needsPracticeDetail(exact, SECTIONS).map((x) => [x.id, x.percent])).toEqual([['s2', 33], ['s1', 33], ['s3', 100]]);
  });

  it('ignores unfinished tries and sections nobody drew; empty without finished tries', () => {
    expect(needsPracticeDetail([rec({ start: 0 })], SECTIONS)).toEqual([]);
    expect(needsPracticeDetail([], SECTIONS)).toEqual([]);
    const r = rec({ ...fin(0, { s1: 0, s2: 1, s3: 2 }), sectionCounts: { s2: 2, s3: 2 } });
    expect(needsPracticeDetail([r, rec({ start: 5 })], SECTIONS)).toEqual([
      { id: 's2', earned: 1, possible: 2, percent: 50 },
      { id: 's3', earned: 2, possible: 2, percent: 100 },
    ]);
  });

  it('a perfect nickname still ranks, with the weakest at 100% (the page shows None)', () => {
    const perfect = [rec(fin(0, { s1: 2, s2: 2, s3: 2 }))];
    expect(needsPracticeDetail(perfect, SECTIONS)[0]).toEqual({ id: 's1', earned: 2, possible: 2, percent: 100 });
    expect(sum(perfect).groups[0]!.needsPractice).toBe('none');
  });
});

describe('sortGroups and filterGroups', () => {
  const records = [
    rec({ nickname: 'Zed', ...fin(0, { s1: 2, s2: 2, s3: 2 }) }), // best 6, active at 5
    rec({ nickname: 'amy', ...fin(10, { s1: 1, s2: 0, s3: 0 }) }), // best 1, active at 15
    rec({ nickname: 'Bob', ...fin(20, { s1: 1, s2: 1, s3: 1 }) }), // best 3, active at 25
    rec({ nickname: 'NoFin', start: 30 }), // no finished try, active at 30
    rec({ nickname: 'amy2', ...fin(5, { s1: 1, s2: 0, s3: 0 }) }), // best 1, active at 10
  ];
  const groups = sum(records).groups;
  const keys = (list: typeof groups) => list.map((g) => g.key);

  it('lastActive is the summary order: newest activity first', () => {
    expect(keys(groups)).toEqual(['nofin', 'bob', 'amy', 'amy2', 'zed']);
    expect(keys(sortGroups(groups, 'lastActive'))).toEqual(keys(groups));
  });

  it('bestAsc puts the lowest best first, ties by recent activity, no finished try last', () => {
    expect(keys(sortGroups(groups, 'bestAsc'))).toEqual(['amy', 'amy2', 'bob', 'zed', 'nofin']);
  });

  it('bestDesc puts the highest best first, ties by recent activity, no finished try last', () => {
    expect(keys(sortGroups(groups, 'bestDesc'))).toEqual(['zed', 'bob', 'amy', 'amy2', 'nofin']);
  });

  it('nickname sorts A-Z without capitals mattering', () => {
    expect(keys(sortGroups(groups, 'nickname'))).toEqual(['amy', 'amy2', 'bob', 'nofin', 'zed']);
  });

  it('filter matches part of a nickname, capitals aside; empty search keeps all', () => {
    expect(keys(filterGroups(groups, 'AMY'))).toEqual(['amy', 'amy2']);
    expect(keys(filterGroups(groups, '  bob '))).toEqual(['bob']);
    expect(filterGroups(groups, 'nobody')).toEqual([]);
    expect(keys(filterGroups(groups, ''))).toEqual(keys(groups));
  });

  it('with student IDs given, filter also matches part of a student ID, capitals aside', () => {
    const studentIds = new Map(groups.map((g) => [g.records[0]!.id, `7B-${g.key}`]));
    expect(keys(filterGroups(groups, '7b-amy', studentIds))).toEqual(['amy', 'amy2']);
    expect(keys(filterGroups(groups, '7B-ZED', studentIds))).toEqual(['zed']);
    // Without the IDs, the same text matches no nickname.
    expect(filterGroups(groups, '7b-amy')).toEqual([]);
    // Nickname matching is unchanged when IDs are given.
    expect(keys(filterGroups(groups, 'bob', studentIds))).toEqual(['bob']);
  });

  it('sorting and filtering never change the groups or records the CSV downloads use', () => {
    const summary = sum(records);
    const sections = SECTIONS.map((id) => ({ id, name: id.toUpperCase() }));
    const titles = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6'];
    // Student IDs ride along by try ID; sorting and searching must not move them either.
    const studentIds = new Map(summary.groups.map((g) => [g.records[0]!.id, `ID-${g.key}`]));
    const beforeNames = nicknamesCsv(summary, sections, studentIds);
    const beforeTries = triesCsv('Quiz', sections, titles, summary.groups.flatMap((g) => g.records), undefined, undefined, studentIds);
    expect(beforeNames).toContain('"Logiscool username"');
    expect(beforeTries).toContain('"ID-amy"');
    const orderBefore = keys(summary.groups);
    const recordsBefore = summary.groups.map((g) => g.records.map((r) => r.id));

    const shown = filterGroups(sortGroups(summary.groups, 'bestAsc'), 'a');
    expect(shown.length).toBeGreaterThan(0);
    sortGroups(summary.groups, 'nickname');
    sortGroups(summary.groups, 'bestDesc');
    filterGroups(summary.groups, 'zed');

    expect(keys(summary.groups)).toEqual(orderBefore);
    expect(summary.groups.map((g) => g.records.map((r) => r.id))).toEqual(recordsBefore);
    expect(nicknamesCsv(summary, sections, studentIds)).toBe(beforeNames);
    expect(triesCsv('Quiz', sections, titles, summary.groups.flatMap((g) => g.records), undefined, undefined, studentIds)).toBe(beforeTries);
    // The sorted list is a new list, not the summary's own.
    expect(sortGroups(summary.groups, 'bestAsc')).not.toBe(summary.groups);
  });
});

describe('conceptStats', () => {
  // Content order: two Loops, one Coordinates, one Lists, two teacher-written (Other questions).
  const content = [
    { templateId: '1A' }, { templateId: '1B' }, { templateId: '4A' }, { templateId: '5A' }, {}, {},
  ] as const;
  const row = (c: { id: string; right: number; total: number; percent: number }) => `${c.id} ${c.right}/${c.total} ${c.percent}`;

  it('pools right and seen per concept across finished tries, weakest first', () => {
    const records = [
      rec(fin(0, {}, { questionResults: [1, 0, 1, 0, 1, 0] })), // all six, in order
      rec(fin(10, {}, { questionIndexes: [0, 2, 4], questionResults: [0, 1, 1] })), // drew Loops, Coordinates, Other
      rec({ start: 20, questionResults: [1, 1, 1, 1, 1, 1] }), // still started: ignored
      rec(fin(30, {})), // finished without results: ignored
    ];
    // Loops 1/3 (33), Coordinates 2/2 (100), Lists 0/1 (0), Other 2/3 (67).
    expect(conceptStats(records, content).map(row)).toEqual([
      'lists 0/1 0', 'loops 1/3 33', 'other 2/3 67', 'coordinates 2/2 100',
    ]);
  });

  it('breaks percent ties by exam order, with Other questions last', () => {
    const records = [rec(fin(0, {}, { questionResults: [1, 0, 1, 0, 0, 1] }))];
    // Loops 1/2, Coordinates 1/1, Lists 0/1, Other 1/2: Loops and Other tie at 50.
    expect(conceptStats(records, content).map(row)).toEqual([
      'lists 0/1 0', 'loops 1/2 50', 'other 1/2 50', 'coordinates 1/1 100',
    ]);
  });

  it('matches what students see: teacher-written questions count as Other questions', () => {
    const stats = conceptStats([rec(fin(0, {}, { questionResults: [0, 0, 0, 0, 1, 1] }))], content);
    expect(stats.find((c) => c.id === 'other')).toMatchObject({ title: 'Other questions', right: 2, total: 2, percent: 100 });
    expect(stats.map((c) => c.title)).toContain('Loops');
  });

  it('is empty with no finished tries or no questions seen', () => {
    expect(conceptStats([], content)).toEqual([]);
    expect(conceptStats([rec({ start: 0 })], content)).toEqual([]);
    expect(conceptStats([rec(fin(0, {}, { questionResults: [1] }))], [])).toEqual([]);
  });
});
