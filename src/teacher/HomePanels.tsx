// Home panels loaded after first paint (quiz details, hardest questions), keeping first load small.
import { useEffect, useRef, useState } from 'preact/hooks';
import { classConceptStats } from '../data/classStats';
import type { DashboardQuiz, DashboardStats, dashboardCards } from '../data/dashboard';
import type { Answer } from '../data/schema';
import { resultFor, summarizeResults } from '../data/results';
import { getPublicQuiz, getQuiz, type PublicQuiz } from '../data/teacher';
import { createAttempt } from '../quiz/attempt';
import { cryptoRng } from '../quiz/random';
import { AnswerView } from '../ui/AnswerView';
import { sharedViewBox } from '../ui/drawings';
import { Explanation } from '../ui/Explanation';
import { Icon } from '../ui/icons';
import { Question } from '../ui/Question';
import { correctAnswer } from '../ui/shownAnswer';
import { useErrorCheck, when } from './access';
import { handOffResults } from './resultsHandoff';
import { COPIED, ShowLink } from './QuizActions';

/** Facts about one open quiz that the dashboard list does not carry, loaded after the page shows. */
export type QuizFacts = { limitMinutes: number; sections: string[]; generated: boolean[] };

/**
 * One link in detail: its settings, its class numbers (the same classStats logic Results uses, never a
 * second copy of the maths), its latest finished tries, and its actions. Settings load when it opens.
 */
export function QuizDetail({ quiz, card, copied, onCopy, onClose }: {
  quiz: DashboardQuiz;
  card: ReturnType<typeof dashboardCards>[number] | undefined;
  copied: boolean | null;
  onCopy: () => void;
  onClose: () => void;
}) {
  const [settings, setSettings] = useState<{ kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; quiz: PublicQuiz }>({ kind: 'loading' });
  const [shown, setShown] = useState(false);
  const headRef = useRef<HTMLHeadingElement>(null);
  const showBtn = useRef<HTMLButtonElement>(null);
  const checkError = useErrorCheck();
  const loadSettings = () => {
    setSettings({ kind: 'loading' });
    getPublicQuiz(quiz.id).then(
      (q) => setSettings({ kind: 'ready', quiz: q }),
      (e: unknown) => setSettings({ kind: 'error', message: checkError(e).message }),
    );
  };
  useEffect(loadSettings, [quiz.id]);
  useEffect(() => {
    headRef.current?.focus();
  }, []);
  const summary = summarizeResults(quiz.tries, [], 0, new Date());
  const content = quiz.questionTitles.map((title, i) => ({ title, section: '', concept: quiz.questionConcepts[i] }));
  const teachNext = quiz.open ? classConceptStats(quiz.tries, summary.groups, content).slice(0, 3) : [];
  const latest = quiz.tries.filter((t) => t.status === 'finished')
    .sort((a, b) => (b.finishedAt?.getTime() ?? b.startedAt.getTime()) - (a.finishedAt?.getTime() ?? a.startedAt.getTime()))
    .slice(0, 5);
  const onOff = (v: boolean) => (v ? 'On' : 'Off');
  return (
    <section class="panel stack" aria-labelledby="home-quiz-detail">
      <div class="row between">
        <h2 id="home-quiz-detail" tabIndex={-1} ref={headRef} dir="auto">{quiz.name}</h2>
        <span class={`chip ${quiz.open ? 'open' : 'closed'}`}>{quiz.open ? 'Open' : 'Closed'}</span>
      </div>
      <div class="row">
        <button type="button" class="btn alt small-btn" onClick={onClose}>Back to links</button>
        <a class="btn small-btn" href="#results" aria-label={`See results: ${quiz.name}`} onClick={() => handOffResults(quiz.id)}>See results</a>
        <button type="button" class="btn alt small-btn" aria-label={`Copy link: ${quiz.name}`} onClick={onCopy}>Copy link</button>
        <button type="button" class="btn alt small-btn" ref={showBtn} aria-label={`Show link: ${quiz.name}`} aria-expanded={shown}
          onClick={() => setShown((v) => !v)}>Show link</button>
      </div>
      {copied !== null && <span role="status" class="small soft">{copied ? COPIED : 'Copying did not work. Copy the link from the Create link page.'}</span>}
      {shown && (
        <ShowLink name={quiz.name} id={quiz.id} open={quiz.open}
          onClose={() => { setShown(false); requestAnimationFrame(() => showBtn.current?.focus()); }} />
      )}
      <div class="stack tight">
        <h3>Link settings</h3>
        {settings.kind === 'loading' && <p class="soft" role="status">Loading the settings…</p>}
        {settings.kind === 'error' && (
          <div class="stack tight">
            <p role="alert" class="message error"><Icon name="alert" /><span>{settings.message}</span></p>
            <div class="row"><button type="button" class="btn" onClick={loadSettings}>Try again</button></div>
          </div>
        )}
        {settings.kind === 'ready' && (
          <dl class="def-rows">
            <div><dt>Course</dt><dd dir="auto">{settings.quiz.courseName || '-'}</dd></div>
            <div><dt>Questions</dt><dd>{settings.quiz.questionsPerTry} per try, {settings.quiz.questionCount} in the link</dd></div>
            <div><dt>Time limit</dt><dd>{settings.quiz.timeLimitMinutes} minutes</dd></div>
            <div><dt>Try limit</dt><dd>{settings.quiz.tryLimit === 0 ? 'Unlimited' : settings.quiz.tryLimit}</dd></div>
            <div><dt>Practice mode</dt><dd>{onOff(settings.quiz.practiceMode)}</dd></div>
            <div><dt>Ranking</dt><dd>{onOff(settings.quiz.ranking)}</dd></div>
            <div><dt>Shuffle</dt><dd>{onOff(settings.quiz.shuffle)}</dd></div>
            <div><dt>Show answers</dt><dd>{onOff(settings.quiz.showAnswers)}</dd></div>
            <div><dt>Opens</dt><dd>{settings.quiz.opensAt ? when(settings.quiz.opensAt) : 'Straight away'}</dd></div>
            <div><dt>Closes</dt><dd>{settings.quiz.closesAt ? when(settings.quiz.closesAt) : 'When you close it'}</dd></div>
          </dl>
        )}
      </div>
      <div class="stack tight">
        <h3>Class so far</h3>
        {!quiz.open ? (
          <p class="soft">This link is closed. Open its results to see its tries.</p>
        ) : card && card.tries === 0 ? (
          <div class="stack tight">
            <p class="soft">No tries yet. Share the link with your students.</p>
            <div class="row"><button type="button" class="btn alt" onClick={() => setShown(true)}>Show link</button></div>
          </div>
        ) : (
          <>
            {!quiz.complete && <p class="small soft">Not final — some tries could not be loaded. Open the results to see everything.</p>}
            <dl class="snapshot-grid">
              <div><dt>Students</dt><dd>{card?.students ?? summary.nicknames}</dd></div>
              <div><dt>Finished tries</dt><dd>{card?.finishedTries ?? summary.finishedTries}</dd></div>
              <div><dt>Average best score</dt><dd>{card?.averageBestPercent === null || card === undefined ? '-' : `${card.averageBestPercent}%`}</dd></div>
              <div><dt>Weakest concept</dt><dd class="stat-text">{card?.weakest ? `${card.weakest.title} (${card.weakest.percent}%)` : '-'}</dd></div>
            </dl>
            {teachNext.length > 0 && (
              <div class="stack tight">
                <h4>Teach next</h4>
                {teachNext[0]!.percent >= 70 && (
                  <p class="soft">Every concept is at 70% or more. These are the lowest.</p>
                )}
                <ol class="item-list">
                  {teachNext.map((c, i) => (
                    <li key={c.id}>
                      <span class="grow">{i + 1}. {c.title} — {c.percent}%{c.lowEvidence ? ' (fewer than 3 questions)' : ''}</span>
                      <span class="small soft">{c.below70} of {c.attempters} students below 70%</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {latest.length > 0 && (
              <div class="stack tight">
                <h4>Latest finished tries</h4>
                <ul class="item-list">
                  {latest.map((t) => (
                    <li key={t.id}>
                      <span class="grow" dir="auto">{t.nickname}</span>
                      <span class="small soft">{t.totalScore ?? 0} / {t.questionCount} · {when(t.finishedAt ?? t.startedAt)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}


export function HardestQuiz({ quizId, name, questions, quiz, facts }: {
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

  if (state.kind === 'loading') return <p class="soft" role="status">Loading the question…</p>;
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
