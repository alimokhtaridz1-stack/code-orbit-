import { ALL_CONCEPTS, conceptOf, OTHER, WEAK_BELOW, type GroupId } from '../quiz/concepts';
import type { TemplateId } from '../quiz/types';
import { conceptStats, resultFor } from './results';
import type { AttemptRecord, NicknameGroup, ResultsSummary } from './schema';

/** One question of a quiz in content order, with what the teacher views need to know about it. */
export type ContentQuestion = { title: string; section: string; templateId?: TemplateId; concept?: GroupId };

const conceptIdOf = (q: ContentQuestion): GroupId => q.concept ?? conceptOf(q.templateId);

const EXAM_ORDER: readonly { id: GroupId; title: string }[] = [...ALL_CONCEPTS, OTHER];
const orderOf = (id: GroupId): number => EXAM_ORDER.findIndex((c) => c.id === id);
const titleOf = (id: GroupId): string => EXAM_ORDER.find((c) => c.id === id)?.title ?? OTHER.title;
const percentOf = (right: number, total: number): number => Math.round((right / total) * 100);

/** One nickname's pooled score in one concept, over all their finished tries. */
export type StudentConcept = {
  id: GroupId; title: string; right: number; total: number; percent: number;
  /** True when the percent rests on fewer than 3 questions: shown with a marker, never hidden. */
  lowEvidence: boolean;
};

/**
 * Each nickname's concept scores: right and seen pooled over all their finished tries, in exam order.
 * Concepts a nickname never drew in a finished try are left out. Keyed by nickname key.
 */
export function studentConceptScores(
  groups: readonly NicknameGroup[], content: readonly ContentQuestion[],
): Map<string, StudentConcept[]> {
  const out = new Map<string, StudentConcept[]>();
  for (const g of groups) {
    const pooled = new Map<GroupId, { right: number; total: number }>();
    content.forEach((q, i) => {
      const id = conceptIdOf(q);
      for (const r of g.records) {
        if (r.status !== 'finished') continue;
        const v = resultFor(r, i);
        if (v === null) continue;
        const row = pooled.get(id) ?? { right: 0, total: 0 };
        row.total += 1;
        row.right += v;
        pooled.set(id, row);
      }
    });
    const scores: StudentConcept[] = [];
    for (const c of EXAM_ORDER) {
      const row = pooled.get(c.id);
      if (row && row.total > 0) {
        scores.push({
          id: c.id, title: c.title, right: row.right, total: row.total,
          percent: percentOf(row.right, row.total), lowEvidence: row.total < 3,
        });
      }
    }
    out.set(g.key, scores);
  }
  return out;
}

/** A nickname's concept scores weakest first, comparing exact fractions; ties keep exam order. */
export function weakestStudentConcepts(scores: readonly StudentConcept[]): StudentConcept[] {
  return [...scores].sort((a, b) => a.right * b.total - b.right * a.total || orderOf(a.id) - orderOf(b.id));
}

/** The class score in one concept, with how many students sit below 70% in it. */
export type ClassConcept = {
  id: GroupId; title: string; right: number; total: number; percent: number;
  /** True when the class percent rests on fewer than 3 answers: shown with a marker, never hidden. */
  lowEvidence: boolean;
  /** Nicknames whose pooled percent is under 70, among those who attempted the concept. */
  below70: number;
  /** Nicknames who attempted the concept in a finished try. */
  attempters: number;
};

/**
 * The class score per concept, weakest first. The percent is pooled right/seen over finished tries, so it
 * always equals its fraction. Ranking compares the exact fractions first (nothing is rounded before
 * ranking, as on round 1's concept card); exact ties go to more students below 70%, then exam order
 * (Other questions last). Concepts no finished try drew are left out.
 */
export function classConceptStats(
  records: readonly AttemptRecord[], groups: readonly NicknameGroup[], content: readonly ContentQuestion[],
): ClassConcept[] {
  const students = studentConceptScores(groups, content);
  const rows: ClassConcept[] = conceptStats(records as AttemptRecord[], content).map((c) => {
    let below70 = 0;
    let attempters = 0;
    for (const scores of students.values()) {
      const s = scores.find((x) => x.id === c.id);
      if (!s) continue;
      attempters += 1;
      if (s.percent < WEAK_BELOW) below70 += 1;
    }
    return { ...c, lowEvidence: c.total < 3, below70, attempters };
  });
  return rows.sort((a, b) =>
    a.right * b.total - b.right * a.total || b.below70 - a.below70 || orderOf(a.id) - orderOf(b.id));
}

/** How a percent reads at a glance: 70%+ doing well, 50-69% needs practice, under 50% teach again. */
export type Band = 'good' | 'practice' | 'again' | 'none';
export const conceptBand = (percent: number | null): Band =>
  percent === null ? 'none' : percent >= 70 ? 'good' : percent >= 50 ? 'practice' : 'again';

/** The four big numbers at the top of Results, with the counts behind them. */
export type ClassSnapshot = {
  nicknames: number;
  finishedTries: number;
  /** Mean of each student's best share of their try, as a whole percent; null when nobody finished. */
  averageBestPercent: number | null;
  inProgress: number;
  unfinishedTries: number;
  /** Nicknames with at least one finished try. */
  withFinished: number;
  perTry: number;
};

export function classSnapshot(summary: ResultsSummary, perTry: number): ClassSnapshot {
  const bests: number[] = [];
  for (const g of summary.groups) {
    let best: number | null = null;
    for (const r of g.records) {
      if (r.status !== 'finished' || !(r.questionCount > 0)) continue;
      const share = (r.totalScore ?? 0) / r.questionCount;
      if (best === null || share > best) best = share;
    }
    if (best !== null) bests.push(best);
  }
  return {
    nicknames: summary.nicknames,
    finishedTries: summary.finishedTries,
    // The tiny nudge keeps a true 16.5% from showing as 16 (16.499999999999996 in floating point).
    averageBestPercent: bests.length ? Math.round((bests.reduce((a, b) => a + b, 0) / bests.length) * 100 + 1e-9) : null,
    inProgress: summary.inProgressTries,
    unfinishedTries: summary.unfinishedTries,
    withFinished: summary.groups.filter((g) => g.finished > 0).length,
    perTry,
  };
}

/** One question's record in finished tries. */
export type HardestRow = {
  index: number; title: string; section: string; conceptId: GroupId; conceptTitle: string;
  seen: number; right: number; percent: number | null;
};

export type HardestQuestions = {
  /** Seen at least 5 times: lowest percent first, then most seen, then question number. */
  ranked: HardestRow[];
  /** Seen 1-4 times: too few tries to rank yet. */
  notEnough: HardestRow[];
  /** Not tried yet: never in a finished try. */
  notDrawn: HardestRow[];
  finishedTries: number;
};

export function hardestQuestions(records: readonly AttemptRecord[], content: readonly ContentQuestion[]): HardestQuestions {
  const rows: HardestRow[] = content.map((q, index) => {
    let seen = 0;
    let right = 0;
    for (const r of records) {
      if (r.status !== 'finished') continue;
      const v = resultFor(r, index);
      if (v === null) continue;
      seen += 1;
      right += v;
    }
    const conceptId = conceptIdOf(q);
    return {
      index, title: q.title, section: q.section, conceptId, conceptTitle: titleOf(conceptId),
      seen, right, percent: seen ? percentOf(right, seen) : null,
    };
  });
  const ranked = rows.filter((r) => r.seen >= 5)
    .sort((a, b) => a.right * b.seen - b.right * a.seen || b.seen - a.seen || a.index - b.index);
  return {
    ranked,
    notEnough: rows.filter((r) => r.seen >= 1 && r.seen < 5),
    notDrawn: rows.filter((r) => r.seen === 0),
    finishedTries: records.filter((r) => r.status === 'finished').length,
  };
}

/** One heatmap cell: a percent with its evidence and band. */
export type HeatCell = { right: number; total: number; percent: number; lowEvidence: boolean; band: Band };

export type Heatmap = {
  /** Concepts present in the quiz, weakest first; concepts no finished try drew come last, in exam order. */
  columns: { id: GroupId; title: string }[];
  /** Nicknames weakest overall first; nicknames with no finished try last, with dash cells. */
  rows: { key: string; nickname: string; overall: HeatCell | null; cells: (HeatCell | null)[] }[];
  /** The pooled class row, in the same column order. */
  classRow: { overall: HeatCell | null; cells: (HeatCell | null)[] };
};

const cellOf = (right: number, total: number, lowEvidence: boolean): HeatCell => {
  const percent = percentOf(right, total);
  return { right, total, percent, lowEvidence, band: conceptBand(percent) };
};

export function heatmapData(groups: readonly NicknameGroup[], content: readonly ContentQuestion[]): Heatmap {
  const records = groups.flatMap((g) => g.records);
  const classStats = classConceptStats(records, groups, content);
  const inQuiz: GroupId[] = [];
  for (const q of content) {
    const id = conceptIdOf(q);
    if (!inQuiz.includes(id)) inQuiz.push(id);
  }
  const rankedIds = classStats.map((c) => c.id);
  const rest = EXAM_ORDER.map((c) => c.id).filter((id) => inQuiz.includes(id) && !rankedIds.includes(id));
  const columns = [...rankedIds, ...rest].map((id) => ({ id, title: titleOf(id) }));

  const students = studentConceptScores(groups, content);
  const rows = groups.map((g) => {
    const scores = students.get(g.key) ?? [];
    const byId = new Map(scores.map((s) => [s.id, s]));
    const cells = columns.map((c) => {
      const s = byId.get(c.id);
      return s ? cellOf(s.right, s.total, s.lowEvidence) : null;
    });
    const right = scores.reduce((a, s) => a + s.right, 0);
    const total = scores.reduce((a, s) => a + s.total, 0);
    return {
      key: g.key, nickname: g.nickname, lastActive: g.lastActive.getTime(),
      overall: total > 0 ? cellOf(right, total, total < 3) : null, cells,
    };
  });
  rows.sort((a, b) => {
    if (a.overall === null && b.overall === null) return b.lastActive - a.lastActive || (a.key < b.key ? -1 : 1);
    if (a.overall === null) return 1;
    if (b.overall === null) return -1;
    return a.overall.right * b.overall.total - b.overall.right * a.overall.total
      || b.lastActive - a.lastActive || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  });

  const classById = new Map(classStats.map((c) => [c.id, c]));
  const classCells = columns.map((c) => {
    const s = classById.get(c.id);
    return s ? cellOf(s.right, s.total, s.lowEvidence) : null;
  });
  const cRight = classStats.reduce((a, c) => a + c.right, 0);
  const cTotal = classStats.reduce((a, c) => a + c.total, 0);
  return {
    columns,
    rows: rows.map(({ lastActive: _lastActive, ...r }) => r),
    classRow: { overall: cTotal > 0 ? cellOf(cRight, cTotal, cTotal < 3) : null, cells: classCells },
  };
}
