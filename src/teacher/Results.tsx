import { Fragment } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { csvFileName, nicknamesCsv, triesCsv } from '../data/csv';
import type { AppError } from '../data/errors';
import {
  classConceptStats, classSnapshot, conceptBand, hardestQuestions, heatmapData, studentConceptScores,
  weakestStudentConcepts, type Band, type ContentQuestion, type HeatCell,
} from '../data/classStats';
import { filterGroups, scoreOf, sortGroups, summarizeResults, withCount, type GroupSort } from '../data/results';
import type { GroupId } from '../quiz/concepts';
import type { AttemptRecord, NicknameGroup } from '../data/schema';
import {
  deleteNickname, deleteTry, getQuiz, listQuizzes, loadStudentIds, loadTries, mergeNickname, TRY_GROUP, TRY_STOP,
  type Quiz, type QuizSummary,
} from '../data/teacher';
import { RETENTION_DAYS } from '../quiz/retention';
import { STAR_RULE } from '../quiz/stars';
// Student IDs (round 3): joining the teacher-only IDs to tries for display and CSV.
import { alsoUnder, groupStudentIds, sharedStudentIds } from '../data/studentIds';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { useErrorCheck, when, whenWithSeconds, type TeacherPageProps } from './access';
import { stoppedChange } from './changeNotes';
import { handOffDuplicate } from './CreateQuiz';
import { LiveMessages, type Note } from './LiveMessages';
import type { NicknameDetails as NicknameDetailsType } from './NicknameDetails';
import { DELETED, QuizActions, type QuizChange } from './QuizActions';
import { takeResultsHandoff } from './resultsHandoff';

export const PRACTICE_ONLY = 'Results are for practice, not official grades.';
export const DELETE_REMINDER = `Results delete themselves after ${RETENTION_DAYS} days.`;
const REPORT_FAILED = 'The class report could not be made. Check your internet, then try again.';

type ListState = { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; quizzes: QuizSummary[] };
/**
 * The loaded tries of one quiz. `after` is where the next group starts and `more` says there may be one.
 * Loading stops at `stopAt` tries (2,000 at first; each "Load the next 500 tries" adds 500).
 */
type Data = {
  quizId: string; quiz: Quiz; records: AttemptRecord[]; after?: unknown; more: boolean; stopAt: number;
  /** Student IDs by try ID (round 3), loaded with the tries so the CSV never silently lacks them. */
  studentIds: Map<string, string>;
  error: AppError | null; loadedAt: Date;
  /** Set when loading again failed and these complete results are the last good ones. */
  refreshError?: AppError | null;
};
type ResultsState = { kind: 'none' } | { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; data: Data };
type Change =
  | { kind: 'merge'; from: NicknameGroup; into: NicknameGroup }
  | { kind: 'deleteNickname'; group: NicknameGroup }
  | { kind: 'deleteTry'; group: NicknameGroup; record: AttemptRecord; number: number };

/** Saves text as a file on this device. Nothing is uploaded. */
function download(name: string, text: string, type = 'text/csv;charset=utf-8'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const BAND_ICON = { good: 'check', practice: 'alert', again: 'cross', none: 'alert' } as const;
const BAND_WORD = { good: 'doing well', practice: 'needs practice', again: 'teach again', none: '' } as const;

/** A finished try's score with its percent, such as "2 / 2 · 100%", or a dash. */
const scoreWithPercent = (r: AttemptRecord | undefined): string => {
  if (!r || r.status !== 'finished') return '-';
  const base = scoreOf(r);
  return r.questionCount > 0 ? `${base} · ${Math.round(((r.totalScore ?? 0) / r.questionCount) * 100)}%` : base;
};

/** One heatmap cell: a percent with its band icon, and the full reading for screen readers. */
function HeatCellView({ cell, title }: { cell: HeatCell | null; title: string }) {
  if (!cell) {
    return (
      <>
        <span class="visually-hidden">{title}: no finished try with this concept yet.</span>
        <span aria-hidden="true">—</span>
      </>
    );
  }
  return (
    <>
      <span class="visually-hidden">
        {title}: {cell.percent} percent, {cell.right} of {cell.total} right, {BAND_WORD[cell.band]}
        {cell.lowEvidence ? ', fewer than 3 questions' : ''}.
      </span>
      <span class="heat-cell" aria-hidden="true">
        <Icon name={BAND_ICON[cell.band]} /> {cell.percent}%{cell.lowEvidence ? '*' : ''}
      </span>
    </>
  );
}

/**
 * Quizzes > Student results: one of the teacher's quizzes, its tries grouped by nickname, per-question percent
 * correct, every try of a nickname, CSV downloads, merging and deleting. Loads when opened and with Refresh, not live.
 */
export function Results({ person }: TeacherPageProps) {
  const [list, setList] = useState<ListState>({ kind: 'loading' });
  const [chosen, setChosen] = useState<string | null>(null);
  const [state, setState] = useState<ResultsState>({ kind: 'none' });
  const [open, setOpen] = useState<string | null>(null); // the nickname key whose tries are shown
  const [loadingMore, setLoadingMore] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Change | null>(null);
  const [resume, setResume] = useState<Change | null>(null); // a change that stopped partway
  const [sort, setSort] = useState<GroupSort>('lastActive');
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'concepts' | 'students' | 'hardest'>('concepts');
  // Student details and the class report load on first use, keeping the teacher page's first load small.
  const [Details, setDetails] = useState<typeof NicknameDetailsType | null>(null);
  const [detailsFailed, setDetailsFailed] = useState(false);
  const [detailsTry, setDetailsTry] = useState(0);
  useEffect(() => {
    if (open === null || Details !== null) return;
    let live = true;
    import('./NicknameDetails').then(
      (m) => { if (live) setDetails(() => m.NicknameDetails); },
      () => { if (live) setDetailsFailed(true); },
    );
    return () => { live = false; };
  }, [open, Details, detailsTry]);
  const [highlight, setHighlight] = useState<GroupId | null>(null);
  const tabBtns = useRef(new Map<string, HTMLButtonElement>());
  const [loadedCount, setLoadedCount] = useState<number | null>(null);
  const run = useRef(0);
  const showTriesBtns = useRef(new Map<string, HTMLButtonElement>());
  const handoff = useRef<string | null | undefined>(undefined); // read once, on the first list load
  const listRun = useRef(0);
  const chosenRef = useRef<string | null>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const checkError = useErrorCheck();

  const say = (text: Note['text'], error = false) => {
    setNote({ text, error });
    noteRef.current?.focus();
  };

  /**
   * Loads groups of tries until there are no more or `stopAt` is reached. Replies for another quiz are ignored.
   * When loading again fails and `keep` holds complete results for this quiz, those stay on screen with a
   * refresh error instead of being replaced by partial data.
   */
  const fill = async (n: number, base: Data, keep?: Data): Promise<void> => {
    const d: Data = { ...base, records: [...base.records], error: null, refreshError: null };
    try {
      while (d.more && d.records.length < d.stopAt) {
        const page = await loadTries(d.quizId, d.after, Math.min(TRY_GROUP, d.stopAt - d.records.length));
        if (n !== run.current || chosenRef.current !== d.quizId) return;
        d.records.push(...page.records);
        d.after = page.next;
        d.more = page.next !== undefined;
        setLoadedCount(d.records.length);
      }
      // Student IDs (round 3) load for exactly the tries loaded above, so identity reads never
      // exceed the tries shown. A failure here is a load failure, so the page never shows or
      // downloads results that quietly lack the IDs.
      d.studentIds = await loadStudentIds(d.quizId, d.records.map((r) => r.id));
      if (n !== run.current || chosenRef.current !== d.quizId) return;
    } catch (e) {
      if (n !== run.current || chosenRef.current !== d.quizId) return;
      const err = checkError(e);
      if (keep) {
        setState({ kind: 'ready', data: { ...keep, refreshError: err } });
        return;
      }
      d.error = err;
    }
    d.loadedAt = new Date();
    setState({ kind: 'ready', data: d });
  };

  /** Loads the quiz and its tries from the start. `quiet` keeps the shown results until the new ones arrive. */
  const loadResults = async (quizId: string, quiet = false, keepOnFail = true): Promise<void> => {
    const n = ++run.current;
    if (!quiet) setState({ kind: 'loading' });
    setLoadedCount(0);
    setLoadingMore(true);
    // Complete results already on screen for this quiz survive a failed reload. After a confirmed change
    // (merge or delete) they must not: the old rows would contradict what the server just did.
    const keep = keepOnFail && quiet && state.kind === 'ready' && state.data.quizId === quizId && !state.data.more && !state.data.error
      ? state.data : undefined;
    try {
      const quiz = await getQuiz(quizId);
      if (n !== run.current || chosenRef.current !== quizId) return;
      await fill(n, { quizId, quiz, records: [], studentIds: new Map(), more: true, stopAt: TRY_STOP, error: null, loadedAt: new Date() }, keep);
    } catch (e) {
      if (n === run.current && chosenRef.current === quizId) {
        const err = checkError(e);
        if (keep) setState({ kind: 'ready', data: { ...keep, refreshError: err } });
        else setState({ kind: 'error', error: err });
      }
    } finally {
      if (n === run.current) setLoadingMore(false);
    }
  };

  const more = async (d: Data, stopAt: number) => {
    const n = ++run.current;
    setLoadingMore(true);
    try {
      await fill(n, { ...d, stopAt });
    } finally {
      if (n === run.current) setLoadingMore(false);
    }
  };

  const choose = (id: string | null) => {
    chosenRef.current = id;
    setChosen(id);
    setOpen(null);
    setSearch('');
    setResume(null);
    if (id) void loadResults(id);
    else {
      ++run.current;
      setState({ kind: 'none' });
    }
  };

  /** Loads the teacher's quizzes. Keeps the chosen quiz if it is still there, or else chooses the newest. */
  const loadList = async (quiet: boolean): Promise<void> => {
    const n = ++listRun.current;
    if (!quiet) setList({ kind: 'loading' });
    try {
      const quizzes = await listQuizzes(person.uid);
      if (n !== listRun.current) return;
      setList({ kind: 'ready', quizzes });
      const keep = quizzes.some((q) => q.id === chosenRef.current);
      if (!keep) {
        // Home may have asked for one quiz (a recent-try click); it is read once and cleared.
        if (handoff.current === undefined) handoff.current = takeResultsHandoff();
        const asked = handoff.current;
        handoff.current = null;
        choose(quizzes.find((q) => q.id === asked)?.id ?? quizzes[0]?.id ?? null);
      }
    } catch (e) {
      if (n === listRun.current && !quiet) setList({ kind: 'error', error: checkError(e) });
    }
  };
  useEffect(() => {
    chosenRef.current = null;
    void loadList(false);
  }, [person.uid]);

  const refresh = () => {
    setNote(null);
    void loadList(true);
    if (chosenRef.current) void loadResults(chosenRef.current, state.kind === 'ready');
  };

  const quizChanged = (change: QuizChange) => {
    if (change === 'deleted') {
      say(DELETED);
      chosenRef.current = null;
      void loadList(true);
      return;
    }
    void loadList(true);
    // A new name or settings change the loaded quiz too (the name is in the CSV file names).
    if ((change === 'renamed' || change === 'settings') && chosenRef.current) void loadResults(chosenRef.current, true);
  };

  const data = state.kind === 'ready' ? state.data : null;
  const complete = !!data && !data.more && !data.error;
  // While the results load again (after a rename, a settings change or Refresh), the shown ones may be out of date,
  // for example the quiz name in the CSV file names, so the CSV files wait for the new ones.
  const downloadable = complete && !loadingMore;
  const sections = useMemo(() => data?.quiz.content.sections.map((s) => ({ id: s.id, title: s.title })) ?? [], [data?.quiz]);
  const summary = useMemo(
    () => (data ? summarizeResults(data.records, sections.map((s) => s.id), data.quiz.timeLimitMinutes, data.loadedAt) : null),
    [data, sections],
  );
  // The quiz's questions in content order, with their sections and concepts (the concepts students see).
  const content: ContentQuestion[] = useMemo(() => (data
    ? data.quiz.content.sections.flatMap((s) => s.questions.map((q) => ({
      title: q.title, section: s.title, templateId: q.kind === 'generated' ? q.templateId : undefined,
    })))
    : []), [data]);
  const perTry = data?.quiz.questionsPerTry ?? 0;
  const snapshot = useMemo(() => (summary ? classSnapshot(summary, perTry) : null), [summary, perTry]);
  const classConcepts = useMemo(
    () => (data && summary ? classConceptStats(data.records, summary.groups, content) : []), [data, summary, content]);
  const heat = useMemo(() => (summary ? heatmapData(summary.groups, content) : null), [summary, content]);
  const hardest = useMemo(() => (data ? hardestQuestions(data.records, content) : null), [data, content]);
  const studentScores = useMemo(
    () => (summary ? studentConceptScores(summary.groups, content) : new Map()), [summary, content]);
  // Student IDs used under two nicknames on this link, so the table can mark them.
  const sharedIds = useMemo(
    () => (summary && data ? sharedStudentIds(summary.groups, data.studentIds) : new Map<string, string[]>()),
    [summary, data]);

  /** Makes a change, then loads the results again. Only what Firebase confirmed is shown. */
  const apply = (change: Change) => {
    setConfirm(null);
    if (busy || !data) return;
    const quizId = data.quizId;
    setBusy(true);
    setNote(null);
    setResume(null);
    setProgress(change.kind === 'merge' ? 'Merging…' : 'Deleting…');
    noteRef.current?.focus();
    const progressText = (done: number, total: number) =>
      setProgress(`${change.kind === 'merge' ? 'Merging' : 'Deleting'}... ${done} of ${total} tries done.`);
    void (async () => {
      try {
        if (change.kind === 'merge') {
          await mergeNickname(quizId, change.from.key, { nickname: change.into.nickname, key: change.into.key }, progressText);
        } else if (change.kind === 'deleteNickname') {
          await deleteNickname(quizId, change.group.key, progressText);
        } else {
          await deleteTry(quizId, change.record.id);
        }
        setProgress(null);
        await loadResults(quizId, true, false);
        if (change.kind === 'merge') {
          setOpen(change.into.key);
          say('The tries were merged.');
        } else if (change.kind === 'deleteNickname') {
          say(<>The tries of <bdi dir="auto">{change.group.nickname}</bdi> were deleted.</>);
        } else {
          say('The try was deleted.');
        }
      } catch (e) {
        setProgress(null);
        const err = checkError(e);
        await loadResults(quizId, true, false);
        if (change.kind === 'deleteTry') {
          say(err.message, true);
        } else {
          const stopped = stoppedChange(change.kind, err);
          if (stopped.resume) setResume(change);
          say(stopped.text, true);
        }
      } finally {
        setBusy(false);
      }
    })();
  };

  const noTries = !!data && complete && data.records.length === 0;
  const toolbar = (
    <div class="stack tight">
      <div class="row between results-toolbar">
        <span role="status" class="small soft">
          {loadingMore ? `Loaded ${loadedCount ?? 0} tries…` : data ? `Loaded ${whenWithSeconds(data.loadedAt)}` : ''}
        </span>
        <div class="row toolbar-actions">
          <button type="button" class="btn alt small-btn" disabled={!downloadable} title={noTries ? 'No tries yet' : undefined}
            aria-describedby={noTries ? 'results-csv-hint' : undefined} onClick={() => data && download(
            csvFileName(data.quiz.name, 'tries', new Date()),
            // Downloads always read the summary in its own order, never the sorted or filtered list shown.
            triesCsv(data.quiz.name, sections.map((s) => ({ id: s.id, name: s.title })), content.map((q) => q.title), summary!.groups.flatMap((g) => g.records), undefined,
              { limitMinutes: data.quiz.timeLimitMinutes, now: data.loadedAt }, data.studentIds),
          )}>Download tries CSV</button>
          <button type="button" class="btn alt small-btn" disabled={!downloadable} title={noTries ? 'No tries yet' : undefined}
            aria-describedby={noTries ? 'results-csv-hint' : undefined} onClick={() => data && download(
            csvFileName(data.quiz.name, 'nicknames', new Date()),
            nicknamesCsv(summary!, sections.map((s) => ({ id: s.id, name: s.title })), data.studentIds),
          )}>Download nicknames CSV</button>
          <button type="button" class="btn small-btn" disabled={!downloadable || noTries} title={noTries ? 'No tries yet' : undefined}
            aria-describedby={noTries ? 'results-csv-hint' : undefined} onClick={() => void (async () => {
              if (!data || !snapshot || !heat || !hardest) return;
              try {
                const report = await import('./printReport');
                const html = report.buildClassReportHtml({
                  quizName: data.quiz.name, courseName: data.quiz.courseName, generatedAt: new Date(),
                  snapshot, teachNext: classConcepts, heat, hardest,
                });
                if (!report.openPrintReport(html)) {
                  download(report.classReportFileName(data.quiz.name, new Date()), html, 'text/html;charset=utf-8');
                  say('The print window was blocked, so the class report was downloaded instead. Open the file to print it.');
                }
              } catch {
                say(REPORT_FAILED, true);
              }
            })()}>Print class report</button>
          <button type="button" class="btn alt small-btn" disabled={!downloadable || noTries} title={noTries ? 'No tries yet' : undefined}
            aria-describedby={noTries ? 'results-csv-hint' : undefined} onClick={() => void (async () => {
              if (!data || !snapshot || !heat || !hardest) return;
              try {
                const report = await import('./printReport');
                download(report.classReportFileName(data.quiz.name, new Date()), report.buildClassReportHtml({
                  quizName: data.quiz.name, courseName: data.quiz.courseName, generatedAt: new Date(),
                  snapshot, teachNext: classConcepts, heat, hardest,
                }), 'text/html;charset=utf-8');
              } catch {
                say(REPORT_FAILED, true);
              }
            })()}>Download class report</button>
          <button type="button" class="btn alt small-btn" disabled={loadingMore || busy} onClick={refresh}>
            <Icon name="refresh" /> Refresh
          </button>
        </div>
      </div>
      {noTries && <p id="results-csv-hint" class="small soft">No tries yet, so there is nothing to download.</p>}
    </div>
  );

  if (list.kind === 'loading') {
    return (
      <section class="panel stack" aria-labelledby="results-quiz">
        <h2 id="results-quiz">Student results</h2>
        <p class="soft" role="status">Loading your quizzes…</p>
      </section>
    );
  }
  if (list.kind === 'error') {
    return (
      <section class="panel stack" aria-labelledby="results-quiz">
        <h2 id="results-quiz">Student results</h2>
        <p role="alert" class="message error"><Icon name="alert" /><span>{list.error.message}</span></p>
        <div class="row"><button type="button" class="btn" onClick={() => void loadList(false)}>Try again</button></div>
      </section>
    );
  }
  const current = list.quizzes.find((q) => q.id === chosen);
  const group = summary?.groups.find((g) => g.key === open);
  const visibleGroups = summary ? filterGroups(sortGroups(summary.groups, sort), search, data?.studentIds) : [];
  const closeDetails = () => {
    const key = open;
    setOpen(null);
    if (key) requestAnimationFrame(() => showTriesBtns.current.get(key)?.focus());
  };
  /** True while the open details came from the heatmap, so focus lands on the Show tries button. */
  const detailsFromHeatmap = useRef(false);
  // The details chunk loads after the click, and its heading takes focus when it mounts. When the
  // details came from the heatmap, land back on the Show tries button once the chunk is in, so the
  // landing does not depend on how fast the chunk arrived.
  useEffect(() => {
    if (Details !== null && open !== null && detailsFromHeatmap.current) {
      showTriesBtns.current.get(open)?.focus();
    }
  }, [Details, open]);
  /** Opens one nickname's tries in the Students tab (from the table or the heatmap). */
  const openDetails = (key: string, focus = false) => {
    detailsFromHeatmap.current = focus;
    setTab('students');
    setOpen(key);
    // From the heatmap the clicked button unmounts with its tab; land on the student's
    // Show tries button instead of losing focus to the page.
    if (focus) requestAnimationFrame(() => showTriesBtns.current.get(key)?.focus());
  };
  /** Teach next rows land on the Concepts tab with that concept's column marked. */
  const jumpToConcept = (id: GroupId) => {
    setHighlight(id);
    setTab('concepts');
    requestAnimationFrame(() => tabBtns.current.get('concepts')?.focus());
  };
  const TABS = [
    { id: 'concepts', label: 'Concepts' },
    { id: 'students', label: 'Students' },
    { id: 'hardest', label: 'Hardest questions' },
  ] as const;
  const onTabKey = (e: KeyboardEvent, index: number) => {
    const last = TABS.length - 1;
    const next = e.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
      : e.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
        : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(TABS[next]!.id);
    tabBtns.current.get(TABS[next]!.id)?.focus();
  };
  const weakest = classConcepts[0];
  const announcement = data && complete && summary && data.records.length > 0
    ? `Results loaded. ${summary.nicknames} ${summary.nicknames === 1 ? 'nickname' : 'nicknames'}, ${summary.finishedTries} finished ${summary.finishedTries === 1 ? 'try' : 'tries'}.${weakest ? ` Weakest concept: ${weakest.title}, ${weakest.percent}%.` : ''}`
    : null;

  return (
    <div class="stack">
      <section class="panel stack" aria-labelledby="results-quiz">
        <h2 id="results-quiz">Student results</h2>
        <p class="message"><Icon name="alert" /> <span>{PRACTICE_ONLY} Nicknames are not verified. {DELETE_REMINDER}</span></p>
        <LiveMessages note={note} focusRef={noteRef} />
        {list.quizzes.length === 0 ? (
          <>
            <p>You have no quiz links yet.</p>
            <div class="row"><a class="btn" href="#create">Create link</a></div>
          </>
        ) : (
          <>
            <div class="stack tight">
              <label for="results-choose">Quiz</label>
              <select id="results-choose" value={chosen ?? ''} disabled={busy} onChange={(e) => choose(e.currentTarget.value)}>
                {list.quizzes.map((q) => <option key={q.id} value={q.id}>{q.status === 'closed' ? `${q.name} (closed)` : q.name}</option>)}
              </select>
            </div>
            {current && <QuizActions key={current.id} quiz={current} onChanged={quizChanged} onDuplicate={handOffDuplicate} locked={busy} />}
            {toolbar}
          </>
        )}
        {progress && <p class="small soft" role="status">{progress}</p>}
        {resume && (
          <div class="row">
            <button type="button" class="btn" disabled={busy} onClick={() => apply(resume)}>
              {resume.kind === 'merge' ? 'Continue merging' : 'Continue deleting'}
            </button>
          </div>
        )}
        {state.kind === 'loading' && (
          <p class="soft" role="status">
            {(loadedCount ?? 0) > 0 ? `Loading the results... ${loadedCount} tries loaded so far.` : 'Loading the results…'}
          </p>
        )}
        {data?.refreshError && (
          <div class="stack tight">
            <p role="alert" class="message error">
              <Icon name="alert" />
              <span>The results could not be loaded again. You are seeing the results from {whenWithSeconds(data.loadedAt)}.</span>
            </p>
            <div class="row"><button type="button" class="btn" disabled={loadingMore || busy} onClick={refresh}>Try again</button></div>
          </div>
        )}
        {announcement && <p key={data!.loadedAt.getTime()} class="visually-hidden" role="status">{announcement}</p>}
        {state.kind === 'error' && (
          <>
            <p role="alert" class="message error"><Icon name="alert" /><span>{state.error.message}</span></p>
            <div class="row"><button type="button" class="btn" onClick={() => chosen && void loadResults(chosen)}>Try again</button></div>
          </>
        )}
        {data && !complete && (
          <div class="stack tight">
            <p role="alert" class="message">
              <Icon name="alert" />
              <span>
                Results are incomplete. {data.records.length} tries are loaded.{' '}
                {data.error ? data.error.message : 'Totals and nicknames show when every try is loaded.'}
              </span>
            </p>
            <div class="row">
              {data.error ? (
                <button type="button" class="btn" disabled={loadingMore} onClick={() => void more(data, Math.max(data.stopAt, TRY_STOP))}>Try again</button>
              ) : (
                <button type="button" class="btn" disabled={loadingMore} onClick={() => void more(data, data.records.length + TRY_GROUP)}>
                  Load the next {TRY_GROUP} tries
                </button>
              )}
            </div>
          </div>
        )}
        {data && complete && data.records.length === 0 && <p class="soft">No tries yet. Share the link with your students.</p>}
      </section>

      {data && complete && summary && snapshot && data.records.length > 0 && (
        <>
          <section class="panel stack" aria-labelledby="results-snapshot">
            <h2 id="results-snapshot">Class snapshot</h2>
            <dl class="snapshot-grid">
              <div>
                <dt>Nicknames</dt><dd>{snapshot.nicknames}</dd>
                <dd class="stat-sub">{snapshot.withFinished} with a finished try</dd>
              </div>
              <div>
                <dt>Finished tries</dt><dd>{snapshot.finishedTries}</dd>
                <dd class="stat-sub">{snapshot.perTry} {snapshot.perTry === 1 ? 'question' : 'questions'} in each try</dd>
              </div>
              <div>
                <dt>Average best score</dt>
                <dd>{snapshot.averageBestPercent === null ? '-' : `${snapshot.averageBestPercent}%`}</dd>
                <dd class="stat-sub">best try of each nickname</dd>
              </div>
              <div>
                <dt>In progress</dt><dd>{snapshot.inProgress}</dd>
                <dd class="stat-sub">{snapshot.unfinishedTries} unfinished {snapshot.unfinishedTries === 1 ? 'try' : 'tries'} in all</dd>
              </div>
            </dl>
            <div class="stack tight">
              <h3>Teach next</h3>
              {classConcepts.length === 0 ? (
                <p class="soft">No finished tries yet. Scores appear when a student finishes.</p>
              ) : (
                <>
                  {classConcepts.every((c) => c.percent >= 70) && (
                    <p class="soft">Every concept is at 70% or more. These are the lowest.</p>
                  )}
                  <ol class="teach-list">
                    {classConcepts.slice(0, 3).map((c, i) => {
                      const band = conceptBand(c.percent);
                      return (
                        <li key={c.id}>
                          <button type="button" class={`teach-row band-${band}`} onClick={() => jumpToConcept(c.id)}
                            aria-label={`Teach next ${i + 1}: ${c.title}, ${c.percent} percent${c.lowEvidence ? ', fewer than 3 questions' : ''}, ${c.below70} of ${c.attempters} students below 70 percent. See it in the Concepts tab.`}>
                            <span class="teach-rank" aria-hidden="true">{i + 1}</span>
                            <span class="teach-main" aria-hidden="true">
                              <span class="teach-name">{c.title}</span>
                              <span class="teach-sub">
                                {c.below70} of {c.attempters} students below 70% · {c.right} of {c.total} answers right
                                {c.lowEvidence ? ' · fewer than 3 questions' : ''}
                              </span>
                              <span class="concept-bar"><span style={`--fill: ${c.percent}%`} /></span>
                            </span>
                            <span class="teach-score" aria-hidden="true">
                              <span class="teach-percent">{c.percent}%{c.lowEvidence ? '*' : ''}</span>
                              <span class="teach-band"><Icon name={BAND_ICON[band]} /> {BAND_WORD[band]}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </>
              )}
            </div>
          </section>

          <section class="panel stack" aria-labelledby="results-tabs">
            <h2 id="results-tabs" class="visually-hidden">Class details</h2>
            <div class="seg-tabs" role="tablist" aria-label="Class details">
              {TABS.map((t, i) => (
                <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={tab === t.id}
                  aria-controls={`panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1}
                  class={`seg-tab${tab === t.id ? ' selected' : ''}`}
                  ref={(el) => { if (el) tabBtns.current.set(t.id, el); else tabBtns.current.delete(t.id); }}
                  onClick={() => setTab(t.id)} onKeyDown={(e) => onTabKey(e, i)}>
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'concepts' && (
              <div role="tabpanel" id="panel-concepts" aria-labelledby="tab-concepts" class="stack">
                {summary.finishedTries === 0 || !heat ? (
                  <div class="stack tight">
                    <p class="soft">No finished tries yet. Scores appear when a student finishes.</p>
                    <div class="row">
                      <button type="button" class="btn alt" onClick={() => { setTab('students'); requestAnimationFrame(() => tabBtns.current.get('students')?.focus()); }}>
                        See the Students tab
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <ul class="legend" aria-label="How to read the concept scores">
                      <li><Icon name="check" /> 70% or more: doing well</li>
                      <li><Icon name="alert" /> 50-69%: needs practice</li>
                      <li><Icon name="cross" /> Under 50%: teach again</li>
                      <li>— No finished try with this concept yet</li>
                      <li>* Fewer than 3 questions</li>
                    </ul>
                    <p class="small soft scroll-hint">Scroll sideways to see all concepts.</p>
                    <div class="table-scroll heat-scroll" role="region" aria-label="Concept scores table, scroll sideways" tabIndex={0}>
                      <table class="data-table heatmap sticky-first">
                        <thead>
                          <tr>
                            <th scope="col">Nickname</th>
                            {heat.columns.map((c) => (
                              <th key={c.id} scope="col" class={highlight === c.id ? 'highlight-col' : undefined}>
                                {c.title}{highlight === c.id && <span class="visually-hidden"> (chosen from Teach next)</span>}
                              </th>
                            ))}
                            <th scope="col">Overall</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr class="class-row">
                            <th scope="row">Class</th>
                            {heat.classRow.cells.map((cell, i) => (
                              <td key={heat.columns[i]!.id} class={`heat-td${cell ? ` band-${cell.band}` : ''}${highlight === heat.columns[i]!.id ? ' highlight-col' : ''}`}>
                                <HeatCellView cell={cell} title={`Class, ${heat.columns[i]!.title}`} />
                              </td>
                            ))}
                            <td class={`heat-td${heat.classRow.overall ? ` band-${heat.classRow.overall.band}` : ''}`}>
                              <HeatCellView cell={heat.classRow.overall} title="Class overall" />
                            </td>
                          </tr>
                          {heat.rows.map((row) => (
                            <tr key={row.key}>
                              <th scope="row">
                                <button type="button" class="heat-name" aria-label={`Show tries of ${row.nickname}`}
                                  onClick={() => openDetails(row.key, true)}>
                                  <span dir="auto">{row.nickname}</span>
                                </button>
                              </th>
                              {row.cells.map((cell, i) => (
                                <td key={heat.columns[i]!.id} class={`heat-td${cell ? ` band-${cell.band}` : ''}${highlight === heat.columns[i]!.id ? ' highlight-col' : ''}`}>
                                  <HeatCellView cell={cell} title={`${row.nickname}, ${heat.columns[i]!.title}`} />
                                </td>
                              ))}
                              <td class={`heat-td${row.overall ? ` band-${row.overall.band}` : ''}`}>
                                <HeatCellView cell={row.overall} title={`${row.nickname} overall`} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}

            {tab === 'students' && (
              <div role="tabpanel" id="panel-students" aria-labelledby="tab-students" class="stack">
                <p class="small soft">
                  Finished: completed. In progress: started, time not up yet. Unfinished: started, time ran out.
                  Stars are each nickname's total over finished tries. {STAR_RULE}
                </p>
                <div class="form-grid">
                  <div class="stack tight">
                    <label for="results-sort">Sort by</label>
                    <select id="results-sort" value={sort} onChange={(e) => setSort(e.currentTarget.value as GroupSort)}>
                      <option value="lastActive">Last active</option>
                      <option value="bestAsc">Lowest best score</option>
                      <option value="bestDesc">Highest best score</option>
                      <option value="nickname">Nickname A to Z</option>
                    </select>
                  </div>
                  <div class="stack tight">
                    <label for="results-search">Search nicknames or student IDs</label>
                    <input id="results-search" type="text" dir="auto" value={search} placeholder="Type part of a nickname or student ID"
                      onInput={(e) => setSearch(e.currentTarget.value)} />
                  </div>
                </div>
                <p class="small soft" role="status">Showing {visibleGroups.length} of {summary.groups.length} nicknames.</p>
                {visibleGroups.length === 0 ? (
                  <div class="stack tight">
                    <p class="soft">No nickname matches “{search.trim()}”.</p>
                    <div class="row"><button type="button" class="btn alt" onClick={() => setSearch('')}>Clear search</button></div>
                  </div>
                ) : (
                  <div class="table-scroll" role="region" aria-label="Nicknames table" tabIndex={0}>
                    <table class="data-table sticky-first card-rows" role="table">
                      <thead role="rowgroup">
                        <tr role="row">
                          <th scope="col" role="columnheader" aria-sort={sort === 'nickname' ? 'ascending' : 'none'}>
                            <button type="button" class="th-sort" onClick={() => setSort('nickname')}>Nickname</button>
                          </th>
                          <th scope="col" role="columnheader">Tries</th><th scope="col" role="columnheader">Finished</th><th scope="col" role="columnheader">Unfinished</th>
                          <th scope="col" role="columnheader">In progress</th>
                          <th scope="col" role="columnheader" aria-sort={sort === 'bestAsc' ? 'ascending' : sort === 'bestDesc' ? 'descending' : 'none'}>
                            <button type="button" class="th-sort" onClick={() => setSort(sort === 'bestAsc' ? 'bestDesc' : 'bestAsc')}>Best</button>
                          </th>
                          <th scope="col" role="columnheader">Latest</th><th scope="col" role="columnheader">Needs practice</th>
                          <th scope="col" role="columnheader">Stars</th>
                          <th scope="col" role="columnheader" aria-sort={sort === 'lastActive' ? 'descending' : 'none'}>
                            <button type="button" class="th-sort" onClick={() => setSort('lastActive')}>Last active</button>
                          </th>
                          <th scope="col" role="columnheader">Details</th>
                        </tr>
                      </thead>
                      <tbody role="rowgroup">
                        {visibleGroups.map((g) => {
                          const finished = g.records.filter((r) => r.status === 'finished');
                          const best = finished.find((r) => (r.totalScore ?? 0) === g.best);
                          const ranked = weakestStudentConcepts(studentScores.get(g.key) ?? []);
                          const weakestC = ranked[0];
                          const nextC = ranked[1];
                          // Student IDs (round 3): shown next to the nickname, teacher only.
                          const sids = groupStudentIds(g.records, data.studentIds);
                          const sharedWith = alsoUnder(sharedIds, g.records, data.studentIds, g.nickname);
                          return (
                            <tr key={g.key} role="row">
                              <td role="cell" data-label="Nickname" dir="auto">
                                {g.nickname}
                                {sids.length > 0 && (
                                  <span class="id-chip"> · {sids.length === 1 ? 'ID' : 'IDs'}: {sids.map((v, i) => <Fragment key={v}>{i > 0 && '; '}<bdi dir="auto">{v}</bdi></Fragment>)}</span>
                                )}
                                {sharedWith.length > 0 && (
                                  <span class="id-chip"><span class="chip warn">Same ID as {sharedWith.map((n, i) => <Fragment key={n}>{i > 0 && ', '}<bdi dir="auto">{n}</bdi></Fragment>)}</span></span>
                                )}
                              </td>
                              <td role="cell" data-label="Tries" class="num">{g.tries}</td>
                              <td role="cell" data-label="Finished" class="num">{g.finished}</td>
                              <td role="cell" data-label="Unfinished" class="num">{g.unfinished}</td>
                              <td role="cell" data-label="In progress" class="num">{g.inProgress}</td>
                              <td role="cell" data-label="Best" class="num">{scoreWithPercent(best)}</td>
                              <td role="cell" data-label="Latest" class="num">{scoreWithPercent(finished.at(-1))}</td>
                              <td role="cell" data-label="Needs practice" dir="auto" class="wrap">
                                {!weakestC ? '-' : weakestC.right >= weakestC.total ? 'None' : (
                                  <>
                                    <span>{weakestC.title} · {weakestC.percent}%</span>
                                    {nextC && nextC.right < nextC.total && (
                                      <details class="next-weakest">
                                        <summary>Next weakest: {nextC.title} · {nextC.percent}%</summary>
                                        <span class="small soft">The second-weakest concept in finished tries.</span>
                                      </details>
                                    )}
                                  </>
                                )}
                              </td>
                              <td role="cell" data-label="Stars" class="num">{g.stars}</td>
                              <td role="cell" data-label="Last active">{when(g.lastActive)}</td>
                              <td role="cell" data-label="Details">
                                <button type="button" class="btn alt small-btn" aria-expanded={open === g.key} aria-label={`Show tries: ${g.nickname}`}
                                  ref={(el) => { if (el) showTriesBtns.current.set(g.key, el); else showTriesBtns.current.delete(g.key); }}
                                  onClick={() => (open === g.key ? closeDetails() : openDetails(g.key))}>
                                  {open === g.key ? 'Hide tries' : 'Show tries'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {group && visibleGroups.some((g) => g.key === group.key) && (Details === null ? (detailsFailed ? (
                  <div class="stack tight">
                    <p role="alert" class="message error"><Icon name="alert" /><span>The tries could not be loaded. Check your internet, then try again.</span></p>
                    <div class="row"><button type="button" class="btn" onClick={() => { setDetailsFailed(false); setDetailsTry((t) => t + 1); }}>Try again</button></div>
                  </div>
                ) : (
                  <p class="soft" role="status">Loading the tries…</p>
                )) : (
                  <Details
                    group={group} groups={summary.groups} sections={sections} questions={content} studentIds={data.studentIds}
                    limitMinutes={data.quiz.timeLimitMinutes} now={data.loadedAt} busy={busy}
                    teacherUid={person.uid} quizId={data.quizId} onOpenQuiz={choose}
                    onDeleteTry={(record, number) => setConfirm({ kind: 'deleteTry', group, record, number })}
                    onDeleteAll={() => setConfirm({ kind: 'deleteNickname', group })}
                    onMerge={(into) => setConfirm({ kind: 'merge', from: group, into })}
                    onClose={closeDetails}
                  />
                ))}
              </div>
            )}

            {tab === 'hardest' && hardest && (
              <div role="tabpanel" id="panel-hardest" aria-labelledby="tab-hardest" class="stack">
                {hardest.finishedTries === 0 ? (
                  <p class="soft">No finished tries yet. Scores appear when a student finishes.</p>
                ) : (
                  <>
                    {hardest.finishedTries < 5 && (
                      <p class="soft">Only {hardest.finishedTries} finished {hardest.finishedTries === 1 ? 'try' : 'tries'} so far, so the percentages can still change a lot.</p>
                    )}
                    {hardest.ranked.length > 0 ? (
                      <ol class="hardest-list">
                        {hardest.ranked.map((q, i) => (
                          <li key={q.index} class="hardest-row">
                            <span class="visually-hidden">
                              Hardest {i + 1}: question {q.index + 1}, {q.title}, {q.conceptTitle}, {q.right} of {q.seen} correct, {q.percent} percent.
                            </span>
                            <span class="hardest-rank" aria-hidden="true">{i + 1}</span>
                            <span class="hardest-main" aria-hidden="true">
                              <span class="hardest-title">Question {q.index + 1}: <span dir="auto">{q.title}</span></span>
                              <span class="hardest-sub"><span class="chip">{q.conceptTitle}</span> {q.right} of {q.seen} correct ({q.percent}%)</span>
                              <span class="concept-bar"><span style={`--fill: ${q.percent ?? 0}%`} /></span>
                            </span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p class="soft">No question has been in 5 finished tries yet, so none can be ranked.</p>
                    )}
                    {hardest.notEnough.length > 0 && (
                      <div class="stack tight">
                        <h3>Not enough tries yet</h3>
                        <p class="small soft">These questions have been in fewer than 5 finished tries.</p>
                        <ul class="hardest-list">
                          {hardest.notEnough.map((q) => (
                            <li key={q.index} class="hardest-row plain">
                              <span class="hardest-main">
                                <span class="hardest-title">Question {q.index + 1}: <span dir="auto">{q.title}</span></span>
                                <span class="hardest-sub"><span class="chip">{q.conceptTitle}</span> {q.right} of {q.seen} correct ({q.percent}%)</span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {hardest.notDrawn.length > 0 && (
                      <div class="stack tight">
                        <h3>Not tried yet</h3>
                        <ul class="hardest-list">
                          {hardest.notDrawn.map((q) => (
                            <li key={q.index} class="hardest-row plain">
                              <span class="hardest-main">
                                <span class="hardest-title">Question {q.index + 1}: <span dir="auto">{q.title}</span></span>
                                <span class="hardest-sub"><span class="chip">{q.conceptTitle}</span></span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        </>
      )}

      {confirm?.kind === 'merge' && (
        <Dialog title="Merge nicknames?" confirmLabel="Merge nicknames" confirmVariant="danger" onCancel={() => setConfirm(null)} onConfirm={() => apply(confirm)}>
          <p>Move every try of <strong dir="auto">{withCount(confirm.from)}</strong> into <strong dir="auto">{withCount(confirm.into)}</strong>.</p>
          <p>This cannot be undone.</p>
        </Dialog>
      )}
      {confirm?.kind === 'deleteNickname' && (
        <Dialog title="Delete this nickname's tries?" confirmLabel="Delete tries" confirmVariant="danger" onCancel={() => setConfirm(null)} onConfirm={() => apply(confirm)}>
          <p>Delete every try of <strong dir="auto">{withCount(confirm.group)}</strong> in this quiz.</p>
          <p>This cannot be undone.</p>
        </Dialog>
      )}
      {confirm?.kind === 'deleteTry' && (
        <Dialog title="Delete this try?" confirmLabel="Delete try" confirmVariant="danger" onCancel={() => setConfirm(null)} onConfirm={() => apply(confirm)}>
          <p>Try {confirm.number} of <strong dir="auto">{confirm.group.nickname}</strong>, started {when(confirm.record.startedAt)}.</p>
          <p>This cannot be undone.</p>
        </Dialog>
      )}
    </div>
  );
}
