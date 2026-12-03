import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { csvFileName, nicknamesCsv, triesCsv } from '../data/csv';
import type { AppError } from '../data/errors';
import { conceptStats, filterGroups, needsPracticeDetail, questionStats, sortGroups, summarizeResults, type GroupSort } from '../data/results';
import { isWeak } from '../quiz/concepts';
import type { AttemptRecord, NicknameGroup } from '../data/schema';
import {
  deleteNickname, deleteTry, getQuiz, listQuizzes, loadTries, mergeNickname, TRY_GROUP, TRY_STOP,
  type Quiz, type QuizSummary,
} from '../data/teacher';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { useErrorCheck, when, whenWithSeconds, type TeacherPageProps } from './access';
import { stoppedChange } from './changeNotes';
import { handOffDuplicate } from './CreateQuiz';
import { LiveMessages, type Note } from './LiveMessages';
import { NicknameDetails, scoreOf, withCount } from './NicknameDetails';
import { DELETED, QuizActions, type QuizChange } from './QuizActions';
import { takeResultsHandoff } from './resultsHandoff';

export const PRACTICE_ONLY = 'Results are for practice, not official grades.';
export const DELETE_REMINDER = 'Delete the results at the end of the course.';

type ListState = { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; quizzes: QuizSummary[] };
/**
 * The loaded tries of one quiz. `after` is where the next group starts and `more` says there may be one.
 * Loading stops at `stopAt` tries (2,000 at first; each "Load the next 500 tries" adds 500).
 */
type Data = {
  quizId: string; quiz: Quiz; records: AttemptRecord[]; after?: unknown; more: boolean; stopAt: number;
  error: AppError | null; loadedAt: Date;
};
type ResultsState = { kind: 'none' } | { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; data: Data };
type Change =
  | { kind: 'merge'; from: NicknameGroup; into: NicknameGroup }
  | { kind: 'deleteNickname'; group: NicknameGroup }
  | { kind: 'deleteTry'; group: NicknameGroup; record: AttemptRecord; number: number };

/** Saves text as a file on this device. Nothing is uploaded. */
function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const decimal = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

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

  /** Loads groups of tries until there are no more or `stopAt` is reached. Replies for another quiz are ignored. */
  const fill = async (n: number, base: Data): Promise<void> => {
    const d: Data = { ...base, records: [...base.records], error: null };
    try {
      while (d.more && d.records.length < d.stopAt) {
        const page = await loadTries(d.quizId, d.after, Math.min(TRY_GROUP, d.stopAt - d.records.length));
        if (n !== run.current || chosenRef.current !== d.quizId) return;
        d.records.push(...page.records);
        d.after = page.next;
        d.more = page.next !== undefined;
        setLoadedCount(d.records.length);
      }
    } catch (e) {
      if (n !== run.current || chosenRef.current !== d.quizId) return;
      d.error = checkError(e);
    }
    d.loadedAt = new Date();
    setState({ kind: 'ready', data: d });
  };

  /** Loads the quiz and its tries from the start. `quiet` keeps the shown results until the new ones arrive. */
  const loadResults = async (quizId: string, quiet = false): Promise<void> => {
    const n = ++run.current;
    if (!quiet) setState({ kind: 'loading' });
    setLoadedCount(0);
    setLoadingMore(true);
    try {
      const quiz = await getQuiz(quizId);
      if (n !== run.current || chosenRef.current !== quizId) return;
      await fill(n, { quizId, quiz, records: [], more: true, stopAt: TRY_STOP, error: null, loadedAt: new Date() });
    } catch (e) {
      if (n === run.current && chosenRef.current === quizId) setState({ kind: 'error', error: checkError(e) });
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
  const questions = useMemo(() => {
    if (!data) return [];
    const list = data.quiz.content.sections.flatMap((s) => s.questions.map((q) => ({ title: q.title, section: s.title })));
    const stats = questionStats(data.records, list.length);
    return list.map((q, i) => ({ ...q, ...stats[i]! }));
  }, [data]);
  // The class score per concept, weakest first: the same concepts students see on their results.
  const concepts = useMemo(() => {
    if (!data) return [];
    const content = data.quiz.content.sections.flatMap((s) => s.questions.map((q) => ({
      templateId: q.kind === 'generated' ? q.templateId : undefined,
    })));
    return conceptStats(data.records, content);
  }, [data]);

  /** Makes a change, then loads the results again. Only what Firebase confirmed is shown. */
  const apply = (change: Change) => {
    setConfirm(null);
    if (busy || !data) return;
    const quizId = data.quizId;
    setBusy(true);
    setNote(null);
    setResume(null);
    setProgress(change.kind === 'merge' ? 'Merging...' : 'Deleting...');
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
        await loadResults(quizId, true);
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
        await loadResults(quizId, true);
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
      <div class="row between">
        <span role="status" class="small soft">
          {loadingMore ? `Loaded ${loadedCount ?? 0} tries…` : data ? `Loaded ${whenWithSeconds(data.loadedAt)}` : ''}
        </span>
        <div class="row">
          <button type="button" class="btn alt small-btn" disabled={!downloadable} title={noTries ? 'No tries yet' : undefined}
            aria-describedby={noTries ? 'results-csv-hint' : undefined} onClick={() => data && download(
            csvFileName(data.quiz.name, 'tries', new Date()),
            // Downloads always read the summary in its own order, never the sorted or filtered list shown.
            triesCsv(data.quiz.name, sections.map((s) => ({ id: s.id, name: s.title })), questions.map((q) => q.title), summary!.groups.flatMap((g) => g.records), undefined,
              { limitMinutes: data.quiz.timeLimitMinutes, now: data.loadedAt }),
          )}>Download tries CSV</button>
          <button type="button" class="btn alt small-btn" disabled={!downloadable} title={noTries ? 'No tries yet' : undefined}
            aria-describedby={noTries ? 'results-csv-hint' : undefined} onClick={() => data && download(
            csvFileName(data.quiz.name, 'nicknames', new Date()),
            nicknamesCsv(summary!, sections.map((s) => ({ id: s.id, name: s.title }))),
          )}>Download nicknames CSV</button>
          <button type="button" class="btn alt small-btn" disabled={loadingMore || busy} onClick={refresh}>
            <Icon name="refresh" /> Refresh
          </button>
        </div>
      </div>
      {noTries && <p id="results-csv-hint" class="small soft">No tries yet, so there is nothing to download.</p>}
    </div>
  );

  if (list.kind === 'loading') return <section class="panel"><p class="soft">Loading your quizzes...</p></section>;
  if (list.kind === 'error') {
    return (
      <section class="panel stack">
        <p role="alert" class="message error"><Icon name="alert" /><span>{list.error.message}</span></p>
        <div class="row"><button type="button" class="btn" onClick={() => void loadList(false)}>Try again</button></div>
      </section>
    );
  }
  const current = list.quizzes.find((q) => q.id === chosen);
  const group = summary?.groups.find((g) => g.key === open);
  const perTry = data?.quiz.questionsPerTry ?? 0;
  const visibleGroups = summary ? filterGroups(sortGroups(summary.groups, sort), search) : [];
  const contentQuestions = data
    ? data.quiz.content.sections.flatMap((s) => s.questions.map((q) => ({
      title: q.title, templateId: q.kind === 'generated' ? q.templateId : undefined,
    })))
    : [];
  const closeDetails = () => {
    const key = open;
    setOpen(null);
    if (key) requestAnimationFrame(() => showTriesBtns.current.get(key)?.focus());
  };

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
        {state.kind === 'loading' && <p class="soft">Loading the results...</p>}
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

      {data && complete && summary && data.records.length > 0 && (
        <>
          <section class="panel stack" aria-labelledby="results-summary">
            <h2 id="results-summary">Summary</h2>
            <dl class="stats">
              <div><dt>Nicknames</dt><dd>{summary.nicknames}</dd></div>
              <div><dt>Finished tries</dt><dd>{summary.finishedTries}</dd></div>
              <div><dt>Unfinished tries</dt><dd>{summary.unfinishedTries}</dd></div>
              <div><dt>In progress</dt><dd>{summary.inProgressTries}</dd></div>
              <div>
                <dt>Average best score</dt>
                <dd>{summary.averageBest === null || perTry <= 0 ? '-'
                  : `${decimal(summary.averageBest)} / ${perTry} (${Math.round((summary.averageBest / perTry) * 100)}%)`}</dd>
              </div>
            </dl>
            <p class="small soft">
              Each try has {perTry} {perTry === 1 ? 'question' : 'questions'}.
            </p>
            {concepts.length > 0 && (
              <section class="stack tight concept-card" aria-labelledby="results-concepts">
                <h3 id="results-concepts">Concepts</h3>
                <p class="small soft">Weakest first. From finished tries.</p>
                <ul class="concept-list">
                  {concepts.map((c) => (
                    <li key={c.id} class={`concept-row${isWeak(c) ? ' weak' : ''}`} data-concept={c.id}>
                      <span class="visually-hidden">{c.title}, {c.right} of {c.total}, {c.percent} percent{isWeak(c) ? '. Needs practice.' : '.'}</span>
                      <span class="concept-name" aria-hidden="true">{c.title}</span>
                      <span class="concept-count" aria-hidden="true">{c.right} of {c.total} · {c.percent}%</span>
                      {isWeak(c) && <span class="concept-weak" aria-hidden="true">Needs practice</span>}
                      <span class="concept-bar" aria-hidden="true"><span style={`--fill: ${c.percent}%`} /></span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </section>

          <section class="panel stack" aria-labelledby="results-nicknames">
            <h2 id="results-nicknames">Nicknames</h2>
            <p class="small soft">
              Finished: completed. In progress: started, time not up yet. Unfinished: started, time ran out.
              Stars are total stars (0-3 per finished try).
            </p>
            <div class="form-grid">
              <div class="stack tight">
                <label for="results-sort">Sort by</label>
                <select id="results-sort" value={sort} onChange={(e) => setSort(e.currentTarget.value as GroupSort)}>
                  <option value="lastActive">Last active</option>
                  <option value="bestAsc">Best score (low to high)</option>
                  <option value="nickname">Nickname A-Z</option>
                </select>
              </div>
              <div class="stack tight">
                <label for="results-search">Search nicknames</label>
                <input id="results-search" type="text" dir="auto" value={search} placeholder="Type part of a nickname"
                  onInput={(e) => setSearch(e.currentTarget.value)} />
              </div>
            </div>
            {search.trim() !== '' && (
              <p class="small soft" role="status">Showing {visibleGroups.length} of {summary.groups.length} nicknames.</p>
            )}
            {visibleGroups.length === 0 ? (
              <p class="soft">No nicknames match this search.</p>
            ) : (
            <div class="table-scroll" role="region" aria-label="Nicknames table" tabIndex={0}>
              <table class="data-table sticky-first card-rows" role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader">Nickname</th><th scope="col" role="columnheader">Tries</th><th scope="col" role="columnheader">Finished</th><th scope="col" role="columnheader">Unfinished</th>
                    <th scope="col" role="columnheader">In progress</th><th scope="col" role="columnheader">Best</th><th scope="col" role="columnheader">Latest</th><th scope="col" role="columnheader">Needs practice</th>
                    <th scope="col" role="columnheader">Stars</th><th scope="col" role="columnheader">Last active</th><th scope="col" role="columnheader">Details</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {visibleGroups.map((g) => {
                    const finished = g.records.filter((r) => r.status === 'finished');
                    const best = finished.find((r) => (r.totalScore ?? 0) === g.best);
                    const detail = needsPracticeDetail(g.records, sections.map((s) => s.id));
                    const weakest = detail[0];
                    const next = detail[1];
                    const titleOf = (id: string) => sections.find((s) => s.id === id)?.title ?? id;
                    return (
                      <tr key={g.key} role="row">
                        <td role="cell" data-label="Nickname" dir="auto">{g.nickname}</td>
                        <td role="cell" data-label="Tries" class="num">{g.tries}</td>
                        <td role="cell" data-label="Finished" class="num">{g.finished}</td>
                        <td role="cell" data-label="Unfinished" class="num">{g.unfinished}</td>
                        <td role="cell" data-label="In progress" class="num">{g.inProgress}</td>
                        <td role="cell" data-label="Best" class="num">{scoreOf(best)}</td>
                        <td role="cell" data-label="Latest" class="num">{scoreOf(finished.at(-1))}</td>
                        <td role="cell" data-label="Needs practice" dir="auto" class="wrap">
                          {g.needsPractice === null ? '-' : g.needsPractice === 'none' || !weakest ? 'None' : (
                            <>
                              <span>{titleOf(weakest.id)} {weakest.earned}/{weakest.possible} · {weakest.percent}%</span>
                              {next && next.earned < next.possible && (
                                <details class="next-weakest">
                                  <summary>Next weakest: {titleOf(next.id)} {next.earned}/{next.possible} · {next.percent}%</summary>
                                  <span class="small soft">The second-weakest section in finished tries.</span>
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
                            onClick={() => (open === g.key ? closeDetails() : setOpen(g.key))}>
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
          </section>

          {group && (
            <NicknameDetails
              group={group} groups={summary.groups} sections={sections} questions={contentQuestions}
              limitMinutes={data.quiz.timeLimitMinutes} now={data.loadedAt} busy={busy}
              onDeleteTry={(record, number) => setConfirm({ kind: 'deleteTry', group, record, number })}
              onDeleteAll={() => setConfirm({ kind: 'deleteNickname', group })}
              onMerge={(into) => setConfirm({ kind: 'merge', from: group, into })}
              onClose={closeDetails}
            />
          )}

          <section class="panel stack" aria-labelledby="results-questions">
            <h2 id="results-questions">Questions</h2>
            <div class="table-scroll" role="region" aria-label="Questions table, scroll sideways" tabIndex={0}>
              <table class="data-table">
                <thead>
                  <tr><th scope="col">#</th><th scope="col">Question</th><th scope="col">Section</th><th scope="col">Finished tries with it</th><th scope="col">Correct</th></tr>
                </thead>
                <tbody>
                  {questions.map((q, i) => (
                    <tr key={i}>
                      <td class="num">{i + 1}</td>
                      <td dir="auto">{q.title}</td>
                      <td dir="auto" class="wrap">{q.section}</td>
                      <td class="num">{q.seen}</td>
                      <td class="num">{q.percent === null ? '-' : `${q.percent}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
