import { finishedLate, resultFor, tryStatus } from './results';
import type { AttemptRecord, ResultsSummary } from './schema';
import { groupStudentIdText, type StudentIds } from './studentIds';

type Section = { id: string; name: string };

const BOM = '﻿';
const EOL = '\r\n';
const DANGEROUS_START = /^[=+\-@\t\r]/;

/** One quoted cell. Strings that could run as a formula get a leading '. Numbers are never changed. */
export function csvCell(v: string | number | null): string {
  let s: string;
  if (v === null) s = '';
  else if (typeof v === 'number') s = Number.isFinite(v) ? String(v) : '';
  else s = DANGEROUS_START.test(v) ? `'${v}` : v;
  return `"${s.replaceAll('"', '""')}"`;
}

const line = (cells: (string | number | null)[]): string => cells.map(csvCell).join(',') + EOL;

/** Local time as YYYY-MM-DDTHH:mm:ss in the given time zone (default: this device's). */
function localIso(d: Date | undefined, timeZone?: string): string {
  if (!d || Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(d);
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
  return `${p('year')}-${p('month')}-${p('day')}T${p('hour')}:${p('minute')}:${p('second')}`;
}

const own = (o: Record<string, number> | undefined, id: string): number | null =>
  o && Object.hasOwn(o, id) && typeof o[id] === 'number' ? o[id]! : null;

/**
 * One row per try, with one column per section and per question of the quiz. Unfinished tries leave scores
 * blank, and so does a question the try did not draw. The percentage is out of the try's own question count.
 * With `timing` (the quiz's time limit and now), an open try's status is "in progress" or "unfinished" (as on the
 * results page), and Late says "yes" for a try finished after the time limit + 5 minutes.
 * `studentIds` (by try ID) fills the Student ID column; a try without one leaves it blank. Teacher-only:
 * this file is made on the teacher's device and never sent to students.
 */
export function triesCsv(
  _quizName: string, sectionNames: Section[], questionTitles: string[], tries: AttemptRecord[], timeZone?: string,
  timing?: { limitMinutes: number; now: Date }, studentIds?: StudentIds,
): string {
  const header = [
    'Nickname', 'Logiscool username', 'Try', 'Status', 'Started', 'Finished', 'Time used (minutes)', 'Finish reason', 'Total', 'Percentage', 'Late', 'Stars',
    ...sectionNames.map((s) => s.name), ...questionTitles,
  ];
  // Try number counts the nickname's tries by start time.
  const tryNo = new Map<string, number>();
  const byKey = new Map<string, AttemptRecord[]>();
  for (const r of tries) {
    const l = byKey.get(r.nicknameKey);
    if (l) l.push(r); else byKey.set(r.nicknameKey, [r]);
  }
  for (const l of byKey.values()) {
    [...l]
      .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .forEach((r, i) => tryNo.set(r.id, i + 1));
  }

  let out = BOM + line(header);
  for (const r of tries) {
    const done = r.status === 'finished';
    const total = done && typeof r.totalScore === 'number' ? r.totalScore : null;
    const status = !timing ? r.status
      : ({ finished: 'finished', inProgress: 'in progress', unfinished: 'unfinished' } as const)[tryStatus(r, timing.limitMinutes, timing.now)];
    out += line([
      r.nickname, studentIds?.get(r.id) ?? '', tryNo.get(r.id) ?? 1, status, localIso(r.startedAt, timeZone),
      done ? localIso(r.finishedAt, timeZone) : '',
      done && typeof r.secondsUsed === 'number' ? Math.round(r.secondsUsed / 6) / 10 : null,
      done ? (r.endedBy ?? '') : '',
      total,
      total !== null && r.questionCount > 0 ? Math.round((total / r.questionCount) * 100) : null,
      timing && finishedLate(r, timing.limitMinutes) ? 'yes' : '',
      done && Number.isInteger(r.stars) ? r.stars! : null,
      ...sectionNames.map((s) => (done ? own(r.sectionScores, s.id) : null)),
      ...questionTitles.map((_, i) => (done ? resultFor(r, i) : null)),
    ]);
  }
  return out;
}

/**
 * One row per nickname, with the same fields as the results table. The Student ID cell holds the
 * nickname's distinct student IDs, most recent first, joined with "; " (see groupStudentIdText);
 * it is empty when no try of the nickname has one.
 */
export function nicknamesCsv(summary: ResultsSummary, sectionNames: Section[], studentIds?: StudentIds): string {
  const sectionName = (id: string) => sectionNames.find((s) => s.id === id)?.name ?? id;
  let out = BOM + line([
    'Nickname', 'Logiscool username', 'Tries', 'Finished', 'Unfinished', 'In progress', 'Best', 'Latest', 'Needs practice', 'Stars', 'Last active',
  ]);
  for (const g of summary.groups) {
    out += line([
      g.nickname, groupStudentIdText(g.records, studentIds), g.tries, g.finished, g.unfinished, g.inProgress, g.best, g.latest,
      g.needsPractice === null ? '' : g.needsPractice === 'none' ? 'none' : sectionName(g.needsPractice), g.stars,
      localIso(g.lastActive),
    ]);
  }
  return out;
}

/** A safe file name such as week-3-ali-tries-2026-11-30.csv. The date is local. */
export function csvFileName(quizName: string, kind: 'tries' | 'nicknames', now: Date): string {
  const slug = quizName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'quiz';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${slug}-${kind}-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.csv`;
}
