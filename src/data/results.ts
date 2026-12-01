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

/**
 * The section with the lowest total percentage across the finished tries.
 * Compares by cross-multiplying, so nothing is rounded. A tie goes to the earlier section.
 */
function needsPractice(finished: AttemptRecord[], sectionIds: string[]): string | 'none' | null {
  if (finished.length === 0) return null;
  let worst: { id: string; earned: number; possible: number } | undefined;
  for (const id of sectionIds) {
    let earned = 0;
    let possible = 0;
    for (const r of finished) {
      possible += own(r.sectionCounts, id);
      earned += own(r.sectionScores, id);
    }
    if (possible <= 0) continue;
    if (!worst || earned * worst.possible < worst.earned * possible) worst = { id, earned, possible };
  }
  return worst && worst.earned < worst.possible ? worst.id : 'none';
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
