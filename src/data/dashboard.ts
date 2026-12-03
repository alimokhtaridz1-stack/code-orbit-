import { resultFor, summarizeResults } from './results';
import type { AttemptRecord } from './schema';

export type DashboardQuiz = {
  id: string;
  name: string;
  open: boolean;
  questionTitles: string[];
  tries: AttemptRecord[];
  complete: boolean;
};

export type DashboardStats = {
  openQuizzes: number;
  closedQuizzes: number;
  triesLast7Days: number;
  finished: number;
  unfinished: number;
  /** The mean over nicknames (per quiz) of their best percentage correct, as a whole number 0-100. */
  averageBestPercent: number | null;
  recent: { quizId: string; quizName: string; nickname: string; total: number; questionCount: number; finishedAt: number }[];
  hardest: { quizId: string; questions: { index: number; title: string; percent: number }[] }[];
  complete: boolean;
};

const WEEK = 7 * 24 * 60 * 60 * 1000;
const RECENT_LIMIT = 10;
const HARDEST_MIN_TRIES = 5;
const HARDEST_COUNT = 3;

/** The numbers on the teacher's Home page. Pure; the caller says what "now" is. */
export function dashboardStats(quizzes: DashboardQuiz[], now: number): DashboardStats {
  const weekStart = now - WEEK;
  let triesLast7Days = 0;
  let finished = 0;
  let unfinished = 0;
  const bests: number[] = [];
  const recent: (DashboardStats['recent'][number] & { id: string })[] = [];
  const hardest: DashboardStats['hardest'] = [];

  for (const q of quizzes) {
    for (const t of q.tries) if (t.startedAt.getTime() >= weekStart) triesLast7Days += 1;

    // Section IDs and the time limit only change how open tries split into
    // "in progress" and "unfinished"; the dashboard counts both as unfinished.
    const summary = summarizeResults(q.tries, [], 0, new Date(now));
    finished += summary.finishedTries;
    unfinished += summary.unfinishedTries + summary.inProgressTries;
    // Each nickname's best as a share of its try's length, so quizzes of different lengths can be averaged.
    for (const g of summary.groups) {
      let best: number | null = null;
      for (const t of g.records) {
        if (t.status !== 'finished' || !(t.questionCount > 0)) continue;
        const share = (t.totalScore ?? 0) / t.questionCount;
        if (best === null || share > best) best = share;
      }
      if (best !== null) bests.push(best);
    }

    if (!q.open) continue;
    const done = q.tries.filter((t) => t.status === 'finished');
    for (const t of done) {
      recent.push({
        id: t.id, quizId: q.id, quizName: q.name, nickname: t.nickname,
        total: t.totalScore ?? 0, questionCount: t.questionCount,
        finishedAt: t.finishedAt?.getTime() ?? t.startedAt.getTime(),
      });
    }

    const withResults = done.filter((t) => t.questionResults);
    if (withResults.length < HARDEST_MIN_TRIES) continue;
    const rows = q.questionTitles.map((title, index) => {
      let seen = 0;
      let right = 0;
      // Only the tries that drew this question count.
      for (const t of withResults) {
        const r = resultFor(t, index);
        if (r === null) continue;
        seen += 1;
        right += r;
      }
      return { index, title, ratio: seen ? right / seen : null };
    }).filter((r): r is { index: number; title: string; ratio: number } => r.ratio !== null);
    rows.sort((a, b) => a.ratio - b.ratio || a.index - b.index);
    hardest.push({
      quizId: q.id,
      questions: rows.slice(0, HARDEST_COUNT).map((r) => ({ index: r.index, title: r.title, percent: Math.round(r.ratio * 100) })),
    });
  }

  recent.sort((a, b) => b.finishedAt - a.finishedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  return {
    openQuizzes: quizzes.filter((q) => q.open).length,
    closedQuizzes: quizzes.filter((q) => !q.open).length,
    triesLast7Days,
    finished,
    unfinished,
    // The tiny nudge keeps a true 16.5% from showing as 16 (16.499999999999996 in floating point).
    averageBestPercent: bests.length ? Math.round((bests.reduce((a, b) => a + b, 0) / bests.length) * 100 + 1e-9) : null,
    recent: recent.slice(0, RECENT_LIMIT).map(({ id: _id, ...r }) => r),
    hardest,
    complete: quizzes.every((q) => q.complete),
  };
}
