import { useEffect, useRef, useState } from 'preact/hooks';
import { dashboardStats, type DashboardQuiz, type DashboardStats } from '../data/dashboard';
import type { AppError } from '../data/errors';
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
import { useErrorCheck, when, type TeacherPageProps } from './access';

export const INCOMPLETE = 'Results are incomplete. Some quizzes or tries could not be loaded, so these numbers are not final.';

type Loaded = { stats: DashboardStats; quizzes: DashboardQuiz[]; loadedAt: Date };
type State = { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; data: Loaded };

/** The first teacher page: numbers about the teacher's own quizzes. Loads when opened and with Refresh. */
export function Home({ person }: TeacherPageProps) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const run = useRef(0);
  const checkError = useErrorCheck();

  const load = async () => {
    const n = ++run.current;
    setRefreshing(true);
    try {
      const quizzes = await loadDashboard(person.uid);
      if (n !== run.current) return;
      setState({ kind: 'ready', data: { stats: dashboardStats(quizzes, Date.now()), quizzes, loadedAt: new Date() } });
    } catch (e) {
      if (n === run.current) setState({ kind: 'error', error: checkError(e) });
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
          {refreshing ? 'Loading...' : state.kind === 'ready' ? `Loaded ${when(state.data.loadedAt)}` : ''}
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
            : <p role="alert" class="message error">{state.error.message}</p>}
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
          <p class="soft">Create a link to share a quiz with your students. Numbers about their tries appear here.</p>
        </section>
      </div>
    );
  }
  const names = new Map(quizzes.map((q) => [q.id, q.name]));
  const final = stats.complete;
  const number = (v: number) => String(v);
  const cards: [string, string][] = [
    ['Open quizzes', number(stats.openQuizzes)],
    ['Closed quizzes', number(stats.closedQuizzes)],
    ['Tries in the last 7 days (open quizzes)', number(stats.triesLast7Days)],
    ['Finished tries (open quizzes)', number(stats.finished)],
    ['Unfinished tries (open quizzes)', number(stats.unfinished)],
    ['Average best score', stats.averageBestPercent === null ? '-' : `${stats.averageBestPercent}%`],
  ];
  const hardest = stats.hardest.filter((h) => h.questions.length > 0);

  return (
    <div class="stack">
      {head}
      {!final && <p role="alert" class="message"><Icon name="alert" /> {INCOMPLETE}</p>}
      <section class="panel stack" aria-labelledby="home-numbers">
        <h2 id="home-numbers">Your quizzes</h2>
        <dl class="stats">
          {cards.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}{!final && <span class="small soft not-final"> Not final</span>}</dd>
            </div>
          ))}
        </dl>
        <p class="small soft">
          Try numbers count only open quizzes. Average best score takes each nickname's best percent correct in each quiz, then averages them. Anyone can type any nickname, so a nickname does not prove who a student is. Results are for practice, not official grades.
        </p>
      </section>

      <section class="panel stack" aria-labelledby="home-recent">
        <h2 id="home-recent">Recent tries</h2>
        {stats.recent.length === 0 ? (
          <p class="soft">No finished tries in open quizzes yet.</p>
        ) : (
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr><th scope="col">Quiz</th><th scope="col">Nickname</th><th scope="col">Score</th><th scope="col">Finished</th></tr>
              </thead>
              <tbody>
                {stats.recent.map((r, i) => (
                  <tr key={`${r.quizId}-${i}`}>
                    <td dir="auto">{r.quizName}</td>
                    <td dir="auto">{r.nickname}</td>
                    <td class="num">{r.total} / {r.questionCount}</td>
                    <td>{when(new Date(r.finishedAt))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section class="panel stack" aria-labelledby="home-hardest">
        <h2 id="home-hardest">Hardest questions</h2>
        <p class="small soft">For each open quiz with at least 5 finished tries: the 3 questions with the lowest percent correct.</p>
        {hardest.length === 0 ? (
          <p class="soft">None yet.</p>
        ) : hardest.map((h) => <HardestQuiz key={h.quizId} quizId={h.quizId} name={names.get(h.quizId) ?? ''} questions={h.questions} />)}
      </section>
    </div>
  );
}

function HardestQuiz({ quizId, name, questions }: { quizId: string; name: string; questions: DashboardStats['hardest'][number]['questions'] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div class="stack tight hardest">
      <h3 dir="auto">{name}</h3>
      <ol class="item-list">
        {questions.map((q) => {
          const label = `Question ${q.index + 1}: ${q.title}`;
          return (
            <li key={q.index}>
              <span class="grow"><span>Question {q.index + 1}: </span><span dir="auto">{q.title}</span></span>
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
      {open !== null && <QuestionPreview key={open} quizId={quizId} index={open} />}
    </div>
  );
}

/** One question of a saved quiz, as students see it, with its answer. */
function QuestionPreview({ quizId, index }: { quizId: string; index: number }) {
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; attempt: ReturnType<typeof createAttempt> }>({ kind: 'loading' });
  const [answer, setAnswer] = useState<Answer>();
  const checkError = useErrorCheck();
  useEffect(() => {
    let live = true;
    getQuiz(quizId).then((quiz) => {
      let i = index;
      for (const section of quiz.content.sections) {
        if (i < section.questions.length) {
          const one = { ...quiz.content, sections: [{ ...section, questions: [section.questions[i]!] }] };
          if (live) setState({ kind: 'ready', attempt: createAttempt(one, cryptoRng, undefined, { shuffle: false }) });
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
  if (state.kind === 'error') return <p role="alert" class="message error">{state.message}</p>;
  const question = state.attempt.questions[0]!;
  const viewBox = sharedViewBox(question.choices.flatMap((c) => (c.drawing ? [c.drawing] : [])));
  return (
    <div class="preview stack">
      <p class="small soft">Values change for each student.</p>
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
