import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Answer } from '../data/schema';
import type { FinishReply, PublicQuiz, StudentQuestion } from '../data/student';
import { withAnswerKey } from '../quiz/studentView';
import { conceptGroups, conceptScores, isWeak, weakConcepts } from '../quiz/concepts';
import { bestStreak } from '../quiz/streak';
import { ordinal, type Standing } from '../quiz/stars';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { Layout } from '../ui/Layout';
import { plainText } from '../ui/plainText';
import { Question } from '../ui/Question';
import { Verdict } from '../ui/Verdict';
import { Celebration, type Burst } from './Celebration';
import { FIRST_STAR, StarCount, WithRanking, type RankingView } from './Ranking';
import type { FinishReason } from './Quiz';
import { SAVE_TEXT, type SaveState } from './saveState';
import { SLOW_START, startError, studentMenu, TRY_LIMIT_REACHED } from './Start';

export { SAVE_TEXT, type SaveState } from './saveState';
export const ANSWERS_OFF = 'Your teacher has turned off answers for this quiz.';
export const ALL_STRONG = 'Great work! Every concept went well in this try.';
export const WEAK_LABEL = 'Needs practice';
/** Before the quiz server's reply: only the server marks a try. */
export const SCORE_PENDING = 'Your score shows here once the quiz server has marked your answers.';
export const SCORE_MISSING = 'Your score cannot be shown on this page.';
const SLOW_AFTER_MS = 15_000;
export const NO_STAR = "No star this time, and that's OK. Practise the concepts above and try again!";
export const STAR_LIMIT = "You reached today's star limit. Come back tomorrow for more stars!";
/** The stars and the streak celebration start once the score has shown for a moment. */
export const REWARD_DELAY_MS = 600;

export type ResultsProps = {
  quiz: PublicQuiz;
  nickname: string;
  reason: FinishReason;
  /** The try's questions, in the order shown. */
  questions: StudentQuestion[];
  answers: Record<string, Answer>;
  /**
   * Practice mode: right or wrong of each check, in the order of checking, for the best streak. Without it the
   * best streak comes from the quiz server's results in question order.
   */
  checks?: boolean[];
  /** The quiz server's result. Missing until it arrives, or when the finish was refused or never confirmed. */
  reply?: FinishReply;
  saveState: SaveState;
  /** Starts the next try. Resolves once it is saved and shown; rejects with an AppError, and the results stay. */
  onRetry: () => Promise<void>;
  /** Sends the same result again. Only given after the save was rejected for a connection problem or the limit. */
  onSaveAgain?: () => void;
  /** The soft try limit is used up on this device, so there is no Retry. */
  limitReached: boolean;
  /** The link's ranking, when the quiz has it on. */
  ranking?: RankingView;
};

/**
 * The end of a try: score, concept scores and what to practise, every question, the save message, and Retry.
 * Everything about the score comes from the quiz server's reply; the correct answers and explanations only
 * when the reply has them (the quiz shows answers).
 */
export function Results({ quiz, nickname, reason, questions, answers, checks, reply, saveState, onRetry, onSaveAgain, limitReached, ranking }: ResultsProps) {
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

  // Leaving now could lose a result that is not saved yet. The listener is added before the page is painted and
  // reads the state of the latest render, so the warning starts when the results show and stops as soon as Saved
  // shows (an effect would run a frame later either way).
  const unsaved = useRef(false);
  unsaved.current = saveState === 'saving' || saveState === 'failed';
  useLayoutEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (!unsaved.current) return;
      e.preventDefault();
      e.returnValue = ''; // older browsers need this to show the warning
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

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
  const right: Record<string, boolean> = Object.create(null);
  for (const r of reply?.results ?? []) right[r.questionId] = r.right === true;
  const groups = reply ? conceptGroups(questions) : [];
  const concepts = reply ? conceptScores(questions, right) : [];
  const weak = weakConcepts(concepts);
  const number = new Map(questions.map((q, i) => [q.questionId, i + 1]));
  const shownAnswers = reply?.answers ? new Map(reply.answers.map((a) => [a.questionId, a])) : null;
  const menu = studentMenu(quiz.id, 'results', () => top.current?.focus());
  const endedBy = reply?.endedBy ?? reason;
  const best = reply ? bestStreak(checks ?? reply.results.map((r) => r.right === true)) : null;

  // The celebration plays once, when the score shows, for a best streak of 3 or more.
  const [burst, setBurst] = useState<Burst | null>(null);
  const celebrated = useRef(false);
  useEffect(() => {
    if (best === null || celebrated.current) return;
    celebrated.current = true;
    if (best >= 3) setBurst({ streak: best, seq: 1 });
  }, [best]);

  return (
    <Layout area="student" title="Quiz finished" user={{ name: nickname, detail: 'Student' }} menu={menu}>
      <WithRanking {...(ranking ? { view: ranking } : {})}>
      <section class="panel stack" aria-labelledby={`${id}-name`}>
        {endedBy === 'timer' && <p class="message">Time is up.</p>}
        <h2 id={`${id}-name`} dir="auto" tabIndex={-1} ref={top}>{quiz.name}</h2>
        {reply ? (
          <p class="score">You scored {reply.totalScore} of {reply.questionCount}.</p>
        ) : (
          <p class="soft score-pending">{saveState === 'saving' || saveState === 'failed' ? SCORE_PENDING : SCORE_MISSING}</p>
        )}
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
        {reply && (
          <div class="rewards">
            <span class="celebrate-at">
              <p class="best-streak"><Icon name="star" />Best streak: {best} in a row</p>
              <Celebration burst={burst} align="start" delayMs={REWARD_DELAY_MS} />
            </span>
            {reply.stars && <StarsEarned earned={reply.stars.earned} limitReached={reply.stars.limitReached} standing={reply.stars.standing} ranking={quiz.ranking} />}
          </div>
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

      {reply && (
        <section class="panel stack" aria-labelledby={`${id}-questions`}>
          <h2 id={`${id}-questions`}>Questions</h2>
          {!shownAnswers && <p class="message">{ANSWERS_OFF}</p>}
          {groups.map((g) => (
            <div key={g.id} class="stack result-section">
              <h3>{g.title}</h3>
              {shownAnswers ? (
                g.questions.map((q) => {
                  const a = shownAnswers.get(q.questionId);
                  return (
                    <article
                      key={q.questionId} class="result-question stack"
                      data-question={q.questionId} data-section={q.sectionId} data-number={number.get(q.questionId)}
                      aria-labelledby={`${id}-q${number.get(q.questionId)}`}
                    >
                      <h4 id={`${id}-q${number.get(q.questionId)}`}>Question {number.get(q.questionId)}</h4>
                      <Question
                        question={a ? withAnswerKey(q, a.correct, a.explanation) : q} answer={answers[q.questionId]} onAnswer={() => undefined}
                        review={{ correct: right[q.questionId] === true }}
                      />
                      {!a && <Verdict correct={right[q.questionId] === true} />}
                    </article>
                  );
                })
              ) : (
                <ol class="result-list">
                  {g.questions.map((q) => (
                    <li key={q.questionId} data-question={q.questionId} data-section={q.sectionId} data-number={number.get(q.questionId)}>
                      <span class="result-name">Question {number.get(q.questionId)}</span>
                      <span class="soft" dir="auto">{plainText(q.prompt)}</span>
                      <Verdict correct={right[q.questionId] === true} />
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </section>
      )}

      </WithRanking>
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
            <p>This result is not saved.</p>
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

/**
 * The blue stars of this try: "You earned ★★ 2 stars!" with a short pop once the score has shown (static with
 * reduced motion), or the encouraging line, the daily limit line, and the total with the place.
 */
function StarsEarned({ earned, limitReached, standing, ranking }: { earned: number; limitReached: boolean; standing: Standing; ranking: boolean }) {
  return (
    <div class="stars-earned">
      {earned > 0 ? (
        <p class="stars-won">
          You earned <span class="star-signs" aria-hidden="true">{'★'.repeat(earned)}</span> {earned === 1 ? '1 star' : `${earned} stars`}!
        </p>
      ) : !limitReached && <p class="stars-none">{NO_STAR}</p>}
      {limitReached && <p class="stars-limit">{STAR_LIMIT}</p>}
      {standing.stars > 0 ? (
        <p class="stars-total">
          Your stars on this link: <StarCount n={standing.stars} />
          {ranking && standing.place !== null && <> · {ordinal(standing.place)} of {standing.players}</>}
        </p>
      ) : ranking && <p class="stars-total soft">{FIRST_STAR}</p>}
    </div>
  );
}
