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

/** How a nickname's student IDs read next to the nickname: "ID: 7B-14", or "IDs: 7B-14; 7B-15". Empty when none. */
export function studentIdLabel(records: readonly AttemptRecord[], ids: StudentIds | undefined): string {
  const list = groupStudentIds(records, ids);
  if (list.length === 0) return '';
  return `${list.length === 1 ? 'ID' : 'IDs'}: ${list.join('; ')}`;
}
