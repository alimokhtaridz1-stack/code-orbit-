import { describe, expect, it } from 'vitest';
import { dashboardStats, type DashboardQuiz } from '../../src/data/dashboard';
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
  tries: [], complete: true, closesAt: null, ...over,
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
