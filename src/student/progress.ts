// Progress on this device: a small local history of one nickname's finished tries on one quiz link, kept
// by DeviceStore (see deviceStore.ts). It is made only from results the quiz server already sent to this
// device, it is never sent anywhere, and it holds no answers. Stored data is untrusted, so everything
// read back is shape-checked here and anything damaged is dropped, never repaired into a score. The
// storage is bounded: at most 20 tries per nickname, at most 20 nickname histories (the most recently
// updated), and nothing older than 30 days, mirroring how long the quiz server keeps tries.
import { ALL_CONCEPTS, OTHER, type GroupId } from '../quiz/concepts';

/** One concept's share of one try: right answers out of the questions asked. */
export type ConceptShare = { id: GroupId; right: number; total: number };

/** One finished try in the history. `at` is the device clock when its result arrived. */
export type ProgressEntry = {
  tryId: string;
  at: number;
  score: number;
  total: number;
  concepts: ConceptShare[];
};

/** The history keeps at most this many tries per nickname (the newest ones). */
export const PROGRESS_CAP = 20;
/** At most this many nickname histories are kept on the device (the most recently updated ones). */
export const PROGRESS_NICKNAMES_CAP = 20;
/** Progress entries older than this are dropped, mirroring the 30 days the quiz server keeps tries. */
export const PROGRESS_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const GROUP_IDS = new Set<string>([...ALL_CONCEPTS.map((c) => c.id), OTHER.id]);
const ORDER: readonly { id: GroupId; title: string }[] = [...ALL_CONCEPTS, OTHER];

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;

function parseShare(x: unknown): ConceptShare | null {
  if (!isObj(x) || typeof x.id !== 'string' || !GROUP_IDS.has(x.id)) return null;
  if (!isCount(x.right) || !isCount(x.total) || x.total < 1 || x.right > x.total) return null;
  return { id: x.id as GroupId, right: x.right, total: x.total };
}

function parseEntry(x: unknown): ProgressEntry | null {
  if (!isObj(x)) return null;
  if (typeof x.tryId !== 'string' || x.tryId === '' || x.tryId.length > 64) return null;
  if (typeof x.at !== 'number' || !Number.isFinite(x.at) || x.at <= 0) return null;
  if (!isCount(x.score) || !isCount(x.total) || x.total < 1 || x.score > x.total) return null;
  if (!Array.isArray(x.concepts)) return null;
  const concepts: ConceptShare[] = [];
  const seen = new Set<string>();
  for (const c of x.concepts) {
    const share = parseShare(c);
    if (share && !seen.has(share.id)) {
      seen.add(share.id);
      concepts.push(share);
    }
  }
  return { tryId: x.tryId, at: x.at, score: x.score, total: x.total, concepts };
}

/**
 * A stored history, checked: damaged entries are dropped, each try appears once, oldest first, and only
 * the newest PROGRESS_CAP tries stay. Anything that is not a list gives an empty history. When `now`
 * is given, entries older than PROGRESS_MAX_AGE_MS before it are dropped too (an entry exactly that
 * old, or dated in the future by a moved clock, stays).
 */
export function parseProgress(x: unknown, now?: number): ProgressEntry[] {
  if (!Array.isArray(x)) return [];
  const entries: ProgressEntry[] = [];
  const seen = new Set<string>();
  for (const item of x) {
    const entry = parseEntry(item);
    if (entry && !seen.has(entry.tryId)) {
      seen.add(entry.tryId);
      entries.push(entry);
    }
  }
  entries.sort((a, b) => a.at - b.at);
  const fresh = now !== undefined && Number.isFinite(now)
    ? entries.filter((e) => e.at >= now - PROGRESS_MAX_AGE_MS)
    : entries;
  return fresh.slice(-PROGRESS_CAP);
}

/**
 * Every nickname's stored history on this device, checked and bounded: each history is parsed as
 * above (damaged and over-30-day entries dropped), empty histories go, and at most
 * PROGRESS_NICKNAMES_CAP histories stay — the most recently updated ones, by their newest entry.
 * `updatedKey` (the nickname just saved) always stays, so saving progress never drops the history
 * it just wrote; other ties keep the history stored later. Anything that is not a record of
 * histories gives an empty record.
 */
export function boundProgressHistories(
  histories: unknown,
  now: number,
  updatedKey?: string,
): Record<string, ProgressEntry[]> {
  const out: Record<string, ProgressEntry[]> = Object.create(null);
  if (!isObj(histories)) return out;
  const checked: { key: string; entries: ProgressEntry[]; latest: number; index: number }[] = [];
  Object.entries(histories).forEach(([key, value], index) => {
    const entries = parseProgress(value, now);
    if (entries.length > 0) checked.push({ key, entries, latest: entries[entries.length - 1]!.at, index });
  });
  const ranked = [...checked].sort((a, b) =>
    (a.key === updatedKey ? 0 : 1) - (b.key === updatedKey ? 0 : 1) ||
    b.latest - a.latest ||
    b.index - a.index);
  const keep = new Set(ranked.slice(0, PROGRESS_NICKNAMES_CAP).map((h) => h.key));
  for (const h of checked) if (keep.has(h.key)) out[h.key] = h.entries;
  return out;
}

/**
 * Builds the entry for a finished try from the quiz server's result and the try's concept scores.
 * Concepts with no questions are left out. Returns null when the numbers cannot be a real result.
 */
export function entryFromResult(
  tryId: string,
  at: number,
  score: number,
  total: number,
  concepts: readonly { id: GroupId; right: number; total: number }[],
): ProgressEntry | null {
  return parseEntry({ tryId, at, score, total, concepts: concepts.filter((c) => c.total >= 1) });
}

/**
 * Adds one try to a history: the same try recorded twice (a resent finish) still appears once, the list
 * stays oldest-first, the cap drops the oldest tries, and entries more than 30 days older than the
 * new one are dropped. An entry that is not a real result changes nothing. The given history is not
 * changed.
 */
export function addProgress(history: readonly ProgressEntry[], entry: ProgressEntry): ProgressEntry[] {
  const checked = parseEntry(entry);
  if (!checked) return parseProgress(history);
  return parseProgress([...history.filter((e) => e.tryId !== checked.tryId), checked], checked.at);
}

/** A try's score as a whole percent. */
export const entryPercent = (e: ProgressEntry): number => (e.total >= 1 ? Math.round((e.score / e.total) * 100) : 0);

/** The newest tries first, at most `count` of them. */
export const recentEntries = (history: readonly ProgressEntry[], count = 5): ProgressEntry[] =>
  [...history].sort((a, b) => b.at - a.at).slice(0, Math.max(0, count));

/** How one concept is going: its latest percent and the change since the try before it that asked it. */
export type ConceptTrend = {
  id: GroupId;
  title: string;
  /** Percent right in the newest try that asked this concept. */
  latest: number;
  /** Percent right in the try before that, or null when this concept was only asked once. */
  previous: number | null;
  /** latest - previous in percent points, or null with no previous try. */
  change: number | null;
  /** How many tries in the history asked this concept. */
  tries: number;
};

/** Per-concept trends in exam order, for every concept the history asked. */
export function conceptTrends(history: readonly ProgressEntry[]): ConceptTrend[] {
  const ordered = [...history].sort((a, b) => a.at - b.at);
  const trends: ConceptTrend[] = [];
  for (const group of ORDER) {
    const percents: number[] = [];
    for (const entry of ordered) {
      const share = entry.concepts.find((c) => c.id === group.id);
      if (share) percents.push(Math.round((share.right / share.total) * 100));
    }
    if (percents.length === 0) continue;
    const latest = percents[percents.length - 1]!;
    const previous = percents.length > 1 ? percents[percents.length - 2]! : null;
    trends.push({
      id: group.id, title: group.title, latest, previous,
      change: previous === null ? null : latest - previous, tries: percents.length,
    });
  }
  return trends;
}
