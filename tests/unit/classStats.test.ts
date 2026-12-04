import { describe, expect, it } from 'vitest';
import {
  classConceptStats, classSnapshot, conceptBand, hardestQuestions, heatmapData,
  studentConceptScores, weakestStudentConcepts, type ContentQuestion,
} from '../../src/data/classStats';
import { dashboardCards, type DashboardQuiz } from '../../src/data/dashboard';
import { summarizeResults } from '../../src/data/results';
import type { AttemptRecord } from '../../src/data/schema';

// Content order: Loops x2, Nested loops x2, Coordinates x2, Lists x2, one teacher-written (Other questions).
const CONTENT: ContentQuestion[] = [
  { title: 'L1', section: 'S1', templateId: '1A' }, { title: 'L2', section: 'S1', templateId: '1B' },
  { title: 'N1', section: 'S1', templateId: '3A' }, { title: 'N2', section: 'S1', templateId: '3B' },
  { title: 'C1', section: 'S2', templateId: '4A' }, { title: 'C2', section: 'S2', templateId: '4B' },
  { title: 'Li1', section: 'S2', templateId: '5A' }, { title: 'Li2', section: 'S2', templateId: '5B' },
  { title: 'T1', section: 'S2' },
];
const ALL = CONTENT.map((_, i) => i);

let n = 0;
function rec(nick: string, results: (0 | 1)[] | null, over: Partial<AttemptRecord> = {}): AttemptRecord {
  n += 1;
  const finished = results !== null;
  return {
    id: `r${n}`, nickname: nick, nicknameKey: nick.toLowerCase(), status: finished ? 'finished' : 'started',
    startedAt: new Date(1_700_000_000_000 + n * 60_000), questionCount: over.questionIndexes?.length ?? CONTENT.length,
    sectionCounts: {},
    ...(finished ? {
      finishedAt: new Date(1_700_000_000_000 + n * 60_000 + 30_000),
      totalScore: results.reduce<number>((a, b) => a + b, 0), sectionScores: {}, questionResults: results,
    } : {}),
    ...over,
  };
}
const groupsOf = (records: AttemptRecord[]) =>
  summarizeResults(records, [], 30, new Date(1_700_000_000_000 + 10_000_000)).groups;

describe('studentConceptScores', () => {
  it('pools all finished tries per nickname, with denominators', () => {
    const records = [
      rec('Ana', [1, 0, 1, 1, 1, 1, 1, 1, 1]),
      rec('Ana', [0, 0, 1, 1, 1, 1, 1, 1, 1]),
      rec('Ana', null), // started: ignored
      rec('Bo', [1, 1, 0, 0, 0, 0, 0, 0, 0]),
    ];
    const scores = studentConceptScores(groupsOf(records), CONTENT);
    const ana = scores.get('ana')!;
    expect(ana.find((s) => s.id === 'loops')).toMatchObject({ right: 1, total: 4, percent: 25, lowEvidence: false });
    expect(ana.find((s) => s.id === 'nested-loops')).toMatchObject({ right: 4, total: 4, percent: 100 });
    expect(scores.get('bo')!.find((s) => s.id === 'other')).toMatchObject({ right: 0, total: 1, percent: 0, lowEvidence: true });
  });

  it('counts subset draws through questionIndexes, and a try without indexes covers every question', () => {
    const records = [
      rec('Ana', [1, 0], { questionIndexes: [0, 6] }), // drew L1 and Li1
      rec('Bo', [1, 1, 1, 1, 1, 1, 1, 1, 0]), // no indexes: all nine in order
    ];
    const scores = studentConceptScores(groupsOf(records), CONTENT);
    expect(scores.get('ana')).toEqual([
      { id: 'loops', title: 'Loops', right: 1, total: 1, percent: 100, lowEvidence: true },
      { id: 'lists', title: 'Lists', right: 0, total: 1, percent: 0, lowEvidence: true },
    ]);
    expect(scores.get('bo')!.find((s) => s.id === 'other')).toMatchObject({ right: 0, total: 1 });
  });

  it('a finished try without questionResults adds no concept scores', () => {
    const legacy = rec('Ana', [1, 1, 1, 1, 1, 1, 1, 1, 1]);
    delete legacy.questionResults;
    const scores = studentConceptScores(groupsOf([legacy]), CONTENT);
    expect(scores.get('ana')).toEqual([]);
  });
});

describe('classConceptStats', () => {
  it('class percent is pooled right/seen and equals its fraction', () => {
    const records = [
      rec('Ana', [1, 0, 1, 1, 1, 1, 1, 1, 1]),
      rec('Bo', [0, 0, 1, 1, 1, 1, 1, 1, 1]),
      rec('Cy', [1, 1, 1, 1, 1, 1, 1, 1, 1], { questionIndexes: [0, 1], questionCount: 2 }),
    ];
    // Loops: Ana 1/2, Bo 0/2, Cy 2/2 -> pooled 3/6 = 50%.
    const loops = classConceptStats(records, groupsOf(records), CONTENT).find((c) => c.id === 'loops')!;
    expect(loops).toMatchObject({ right: 3, total: 6, percent: 50, attempters: 3, below70: 2 });
  });

  it('below 70 counts attempters only, and 69.5 rounds to 70 so it is not below', () => {
    const records: AttemptRecord[] = [];
    // Ana: 139 of 200 Loops questions right = 69.5% -> 70, not below.
    for (let i = 0; i < 200; i++) records.push(rec('Ana', [i < 139 ? 1 : 0], { questionIndexes: [0], questionCount: 1 }));
    records.push(rec('Bo', [0], { questionIndexes: [0], questionCount: 1 })); // 0%: below
    records.push(rec('Cy', [1], { questionIndexes: [4], questionCount: 1 })); // never attempted Loops
    const loops = classConceptStats(records, groupsOf(records), CONTENT).find((c) => c.id === 'loops')!;
    expect(loops.attempters).toBe(2);
    expect(loops.below70).toBe(1);
  });

  it('ranks weakest first; a percent tie goes to more students below 70, then exam order', () => {
    const records = [
      // Loops pooled 2/5 = 40%, one student below 70 (Bo 0/2; Ana 2/3 = 67 also below -> 2 below).
      rec('Ana', [1, 1], { questionIndexes: [0, 1], questionCount: 2 }),
      rec('Ana', [0], { questionIndexes: [0], questionCount: 1 }),
      rec('Bo', [0, 0], { questionIndexes: [0, 1], questionCount: 2 }),
      // Lists pooled 4/10 = 40%, five students below 70.
      rec('Ana', [1, 0], { questionIndexes: [6, 7], questionCount: 2 }),
      rec('Bo', [1, 0], { questionIndexes: [6, 7], questionCount: 2 }),
      rec('Cy', [1, 0], { questionIndexes: [6, 7], questionCount: 2 }),
      rec('Di', [0, 0], { questionIndexes: [6, 7], questionCount: 2 }),
      rec('Ed', [1, 0], { questionIndexes: [6, 7], questionCount: 2 }),
    ];
    const stats = classConceptStats(records, groupsOf(records), CONTENT);
    expect(stats.map((c) => `${c.id} ${c.percent} ${c.below70}/${c.attempters}`)).toEqual([
      'lists 40 5/5', 'loops 40 2/2',
    ]);
  });

  it('ranks by the exact fraction before the below-70 tie-break, and marks fewer than 3 answers', () => {
    const records: AttemptRecord[] = [];
    // Loops: 124/250 = 49.6% (shows 50%), one student below 70.
    for (let i = 0; i < 250; i++) records.push(rec('Ana', [i < 124 ? 1 : 0], { questionIndexes: [0], questionCount: 1 }));
    // Lists: 126/250 = 50.4% (also shows 50%), five students below 70. Exact ranking keeps Loops first.
    for (const nick of ['Bo', 'Cy', 'Di', 'Ed', 'Fi']) {
      for (let i = 0; i < 50; i++) records.push(rec(nick, [i < 25 ? 1 : 0], { questionIndexes: [6], questionCount: 1 }));
    }
    records.push(rec('Gi', [1], { questionIndexes: [6], questionCount: 1 }));
    // Other questions: a single answer, so its percent carries the low-evidence marker.
    records.push(rec('Ana', [0], { questionIndexes: [8], questionCount: 1 }));
    const stats = classConceptStats(records, groupsOf(records), CONTENT);
    expect(stats.map((c) => c.id)).toEqual(['other', 'loops', 'lists']);
    expect(stats.find((c) => c.id === 'loops')).toMatchObject({ percent: 50, below70: 1, lowEvidence: false });
    expect(stats.find((c) => c.id === 'lists')).toMatchObject({ percent: 50, below70: 5, lowEvidence: false });
    expect(stats.find((c) => c.id === 'other')).toMatchObject({ right: 0, total: 1, percent: 0, lowEvidence: true });
    const heat = heatmapData(groupsOf(records), CONTENT);
    expect(heat.classRow.cells[heat.columns.findIndex((c) => c.id === 'other')]).toMatchObject({ lowEvidence: true });
  });

  it('is empty with no finished tries', () => {
    const records = [rec('Ana', null)];
    expect(classConceptStats(records, groupsOf(records), CONTENT)).toEqual([]);
  });
});

describe('conceptBand', () => {
  it('bands at 70 and 50', () => {
    expect(conceptBand(100)).toBe('good');
    expect(conceptBand(70)).toBe('good');
    expect(conceptBand(69)).toBe('practice');
    expect(conceptBand(50)).toBe('practice');
    expect(conceptBand(49)).toBe('again');
    expect(conceptBand(0)).toBe('again');
    expect(conceptBand(null)).toBe('none');
  });
});

describe('weakestStudentConcepts', () => {
  it('orders weakest first by exact fraction, ties by exam order', () => {
    const records = [rec('Ana', [1, 0, 1, 0, 0, 1, 1, 1, 1])];
    const scores = studentConceptScores(groupsOf(records), CONTENT).get('ana')!;
    // Loops 1/2, Nested 1/2, Coordinates 1/2, Lists 2/2, Other 1/1: three tie at 50, exam order.
    expect(weakestStudentConcepts(scores).map((s) => s.id)).toEqual(['coordinates', 'loops', 'nested-loops', 'lists', 'other']);
  });
});

describe('classSnapshot', () => {
  it('counts nicknames, finished tries, in progress, and the average best score as a percent', () => {
    const records = [
      rec('Ana', [1, 1, 1, 0, 0, 0, 0, 0, 0]), // best 3/9
      rec('Ana', [1, 1, 1, 1, 1, 1, 0, 0, 0]), // best 6/9 = 66.7%
      rec('Bo', [1, 0, 0, 0, 0, 0, 0, 0, 0]), // best 1/9 = 11.1%
      rec('Cy', null), // started long ago: unfinished
    ];
    const summary = summarizeResults(records, [], 30, new Date(1_700_000_000_000 + 100_000_000));
    const snap = classSnapshot(summary, 9);
    expect(snap).toMatchObject({ nicknames: 3, finishedTries: 3, withFinished: 2, unfinishedTries: 1, inProgress: 0, perTry: 9 });
    // Mean of best shares: (6/9 + 1/9) / 2 = 38.9% -> 39.
    expect(snap.averageBestPercent).toBe(39);
  });

  it('average best is null when nobody finished', () => {
    const summary = summarizeResults([rec('Ana', null)], [], 30, new Date());
    expect(classSnapshot(summary, 9).averageBestPercent).toBeNull();
  });
});

describe('hardestQuestions', () => {
  it('ranks only questions seen at least 5 times; seen 4 waits, seen 0 is not drawn', () => {
    const records: AttemptRecord[] = [];
    for (let i = 0; i < 5; i++) records.push(rec(`S${i}`, [i === 0 ? 1 : 0, 1], { questionIndexes: [0, 1], questionCount: 2 }));
    for (let i = 0; i < 4; i++) records.push(rec(`T${i}`, [0], { questionIndexes: [2], questionCount: 1 }));
    const h = hardestQuestions(records, CONTENT);
    expect(h.finishedTries).toBe(9);
    expect(h.ranked.map((q) => `${q.index} ${q.right}/${q.seen} ${q.percent}`)).toEqual(['0 1/5 20', '1 5/5 100']);
    expect(h.notEnough.map((q) => q.index)).toEqual([2]);
    expect(h.notDrawn.map((q) => q.index)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(h.ranked[0]).toMatchObject({ title: 'L1', conceptTitle: 'Loops' });
  });

  it('ranks by lowest percent, then most seen, then question number', () => {
    const records: AttemptRecord[] = [];
    for (let i = 0; i < 10; i++) records.push(rec(`A${i}`, [i < 5 ? 1 : 0, i < 3 ? 1 : 0], { questionIndexes: [0, 2], questionCount: 2 }));
    for (let i = 0; i < 6; i++) records.push(rec(`B${i}`, [i < 3 ? 1 : 0], { questionIndexes: [4], questionCount: 1 }));
    // Q0 5/10 = 50, Q2 3/10 = 30, Q4 3/6 = 50: order Q2, Q0 (seen 10 beats 6), Q4.
    expect(hardestQuestions(records, CONTENT).ranked.map((q) => q.index)).toEqual([2, 0, 4]);
  });

  it('with no finished tries everything is not drawn yet', () => {
    const h = hardestQuestions([rec('Ana', null)], CONTENT);
    expect(h.finishedTries).toBe(0);
    expect(h.ranked).toEqual([]);
    expect(h.notDrawn.map((q) => q.index)).toEqual(ALL);
  });
});

describe('heatmapData', () => {
  it('columns weakest first, rows weakest overall first, class row pooled, dash rows last', () => {
    const records = [
      rec('Ana', [1, 1, 1, 1, 1, 1, 1, 1, 1]), // 100% overall
      rec('Bo', [0, 0, 1, 1, 1, 1, 1, 1, 1]), // Loops 0%, overall 7/9
      rec('Cy', null), // no finished try
    ];
    const heat = heatmapData(groupsOf(records), CONTENT);
    expect(heat.columns.map((c) => c.id)).toEqual(['loops', 'coordinates', 'nested-loops', 'lists', 'other']);
    expect(heat.rows.map((r) => r.nickname)).toEqual(['Bo', 'Ana', 'Cy']);
    const bo = heat.rows[0]!;
    expect(bo.cells[0]).toMatchObject({ right: 0, total: 2, percent: 0, band: 'again' });
    expect(bo.overall).toMatchObject({ right: 7, total: 9, percent: 78 });
    const cy = heat.rows[2]!;
    expect(cy.overall).toBeNull();
    expect(cy.cells.every((c) => c === null)).toBe(true);
    expect(heat.classRow.cells[0]).toMatchObject({ right: 2, total: 4, percent: 50 });
    expect(heat.classRow.overall).toMatchObject({ right: 16, total: 18, percent: 89 });
  });

  it('keeps a column for a concept in the quiz that no finished try drew, with dash cells', () => {
    const records = [rec('Ana', [1, 1], { questionIndexes: [0, 1], questionCount: 2 })];
    const heat = heatmapData(groupsOf(records), CONTENT);
    expect(heat.columns.map((c) => c.id)).toEqual(['loops', 'coordinates', 'nested-loops', 'lists', 'other']);
    expect(heat.classRow.cells[1]).toBeNull();
    expect(heat.rows[0]!.cells[1]).toBeNull();
  });
});

describe('purity', () => {
  it('the helpers never change the records or groups they are given', () => {
    const records = [rec('Ana', [1, 0, 1, 1, 1, 1, 1, 1, 1]), rec('Bo', [0, 0, 1, 1, 1, 1, 1, 1, 1])];
    const groups = groupsOf(records);
    const before = JSON.stringify(records.map((r) => [r.id, r.questionResults, r.questionIndexes]));
    const groupOrder = groups.map((g) => g.key);
    studentConceptScores(groups, CONTENT);
    classConceptStats(records, groups, CONTENT);
    hardestQuestions(records, CONTENT);
    heatmapData(groups, CONTENT);
    expect(JSON.stringify(records.map((r) => [r.id, r.questionResults, r.questionIndexes]))).toBe(before);
    expect(groups.map((g) => g.key)).toEqual(groupOrder);
  });
});

describe('dashboardCards', () => {
  const quiz = (over: Partial<DashboardQuiz> = {}): DashboardQuiz => ({
    id: 'q1', name: 'Quiz one', open: true, questionTitles: CONTENT.map((c) => c.title),
    questionConcepts: ['loops', 'loops', 'nested-loops', 'nested-loops', 'coordinates', 'coordinates', 'lists', 'lists', 'other'],
    tries: [], complete: true, closesAt: null, createdAt: 0, ...over,
  });

  it('gives per-link numbers for open quizzes only', () => {
    const tries = [rec('Ana', [0, 0, 1, 1, 1, 1, 1, 1, 1]), rec('Bo', [1, 0, 1, 1, 1, 1, 1, 1, 1]), rec('Cy', null)];
    const cards = dashboardCards([quiz({ tries }), quiz({ id: 'q2', open: false, tries })]);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ id: 'q1', students: 3, finishedTries: 2, tries: 3, complete: true });
    expect(cards[0]!.weakest).toEqual({ title: 'Loops', percent: 25, lowEvidence: false });
    expect(cards[0]!.lastFinishedAt).not.toBeNull();
    expect(cards[0]!.averageBestPercent).toBe(83); // Ana best 7/9, Bo best 8/9: mean share 15/18 = 83%
  });

  it('no tries and no finished tries are told apart', () => {
    const none = dashboardCards([quiz()])[0]!;
    expect(none).toMatchObject({ tries: 0, finishedTries: 0, weakest: null, lastFinishedAt: null, averageBestPercent: null });
    const started = dashboardCards([quiz({ tries: [rec('Ana', null)] })])[0]!;
    expect(started).toMatchObject({ tries: 1, finishedTries: 0, weakest: null, lastFinishedAt: null });
  });

  it('passes completeness and the closes time through', () => {
    const card = dashboardCards([quiz({ complete: false, closesAt: 1_700_100_000_000 })])[0]!;
    expect(card.complete).toBe(false);
    expect(card.closesAt).toBe(1_700_100_000_000);
  });
});
