import { Fragment } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { finishedLate, resultFor, scoreOf, tryStatus, withCount } from '../data/results';
import { HISTORY_PER_QUIZ, loadNicknameHistory, loadStudentIdHistory, type NicknameHistoryEntry, type StudentIdHistoryEntry } from '../data/teacher';
import type { AttemptRecord, NicknameGroup } from '../data/schema';
// Student IDs (round 3): the teacher-only IDs of this nickname's tries.
import { alsoUnder, groupStudentIds, sharedStudentIds, type StudentIds } from '../data/studentIds';
import { ALL_CONCEPTS, conceptOf, OTHER } from '../quiz/concepts';
import { STAR_RULE } from '../quiz/stars';
import type { TemplateId } from '../quiz/types';
import { Icon } from '../ui/icons';
import { useErrorCheck, when } from './access';
import { teacherCall } from '../data/teacherCode';
import { isTryReview, type TryReview } from '../data/tryReview';
import { Question } from '../ui/Question';

export const LATE_NOTE = 'Finished late: the page was closed, or the device time was changed.';

type FinishedProps = Pick<Props, 'quizId' | 'questions'> & {
  record: AttemptRecord;
  number: number;
  indexes: number[];
};

function FinishedQuestions({ quizId, questions, record, number, indexes }: FinishedProps) {
  const [review, setReview] = useState<TryReview | 'loading' | 'error' | null>(null);
  async function load() {
    setReview('loading');
    try {
      const rows = await teacherCall('reviewTry', { quizId, tryId: record.id });
      setReview(isTryReview(rows, indexes) ? rows : 'error');
    } catch {
      setReview('error');
    }
  }
  const rows = Array.isArray(review) ? review : null;
  return (
    <details class="try-questions" onToggle={(e) => {
      if (e.currentTarget.open && !review) void load();
    }}>
      <summary>Try {number} questions</summary>
      {review === 'loading' && <p role="status">Loading answers…</p>}
      {review === 'error' && <p role="alert">Could not load answers. <button type="button" class="btn alt small-btn" onClick={load}>Try again</button></p>}
      {(rows || review === 'error') && <ul class="item-list">
        {(rows?.map(row => row.index) ?? indexes).map((qi, position) => {
          const q = questions[qi];
          if (!q) return null;
          const mark = resultFor(record, qi);
          const row = rows?.[position];
          return (
            <li key={qi}>
              <span class="grow">{position + 1}. <span dir="auto">{q.title}</span> <span class="small soft">· {conceptTitle(q.templateId)}</span></span>
              {row && mark !== null ? (
                <Question question={row.question} {...(row.answer ? { answer: row.answer } : {})}
                  review={{ correct: mark === 1, trainer: row.answer === undefined ? 'private' : 'visible', words: { good: 'Right', bad: 'Wrong' } }}
                  onAnswer={() => {}} gridNote="collapsed" />
              ) : mark === null ? <span class="small soft">No result</span> :
                <span class={mark ? 'chip good' : 'chip bad'}>{mark ? 'Right' : 'Wrong'}</span>}
            </li>
          );
        })}
      </ul>}
    </details>
  );
}
const STATUS = { finished: 'Finished', inProgress: 'In progress', unfinished: 'Unfinished' } as const;


/** Seconds as "12 min 5 s". */
export function timeUsed(seconds: number | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '-';
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)} min ${s % 60} s`;
}

function sectionScore(r: AttemptRecord, id: string): string {
  const count = Object.hasOwn(r.sectionCounts, id) ? r.sectionCounts[id]! : 0;
  if (r.status !== 'finished' || count <= 0) return '-';
  const got = r.sectionScores && Object.hasOwn(r.sectionScores, id) ? r.sectionScores[id]! : 0;
  return `${got} / ${count}`;
}

const conceptTitle = (templateId: TemplateId | undefined): string => {
  const id = conceptOf(templateId);
  return ALL_CONCEPTS.find((c) => c.id === id)?.title ?? OTHER.title;
};

type Props = {
  group: NicknameGroup;
  /** Student IDs by try ID (round 3). Only the quiz's teacher sees these. */
  studentIds?: StudentIds;
  /** Every nickname of the quiz, to merge into. */
  groups: NicknameGroup[];
  sections: { id: string; title: string }[];
  /** The quiz's questions in content order, for the per-try breakdown. */
  questions: { title: string; templateId?: TemplateId }[];
  limitMinutes: number;
  /** The time the results were loaded: in progress and unfinished follow it. */
  now: Date;
  busy: boolean;
  /** The signed-in teacher and this link, for the same-nickname history on other links. */
  teacherUid: string;
  quizId: string;
  onOpenQuiz: (quizId: string) => void;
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
export function NicknameDetails({ group, studentIds, groups, sections, questions, limitMinutes, now, busy, teacherUid, quizId, onOpenQuiz, onDeleteTry, onDeleteAll, onMerge, onClose }: Props) {
  const [into, setInto] = useState('');
  type History = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; entries: NicknameHistoryEntry[]; scanned: number; totalOthers: number };
  const [history, setHistory] = useState<History>({ kind: 'loading' });
  const checkError = useErrorCheck();
  const historyRun = useRef(0);
  const loadHistory = () => {
    const n = ++historyRun.current;
    setHistory({ kind: 'loading' });
    loadNicknameHistory(teacherUid, group.key, quizId).then(
      (h) => { if (n === historyRun.current) setHistory({ kind: 'ready', ...h }); },
      (e: unknown) => { if (n === historyRun.current) setHistory({ kind: 'error', message: checkError(e).message }); },
    );
  };
  useEffect(loadHistory, [teacherUid, quizId, group.key]);
  type IdHistory = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; entries: StudentIdHistoryEntry[]; scanned: number; totalOthers: number; idsSearched: number; totalIds: number };
  const [idHistory, setIdHistory] = useState<IdHistory>({ kind: 'loading' });
  const idHistoryRun = useRef(0);
  const sidKey = groupStudentIds(group.records, studentIds).join('\u0000');
  const loadIdHistory = () => {
    const n = ++idHistoryRun.current;
    const ids = sidKey === '' ? [] : sidKey.split('\u0000');
    if (ids.length === 0) return;
    setIdHistory({ kind: 'loading' });
    loadStudentIdHistory(teacherUid, ids, quizId).then(
      (h) => { if (n === idHistoryRun.current) setIdHistory({ kind: 'ready', ...h }); },
      (e: unknown) => { if (n === idHistoryRun.current) setIdHistory({ kind: 'error', message: checkError(e).message }); },
    );
  };
  useEffect(loadIdHistory, [teacherUid, quizId, sidKey]);
  const headRef = useRef<HTMLHeadingElement>(null);
  const u = useId();
  const others = groups.filter((g) => g.key !== group.key);
  // Student IDs (round 3): distinct IDs of this nickname's tries, most recent first.
  const sids = groupStudentIds(group.records, studentIds);
  const sharedWith = alsoUnder(sharedStudentIds(groups, studentIds), group.records, studentIds, group.nickname);
  const hasIds = sids.length > 0;
  const target = others.find((g) => g.key === into);
  const finished = group.records.filter((r) => r.status === 'finished');
  const percentOf = (r: AttemptRecord): number | null =>
    r.questionCount > 0 ? Math.round(((r.totalScore ?? 0) / r.questionCount) * 100) : null;
  const percents = finished.map(percentOf).filter((p): p is number => p !== null);
  const sectionChips = sections.map((s) => {
    let earned = 0;
    let possible = 0;
    for (const r of finished) {
      possible += Object.hasOwn(r.sectionCounts, s.id) ? r.sectionCounts[s.id]! : 0;
      earned += r.sectionScores && Object.hasOwn(r.sectionScores, s.id) ? r.sectionScores[s.id]! : 0;
    }
    return { ...s, earned, possible, percent: possible > 0 ? Math.round((earned / possible) * 100) : null };
  }).filter((s) => s.possible > 0);

  useLayoutEffect(() => {
    headRef.current?.focus();
  }, [group.key]);

  return (
    <section class="panel stack" aria-labelledby={`${u}-title`}>
      <div class="row between">
        <h2 id={`${u}-title`} tabIndex={-1} ref={headRef}>
          Tries of <bdi dir="auto">{group.nickname}</bdi>
          {hasIds && <> · {sids.length === 1 ? 'ID' : 'IDs'}: {sids.map((v, i) => <Fragment key={v}>{i > 0 && '; '}<bdi dir="auto">{v}</bdi></Fragment>)}</>}
        </h2>
        <button type="button" class="btn alt small-btn" onClick={onClose}>Close</button>
      </div>
      <div class="stack tight">
        <p class="small soft">
          Total stars: {group.stars}. {STAR_RULE}
          {percents.length > 0 && <> Best: {Math.max(...percents)}% · Latest: {percents[percents.length - 1]}%.</>}
        </p>
        {sharedWith.length > 0 && (
          <p class="message">
            <Icon name="alert" />
            <span>{sids.length === 1 ? 'This student ID also appears under' : 'One of these student IDs also appears under'} {sharedWith.map((n, i) => <Fragment key={n}>{i > 0 && ', '}<bdi dir="auto">{n}</bdi></Fragment>)} on this link. If it is the same student, merge the nicknames below.</span>
          </p>
        )}
        {sectionChips.length > 0 && (
          <div class="row" aria-label="Section scores in finished tries">
            {sectionChips.map((s) => (
              <span key={s.id} class="chip"><span dir="auto">{s.title}</span>: {s.earned}/{s.possible} · {s.percent}%</span>
            ))}
          </div>
        )}
      </div>
      <div class="table-scroll" role="region" aria-label="Tries table, scroll sideways" tabIndex={0}>
        <table class="data-table card-rows">
          <thead>
            <tr>
              <th scope="col">Try</th>
              {hasIds && <th scope="col">Student ID</th>}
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
                  <td class="num" data-label="Try">{i + 1}</td>
                  {hasIds && <td dir="auto" data-label="Student ID">{studentIds?.get(r.id) ?? '-'}</td>}
                  <td data-label="Status">
                    {STATUS[tryStatus(r, limitMinutes, now)]}
                    {finishedLate(r, limitMinutes) && <div class="small late-note">{LATE_NOTE}</div>}
                  </td>
                  <td class="num" data-label="Score">{scoreOf(r)}</td>
                  {sections.map((s) => <td key={s.id} class="num" data-label={s.title}>{sectionScore(r, s.id)}</td>)}
                  <td data-label="Started">{when(r.startedAt)}</td>
                  <td data-label="Time used">{done ? timeUsed(r.secondsUsed) : '-'}</td>
                  <td data-label="Finished by">{done && r.endedBy ? (r.endedBy === 'timer' ? 'Timer' : 'Student') : '-'}</td>
                  <td class="num" data-label="Stars">{done ? String(r.stars ?? 0) : '-'}</td>
                  <td data-label="Delete">
                    <button type="button" class="btn danger-alt small-btn" disabled={busy} aria-label={`Delete try ${i + 1}`} onClick={() => onDeleteTry(r, i + 1)}>
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {finished.length > 0 && questions.length > 0 && (
        <div class="stack tight">
          <h3>Questions in each finished try</h3>
          {group.records.map((r, i) => {
            if (r.status !== 'finished') return null;
            const indexes = r.questionIndexes ?? questions.map((_, qi) => qi);
            return (
              <FinishedQuestions key={r.id} quizId={quizId} record={r} number={i + 1} questions={questions} indexes={indexes} />
            );
          })}
        </div>
      )}

      <div class="stack tight">
        <h3>Same nickname on your other links</h3>
        <p class="small soft">
          Nicknames are not checked, so this may not be the same student. It can help when a student used
          the same nickname on another link.
        </p>
        {history.kind === 'loading' && <p class="soft" role="status">Looking on your other links…</p>}
        {history.kind === 'error' && (
          <div class="stack tight">
            <p role="alert" class="message error"><Icon name="alert" /><span>{history.message}</span></p>
            <div class="row"><button type="button" class="btn alt" onClick={loadHistory}>Try again</button></div>
          </div>
        )}
        {history.kind === 'ready' && (
          history.entries.length === 0 ? (
            <p class="soft">
              No tries with this nickname on your other links.
              {history.scanned < history.totalOthers && <> Your {history.scanned} newest other links were checked.</>}
            </p>
          ) : (
            <>
              <ul class="item-list">
                {history.entries.map((h) => (
                  <li key={h.quizId}>
                    <span class="grow">
                      <span dir="auto">{h.quizName}</span>
                      {h.status === 'closed' && <span class="chip closed">Closed</span>}
                      <span class="small soft">
                        {h.truncated
                          ? <> · In the {HISTORY_PER_QUIZ} most recent tries: {h.finished} finished</>
                          : <> · {h.finished} finished {h.finished === 1 ? 'try' : 'tries'} of {h.tries}</>}
                        {h.bestPercent !== null && <> · Best {h.bestPercent}%</>}
                        {h.latestPercent !== null && <> · Latest {h.latestPercent}%</>}
                        {' '}· Last active {when(new Date(h.lastActive))}
                      </span>
                    </span>
                    <button type="button" class="btn alt small-btn" aria-label={`Open results: ${h.quizName}`} onClick={() => onOpenQuiz(h.quizId)}>
                      Open results
                    </button>
                  </li>
                ))}
              </ul>
              {history.scanned < history.totalOthers && (
                <p class="small soft">Your {history.scanned} newest other links were checked, of {history.totalOthers}.</p>
              )}
            </>
          )
        )}
      </div>

      {hasIds && (
        <div class="stack tight">
          <h3>Same student ID on your other links</h3>
          <p class="small soft">
            Student IDs are typed by students, so the same ID may not always be the same student.
            Only you can see these IDs.
          </p>
          {idHistory.kind === 'loading' && <p class="soft" role="status">Looking for this student ID on your other links…</p>}
          {idHistory.kind === 'error' && (
            <div class="stack tight">
              <p role="alert" class="message error"><Icon name="alert" /><span>{idHistory.message}</span></p>
              <div class="row"><button type="button" class="btn alt" onClick={loadIdHistory}>Try again</button></div>
            </div>
          )}
          {idHistory.kind === 'ready' && (
            idHistory.entries.length === 0 ? (
              <p class="soft">
                This student ID was not used on your other links.
                {idHistory.scanned < idHistory.totalOthers && <> Your {idHistory.scanned} newest other links were checked.</>}
                {idHistory.idsSearched < idHistory.totalIds && <> Only the {idHistory.idsSearched} newest student IDs were checked, of {idHistory.totalIds}.</>}
              </p>
            ) : (
              <>
                <ul class="item-list">
                  {idHistory.entries.map((h) => (
                    <li key={`${h.quizId}-${h.studentId}`}>
                      <span class="grow">
                        <span dir="auto">{h.quizName}</span>
                        {h.status === 'closed' && <span class="chip closed">Closed</span>}
                        <span class="small soft">
                          {' '}· ID <bdi dir="auto">{h.studentId}</bdi> as {h.nicknames.map((n, i) => <Fragment key={n}>{i > 0 && ', '}<bdi dir="auto">{n}</bdi></Fragment>)}
                          {h.truncated
                            ? <> · In the {h.tries} most recent tries: {h.finished} finished</>
                            : <> · {h.finished} finished {h.finished === 1 ? 'try' : 'tries'} of {h.tries}</>}
                          {h.bestPercent !== null && <> · Best {h.bestPercent}%</>}
                          {' '}· Last active {when(new Date(h.lastActive))}
                        </span>
                      </span>
                      <button type="button" class="btn alt small-btn" aria-label={`Open results: ${h.quizName}`} onClick={() => onOpenQuiz(h.quizId)}>
                        Open results
                      </button>
                    </li>
                  ))}
                </ul>
                {idHistory.scanned < idHistory.totalOthers && (
                  <p class="small soft">Your {idHistory.scanned} newest other links were checked, of {idHistory.totalOthers}.</p>
                )}
                {idHistory.idsSearched < idHistory.totalIds && (
                  <p class="small soft">Only the {idHistory.idsSearched} newest student IDs were checked, of {idHistory.totalIds}.</p>
                )}
              </>
            )
          )}
        </div>
      )}

      <div class="stack tight">
        <h3>Merge nicknames</h3>
        <p class="small soft">
          Use this for a student who typed their nickname in two ways. It moves every try into the other nickname. This cannot be undone.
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
        <button type="button" class="btn danger small-btn" disabled={busy} onClick={onDeleteAll}>
          Delete all tries of <bdi dir="auto">{group.nickname}</bdi>
        </button>
      </div>
    </section>
  );
}
