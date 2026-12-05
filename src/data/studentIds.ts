// Joining student IDs to tries for the teacher. A student ID lives in `attemptIdentities/{tryId}`
// (written by the quiz server, readable only by the quiz's teacher); the teacher's pages load them
// into a map by try ID and join here. Grouping stays by nickname: an ID never merges or splits
// nicknames, it only helps the teacher recognise the same student.
import type { AttemptRecord } from './schema';

/** Student IDs by try ID, as loadStudentIds (src/data/teacher.ts) gives them. */
export type StudentIds = ReadonlyMap<string, string>;

const byStartThenIdDesc = (a: AttemptRecord, b: AttemptRecord): number =>
  b.startedAt.getTime() - a.startedAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

/**
 * The distinct student IDs of one nickname's tries, the most recent try's first. Tries without an
 * ID add nothing. Two different IDs under one nickname (a shared nickname, or a corrected typo)
 * both appear, newest first, so nothing is hidden.
 */
export function groupStudentIds(records: readonly AttemptRecord[], ids: StudentIds | undefined): string[] {
  if (!ids || ids.size === 0) return [];
  const out: string[] = [];
  for (const r of [...records].sort(byStartThenIdDesc)) {
    const v = ids.get(r.id);
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

/** A nickname's student IDs as one CSV cell: distinct, most recent first, joined with "; ". Empty when none. */
export function groupStudentIdText(records: readonly AttemptRecord[], ids: StudentIds | undefined): string {
  return groupStudentIds(records, ids).join('; ');
}

/** How a nickname's student IDs read next to the nickname: "Username: 7B-14", or "Usernames: 7B-14; 7B-15". Empty when none. */
export function studentIdLabel(records: readonly AttemptRecord[], ids: StudentIds | undefined): string {
  const list = groupStudentIds(records, ids);
  if (list.length === 0) return '';
  return `${list.length === 1 ? 'Username' : 'Usernames'}: ${list.join('; ')}`;
}

/**
 * Student IDs that appear under more than one nickname on this link (a student who typed their
 * nickname two ways, or two students sharing an ID by mistake), mapped to those nicknames in group
 * order. The teacher can then merge the nicknames with the existing tool. IDs under one nickname
 * only are left out.
 */
export function sharedStudentIds(
  groups: readonly { nickname: string; records: readonly AttemptRecord[] }[],
  ids: StudentIds | undefined,
): Map<string, string[]> {
  const byId = new Map<string, string[]>();
  if (!ids || ids.size === 0) return byId;
  for (const g of groups) {
    for (const id of groupStudentIds(g.records, ids)) {
      const names = byId.get(id) ?? [];
      if (!names.includes(g.nickname)) names.push(g.nickname);
      byId.set(id, names);
    }
  }
  for (const [id, names] of byId) if (names.length < 2) byId.delete(id);
  return byId;
}

/** The other nicknames that share one of this group's student IDs (empty when none). */
export function alsoUnder(
  shared: ReadonlyMap<string, readonly string[]>,
  records: readonly AttemptRecord[],
  ids: StudentIds | undefined,
  ownNickname: string,
): string[] {
  const out: string[] = [];
  for (const id of groupStudentIds(records, ids)) {
    for (const name of shared.get(id) ?? []) {
      if (name !== ownNickname && !out.includes(name)) out.push(name);
    }
  }
  return out;
}

/** One other link's tries that carry a student ID: who used it there, and how they did. */
export type StudentIdHistorySummary = {
  /** Nicknames used with this ID on that link, in first-seen (oldest try) order. */
  nicknames: string[];
  tries: number;
  finished: number;
  /** Best finished percent, or null when no try finished. */
  bestPercent: number | null;
  lastActive: number;
};

const byStartThenId = (a: AttemptRecord, b: AttemptRecord): number =>
  a.startedAt.getTime() - b.startedAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Summarises the tries matched by a student ID on one link. Pure; the loader bounds how many it reads. */
export function studentIdHistorySummary(records: readonly AttemptRecord[]): StudentIdHistorySummary {
  const nicknames: string[] = [];
  let finished = 0;
  let bestPercent: number | null = null;
  let lastActive = 0;
  for (const r of [...records].sort(byStartThenId)) {
    if (!nicknames.includes(r.nickname)) nicknames.push(r.nickname);
    lastActive = Math.max(lastActive, r.startedAt.getTime(), r.finishedAt?.getTime() ?? 0);
    if (r.status === 'finished') {
      finished += 1;
      if (r.questionCount > 0) {
        const p = Math.round(((r.totalScore ?? 0) / r.questionCount) * 100);
        bestPercent = bestPercent === null ? p : Math.max(bestPercent, p);
      }
    }
  }
  return { nicknames, tries: records.length, finished, bestPercent, lastActive };
}
