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
