import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { Answer, Attempt, Score } from '../data/schema';
import type { Quiz as QuizData } from '../data/student';
import { Dialog } from '../ui/Dialog';
import { Layout } from '../ui/Layout';
import { plainText } from '../ui/plainText';
import { Question } from '../ui/Question';
import { Verdict } from '../ui/Verdict';
import type { FinishReason } from './Quiz';
import { SLOW_START, startError, studentMenu, TRY_LIMIT_REACHED } from './Start';

/**
 * - saving: the first save is still waiting for Firebase.
 * - failed: not saved yet. Either the first save is still waiting while offline (it saves by itself after
 *   reconnecting), or it was rejected for a connection problem or the daily limit (then Try again sends it again).
 * - unconfirmed: Firebase refused the finish. Students cannot read saved tries, so a refusal can mean an earlier
 *   copy of this same save already arrived (its reply was lost). It never says the result was not saved.
 * - refused: refused for certain without anything being saved (the result did not fit the quiz, or the try
 *   no longer exists). Nothing can save it later.
 */
export type SaveState = 'saving' | 'saved' | 'failed' | 'unconfirmed' | 'refused';

export const SAVE_TEXT: Record<SaveState, string> = {
  saving: 'Saving...',
  saved: 'Saved',
  failed: 'Not saved. Keep this page open.',
  unconfirmed: 'Saving could not be confirmed. Ask your teacher to check.',
  refused: 'Not saved.',
};
export const ANSWERS_OFF = 'Your teacher has turned off answers for this quiz.';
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

/** The end of a try: score, section scores, every question, the save message, and Retry. */
export function Results({ quiz, nickname, reason, attempt, answers, score, saveState, onRetry, onSaveAgain, limitReached }: ResultsProps) {
  const id = useId();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');
  const starting = useRef(false);
  const mounted = useRef(true);
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => { mounted.current = false; }, []);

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

  const sections = quiz.content.sections
    .map((s) => ({ id: s.id, title: s.title, questions: attempt.questions.filter((q) => q.sectionId === s.id) }))
    .filter((s) => s.questions.length > 0);
  const number = new Map(attempt.questions.map((q, i) => [q.questionId, i + 1]));
  const menu = studentMenu(quiz.id, 'results', () => top.current?.focus());

  return (
    <Layout area="student" title="Quiz finished" user={{ name: nickname, detail: 'Student' }} menu={menu}>
      <section class="panel stack" aria-labelledby={`${id}-name`}>
        {reason === 'timer' && <p class="message">Time is up.</p>}
        <h2 id={`${id}-name`} dir="auto" tabIndex={-1} ref={top}>{quiz.name}</h2>
        <p class="score">You scored {score.total} of {attempt.questions.length}.</p>
        <ul class="section-scores">
          {sections.map((s) => (
            <li key={s.id}><span dir="auto">{s.title}</span>: {score.bySection[s.id] ?? 0} of {s.questions.length}</li>
          ))}
        </ul>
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
        {sections.map((s) => (
          <div key={s.id} class="stack result-section">
            <h3 dir="auto">{s.title}</h3>
            {quiz.showAnswers ? (
              s.questions.map((q) => (
                <article
                  key={q.questionId} class="result-question stack"
                  data-question={q.questionId} data-section={q.sectionId} data-values={q.valueKey}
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
                  <li key={q.questionId} data-question={q.questionId} data-section={q.sectionId} data-values={q.valueKey}>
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
