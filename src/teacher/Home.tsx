import { useEffect, useRef, useState } from 'preact/hooks';
import {
  closingSoon, dashboardCards, dashboardStats, filterLinks, HELP_DEFINITION,
  type DashboardQuiz, type DashboardStats, type LinkStatusFilter,
} from '../data/dashboard';
import type { AppError } from '../data/errors';
import { tryStatus } from '../data/results';
import { getQuiz, loadDashboard } from '../data/teacher';
import type { HardestQuiz as HardestQuizType, QuizDetail as QuizDetailType, QuizFacts } from './HomePanels';
import { STAR_RULE } from '../quiz/stars';
import { Icon } from '../ui/icons';
import { useErrorCheck, when, whenWithSeconds, type TeacherPageProps } from './access';
import { quizLink } from './linkForm';
import { COPIED, copyLink, ShowLink } from './QuizActions';
import { handOffResults } from './resultsHandoff';

export const INCOMPLETE = 'Some results could not be loaded. Press Refresh to load them again.';

/** A lazy part of the page failed to load: say so, with a way to try again. */
const LoadFailed = ({ text, onRetry }: { text: string; onRetry: () => void }) => (
  <div class="stack tight">
    <p role="alert" class="message error"><Icon name="alert" /><span>{text}</span></p>
    <div class="row"><button type="button" class="btn" onClick={onRetry}>Try again</button></div>
  </div>
);

type Loaded = { stats: DashboardStats; quizzes: DashboardQuiz[]; loadedAt: Date };
type State = { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; data: Loaded; refreshError?: AppError };

/** The first teacher page: numbers about the teacher's own quizzes. Loads when opened and with Refresh. */
export function Home({ person }: TeacherPageProps) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [facts, setFacts] = useState<Map<string, QuizFacts>>(new Map());
  const [copied, setCopied] = useState<{ id: string; ok: boolean } | null>(null);
  const [shownLink, setShownLink] = useState<string | null>(null);
  const [linkSearch, setLinkSearch] = useState('');
  const [linkStatus, setLinkStatus] = useState<LinkStatusFilter>('open');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [Detail, setDetail] = useState<typeof QuizDetailType | null>(null);
  const [Hardest, setHardest] = useState<typeof HardestQuizType | null>(null);
  const [panelsFailed, setPanelsFailed] = useState(false);
  const loadPanels = () => {
    setPanelsFailed(false);
    import('./HomePanels').then((m) => {
      setDetail(() => m.QuizDetail);
      setHardest(() => m.HardestQuiz);
    }, () => setPanelsFailed(true));
  };
  useEffect(loadPanels, []);
  const detailBtns = useRef(new Map<string, HTMLButtonElement>());
  const showBtns = useRef(new Map<string, HTMLButtonElement>());
  const run = useRef(0);
  const checkError = useErrorCheck();

  /** Section titles, changing-value flags and time limits for the open quizzes (for hardest rows and In progress). */
  const loadFacts = async (quizzes: DashboardQuiz[], n: number) => {
    const open = quizzes.filter((q) => q.open);
    const settled = await Promise.allSettled(open.map((q) => getQuiz(q.id)));
    if (n !== run.current) return;
    const next = new Map<string, QuizFacts>();
    settled.forEach((r, i) => {
      if (r.status !== 'fulfilled') return;
      const quiz = r.value;
      next.set(open[i]!.id, {
        limitMinutes: quiz.timeLimitMinutes,
        sections: quiz.content.sections.flatMap((s) => s.questions.map(() => s.title)),
        generated: quiz.content.sections.flatMap((s) => s.questions.map((q) => q.kind === 'generated')),
      });
    });
    setFacts(next);
  };

  const load = async () => {
    const n = ++run.current;
    setRefreshing(true);
    try {
      const quizzes = await loadDashboard(person.uid);
      if (n !== run.current) return;
      setState({ kind: 'ready', data: { stats: dashboardStats(quizzes, Date.now()), quizzes, loadedAt: new Date() } });
      void loadFacts(quizzes, n);
    } catch (e) {
      if (n !== run.current) return;
      const error = checkError(e);
      // A failed Refresh keeps the last good numbers on screen; only the first load shows the error page.
      setState((s) => (s.kind === 'ready' ? { ...s, refreshError: error } : { kind: 'error', error }));
    } finally {
      if (n === run.current) setRefreshing(false);
    }
  };
  useEffect(() => {
    void load();
  }, [person.uid]);

  const head = (
    <div class="row between">
      <div class="row quick-actions" aria-label="Quick actions">
        <a class="btn" href="#create">Create link</a>
        <a class="btn alt" href="#results">See results</a>
        <a class="btn alt" href="#add">Add question</a>
      </div>
      <div class="row">
        <span role="status" class="small soft">
          {refreshing ? 'Loading…' : state.kind === 'ready' ? `Loaded ${whenWithSeconds(state.data.loadedAt)}` : ''}
        </span>
        <button type="button" class="btn alt small-btn" disabled={refreshing} onClick={() => void load()}>
          <Icon name="refresh" /> Refresh
        </button>
      </div>
    </div>
  );

  if (state.kind !== 'ready') {
    return (
      <div class="stack">
        {head}
        <section class="panel stack">
          {state.kind === 'loading'
            ? <p class="soft">Loading your quizzes…</p>
            : (
              <>
                <p role="alert" class="message error"><Icon name="alert" /><span>{state.error.message}</span></p>
                <div class="row"><button type="button" class="btn" disabled={refreshing} onClick={() => void load()}>Try again</button></div>
              </>
            )}
        </section>
      </div>
    );
  }
  const { stats, quizzes } = state.data;
  if (quizzes.length === 0) {
    return (
      <div class="stack">
        {head}
        <section class="panel stack">
          <div class="empty-state">
            <Icon name="quizzes" />
            <p>You have no quiz links yet.</p>
            <p class="soft">Create a quiz link to share with your students.</p>
            <div class="row"><a class="btn" href="#create">Create link</a></div>
          </div>
        </section>
      </div>
    );
  }
  const names = new Map(quizzes.map((q) => [q.id, q.name]));
  const final = stats.complete;
  // In progress needs each quiz's time limit; until the facts load, unfinished keeps its old meaning.
  const now = state.data.loadedAt;
  let inProgress: number | null = null;
  if (quizzes.filter((q) => q.open).every((q) => facts.has(q.id) || q.tries.every((t) => t.status === 'finished'))) {
    inProgress = 0;
    for (const q of quizzes) {
      const f = facts.get(q.id);
      if (!f) continue;
      inProgress += q.tries.filter((t) => tryStatus(t, f.limitMinutes, now) === 'inProgress').length;
    }
  }
  const unfinished = inProgress === null ? stats.unfinished : stats.unfinished - inProgress;
  const overview: [string, string, string][] = [
    ['Active links', String(stats.openQuizzes), 'Students can start these'],
    ['Tries today', String(stats.triesToday), 'Started today on open links (your local time)'],
    ['Average best score', stats.averageBestPercent === null ? '-' : `${stats.averageBestPercent}%`, 'Best try of each nickname'],
    ['Nicknames needing help', String(stats.needingHelp.length), stats.needingHelp.length > 0 ? 'See the list below' : 'None right now'],
  ];
  const cards: [string, string, string][] = [
    ['Closed links', String(stats.closedQuizzes), 'Students cannot start these'],
    ['Tries (last 7 days)', String(stats.triesLast7Days), 'Started in the last 7 days'],
    ['Finished tries', String(stats.finished), 'Tries students finished'],
    ['In progress', inProgress === null ? '…' : String(inProgress), 'Started, time not up yet'],
    ['Unfinished tries', String(unfinished), inProgress === null ? 'Started but not finished' : 'Started, time ran out'],
  ];
  const hardest = stats.hardest.filter((h) => h.questions.length > 0);
  const linkCards = dashboardCards(quizzes);
  const cardById = new Map(linkCards.map((c) => [c.id, c]));
  const closedCount = quizzes.filter((q) => !q.open).length;
  const shownLinks = filterLinks(quizzes, linkSearch, linkStatus);
  const detail = detailId ? quizzes.find((q) => q.id === detailId) : undefined;
  const closeDetail = () => {
    const id = detailId;
    setDetailId(null);
    if (id) requestAnimationFrame(() => detailBtns.current.get(id)?.focus());
  };

  const copy = async (q: DashboardQuiz) => {
    const ok = await copyLink(quizLink(q.id, window.location.href), () => undefined);
    setCopied({ id: q.id, ok });
  };

  return (
    <div class="stack">
      {head}
      {state.refreshError && (
        <div class="stack tight">
          <p role="alert" class="message error"><Icon name="alert" /><span>{state.refreshError.message}</span></p>
          <div class="row"><button type="button" class="btn" disabled={refreshing} onClick={() => void load()}>Try again</button></div>
        </div>
      )}
      {!final && <p role="alert" class="message"><Icon name="alert" /> {INCOMPLETE}</p>}

      <section class="panel stack" aria-labelledby="home-overview">
        <h2 id="home-overview">At a glance</h2>
        <dl class="snapshot-grid overview-grid">
          {overview.map(([label, value, sub]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}{!final && <span class="small soft not-final"> Not final</span>}</dd>
              <dd class="stat-sub">{sub}</dd>
            </div>
          ))}
        </dl>
        <details class="help-tip">
          <summary>Who needs help?</summary>
          <p class="small soft">{HELP_DEFINITION}</p>
        </details>
        {stats.needingHelp.length > 0 ? (
          <div class="stack tight">
            <h3>Nicknames needing help</h3>
            <ul class="item-list help-list">
              {stats.needingHelp.slice(0, 10).map((h) => (
                <li key={`${h.quizId}-${h.nickname}`}>
                  <span class="grow">
                    <span dir="auto">{h.nickname}</span>{' '}
                    <span class="small soft">in <span dir="auto">{h.quizName}</span> · {h.reason}</span>
                  </span>
                  <a class="btn alt small-btn" href="#results" aria-label={`See results: ${h.quizName}`} onClick={() => handOffResults(h.quizId)}>See results</a>
                </li>
              ))}
            </ul>
            {stats.needingHelp.length > 10 && (
              <p class="small soft">And {stats.needingHelp.length - 10} more. Open a link's results to see every nickname.</p>
            )}
          </div>
        ) : (
          <p class="soft">{final ? 'No nickname needs help right now.' : 'No nickname needs help in the tries loaded so far.'}</p>
        )}
      </section>

      {detail && (Detail === null ? (panelsFailed ? (
        <section class="panel stack"><LoadFailed text="The link details could not be loaded. Check your internet, then try again." onRetry={loadPanels} /></section>
      ) : (
        <section class="panel stack"><p class="soft" role="status">Loading the link details…</p></section>
      )) : (
        <Detail
          key={detail.id} quiz={detail} card={cardById.get(detail.id)}
          copied={copied?.id === detail.id ? copied.ok : null}
          onCopy={() => void copy(detail)} onClose={closeDetail}
        />
      ))}

      <section class="panel stack" aria-labelledby="home-open-links">
        <h2 id="home-open-links">Your open quiz links</h2>
        <div class="form-grid">
          <div class="stack tight">
            <label for="home-link-search">Search links</label>
            <input id="home-link-search" type="text" dir="auto" value={linkSearch} placeholder="Type part of a link name"
              onInput={(e) => setLinkSearch(e.currentTarget.value)} />
          </div>
          <div class="stack tight">
            <label for="home-link-status">Show</label>
            <select id="home-link-status" value={linkStatus} onChange={(e) => setLinkStatus(e.currentTarget.value as LinkStatusFilter)}>
              <option value="open">Open links</option>
              <option value="all">All links</option>
              <option value="closed">Closed links</option>
            </select>
          </div>
        </div>
        <p class="small soft" role="status">Showing {shownLinks.length} of {quizzes.length} links.</p>
        {shownLinks.length === 0 ? (
          linkSearch.trim() !== '' ? (
            <div class="stack tight">
              <p class="soft">No link matches \u201c{linkSearch.trim()}\u201d.</p>
              <div class="row"><button type="button" class="btn alt" onClick={() => setLinkSearch('')}>Clear search</button></div>
            </div>
          ) : linkStatus === 'open' ? (
            <div class="stack tight">
              <p class="soft">No open quiz links. Students cannot start a closed link.</p>
              <div class="row">
                <a class="btn" href="#create">Create link</a>
                {closedCount > 0 && <button type="button" class="btn alt" onClick={() => setLinkStatus('closed')}>See closed links</button>}
              </div>
            </div>
          ) : (
            <div class="stack tight">
              <p class="soft">No closed quiz links.</p>
              <div class="row"><button type="button" class="btn alt" onClick={() => setLinkStatus('open')}>See open links</button></div>
            </div>
          )
        ) : (
          <ul class="card-list link-cards">
            {shownLinks.map((q) => {
              const c = cardById.get(q.id);
              return (
                <li key={q.id} class="stack tight quiz-card">
                  <div class="row between">
                    <h3 dir="auto">{q.name}</h3>
                    <span class="row">
                      {q.open && closingSoon(q.closesAt, now.getTime()) && <span class="chip warn">Closes soon</span>}
                      <span class={`chip ${q.open ? 'open' : 'closed'}`}>{q.open ? 'Open' : 'Closed'}</span>
                    </span>
                  </div>
                  {c ? (
                    <>
                      {!c.complete && <p class="small soft">Not final — some tries could not be loaded.</p>}
                      <p class="small soft">
                        {c.students} {c.students === 1 ? 'student' : 'students'} · {c.finishedTries} finished {c.finishedTries === 1 ? 'try' : 'tries'}
                      </p>
                      {c.averageBestPercent !== null && <p class="small soft">Average best score {c.averageBestPercent}%</p>}
                      {c.weakest && <p class="small soft">Weakest concept: {c.weakest.title} ({c.weakest.percent}%{c.weakest.lowEvidence ? ', fewer than 3 questions' : ''})</p>}
                      <p class="small soft">
                        {c.tries === 0 ? 'No tries yet.'
                          : c.finishedTries === 0 ? 'No finished tries yet.'
                            : `Last try finished ${when(new Date(c.lastFinishedAt!))}`}
                        {c.closesAt !== null && <> · Closes {when(new Date(c.closesAt))}</>}
                      </p>
                    </>
                  ) : (
                    <p class="small soft">Created {when(new Date(q.createdAt))}. Open its results to see its tries.</p>
                  )}
                  <div class="row">
                    <a class="btn small-btn" href="#results" aria-label={`See results: ${q.name}`} onClick={() => handOffResults(q.id)}>See results</a>
                    <button type="button" class="btn alt small-btn" aria-label={`Quiz details: ${q.name}`}
                      ref={(el) => { if (el) detailBtns.current.set(q.id, el); else detailBtns.current.delete(q.id); }}
                      onClick={() => setDetailId(q.id)}>Quiz details</button>
                    <button type="button" class="btn alt small-btn" aria-label={`Copy link: ${q.name}`}
                      onClick={() => void copy(q)}>Copy link</button>
                    <button
                      type="button" class="btn alt small-btn" aria-label={`Show link: ${q.name}`} aria-expanded={shownLink === q.id}
                      ref={(el) => { if (el) showBtns.current.set(q.id, el); else showBtns.current.delete(q.id); }}
                      onClick={() => setShownLink((now) => (now === q.id ? null : q.id))}
                    >
                      Show link
                    </button>
                  </div>
                  {copied?.id === q.id && <span role="status" class="small soft">{copied.ok ? COPIED : 'Copying did not work. Copy the link from the Create link page.'}</span>}
                  {shownLink === q.id && (
                    <ShowLink
                      name={q.name} id={q.id} open={q.open}
                      onClose={() => {
                        setShownLink(null);
                        requestAnimationFrame(() => showBtns.current.get(q.id)?.focus());
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {linkStatus === 'open' && closedCount > 0 && (
          <p class="small soft">
            {closedCount === 1 ? '1 closed link. See it on the Create link page.' : `${closedCount} closed links. See them on the Create link page.`}
          </p>
        )}
      </section>

      <section class="panel stack" aria-labelledby="home-numbers">
        <h2 id="home-numbers">Your quiz links</h2>
        <dl class="stats">
          {cards.map(([label, value, sub]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}{!final && <span class="small soft not-final"> Not final</span>}</dd>
              <dd class="stat-sub">{sub}</dd>
            </div>
          ))}
        </dl>
        <p class="small soft">
          Tries: open quizzes only. Results are for practice, not official grades.
        </p>
      </section>

      <section class="panel stack" aria-labelledby="home-recent">
        <h2 id="home-recent">Recent tries</h2>
        <p class="small soft">{STAR_RULE}</p>
        {stats.recent.length === 0 ? (
          <div class="empty-state">
            <Icon name="results" />
            <p class="soft">No finished tries in open quizzes yet. Share a link with your students to get started.</p>
            <div class="row"><a class="btn alt" href="#create">Create link</a></div>
          </div>
        ) : (
          <div class="table-scroll" role="region" aria-label="Recent tries table" tabIndex={0}>
            <table class="data-table card-rows" role="table">
              <thead role="rowgroup">
                <tr role="row"><th scope="col" role="columnheader">Quiz</th><th scope="col" role="columnheader">Nickname</th><th scope="col" role="columnheader">Score</th><th scope="col" role="columnheader">Stars</th><th scope="col" role="columnheader">Finished</th><th scope="col" role="columnheader">Results</th></tr>
              </thead>
              <tbody role="rowgroup">
                {stats.recent.map((r, i) => (
                  <tr key={`${r.quizId}-${i}`} class="clickable-row" role="row" onClick={() => { handOffResults(r.quizId); window.location.hash = '#results'; }}>
                    <td role="cell" data-label="Quiz" dir="auto">{r.quizName}</td>
                    <td role="cell" data-label="Nickname" dir="auto">{r.nickname}</td>
                    <td role="cell" data-label="Score" class="num">{r.total} / {r.questionCount}</td>
                    <td role="cell" data-label="Stars" class="num">{r.stars}</td>
                    <td role="cell" data-label="Finished">{when(new Date(r.finishedAt))}</td>
                    <td role="cell" data-label="Results">
                      <a class="btn alt small-btn" href="#results" aria-label={`Results: ${r.quizName}`}
                        onClick={(e) => { e.stopPropagation(); handOffResults(r.quizId); }}>Results</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section class="panel stack" aria-labelledby="home-hardest">
        <h2 id="home-hardest">Hardest questions</h2>
        <p class="small soft">The 3 questions with the fewest correct answers, in open quizzes with 5 or more finished tries.</p>
        {hardest.length === 0 ? (
          <p class="soft">None yet.</p>
        ) : Hardest === null ? (panelsFailed ? (
          <LoadFailed text="The hardest questions could not be loaded. Check your internet, then try again." onRetry={loadPanels} />
        ) : (
          <p class="soft" role="status">Loading the hardest questions…</p>
        )) : hardest.map((h) => (
          <Hardest
            key={h.quizId} quizId={h.quizId} name={names.get(h.quizId) ?? ''} questions={h.questions}
            quiz={quizzes.find((q) => q.id === h.quizId)} facts={facts.get(h.quizId)}
          />
        ))}
      </section>
    </div>
  );
}

