import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { finishedLate, tryStatus } from '../data/results';
import type { AttemptRecord, NicknameGroup } from '../data/schema';
import { when } from './access';

export const LATE_NOTE = 'Finished late: page was closed or time was changed';
const STATUS = { finished: 'Finished', inProgress: 'In progress', unfinished: 'Unfinished' } as const;

export const tryCount = (n: number): string => `${n} ${n === 1 ? 'try' : 'tries'}`;
/** A nickname with its number of tries, such as "Sam (2 tries)". */
export const withCount = (g: Pick<NicknameGroup, 'nickname' | 'tries'>): string => `${g.nickname} (${tryCount(g.tries)})`;

/** Seconds as "12 min 5 s". */
export function timeUsed(seconds: number | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '-';
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)} min ${s % 60} s`;
}

/** A finished try's score out of its own question count, or a dash. */
export const scoreOf = (r: AttemptRecord | undefined): string =>
  r && r.status === 'finished' ? `${r.totalScore ?? 0} / ${r.questionCount}` : '-';

function sectionScore(r: AttemptRecord, id: string): string {
  const count = Object.hasOwn(r.sectionCounts, id) ? r.sectionCounts[id]! : 0;
  if (r.status !== 'finished' || count <= 0) return '-';
  const got = r.sectionScores && Object.hasOwn(r.sectionScores, id) ? r.sectionScores[id]! : 0;
  return `${got} / ${count}`;
}

type Props = {
  group: NicknameGroup;
  /** Every nickname of the quiz, to merge into. */
  groups: NicknameGroup[];
  sections: { id: string; title: string }[];
  limitMinutes: number;
  /** The time the results were loaded: in progress and unfinished follow it. */
  now: Date;
  busy: boolean;
  onDeleteTry: (r: AttemptRecord, number: number) => void;
  onDeleteAll: () => void;
  onMerge: (into: NicknameGroup) => void;
  onClose: () => void;
};

/**
 * Every try of one nickname in start-time order (then by ID): number, status (with a note when it finished late),
 * total and section scores, start time, time used, who finished it and stars. Each try can be deleted, and so can
 * the whole nickname; it can also be merged into another nickname. The parent asks first and makes the change.
 */
export function NicknameDetails({ group, groups, sections, limitMinutes, now, busy, onDeleteTry, onDeleteAll, onMerge, onClose }: Props) {
  const [into, setInto] = useState('');
  const headRef = useRef<HTMLHeadingElement>(null);
  const u = useId();
  const others = groups.filter((g) => g.key !== group.key);
  const target = others.find((g) => g.key === into);

  useLayoutEffect(() => {
    headRef.current?.focus();
  }, [group.key]);

  return (
    <section class="panel stack" aria-labelledby={`${u}-title`}>
      <div class="row between">
        <h2 id={`${u}-title`} tabIndex={-1} ref={headRef}>Tries of <bdi dir="auto">{group.nickname}</bdi></h2>
        <button type="button" class="btn alt small-btn" onClick={onClose}>Close</button>
      </div>
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Try</th>
              <th scope="col">Status</th>
              <th scope="col">Score</th>
              {sections.map((s) => <th key={s.id} scope="col" dir="auto" class="wrap">{s.title}</th>)}
              <th scope="col">Started</th>
              <th scope="col">Time used</th>
              <th scope="col">Finished by</th>
              <th scope="col">Stars</th>
              <th scope="col">Delete</th>
            </tr>
          </thead>
          <tbody>
            {group.records.map((r, i) => {
              const done = r.status === 'finished';
              return (
                <tr key={r.id}>
                  <td class="num">{i + 1}</td>
                  <td>
                    {STATUS[tryStatus(r, limitMinutes, now)]}
                    {finishedLate(r, limitMinutes) && <div class="small late-note">{LATE_NOTE}</div>}
                  </td>
                  <td class="num">{scoreOf(r)}</td>
                  {sections.map((s) => <td key={s.id} class="num">{sectionScore(r, s.id)}</td>)}
                  <td>{when(r.startedAt)}</td>
                  <td>{done ? timeUsed(r.secondsUsed) : '-'}</td>
                  <td>{done && r.endedBy ? (r.endedBy === 'timer' ? 'Timer' : 'Student') : '-'}</td>
                  <td class="num">{done ? String(r.stars ?? 0) : '-'}</td>
                  <td>
                    <button type="button" class="btn alt small-btn" disabled={busy} aria-label={`Delete try ${i + 1}`} onClick={() => onDeleteTry(r, i + 1)}>
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div class="stack tight">
        <h3>Merge nicknames</h3>
        <p class="small soft">
          Moves every try of this nickname into another one, for a student who typed their nickname in two ways. It cannot be undone.
        </p>
        {others.length === 0 ? (
          <p class="small soft">There is no other nickname to merge into.</p>
        ) : (
          <div class="row merge-row">
            <label for={`${u}-into`}>Merge into</label>
            <select id={`${u}-into`} value={into} disabled={busy} onChange={(e) => setInto(e.currentTarget.value)}>
              <option value="">Choose a nickname</option>
              {others.map((g) => <option key={g.key} value={g.key}>{withCount(g)}</option>)}
            </select>
            <button type="button" class="btn alt small-btn" disabled={busy || !target} onClick={() => target && onMerge(target)}>Merge</button>
          </div>
        )}
      </div>
      <div class="row">
        <button type="button" class="btn alt small-btn" disabled={busy} onClick={onDeleteAll}>
          Delete all tries of <bdi dir="auto">{group.nickname}</bdi>
        </button>
      </div>
    </section>
  );
}
