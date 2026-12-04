import { useEffect, useRef, useState } from 'preact/hooks';
import { dashboardCards, dashboardStats, type DashboardQuiz, type DashboardStats } from '../data/dashboard';
import type { AppError } from '../data/errors';
import { resultFor, tryStatus } from '../data/results';
import type { Answer } from '../data/schema';
import { getQuiz, loadDashboard } from '../data/teacher';
import { createAttempt } from '../quiz/attempt';
import { cryptoRng } from '../quiz/random';
import { AnswerView } from '../ui/AnswerView';
import { sharedViewBox } from '../ui/drawings';
import { Explanation } from '../ui/Explanation';
import { Icon } from '../ui/icons';
import { Question } from '../ui/Question';
import { correctAnswer } from '../ui/shownAnswer';
import { useErrorCheck, when, whenWithSeconds, type TeacherPageProps } from './access';
import { quizLink } from './linkForm';
import { COPIED, copyLink, ShowLink } from './QuizActions';
import { handOffResults } from './resultsHandoff';

export const INCOMPLETE = 'Some results could not be loaded. Try Refresh.';

type Loaded = { stats: DashboardStats; quizzes: DashboardQuiz[]; loadedAt: Date };
type State = { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; data: Loaded; refreshError?: AppError };
/** Facts about one open quiz that the dashboard list does not carry, loaded after the page shows. */
type QuizFacts = { limitMinutes: number; sections: string[]; generated: boolean[] };

/** The first teacher page: numbers about the teacher's own quizzes. Loads when opened and with Refresh. */
export function Home({ person }: TeacherPageProps) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [facts, setFacts] = useState<Map<string, QuizFacts>>(new Map());
  const [copied, setCopied] = useState<{ id: string; ok: boolean } | null>(null);
  const [shownLink, setShownLink] = useState<string | null>(null);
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
      <div class="row">
        <a class="btn" href="#create">Create link</a>
        <a class="btn alt" href="#add">Add question</a>
      </div>
      <div class="row">
        <span role="status" class="small soft">
          {refreshing ? 'Loading...' : state.kind === 'ready' ? `Loaded ${whenWithSeconds(state.data.loadedAt)}` : ''}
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
            ? <p class="soft">Loading your quizzes...</p>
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
          <p>You have no quiz links yet.</p>
          <p class="soft">Create a quiz link to share with your students.</p>
          <div class="row"><a class="btn" href="#create">Create link</a></div>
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
  const cards: [string, string, string][] = [
    ['Open quizzes', String(stats.openQuizzes), 'Students can start these'],
    ['Closed quizzes', String(stats.closedQuizzes), 'Students cannot start these'],
    ['Tries (last 7 days)', String(stats.triesLast7Days), 'Started in the last 7 days'],
    ['Finished tries', String(stats.finished), 'Completed tries'],
    ['In progress', inProgress === null ? '…' : String(inProgress), 'Started, time not up yet'],
    ['Unfinished tries', String(unfinished), inProgress === null ? 'Started but not finished' : 'Started, time ran out'],
    ['Average best score', stats.averageBestPercent === null ? '-' : `${stats.averageBestPercent}%`, 'Mean of each nickname\u2019s best'],
  ];
  const hardest = stats.hardest.filter((h) => h.questions.length > 0);
  const linkCards = dashboardCards(quizzes);
  const closedCount = quizzes.filter((q) => !q.open).length;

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

      <section class="panel stack" aria-labelledby="home-open-links">
        <h2 id="home-open-links">Your open quiz links</h2>
        {linkCards.length === 0 ? (
          <p class="soft">No open quiz links.</p>
        ) : (
          <ul class="card-list link-cards">
            {linkCards.map((c) => (
              <li key={c.id} class="stack tight quiz-card">
                <div class="row between">
                  <h3 dir="auto">{c.name}</h3>
                  <span class="chip">Open</span>
                </div>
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
                <div class="row">
                  <a class="btn small-btn" href="#results" aria-label={`See results: ${c.name}`} onClick={() => handOffResults(c.id)}>See results</a>
                  <button type="button" class="btn alt small-btn" aria-label={`Copy link: ${c.name}`}
                    onClick={() => void copy(quizzes.find((q) => q.id === c.id)!)}>Copy link</button>
                  <button
                    type="button" class="btn alt small-btn" aria-label={`Show link: ${c.name}`} aria-expanded={shownLink === c.id}
                    ref={(el) => { if (el) showBtns.current.set(c.id, el); else showBtns.current.delete(c.id); }}
                    onClick={() => setShownLink((now) => (now === c.id ? null : c.id))}
                  >
                    Show link
                  </button>
                </div>
                {copied?.id === c.id && <span role="status" class="small soft">{copied.ok ? COPIED : 'Could not copy the link. Copy it from Create link.'}</span>}
                {shownLink === c.id && (
                  <ShowLink
                    name={c.name} id={c.id} open
                    onClose={() => {
                      setShownLink(null);
                      requestAnimationFrame(() => showBtns.current.get(c.id)?.focus());
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {closedCount > 0 && (
          <p class="small soft">
            {closedCount === 1 ? '1 closed link. See it in Create link.' : `${closedCount} closed links. See them in Create link.`}
          </p>
        )}
      </section>

      <section class="panel stack" aria-labelledby="home-numbers">
        <h2 id="home-numbers">Your quizzes</h2>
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
        {stats.recent.length === 0 ? (
          <p class="soft">No finished tries in open quizzes yet.</p>
        ) : (
          <div class="table-scroll" role="region" aria-label="Recent tries table" tabIndex={0}>
            <table class="data-table card-rows" role="table">
              <thead role="rowgroup">
                <tr role="row"><th scope="col" role="columnheader">Quiz</th><th scope="col" role="columnheader">Nickname</th><th scope="col" role="columnheader">Score</th><th scope="col" role="columnheader">Finished</th><th scope="col" role="columnheader">Results</th></tr>
              </thead>
              <tbody role="rowgroup">
                {stats.recent.map((r, i) => (
                  <tr key={`${r.quizId}-${i}`} class="clickable-row" role="row" onClick={() => { handOffResults(r.quizId); window.location.hash = '#results'; }}>
                    <td role="cell" data-label="Quiz" dir="auto">{r.quizName}</td>
                    <td role="cell" data-label="Nickname" dir="auto">{r.nickname}</td>
                    <td role="cell" data-label="Score" class="num">{r.total} / {r.questionCount}</td>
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
        <p class="small soft">The 3 questions with the lowest percent correct, in open quizzes with 5 or more finished tries.</p>
        {hardest.length === 0 ? (
          <p class="soft">None yet.</p>
        ) : hardest.map((h) => (
          <HardestQuiz
            key={h.quizId} quizId={h.quizId} name={names.get(h.quizId) ?? ''} questions={h.questions}
            quiz={quizzes.find((q) => q.id === h.quizId)} facts={facts.get(h.quizId)}
          />
        ))}
      </section>
    </div>
  );
}

function HardestQuiz({ quizId, name, questions, quiz, facts }: {
  quizId: string; name: string; questions: DashboardStats['hardest'][number]['questions'];
  quiz: DashboardQuiz | undefined; facts: QuizFacts | undefined;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const fraction = (index: number): string => {
    let seen = 0;
    let right = 0;
    for (const t of quiz?.tries ?? []) {
      if (t.status !== 'finished') continue;
      const r = resultFor(t, index);
      if (r === null) continue;
      seen += 1;
      right += r;
    }
    return `${right}/${seen} correct`;
  };
  return (
    <div class="stack tight hardest">
      <h3 dir="auto">{name}</h3>
      <ol class="item-list">
        {questions.map((q) => {
          const label = `Question ${q.index + 1}: ${q.title}`;
          const section = facts?.sections[q.index];
          return (
            <li key={q.index}>
              <span class="grow"><span>Question {q.index + 1}: </span><span dir="auto">{q.title}</span></span>
              <span class="small soft">{section ? <><span dir="auto">{section}</span> · </> : null}{fraction(q.index)}</span>
              <span class="chip">{q.percent}% correct</span>
              <button
                type="button" class="btn alt small-btn" aria-expanded={open === q.index} aria-label={`Preview ${label.charAt(0).toLowerCase()}${label.slice(1)}`}
                onClick={() => setOpen(open === q.index ? null : q.index)}
              >
                {open === q.index ? 'Hide preview' : 'Preview'}
              </button>
            </li>
          );
        })}
      </ol>
      {open !== null && <QuestionPreview key={open} quizId={quizId} index={open} generated={facts?.generated[open]} />}
    </div>
  );
}

/** One question of a saved quiz, as students see it, with its answer. */
function QuestionPreview({ quizId, index, generated }: { quizId: string; index: number; generated: boolean | undefined }) {
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; attempt: ReturnType<typeof createAttempt>; generated: boolean }>({ kind: 'loading' });
  const [answer, setAnswer] = useState<Answer>();
  const checkError = useErrorCheck();
  useEffect(() => {
    let live = true;
    getQuiz(quizId).then((quiz) => {
      let i = index;
      for (const section of quiz.content.sections) {
        if (i < section.questions.length) {
          const def = section.questions[i]!;
          const one = { ...quiz.content, sections: [{ ...section, questions: [def] }] };
          if (live) setState({ kind: 'ready', attempt: createAttempt(one, cryptoRng, undefined, { shuffle: false }), generated: def.kind === 'generated' });
          return;
        }
        i -= section.questions.length;
      }
      if (live) setState({ kind: 'error', message: 'This question is no longer in the quiz.' });
    }).catch((e: unknown) => {
      const err = checkError(e);
      if (live) setState({ kind: 'error', message: err.message });
    });
    return () => {
      live = false;
    };
  }, [quizId, index]);

  if (state.kind === 'loading') return <p class="soft" role="status">Loading the question...</p>;
  if (state.kind === 'error') return <p role="alert" class="message error"><Icon name="alert" /><span>{state.message}</span></p>;
  const question = state.attempt.questions[0]!;
  const viewBox = sharedViewBox(question.choices.flatMap((c) => (c.drawing ? [c.drawing] : [])));
  return (
    <div class="preview stack">
      {(generated ?? state.generated) && <p class="small soft">Values change for each student.</p>}
      <Question question={question} answer={answer} onAnswer={setAnswer} />
      <section class="answer-key" aria-label="Answer">
        <div>
          <div class="answer-title">Correct answer</div>
          <AnswerView answer={correctAnswer(question)} viewBox={viewBox} />
        </div>
        <Explanation lines={question.explanation} />
      </section>
    </div>
  );
}
