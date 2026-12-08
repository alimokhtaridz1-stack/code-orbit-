import { ALL_CONCEPTS, conceptOf, OTHER, type ConceptScore, type GroupId } from '../quiz/concepts';
import type { TemplateId } from '../quiz/types';
import type { AttemptRecord, NicknameGroup, ResultsSummary } from './schema';

export type { AttemptRecord, NicknameGroup, ResultsSummary } from './schema';

const MINUTE = 60_000;

/**
 * A try's result for one question of the quiz (its 0-based index in content order): 1, 0, or null when the
 * try did not draw that question or has no result for it. A try saved without questionIndexes covers every
 * question in order.
 */
export function resultFor(r: AttemptRecord, index: number): 0 | 1 | null {
  const results = r.questionResults;
  if (!results) return null;
  const at = r.questionIndexes ? r.questionIndexes.indexOf(index) : index;
  const v = at >= 0 ? results[at] : undefined;
  return v === 0 || v === 1 ? v : null;
}
const num = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? n : 0);
/** A number stored under this ID, or 0. Names such as constructor are not read from the prototype. */
const own = (o: Record<string, number> | undefined, id: string): number =>
  o && Object.hasOwn(o, id) ? num(o[id]) : 0;
const byStartThenId = (a: AttemptRecord, b: AttemptRecord): number =>
  a.startedAt.getTime() - b.startedAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** One section's pooled score across finished tries, with its rounded percentage. */
export type SectionPractice = { id: string; earned: number; possible: number; percent: number };

/**
 * Sections ranked weakest first by pooled percentage across the finished tries. Compares by
 * cross-multiplying, so nothing is rounded before ranking; a tie keeps the earlier section first.
 * Sections no finished try drew (possible 0) are left out.
 */
function sectionRanking(finished: AttemptRecord[], sectionIds: string[]): SectionPractice[] {
  const rows: SectionPractice[] = [];
  for (const id of sectionIds) {
    let earned = 0;
    let possible = 0;
    for (const r of finished) {
      possible += own(r.sectionCounts, id);
      earned += own(r.sectionScores, id);
    }
    if (possible > 0) rows.push({ id, earned, possible, percent: Math.round((earned / possible) * 100) });
  }
  // Stable sort: equal percentages keep section order.
  return rows.sort((a, b) => a.earned * b.possible - b.earned * a.possible);
}

/**
 * The weakest sections of a nickname's finished tries, weakest first (see sectionRanking).
 * The first entry is the "needs practice" section when it is not perfect; the second is the
 * next weakest. Empty when there are no finished tries or no section was drawn.
 */
export function needsPracticeDetail(records: AttemptRecord[], sectionIds: string[]): SectionPractice[] {
  return sectionRanking(records.filter((r) => r.status === 'finished'), sectionIds);
}

/**
 * The section with the lowest total percentage across the finished tries.
 * Compares by cross-multiplying, so nothing is rounded. A tie goes to the earlier section.
 */
function needsPractice(finished: AttemptRecord[], sectionIds: string[]): string | 'none' | null {
  if (finished.length === 0) return null;
  const worst = sectionRanking(finished, sectionIds)[0];
  return worst && worst.earned < worst.possible ? worst.id : 'none';
}

/** How the nickname list is ordered on the results page. `lastActive` is the summary's own order. */
export type GroupSort = 'lastActive' | 'bestAsc' | 'bestDesc' | 'nickname';

const byKey = (a: NicknameGroup, b: NicknameGroup): number => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/**
 * The groups in the chosen order, as a new list: the input list and its records are never changed,
 * so downloads made from the summary stay the same whatever order is shown. Best score low to high
 * puts nicknames with no finished try last; ties keep the most recently active first.
 */
export function sortGroups(groups: readonly NicknameGroup[], mode: GroupSort): NicknameGroup[] {
  const out = [...groups];
  if (mode === 'bestAsc' || mode === 'bestDesc') {
    const dir = mode === 'bestAsc' ? 1 : -1;
    out.sort((a, b) => {
      if (a.best === null && b.best === null) return b.lastActive.getTime() - a.lastActive.getTime() || byKey(a, b);
      if (a.best === null) return 1;
      if (b.best === null) return -1;
      return dir * (a.best - b.best) || b.lastActive.getTime() - a.lastActive.getTime() || byKey(a, b);
    });
  } else if (mode === 'nickname') {
    out.sort((a, b) => {
      const an = a.nickname.toLowerCase();
      const bn = b.nickname.toLowerCase();
      return (an < bn ? -1 : an > bn ? 1 : 0) || byKey(a, b);
    });
  } else {
    out.sort((a, b) => b.lastActive.getTime() - a.lastActive.getTime() || byKey(a, b));
  }
  return out;
}

/** The groups whose nickname contains the search text (capitals do not matter). A new list; nothing is changed. */
/**
 * Nicknames matching the search text (case-insensitive substring). When the teacher's student IDs
 * are given (by try ID), a nickname also matches when any of its tries' student IDs contains the
 * text, so a teacher can search "7B-14" as well as a nickname. IDs never change which nicknames
 * exist or how they group; they only widen what the search finds.
 */
export function filterGroups(groups: readonly NicknameGroup[], query: string, studentIds?: ReadonlyMap<string, string>): NicknameGroup[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [...groups];
  return groups.filter((g) => g.nickname.toLowerCase().includes(q)
    || (studentIds !== undefined && g.records.some((r) => studentIds.get(r.id)?.toLowerCase().includes(q))));
}

/** Whole stars 0-3 on a finished try; anything else counts 0. */
const starsOf = (r: AttemptRecord): number =>
  r.status === 'finished' && Number.isInteger(r.stars) && r.stars! >= 0 && r.stars! <= 3 ? r.stars! : 0;

export type TryStatus = 'finished' | 'inProgress' | 'unfinished';

/** A started try is in progress until MORE than the time limit + 5 minutes have passed since its start. */
export function tryStatus(r: AttemptRecord, limitMinutes: number, now: Date): TryStatus {
  if (r.status === 'finished') return 'finished';
  return now.getTime() - r.startedAt.getTime() > (limitMinutes + 5) * MINUTE ? 'unfinished' : 'inProgress';
}

/**
 * A finished try that took more than the time limit + 5 minutes from its server start: the page was closed and
 * finished later, or the device's time was changed.
 */
export function finishedLate(r: AttemptRecord, limitMinutes: number): boolean {
  if (r.status !== 'finished' || !r.finishedAt) return false;
  return r.finishedAt.getTime() - r.startedAt.getTime() > (limitMinutes + 5) * MINUTE;
}

export type QuestionStat = { seen: number; right: number; percent: number | null };

/**
 * For each question of the quiz (content order), how many finished tries drew it, how many got it right, and the
 * rounded percentage correct (null when no finished try drew it).
 */
export function questionStats(records: AttemptRecord[], questionCount: number): QuestionStat[] {
  const out: QuestionStat[] = Array.from({ length: questionCount }, () => ({ seen: 0, right: 0, percent: null }));
  for (const r of records) {
    if (r.status !== 'finished' || !r.questionResults) continue;
    out.forEach((q, i) => {
      const v = resultFor(r, i);
      if (v === null) return;
      q.seen += 1;
      q.right += v;
    });
  }
  for (const q of out) q.percent = q.seen ? Math.round((q.right / q.seen) * 100) : null;
  return out;
}

const CONCEPT_ORDER: readonly { id: GroupId; title: string }[] = [...ALL_CONCEPTS, OTHER];

/**
 * The class score per concept, weakest first: right and seen pooled over the finished tries, the same
 * concepts students see on their results (a question's concept comes from its template ID; a teacher-written
 * question counts as Other questions). Percent ties keep exam order, with Other questions last. Concepts no
 * finished try drew are left out. `contentQuestions` is the quiz's questions in content order.
 */
export function conceptStats(
  records: AttemptRecord[], contentQuestions: readonly { templateId?: TemplateId; concept?: GroupId }[],
): ConceptScore[] {
  const pooled = new Map<GroupId, { right: number; total: number }>();
  contentQuestions.forEach((q, i) => {
    const id = q.concept ?? conceptOf(q.templateId);
    for (const r of records) {
      if (r.status !== 'finished') continue;
      const v = resultFor(r, i);
      if (v === null) continue;
      const row = pooled.get(id) ?? { right: 0, total: 0 };
      row.total += 1;
      row.right += v;
      pooled.set(id, row);
    }
  });
  const rows: ConceptScore[] = [];
  for (const c of CONCEPT_ORDER) {
    const row = pooled.get(c.id);
    if (row && row.total > 0) rows.push({ id: c.id, title: c.title, right: row.right, total: row.total, percent: Math.round((row.right / row.total) * 100) });
  }
  // Weakest first, comparing by cross-multiplying so nothing is rounded before ranking; a tie keeps exam order.
  return rows.sort((a, b) => a.right * b.total - b.right * a.total);
}

/** One nickname's record on one other link, for the cross-quiz history in student details. */
export type NicknameHistorySummary = {
  tries: number;
  finished: number;
  /** Best finished score as a whole percent of its try's length; null when nothing finished. */
  bestPercent: number | null;
  /** Latest finished score as a whole percent; null when nothing finished. */
  latestPercent: number | null;
  /** Latest start or finish time, in milliseconds since 1970. */
  lastActive: number;
};

/**
 * The history window of a nickname's tries on one link: the caller reads `limit + 1` tries (newest
 * first) so an extra try proves there are more. Exactly `limit` tries is complete, not truncated.
 * Pure; `window` keeps the newest `limit` tries in the order given.
 */
export function historyWindow<T>(fetched: readonly T[], limit: number): { window: T[]; truncated: boolean } {
  return { window: fetched.slice(0, limit), truncated: fetched.length > limit };
}

/** Sums up one nickname's tries on one link. Percents use each try's own length. Pure. */
export function nicknameHistorySummary(records: readonly AttemptRecord[]): NicknameHistorySummary {
  const finished = records.filter((r) => r.status === 'finished' && r.questionCount > 0)
    .sort(byStartThenId);
  const percents = finished.map((r) => Math.round(((r.totalScore ?? 0) / r.questionCount) * 100));
  let lastActive = 0;
  for (const r of records) lastActive = Math.max(lastActive, r.startedAt.getTime(), r.finishedAt?.getTime() ?? 0);
  return {
    tries: records.length,
    finished: records.filter((r) => r.status === 'finished').length,
    bestPercent: percents.length ? Math.max(...percents) : null,
    latestPercent: percents.length ? percents[percents.length - 1]! : null,
    lastActive,
  };
}

/**
 * Loads every page of a cursor-paged list: `fetchPage` is called with the previous page's `next` cursor
 * (undefined first) and returns that page's items plus the next cursor, or no cursor when the list ends.
 * Each call must read a bounded page (a limit), so no single query ever reads a whole collection.
 * `maxPages` is a safety stop against a cursor that never ends.
 */
export async function loadAllPages<T>(
  fetchPage: (cursor: unknown) => Promise<{ items: T[]; next?: unknown }>, maxPages = 1000,
): Promise<T[]> {
  const out: T[] = [];
  let cursor: unknown;
  for (let page = 0; page < maxPages; page++) {
    const { items, next } = await fetchPage(cursor);
    out.push(...items);
    if (next === undefined) return out;
    cursor = next;
  }
  throw new Error('Loading did not finish: too many pages.');
}

export const tryCount = (n: number): string => `${n} ${n === 1 ? 'try' : 'tries'}`;
/** A nickname with its number of tries, such as "Sam (2 tries)". */
export const withCount = (g: Pick<NicknameGroup, 'nickname' | 'tries'>): string => `${g.nickname} (${tryCount(g.tries)})`;
/** A finished try's score out of its own question count, or a dash. */
export const scoreOf = (r: AttemptRecord | undefined): string =>
  r && r.status === 'finished' ? `${r.totalScore ?? 0} / ${r.questionCount}` : '-';

/** Groups tries by nickname key and sums them up for the teacher. Does not change the records. */
export function summarizeResults(
  records: AttemptRecord[], sectionIds: string[], limitMinutes: number, now: Date,
): ResultsSummary {
  const inProgressUntil = now.getTime() - (limitMinutes + 5) * MINUTE;
  const byKey = new Map<string, AttemptRecord[]>();
  for (const r of records) {
    const list = byKey.get(r.nicknameKey);
    if (list) list.push(r); else byKey.set(r.nicknameKey, [r]);
  }

  const groups: NicknameGroup[] = [];
  for (const [key, list] of byKey) {
    const sorted = [...list].sort(byStartThenId);
    const finished = sorted.filter((r) => r.status === 'finished');
    const open = sorted.filter((r) => r.status !== 'finished');
    // In progress until MORE than limit + 5 minutes have passed since the start.
    const inProgress = open.filter((r) => r.startedAt.getTime() >= inProgressUntil).length;
    const scores = finished.map((r) => num(r.totalScore));
    let lastActive = 0;
    for (const r of sorted) lastActive = Math.max(lastActive, r.startedAt.getTime(), r.finishedAt?.getTime() ?? 0);
    groups.push({
      key,
      nickname: sorted[sorted.length - 1]!.nickname,
      tries: sorted.length,
      finished: finished.length,
      unfinished: open.length - inProgress,
      inProgress,
      best: scores.length ? Math.max(...scores) : null,
      latest: scores.length ? scores[scores.length - 1]! : null,
      needsPractice: needsPractice(finished, sectionIds),
      stars: finished.reduce((n, r) => n + starsOf(r), 0),
      lastActive: new Date(lastActive),
      records: sorted,
    });
  }
  groups.sort((a, b) => b.lastActive.getTime() - a.lastActive.getTime() || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const bests = groups.flatMap((g) => (g.best === null ? [] : [g.best]));
  return {
    nicknames: groups.length,
    finishedTries: groups.reduce((n, g) => n + g.finished, 0),
    unfinishedTries: groups.reduce((n, g) => n + g.unfinished, 0),
    inProgressTries: groups.reduce((n, g) => n + g.inProgress, 0),
    averageBest: bests.length ? bests.reduce((a, b) => a + b, 0) / bests.length : null,
    groups,
  };
}
