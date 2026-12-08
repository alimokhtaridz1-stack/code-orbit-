import type { GroupId } from '../quiz/concepts';
import { classConceptStats, classSnapshot, studentConceptScores } from './classStats';
import { resultFor, summarizeResults } from './results';
import type { AttemptRecord } from './schema';

/** Midnight at the start of the local day containing `ms` (the teacher's own day, in their browser). */
export function startOfLocalDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * "Nicknames needing help": best score under 50%, or a concept under 50% over at least 3 questions.
 * The percents are the rounded percents the page shows, so a reason can never read "50%" under
 * "under 50%": 49.5% shows as 50% and does not count.
 */
export const HELP_BEST_BELOW = 50;
export const HELP_CONCEPT_BELOW = 50;
export const HELP_MIN_QUESTIONS = 3;
export const HELP_DEFINITION =
  `A nickname needs help when its best score is under ${HELP_BEST_BELOW}%. ` +
  `It also needs help when a concept is under ${HELP_CONCEPT_BELOW}% over ${HELP_MIN_QUESTIONS} or more questions. ` +
  `Only finished tries count. Each nickname is counted once per link.`;

/** One nickname on one link that needs help, with why. */
export type NeedingHelp = {
  quizId: string; quizName: string; nickname: string;
  /** Why, in plain words: "Best score 33%", "Loops 35% (7 of 20 right)", or both joined. */
  reason: string;
  /** The lower of the best percent and the weakest qualifying concept percent, for ordering. */
  lowestPercent: number;
};

export type DashboardQuiz = {
  id: string;
  name: string;
  open: boolean;
  questionTitles: string[];
  /** Each question's concept, alongside its title, in the same order. */
  questionConcepts: GroupId[];
  tries: AttemptRecord[];
  complete: boolean;
  /** When the link closes, in milliseconds since 1970, or null when no close time is set. */
  closesAt: number | null;
  /** When the link was created, in milliseconds since 1970. */
  createdAt: number;
  /**
   * The link's latest finished tries from a bounded, indexed query (status + finishedAt), when loaded.
   * Recent activity reads these, so it stays exact even when the 2,000-try dashboard cap is reached.
   */
  recentFinished?: AttemptRecord[];
};

/** The numbers on one open link's Home card. */
export type LinkCard = {
  id: string;
  name: string;
  students: number;
  finishedTries: number;
  tries: number;
  averageBestPercent: number | null;
  weakest: { title: string; percent: number; lowEvidence: boolean } | null;
  /** When the latest try finished, in milliseconds since 1970; null when none finished. */
  lastFinishedAt: number | null;
  complete: boolean;
  closesAt: number | null;
};

/** One card per open link, in the order given. Pure; computed from tries Home already loads. */
export function dashboardCards(quizzes: DashboardQuiz[]): LinkCard[] {
  return quizzes.filter((q) => q.open).map((q) => {
    const summary = summarizeResults(q.tries, [], 0, new Date(0));
    const content = q.questionTitles.map((title, i) => ({ title, section: '', concept: q.questionConcepts[i] }));
    const weakest = classConceptStats(q.tries, summary.groups, content)[0];
    const finished = q.tries.filter((t) => t.status === 'finished');
    return {
      id: q.id,
      name: q.name,
      students: summary.nicknames,
      finishedTries: summary.finishedTries,
      tries: q.tries.length,
      averageBestPercent: classSnapshot(summary, 0).averageBestPercent,
      weakest: weakest ? { title: weakest.title, percent: weakest.percent, lowEvidence: weakest.lowEvidence } : null,
      lastFinishedAt: finished.length
        ? Math.max(...finished.map((t) => t.finishedAt?.getTime() ?? t.startedAt.getTime()))
        : null,
      complete: q.complete,
      closesAt: q.closesAt,
    };
  });
}

export type DashboardStats = {
  openQuizzes: number;
  closedQuizzes: number;
  triesLast7Days: number;
  /** Tries started since local midnight today (the teacher's day). */
  triesToday: number;
  finished: number;
  unfinished: number;
  /** The mean over nicknames (per quiz) of their best percentage correct, as a whole number 0-100. */
  averageBestPercent: number | null;
  /** Nicknames needing help (see HELP_DEFINITION), lowest percent first. One entry per nickname per link. */
  needingHelp: NeedingHelp[];
  recent: { quizId: string; quizName: string; nickname: string; total: number; questionCount: number; finishedAt: number; stars: number }[];
  hardest: { quizId: string; questions: { index: number; title: string; percent: number }[] }[];
  complete: boolean;
};

/** Which links a Home list shows. */
export type LinkStatusFilter = 'open' | 'all' | 'closed';

/** The links matching a name search and a status choice, in the order given. Pure; nothing is changed. */
export function filterLinks(quizzes: readonly DashboardQuiz[], query: string, status: LinkStatusFilter): DashboardQuiz[] {
  const q = query.trim().toLowerCase();
  return quizzes.filter((x) =>
    (status === 'all' || (status === 'open') === x.open) &&
    (q === '' || x.name.toLowerCase().includes(q)));
}

const WEEK = 7 * 24 * 60 * 60 * 1000;
const RECENT_LIMIT = 10;
const HARDEST_MIN_TRIES = 5;
const HARDEST_COUNT = 3;

/** An open link whose closing time is within the next 7 days (the Home "Closes soon" chip). */
export function closingSoon(closesAt: number | null, now: number): boolean {
  return closesAt !== null && closesAt > now && closesAt - now <= 7 * 24 * 60 * 60 * 1000;
}

/** The numbers on the teacher's Home page. Pure; the caller says what "now" is. */
export function dashboardStats(quizzes: DashboardQuiz[], now: number): DashboardStats {
  const weekStart = now - WEEK;
  const dayStart = startOfLocalDay(now);
  let triesLast7Days = 0;
  let triesToday = 0;
  let finished = 0;
  let unfinished = 0;
  const bests: number[] = [];
  const needingHelp: (NeedingHelp & { key: string })[] = [];
  const recent: (DashboardStats['recent'][number] & { id: string })[] = [];
  const hardest: DashboardStats['hardest'] = [];

  for (const q of quizzes) {
    for (const t of q.tries) {
      if (t.startedAt.getTime() >= weekStart) triesLast7Days += 1;
      if (t.startedAt.getTime() >= dayStart) triesToday += 1;
    }

    // Section IDs and the time limit only change how open tries split into
    // "in progress" and "unfinished"; the dashboard counts both as unfinished.
    const summary = summarizeResults(q.tries, [], 0, new Date(now));
    finished += summary.finishedTries;
    unfinished += summary.unfinishedTries + summary.inProgressTries;
    // Each nickname's best as a share of its try's length, so quizzes of different lengths can be averaged.
    const content = q.questionTitles.map((title, i) => ({ title, section: '', concept: q.questionConcepts[i] }));
    const concepts = studentConceptScores(summary.groups, content);
    for (const g of summary.groups) {
      let best: number | null = null;
      for (const t of g.records) {
        if (t.status !== 'finished' || !(t.questionCount > 0)) continue;
        const share = (t.totalScore ?? 0) / t.questionCount;
        if (best === null || share > best) best = share;
      }
      if (best !== null) bests.push(best);
      // Needing help is decided on the rounded percents the page shows (round 2's style, as in the
      // below-70 counts), so the reason always matches the definition: 49.5% shows as 50% and does
      // not count. A concept needs HELP_MIN_QUESTIONS questions before it can put a nickname on the list.
      const reasons: string[] = [];
      let lowest: number | null = null;
      if (best !== null) {
        const pct = Math.round(best * 100);
        if (pct < HELP_BEST_BELOW) {
          reasons.push(`Best score ${pct}%`);
          lowest = pct;
        }
      }
      const weak = (concepts.get(g.key) ?? [])
        .filter((c) => c.total >= HELP_MIN_QUESTIONS && c.percent < HELP_CONCEPT_BELOW)
        .sort((a, b) => a.percent - b.percent || a.right * b.total - b.right * a.total)[0];
      if (weak) {
        reasons.push(`${weak.title} ${weak.percent}% (${weak.right} of ${weak.total} right)`);
        lowest = lowest === null ? weak.percent : Math.min(lowest, weak.percent);
      }
      if (reasons.length > 0 && lowest !== null) {
        needingHelp.push({
          key: g.key, quizId: q.id, quizName: q.name, nickname: g.nickname,
          reason: reasons.join(' · '), lowestPercent: lowest,
        });
      }
    }

    if (!q.open) continue;
    // Recent activity uses the bounded latest-finished query when present (its per-link top 10 is
    // enough for the overall top 10); hardest questions below still read the loaded tries.
    const done = q.recentFinished ?? q.tries.filter((t) => t.status === 'finished');
    for (const t of done) {
      recent.push({
        id: t.id, quizId: q.id, quizName: q.name, nickname: t.nickname,
        total: t.totalScore ?? 0, questionCount: t.questionCount,
        finishedAt: t.finishedAt?.getTime() ?? t.startedAt.getTime(),
        stars: Number.isInteger(t.stars) && t.stars! >= 0 && t.stars! <= 3 ? t.stars! : 0,
      });
    }

    const withResults = q.tries.filter((t) => t.status === 'finished' && t.questionResults);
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
  needingHelp.sort((a, b) => a.lowestPercent - b.lowestPercent
    || (a.nickname.toLowerCase() < b.nickname.toLowerCase() ? -1 : a.nickname.toLowerCase() > b.nickname.toLowerCase() ? 1 : 0)
    || (a.quizId < b.quizId ? -1 : a.quizId > b.quizId ? 1 : 0)
    || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  return {
    openQuizzes: quizzes.filter((q) => q.open).length,
    closedQuizzes: quizzes.filter((q) => !q.open).length,
    triesLast7Days,
    triesToday,
    finished,
    unfinished,
    needingHelp: needingHelp.map(({ key: _key, ...h }) => h),
    // The tiny nudge keeps a true 16.5% from showing as 16 (16.499999999999996 in floating point).
    averageBestPercent: bests.length ? Math.round((bests.reduce((a, b) => a + b, 0) / bests.length) * 100 + 1e-9) : null,
    recent: recent.slice(0, RECENT_LIMIT).map(({ id: _id, ...r }) => r),
    hardest,
    complete: quizzes.every((q) => q.complete),
  };
}
