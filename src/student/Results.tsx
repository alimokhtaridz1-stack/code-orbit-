import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { Answer, Attempt, Score } from '../data/schema';
import type { Quiz as QuizData } from '../data/student';
import { conceptGroups, conceptScores, isWeak, weakConcepts } from '../quiz/concepts';
import { Dialog } from '../ui/Dialog';
import { Layout } from '../ui/Layout';
import { plainText } from '../ui/plainText';
import { Question } from '../ui/Question';
import { Verdict } from '../ui/Verdict';
import type { FinishReason } from './Quiz';
import { SAVE_TEXT, type SaveState } from './saveState';
import { SLOW_START, startError, studentMenu, TRY_LIMIT_REACHED } from './Start';

export { SAVE_TEXT, type SaveState } from './saveState';
export const ANSWERS_OFF = 'Your teacher has turned off answers for this quiz.';
export const ALL_STRONG = 'Great work. No weak concepts in this try.';
export const WEAK_LABEL = 'Needs practice';
const SLOW_AFTER_MS = 15_000;

export type ResultsProps = {
  quiz: QuizData;
  nickname: string;
  reason: FinishReason;
  attempt: Attempt;
  answers: Record<string, Answer>;
  score: Score;
  saveState: SaveState;
  /** Starts the next try. Resolves once it is saved and shown; rejects with an AppError, and the results stay. */
  onRetry: () => Promise<void>;
  /** Sends the same result again. Only given after the save was rejected for a connection problem or the limit. */
  onSaveAgain?: () => void;
  /** The soft try limit is used up on this device, so there is no Retry. */
  limitReached: boolean;
};

/** The end of a try: score, concept scores and what to practise, every question, the save message, and Retry. */
export function Results({ quiz, nickname, reason, attempt, answers, score, saveState, onRetry, onSaveAgain, limitReached }: ResultsProps) {
  const id = useId();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');
  const starting = useRef(false);
  const mounted = useRef(true);
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The Finish dialog and its button are gone, so the keyboard starts at the results.
    top.current?.focus();
    return () => { mounted.current = false; };
  }, []);

  // Leaving now could lose a result that is not saved yet.
  const unsaved = saveState === 'saving' || saveState === 'failed';
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ''; // older browsers need this to show the warning
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const retry = async () => {
    if (starting.current) return;
    starting.current = true;
    setError('');
    setBusy(true);
    const slowTimer = setTimeout(() => { if (mounted.current) setSlow(true); }, SLOW_AFTER_MS);
    try {
      await onRetry();
    } catch (e) {
      if (mounted.current) setError(startError(e));
    } finally {
      clearTimeout(slowTimer);
      starting.current = false;
      if (mounted.current) {
        setBusy(false);
        setSlow(false);
      }
    }
  };

  // Students see concepts, never the course's section titles.
  const groups = conceptGroups(quiz.content, attempt);
  const concepts = conceptScores(quiz.content, attempt, score);
  const weak = weakConcepts(concepts);
  const number = new Map(attempt.questions.map((q, i) => [q.questionId, i + 1]));
  const menu = studentMenu(quiz.id, 'results', () => top.current?.focus());

  return (
    <Layout area="student" title="Quiz finished" user={{ name: nickname, detail: 'Student' }} menu={menu}>
      <section class="panel stack" aria-labelledby={`${id}-name`}>
        {reason === 'timer' && <p class="message">Time is up.</p>}
        <h2 id={`${id}-name`} dir="auto" tabIndex={-1} ref={top}>{quiz.name}</h2>
        <p class="score">You scored {score.total} of {attempt.questions.length}.</p>
        {concepts.length > 0 && (
          <section class="stack tight concepts" aria-labelledby={`${id}-concepts`}>
            <h3 id={`${id}-concepts`}>Your concepts</h3>
            <p class="concept-advice">
              {weak.length > 0 ? `Practise: ${weak.map((c) => c.title).join(', ')}.` : ALL_STRONG}
            </p>
            <ul class="concept-list">
              {concepts.map((c) => (
                <li key={c.id} class={`concept-row${isWeak(c) ? ' weak' : ''}`} data-concept={c.id}>
                  <span class="concept-name">{c.title}</span>
                  <span class="concept-count">{c.right} of {c.total}</span>
                  {isWeak(c) && <span class="concept-weak">{WEAK_LABEL}</span>}
                  <span class="concept-bar" aria-hidden="true"><span style={{ width: `${c.percent}%` }} /></span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div class="row">
          <p role="status" class={`save-state ${saveState}`}>{SAVE_TEXT[saveState]}</p>
          {saveState === 'failed' && onSaveAgain && (
            <button type="button" class="btn alt small-btn" onClick={onSaveAgain}>Try again</button>
          )}
        </div>
        <div class="row quiz-actions">
          {limitReached ? (
            <p class="message" role="status">{TRY_LIMIT_REACHED}</p>
          ) : (
            <button
              type="button" class="btn" disabled={busy}
              onClick={() => (saveState === 'saved' ? void retry() : setConfirming(true))}
            >
              {busy ? 'Starting...' : 'Retry'}
            </button>
          )}
        </div>
        {error && <p class="message error" role="alert">{error}</p>}
        {slow && <p class="message" role="status">{SLOW_START}</p>}
      </section>

      <section class="panel stack" aria-labelledby={`${id}-questions`}>
        <h2 id={`${id}-questions`}>Questions</h2>
        {!quiz.showAnswers && <p class="message">{ANSWERS_OFF}</p>}
        {groups.map((s) => (
          <div key={s.id} class="stack result-section">
            <h3>{s.title}</h3>
            {quiz.showAnswers ? (
              s.questions.map((q) => (
                <article
                  key={q.questionId} class="result-question stack"
                  data-question={q.questionId} data-section={q.sectionId} data-values={q.valueKey} data-number={number.get(q.questionId)}
                  aria-labelledby={`${id}-q${number.get(q.questionId)}`}
                >
                  <h4 id={`${id}-q${number.get(q.questionId)}`}>Question {number.get(q.questionId)}</h4>
                  <Question
                    question={q} answer={answers[q.questionId]} onAnswer={() => undefined}
                    review={{ correct: score.correct[q.questionId] === true }}
                  />
                </article>
              ))
            ) : (
              <ol class="result-list">
                {s.questions.map((q) => (
                  <li
                    key={q.questionId} data-question={q.questionId} data-section={q.sectionId} data-values={q.valueKey}
                    data-number={number.get(q.questionId)}
                  >
                    <span class="result-name">Question {number.get(q.questionId)}</span>
                    <span class="soft" dir="auto">{plainText(q.prompt)}</span>
                    <Verdict correct={score.correct[q.questionId] === true} />
                  </li>
                ))}
              </ol>
            )}
          </div>
        ))}
      </section>

      {confirming && (
        <Dialog
          title="Continue without saving?"
          confirmLabel="Continue without saving"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void retry();
          }}
        >
          {saveState === 'unconfirmed' ? (
            <p>Saving this result could not be confirmed. Your teacher can check whether it was saved.</p>
          ) : saveState === 'refused' ? (
            <p>This result is not saved. Your teacher sees this try as unfinished.</p>
          ) : (
            <>
              <p>This result is not saved yet. If it never saves, your teacher sees this try as unfinished.</p>
              <p>It can still save while this page stays open.</p>
            </>
          )}
        </Dialog>
      )}
    </Layout>
  );
}
