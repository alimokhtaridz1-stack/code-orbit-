import { describe, expect, it } from 'vitest';
import { closingSoon, dashboardStats, filterLinks, startOfLocalDay, type DashboardQuiz } from '../../src/data/dashboard';
import type { AttemptRecord } from '../../src/data/schema';

const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

let n = 0;
function fin(nick: string, over: Partial<AttemptRecord> = {}): AttemptRecord {
  n += 1;
  return {
    id: `t${n}`, nickname: nick, nicknameKey: nick.toLowerCase(), status: 'finished',
    startedAt: new Date(NOW - 1000 * n), finishedAt: new Date(NOW - 500 * n), questionCount: 3,
    sectionCounts: {}, totalScore: 2, sectionScores: {}, secondsUsed: 60, endedBy: 'student',
    ...over,
  };
}
function started(nick: string, startedAt: number): AttemptRecord {
  n += 1;
  return { id: `s${n}`, nickname: nick, nicknameKey: nick.toLowerCase(), status: 'started', startedAt: new Date(startedAt), questionCount: 3, sectionCounts: {} };
}
const quiz = (over: Partial<DashboardQuiz> = {}): DashboardQuiz => ({
  id: 'q', name: 'Q', open: true, questionTitles: ['A', 'B', 'C'], questionConcepts: ['other', 'other', 'other'],
  tries: [], complete: true, closesAt: null, createdAt: NOW - DAY, ...over,
});

describe('dashboardStats', () => {
  it('counts open and closed', () => {
    const s = dashboardStats([quiz(), quiz({ id: 'b' }), quiz({ id: 'c', open: false })], NOW);
    expect(s.openQuizzes).toBe(2);
    expect(s.closedQuizzes).toBe(1);
  });

  it('tries in last 7 days uses start time, boundary inclusive', () => {
    const tries = [
      started('a', NOW - 7 * DAY),
      started('b', NOW - 7 * DAY - 1),
      fin('c', { startedAt: new Date(NOW - 7 * DAY + 1) }),
    ];
    expect(dashboardStats([quiz({ tries })], NOW).triesLast7Days).toBe(2);
  });

  it('counts finished and unfinished tries', () => {
    const tries = [fin('a'), started('b', NOW - 100 * DAY), started('c', NOW - 1000)];
    const s = dashboardStats([quiz({ tries })], NOW);
    expect(s.finished).toBe(1);
    expect(s.unfinished).toBe(2);
  });

  it('recent is the latest 10 finished across open quizzes only', () => {
    const open = Array.from({ length: 12 }, (_, i) => fin(`n${i}`, { finishedAt: new Date(NOW - i * 1000) }));
    const closed = [fin('zed', { finishedAt: new Date(NOW + 5000) })];
    const s = dashboardStats([quiz({ id: 'o', name: 'Open', tries: open }), quiz({ id: 'c', name: 'Closed', open: false, tries: closed })], NOW);
    expect(s.recent).toHaveLength(10);
    expect(s.recent[0]).toMatchObject({ quizId: 'o', quizName: 'Open', nickname: 'n0', total: 2, questionCount: 3, finishedAt: NOW });
    expect(s.recent[9]!.nickname).toBe('n9');
    expect(s.recent.some((r) => r.nickname === 'zed')).toBe(false);
  });

  it('hardest needs at least 5 finished tries with questionResults', () => {
    const mk = (k: number) => Array.from({ length: k }, (_, i) => fin(`p${i}`, { questionResults: [1, 0, 1] }));
    expect(dashboardStats([quiz({ tries: mk(4) })], NOW).hardest).toEqual([]);
    const withNone = [...mk(4), fin('x')];
    expect(dashboardStats([quiz({ tries: withNone })], NOW).hardest).toEqual([]);
    expect(dashboardStats([quiz({ tries: mk(5) })], NOW).hardest).toHaveLength(1);
  });

  it('hardest picks 3 lowest percent, ties go to the earlier question', () => {
    const rows: (0 | 1)[][] = [
      [1, 0, 0, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 1, 0, 0, 0],
      [1, 1, 1, 1, 1],
      [0, 1, 1, 1, 1],
    ];
    const tries = rows.map((r, i) => fin(`p${i}`, { questionResults: r, questionCount: 5 }));
    const q = quiz({ id: 'h', questionTitles: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'], tries });
    const s = dashboardStats([q], NOW);
    expect(s.hardest).toEqual([{
      quizId: 'h',
      questions: [
        { index: 2, title: 'Q3', percent: 40 },
        { index: 3, title: 'Q4', percent: 40 },
        { index: 1, title: 'Q2', percent: 60 },
      ],
    }]);
  });

  it('hardest skips closed quizzes', () => {
    const tries = Array.from({ length: 5 }, (_, i) => fin(`p${i}`, { questionResults: [1, 0, 1] }));
    expect(dashboardStats([quiz({ open: false, tries })], NOW).hardest).toEqual([]);
  });

  it('averageBestPercent skips nicknames with no finished try and is null when none', () => {
    const tries = [
      fin('a', { totalScore: 1 }), fin('a', { totalScore: 3 }),
      fin('b', { totalScore: 1 }),
      started('c', NOW - 1000),
    ];
    // a: 3/3 = 100%, b: 1/3 = 33.3%; mean 66.7% -> 67
    expect(dashboardStats([quiz({ tries })], NOW).averageBestPercent).toBe(67);
    expect(dashboardStats([quiz({ tries: [started('c', NOW - 1000)] })], NOW).averageBestPercent).toBeNull();
    expect(dashboardStats([], NOW).averageBestPercent).toBeNull();
  });

  it('averageBestPercent rounds a true half up, not down on floating point', () => {
    // Best shares 1/5, 1/8, 0/8, 4/8, 0/4 average exactly 16.5%, which floating point stores as
    // 16.499999999999996; the page must show 17.
    const tries = [
      fin('a', { totalScore: 1, questionCount: 5 }), fin('b', { totalScore: 1, questionCount: 8 }),
      fin('c', { totalScore: 0, questionCount: 8 }), fin('d', { totalScore: 4, questionCount: 8 }),
      fin('e', { totalScore: 0, questionCount: 4 }),
    ];
    expect(dashboardStats([quiz({ tries })], NOW).averageBestPercent).toBe(17);
  });

  it('averageBestPercent uses each quiz length, so quizzes of different lengths mix fairly', () => {
    const short = quiz({ id: 's', tries: [fin('a', { totalScore: 2, questionCount: 4 })] }); // 50%
    const long = quiz({ id: 'l', tries: [fin('a', { totalScore: 27, questionCount: 28 }), fin('b', { totalScore: 14, questionCount: 28 })] }); // 96.4%, 50%
    // (50 + 96.43 + 50) / 3 = 65.5 -> 65 (raw scores would give 14.3)
    expect(dashboardStats([short, long], NOW).averageBestPercent).toBe(65);
  });

  it('averageBestPercent takes the best percentage of a nickname, and ignores a zero question count', () => {
    const tries = [fin('a', { totalScore: 1, questionCount: 2 }), fin('a', { totalScore: 2, questionCount: 5 }), fin('z', { totalScore: 0, questionCount: 0 })];
    expect(dashboardStats([quiz({ tries })], NOW).averageBestPercent).toBe(50);
  });

  it('complete is false if any quiz is incomplete', () => {
    expect(dashboardStats([quiz(), quiz({ complete: false })], NOW).complete).toBe(false);
    expect(dashboardStats([quiz(), quiz()], NOW).complete).toBe(true);
    expect(dashboardStats([], NOW).complete).toBe(true);
  });
});

describe('tries today and nicknames needing help', () => {
  it('tries today counts tries started since local midnight, boundary inclusive', () => {
    const start = startOfLocalDay(NOW);
    expect(new Date(start).getHours()).toBe(0);
    const tries = [started('a', start), started('b', start - 1), fin('c', { startedAt: new Date(start + 1000) })];
    expect(dashboardStats([quiz({ tries })], NOW).triesToday).toBe(2);
  });

  it('needing help: best score under 50% counts, exactly 50% does not', () => {
    const tries = [
      fin('low', { totalScore: 1, questionCount: 3 }), // 33%
      fin('edge', { totalScore: 1, questionCount: 2 }), // 50%
      fin('fine', { totalScore: 2, questionCount: 3 }), // 67%
      fin('low', { totalScore: 3, questionCount: 3 }), // best is now 100%: no longer needs help
    ];
    const help = dashboardStats([quiz({ tries })], NOW).needingHelp;
    expect(help).toEqual([]);
    const help2 = dashboardStats([quiz({ tries: tries.slice(0, 3) })], NOW).needingHelp;
    expect(help2.map((h) => h.nickname)).toEqual(['low']);
    expect(help2[0]!.reason).toContain('Best score 33%');
  });

  it('needing help: a concept under 50% needs 3 questions before it counts', () => {
    const loops = quiz({ questionConcepts: ['loops', 'loops', 'loops'] });
    // Two loops questions, both wrong: best score 1/3 also qualifies, so use a longer try to isolate the concept rule.
    const twoOnly = fin('two', { questionCount: 10, totalScore: 8, questionIndexes: [0, 1], questionResults: [0, 0] });
    const three = fin('three', { questionCount: 10, totalScore: 8, questionIndexes: [0, 1, 2], questionResults: [1, 0, 0] });
    const help = dashboardStats([{ ...loops, tries: [twoOnly, three] }], NOW).needingHelp;
    expect(help.map((h) => h.nickname)).toEqual(['three']);
    expect(help[0]!.reason).toContain('Loops 33% (1 of 3 right)');
  });

  it('needing help is decided on the shown percent: 49.5% shows as 50% and does not count', () => {
    // Best scores: 50 of 101 is 49.5%, which the page shows as 50%, so it must not be listed
    // under "under 50%". 99 of 200 is exactly 49.5% and also shows as 50%. 49 of 100 shows 49%.
    const tries = [
      fin('half101', { totalScore: 50, questionCount: 101 }),
      fin('half200', { totalScore: 99, questionCount: 200 }),
      fin('below', { totalScore: 49, questionCount: 100 }),
    ];
    const help = dashboardStats([quiz({ tries })], NOW).needingHelp;
    expect(help.map((h) => h.nickname)).toEqual(['below']);
    expect(help[0]!.reason).toBe('Best score 49%');
  });

  it('needing help: a concept at 49.5% shows as 50% and does not count; 49% does', () => {
    const loops = quiz({ questionTitles: ['A', 'B', 'C', 'D'], questionConcepts: ['loops', 'loops', 'loops', 'loops'] });
    // Every try scores 8 of 10 overall, so only the concept rule can list these nicknames.
    const spread = (nick: string, rights: number[]): AttemptRecord[] =>
      rights.map((r) => fin(nick, {
        questionCount: 10, totalScore: 8, questionIndexes: [0, 1, 2, 3],
        questionResults: [0, 1, 2, 3].map((i) => (i < r ? 1 : 0)) as (0 | 1)[],
      }));
    // half: 99 right of 200 seen (49.5%, shows 50%). below: 98 of 200 (49%).
    const half = spread('half', [...Array.from({ length: 49 }, () => 2), 1]);
    const below = spread('below', Array.from({ length: 49 }, () => 2));
    below.push(fin('below', { questionCount: 10, totalScore: 8, questionIndexes: [0, 1, 2, 3], questionResults: [0, 0, 0, 0] }));
    const help = dashboardStats([{ ...loops, tries: [...half, ...below] }], NOW).needingHelp;
    expect(help.map((h) => h.nickname)).toEqual(['below']);
    expect(help[0]!.reason).toBe('Loops 49% (98 of 200 right)');
  });

  it('recent activity prefers the bounded latest-finished query over the loaded tries', () => {
    const loaded = fin('old', { finishedAt: new Date(NOW - 10 * DAY), totalScore: 0 });
    const latest = fin('new', { finishedAt: new Date(NOW - 1000), totalScore: 3 });
    const s = dashboardStats([quiz({ tries: [loaded], recentFinished: [latest] })], NOW);
    expect(s.recent.map((r) => r.nickname)).toEqual(['new']);
    // Hardest questions still read the loaded tries, not the recent list.
    expect(s.hardest).toEqual([]);
  });

  it('recent tries carry their stars', () => {
    const s = dashboardStats([quiz({ tries: [fin('a', { stars: 2 }), fin('b', { stars: 9 })] })], NOW);
    expect(s.recent.map((r) => r.stars).sort()).toEqual([0, 2]);
  });
});

describe('filterLinks', () => {
  const links = [
    quiz({ id: 'a', name: 'Loops week 1' }),
    quiz({ id: 'b', name: 'Lists week 2', open: false }),
    quiz({ id: 'c', name: 'Loops week 3', open: false }),
  ];
  it('filters by status and by name, case-insensitively, without changing the input', () => {
    expect(filterLinks(links, '', 'open').map((q) => q.id)).toEqual(['a']);
    expect(filterLinks(links, 'loops', 'all').map((q) => q.id)).toEqual(['a', 'c']);
    expect(filterLinks(links, 'WEEK 2', 'closed').map((q) => q.id)).toEqual(['b']);
    expect(filterLinks(links, 'nothing', 'all')).toEqual([]);
    expect(links.map((q) => q.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('dashboardStats with drawn questions', () => {
  it('hardest counts only the tries that drew each question', () => {
    const tries = [
      fin('a', { questionIndexes: [1, 2], questionResults: [1, 0], questionCount: 2 }),
      fin('b', { questionIndexes: [1, 2], questionResults: [1, 0], questionCount: 2 }),
      fin('c', { questionIndexes: [0, 1], questionResults: [1, 1], questionCount: 2 }),
      fin('d', { questionIndexes: [0, 1], questionResults: [0, 1], questionCount: 2 }),
      fin('e', { questionIndexes: [0, 2], questionResults: [1, 0], questionCount: 2 }),
    ];
    // A: c, d, e drew it, 2 of 3 right. B: a-d, all right. C: a, b, e, none right.
    const s = dashboardStats([quiz({ id: 'd', tries })], NOW);
    expect(s.hardest).toEqual([{
      quizId: 'd',
      questions: [
        { index: 2, title: 'C', percent: 0 },
        { index: 0, title: 'A', percent: 67 },
        { index: 1, title: 'B', percent: 100 },
      ],
    }]);
  });
});

describe('closingSoon', () => {
  it('is true only for a closing time in the next 7 days', () => {
    expect(closingSoon(NOW + 3 * DAY, NOW)).toBe(true);
    expect(closingSoon(NOW + 7 * DAY, NOW)).toBe(true);
    expect(closingSoon(NOW + 7 * DAY + 1, NOW)).toBe(false);
    expect(closingSoon(NOW - DAY, NOW)).toBe(false);
    expect(closingSoon(null, NOW)).toBe(false);
  });
});
