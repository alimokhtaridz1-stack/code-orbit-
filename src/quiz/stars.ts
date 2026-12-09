// Blue stars and the per-link ranking. The quiz server awards stars when a try finishes (the page never sends
// them) and keeps each nickname's total for the link's ranking. Pure: the server and the page share these rules.

/** Privacy copy (the privacy page and Start). */
export const RANKING_PRIVACY = 'If your teacher turns on the ranking, other students using the same link can see your nickname and star count.';
/** At most this many stars per nickname key, per quiz link, per calendar day (UTC). */
export const DAILY_STAR_LIMIT = 6;
/** The ranking shows this many nicknames. */
export const BOARD_SIZE = 10;
const DAY_MS = 86_400_000;

/** One finished try, as the stars rules see it. `checked`: practice checks made (practice mode only). */
export type StarTry = { practice: boolean; score: number; questionCount: number; checked: number };

/** The score percents that earn 1 and 2 stars on an exam-style try; every question right earns 3. */
export const STAR_PERCENTS = { one: 70, two: 90 } as const;

/** The share of questions that must be right for a practice star: `right` of every `of` questions. */
export const PRACTICE_STAR = { right: 1, of: 2 } as const;

/** The practice share in words, from PRACTICE_STAR, so the sentence follows the marking. */
const practiceShareWords = PRACTICE_STAR.right === 1 && PRACTICE_STAR.of === 2
  ? 'half'
  : `${PRACTICE_STAR.right} in ${PRACTICE_STAR.of}`;

/**
 * The star rule in one sentence, built from the thresholds above so the words can never drift from the
 * marking. Shown wherever stars appear: teacher Results and student details, Home, and the ranking.
 */
export const STAR_RULE =
  `How stars work: ${STAR_PERCENTS.one}% or more earns 1 star, ${STAR_PERCENTS.two}% or more earns 2 stars, ` +
  `and every question right earns 3 stars. In practice mode, checking every question with at least ${practiceShareWords} ` +
  `right earns 1 star. You can earn up to ${DAILY_STAR_LIMIT} stars a day on this link.`;

/** The star rule of an exam-style link only (its quiz and results pages). */
export const STAR_RULE_EXAM = `How stars work: ${STAR_PERCENTS.one}% or more earns 1 star, ${STAR_PERCENTS.two}% or more earns 2 stars, and every question right earns 3 stars. You can earn up to ${DAILY_STAR_LIMIT} stars a day on this link.`;
/** The star rule of a practice link only (its quiz and results pages). */
export const STAR_RULE_PRACTICE = `How stars work: in a practice quiz, checking every question with at least ${practiceShareWords} right earns 1 star. You can earn up to ${DAILY_STAR_LIMIT} stars a day on this link.`;

/**
 * The stars a try earns before the daily limit.
 * - Exam-style: 70% or more gives 1, 90% or more gives 2, every question right gives 3.
 * - Practice: 1 when every question was checked and at least the PRACTICE_STAR share are right.
 * Exact fractions: 14 of 20 is 70%, 13 of 19 is not.
 */
export function starsForTry(t: StarTry): 0 | 1 | 2 | 3 {
  const { score, questionCount: n } = t;
  if (!Number.isInteger(n) || n < 1 || !Number.isInteger(score) || score < 0 || score > n) return 0;
  if (t.practice) return t.checked >= n && score * PRACTICE_STAR.of >= n * PRACTICE_STAR.right ? 1 : 0;
  if (score === n) return 3;
  if (score * 100 >= n * STAR_PERCENTS.two) return 2;
  if (score * 100 >= n * STAR_PERCENTS.one) return 1;
  return 0;
}

/** The stars actually given: what is left of today's limit, never less than 0. */
export const capStars = (earned: number, alreadyToday: number): number => Math.max(0, Math.min(earned, DAILY_STAR_LIMIT - alreadyToday));

/** The UTC calendar day of a time, as a day number. */
export const utcDay = (ms: number): number => Math.floor(ms / DAY_MS);

/** A saved try of one nickname key, as the ranking reads it. Times in milliseconds. */
export type TryStars = { nicknameKey: string; nickname: string; stars?: unknown; startedAt: number; finishedAt?: number };

const starsOf = (t: TryStars): number => (t.finishedAt !== undefined && Number.isInteger(t.stars) && (t.stars as number) >= 0 && (t.stars as number) <= 3 ? t.stars as number : 0);

/** Stars the tries finished on the same UTC day as `now`, leaving out the try `except`. */
export function starsToday(tries: readonly (TryStars & { id: string })[], now: number, except?: string): number {
  const day = utcDay(now);
  return tries.reduce((n, t) => n + (t.id !== except && t.finishedAt !== undefined && utcDay(t.finishedAt) === day ? starsOf(t) : 0), 0);
}

/**
 * One nickname key's total: the stars on its finished tries. `reachedAt` is when the last try that gave stars
 * finished (when the total was reached); `nickname` is the one on that try.
 */
export function totalFor(tries: readonly TryStars[]): { stars: number; reachedAt: number; nickname: string } {
  let stars = 0;
  let reachedAt = 0;
  let nickname = '';
  for (const t of tries) {
    const s = starsOf(t);
    if (s === 0) continue;
    stars += s;
    if (t.finishedAt! >= reachedAt) {
      reachedAt = t.finishedAt!;
      nickname = t.nickname;
    }
  }
  return { stars, reachedAt, nickname };
}

/**
 * The nickname keys whose totals a change to one saved try can change (none when it neither had nor has stars,
 * such as a start). A merge changes both keys.
 */
export function rankingKeys(before: TryStars | undefined, after: TryStars | undefined): string[] {
  const sig = (t: TryStars | undefined) => (t && starsOf(t) > 0 ? `${t.nicknameKey}\u0000${t.nickname}\u0000${starsOf(t)}\u0000${t.finishedAt}` : '');
  if (sig(before) === sig(after)) return [];
  return [...new Set([before, after].filter((t): t is TryStars => t !== undefined && starsOf(t) > 0).map((t) => t.nicknameKey))];
}

/** One nickname key in the ranking. Only the quiz server keeps `key` and `reachedAt`. */
export type RankEntry = { key: string; nickname: string; stars: number; reachedAt: number };
/** The public board: nicknames and star counts only. */
export type BoardRow = { nickname: string; stars: number };
/** A nickname's total and place. `place` is null with 0 stars (not in the ranking). Ties share a place. */
export type Standing = { stars: number; place: number | null; players: number };

/** Players with stars, by stars, then by who reached that total first. */
export function rankOrder(entries: readonly RankEntry[]): RankEntry[] {
  return entries.filter((e) => e.stars > 0)
    .sort((a, b) => b.stars - a.stars || a.reachedAt - b.reachedAt || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export function boardOf(entries: readonly RankEntry[], size = BOARD_SIZE): { top: BoardRow[]; players: number } {
  const order = rankOrder(entries);
  return { top: order.slice(0, size).map((e) => ({ nickname: e.nickname, stars: e.stars })), players: order.length };
}

export function standingOf(entries: readonly RankEntry[], key: string): Standing {
  const order = rankOrder(entries);
  const mine = order.find((e) => e.key === key);
  if (!mine) return { stars: 0, place: null, players: order.length };
  return { stars: mine.stars, place: 1 + order.filter((e) => e.stars > mine.stars).length, players: order.length };
}

/** The places of a list already in ranking order: equal stars share a place. */
export function sharedPlaces(rows: readonly { stars: number }[]): number[] {
  return rows.map((r) => 1 + rows.filter((o) => o.stars > r.stars).length);
}

export function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${suffix}`;
}

export const starsText = (n: number): string => (n === 1 ? '1 star' : `${n} stars`);

/**
 * The board as one student sees it: their own row with their latest total, which the quiz server just gave them
 * (the board itself may be a moment behind). `isMine` finds their row. Their row stays where it is when its stars
 * did not change; otherwise it goes after everyone with as many stars (they reached that total last).
 * `mine` is the index of their row, or -1 when it is not shown.
 */
export function withMine(
  top: readonly BoardRow[], me: { nickname: string; stars: number }, isMine: (row: BoardRow) => boolean, size = BOARD_SIZE,
): { rows: BoardRow[]; mine: number } {
  const at = top.findIndex(isMine);
  if (at >= 0 && top[at]!.stars === me.stars) return { rows: top.slice(0, size), mine: at < size ? at : -1 };
  const rows = top.filter((r) => !isMine(r));
  if (me.stars <= 0) return { rows: rows.slice(0, size), mine: -1 };
  let i = rows.findIndex((r) => r.stars < me.stars);
  if (i < 0) i = rows.length;
  rows.splice(i, 0, { nickname: me.nickname, stars: me.stars });
  return { rows: rows.slice(0, size), mine: i < size ? i : -1 };
}
