import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Answer } from '../data/schema';
import type { FinishReply, PublicQuiz, StudentQuestion } from '../data/student';
import { withAnswerKey } from '../quiz/studentView';
import { conceptGroups, conceptScores, filterWrong, isWeak, weakConcepts, type GroupId } from '../quiz/concepts';
import { scorePercent, bestStreakFor } from '../quiz/score';
import { bestStreak } from '../quiz/streak';
import { DAILY_STAR_LIMIT, ordinal, PRACTICE_STAR, STAR_PERCENTS, type Standing } from '../quiz/stars';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { Layout } from '../ui/Layout';
import { plainText } from '../ui/plainText';
import { Question } from '../ui/Question';
import { choiceName } from '../ui/shownAnswer';
import { Verdict } from '../ui/Verdict';
import { Celebration, type Burst } from './Celebration';
import { conceptTrends, entryPercent, recentEntries, type ProgressEntry } from './progress';
import { FIRST_STAR, StarCount, WithRanking, type RankingView } from './Ranking';
import { clock, type FinishReason } from './Quiz';
import { SAVE_TEXT, type SaveState } from './saveState';
import { SLOW_START, startError, studentMenu, TRY_LIMIT_REACHED } from './Start';

export { SAVE_TEXT, type SaveState } from './saveState';
export const ANSWERS_OFF = 'Your teacher has turned off answers for this quiz.';
export const ALL_STRONG = 'Great work! Every concept went well in this try.';
export const WEAK_LABEL = 'Needs practice';
/** Before the quiz server's reply: only the server marks a try. */
export const SCORE_PENDING = 'Getting your score…';
export const QUESTIONS_PENDING = 'Your questions will appear here when your score is ready.';
export const SCORE_MISSING = 'Your score cannot be shown on this page.';
const SLOW_AFTER_MS = 15_000;
export const NO_STAR = "No star this time, and that's OK. Practise the concepts above and try again!";
export const STAR_LIMIT = "You reached today's star limit. Come back tomorrow for more stars!";
/**
 * How stars are earned, in plain words. The numbers come from the marking constants in
 * src/quiz/stars.ts (STAR_PERCENTS, PRACTICE_STAR, DAILY_STAR_LIMIT), so the words follow the marking.
 */
const practiceShare = PRACTICE_STAR.right === 1 && PRACTICE_STAR.of === 2
  ? 'half'
  : `${PRACTICE_STAR.right} in ${PRACTICE_STAR.of}`;
export const STAR_RULE_EXAM = `How stars work: ${STAR_PERCENTS.one}% or more earns 1 star, ${STAR_PERCENTS.two}% or more earns 2 stars, and every question right earns 3 stars. You can earn up to ${DAILY_STAR_LIMIT} stars a day on this link.`;
export const STAR_RULE_PRACTICE = `How stars work: in a practice quiz, checking every question with at least ${practiceShare} right earns 1 star. You can earn up to ${DAILY_STAR_LIMIT} stars a day on this link.`;

/** Warm words for a score, by percent. Every try gets encouragement, never a telling-off. */
export function encouragementFor(percent: number): string {
  if (percent >= 100) return 'Perfect — every question right. Brilliant work!';
  if (percent >= 90) return 'Excellent work — nearly everything right!';
  if (percent >= 70) return 'Good work — you are getting there!';
  if (percent >= 50) return 'Nice effort — keep going, you are learning!';
  if (percent > 0) return 'Good try — every try helps you learn. A little practice and you will climb!';
  return 'Good try — starting is the hardest part. Practise a little and go again!';
}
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
  /** Starts a weak-first practice try for these weak concepts. Same saving and errors as onRetry. */
  onPractiseWeak?: (ids: GroupId[]) => Promise<void>;
  /** This try showed its weak-concept questions first: its best streak counts in the order shown. */
  weakFirst?: boolean;
  /** Sends the same result again. Only given after the save was rejected for a connection problem or the limit. */
  onSaveAgain?: () => void;
  /** This nickname's progress history on this device (see progress.ts). Empty or missing hides the view. */
  progress?: ProgressEntry[];
  /** Clears this nickname's progress history on this device. */
  onClearProgress?: () => void;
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
export function Results({ quiz, nickname, reason, questions, answers, checks, reply, saveState, onRetry, onPractiseWeak, weakFirst, onSaveAgain, progress, onClearProgress, limitReached, ranking }: ResultsProps) {
  const id = useId();
  const [confirming, setConfirming] = useState<null | 'retry' | 'weak'>(null);
  const [progressCleared, setProgressCleared] = useState(false);
  const [wrongOnly, setWrongOnly] = useState(false);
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

  // Leaving loses this page: an unsaved result, or the shown results (a reload starts again at Start). The
  // listener is added before the page is painted and reads the state of the latest render.
  const unsaved = useRef(false);
  unsaved.current = reply !== undefined || saveState === 'saving' || saveState === 'failed';
  useLayoutEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (!unsaved.current) return;
      e.preventDefault();
      e.returnValue = ''; // older browsers need this to show the warning
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const startNext = async (start: () => Promise<void>) => {
    if (starting.current) return;
    starting.current = true;
    setError('');
    setBusy(true);
    const slowTimer = setTimeout(() => { if (mounted.current) setSlow(true); }, SLOW_AFTER_MS);
    try {
      await start();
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
  const best = reply ? (checks && !weakFirst ? bestStreak(checks) : bestStreakFor(questions, right)) : null;
  const percent = reply ? scorePercent(reply.totalScore, reply.questionCount) : 0;
  const wrongCount = reply ? questions.filter((q) => right[q.questionId] !== true).length : 0;
  const shownGroups = wrongOnly ? filterWrong(groups, right) : groups;
  // A concept row jumps to its questions. With Wrong only on, a concept with nothing wrong is hidden,
  // so the filter comes off first and the jump follows once its questions are back.
  const goToGroup = (conceptId: string) => {
    const jump = () => {
      const target = document.getElementById(`${id}-group-${conceptId}`);
      target?.scrollIntoView();
      target?.focus({ preventScroll: true });
    };
    if (document.getElementById(`${id}-group-${conceptId}`)) jump();
    else if (wrongOnly) {
      setWrongOnly(false);
      setTimeout(jump, 50);
    }
  };

  // The celebration plays once, when the score shows, for a best streak of 3 or more.
  const [burst, setBurst] = useState<Burst | null>(null);
  const celebrated = useRef(false);
  useEffect(() => {
    if (best === null || celebrated.current) return;
    celebrated.current = true;
    if (best >= 3) setBurst({ streak: best, seq: 1 });
  }, [best]);

  return (
    <Layout area="student" title="Quiz finished" homeHref={`?quiz=${encodeURIComponent(quiz.id)}`} user={{ name: nickname, detail: 'Student' }} menu={menu}>
      <WithRanking rule={false} {...(ranking ? { view: ranking } : {})}>
      <section class="panel stack results-score" aria-labelledby={`${id}-name`}>
        {endedBy === 'timer' && <p class="message">Time is up.</p>}
        <h2 id={`${id}-name`} class="results-top" dir="auto" tabIndex={-1} ref={top}>{quiz.name}</h2>
        {reply ? (
          <>
            <p class="score" aria-live="polite">You scored {reply.totalScore} of {reply.questionCount}.</p>
            <div class="score-meter-row">
              <div class="score-meter" role="progressbar" aria-label="Score" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
                <span style={`--fill: ${percent}%`} />
              </div>
              <span class="score-percent">{percent}%</span>
            </div>
            <p class="encouragement">{encouragementFor(percent)}</p>
            <p class="time-used">Time used: {clock(reply.secondsUsed)} of {clock(quiz.timeLimitMinutes * 60)}.</p>
          </>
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
                <li key={c.id}>
                  <button
                    type="button" class={`concept-row${isWeak(c) ? ' weak' : ''}`} data-concept={c.id}
                    onClick={() => goToGroup(c.id)}
                  >
                    <span class="visually-hidden">{c.title}, {c.right} of {c.total}, {c.percent} percent{isWeak(c) ? `. ${WEAK_LABEL}.` : '.'}</span>
                    <span class="concept-name" aria-hidden="true">{c.title}</span>
                    <span class="concept-count" aria-hidden="true">{c.right} of {c.total} · {c.percent}%</span>
                    {isWeak(c) && <span class="concept-weak" aria-hidden="true">{WEAK_LABEL}</span>}
                    <span class="concept-go" aria-hidden="true"><Icon name="go" /></span>
                    <span class="concept-bar" aria-hidden="true"><span style={`--fill: ${c.percent}%`} /></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {reply && (
          <div class="rewards">
            <span class="celebrate-at">
              {best !== null && best >= 2 && <p class="best-streak"><Icon name="star" />Best streak: {best} in a row</p>}
              <Celebration burst={burst} align="start" delayMs={REWARD_DELAY_MS} />
            </span>
            {reply.stars && <StarsEarned earned={reply.stars.earned} limitReached={reply.stars.limitReached} standing={reply.stars.standing} ranking={quiz.ranking} practice={quiz.practiceMode} />}
          </div>
        )}
        <div class="row">
          <p role="status" class={`save-state ${saveState}`}>{SAVE_TEXT[saveState]}</p>
          {saveState === 'failed' && onSaveAgain && (
            <button type="button" class="btn alt small-btn" onClick={onSaveAgain}>Save again</button>
          )}
        </div>
        <div class="row quiz-actions">
          {limitReached ? (
            <p class="message" role="status">{TRY_LIMIT_REACHED}</p>
          ) : (
            <>
              <button
                type="button" class="btn" disabled={busy} aria-busy={busy || undefined}
                onClick={() => (saveState === 'saved' ? void startNext(onRetry) : setConfirming('retry'))}
              >
                {busy && <span class="spinner" aria-hidden="true" />}{busy ? 'Starting…' : 'Try the quiz again'}
              </button>
              {weak.length > 0 && onPractiseWeak && (
                <span class="weak-practice">
                  <button
                    type="button" class="btn alt" disabled={busy} aria-busy={busy || undefined}
                    onClick={() => (saveState === 'saved' ? void startNext(() => onPractiseWeak(weak.map((c) => c.id))) : setConfirming('weak'))}
                  >
                    {busy && <span class="spinner" aria-hidden="true" />}{busy ? 'Starting…' : 'Practise my weak concepts'}
                  </button>
                  <span class="weak-practice-note">Starts a new try with questions from your weak concepts first.</span>
                </span>
              )}
            </>
          )}
        </div>
        {error && <p class="message error" role="alert">{error}</p>}
        {slow && <p class="message" role="status">{SLOW_START}</p>}
      </section>

      {((progress && progress.length > 0) || progressCleared) && (
        <ProgressOnDevice
          id={id} nickname={nickname} progress={progress ?? []} cleared={progressCleared}
          onClear={() => {
            onClearProgress?.();
            setProgressCleared(true);
          }}
        />
      )}

      {!reply && (saveState === 'saving' || saveState === 'failed') && (
        <section class="panel stack results-questions" aria-labelledby={`${id}-questions`}>
          <h2 id={`${id}-questions`}>Questions</h2>
          <p class="soft">{QUESTIONS_PENDING}</p>
        </section>
      )}

      {reply && (
        <section class="panel stack results-questions" aria-labelledby={`${id}-questions`}>
          <div class="row between">
            <h2 id={`${id}-questions`}>Questions</h2>
            <button type="button" class="btn alt small-btn" aria-pressed={wrongOnly} onClick={() => setWrongOnly((w) => !w)}>
              Wrong only ({wrongCount})
            </button>
          </div>
          {!shownAnswers && <p class="message">{ANSWERS_OFF}</p>}
          {wrongOnly && shownGroups.length === 0 && <p class="message" role="status">No wrong answers. Every question was right.</p>}
          {shownGroups.map((g) => (
            <div key={g.id} class="stack result-section">
              <h3 id={`${id}-group-${g.id}`} class="result-group-title" tabIndex={-1}>{g.title}</h3>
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
                      <span class="your-answer-line">Your answer: <span dir="auto">{yourAnswerText(q, answers[q.questionId])}</span></span>
                      <Verdict correct={right[q.questionId] === true} />
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </section>
      )}

      <div class="results-bottom row">
        {!limitReached && (
          <button
            type="button" class="btn" disabled={busy} aria-busy={busy || undefined}
            onClick={() => (saveState === 'saved' ? void startNext(onRetry) : setConfirming('retry'))}
          >
            {busy && <span class="spinner" aria-hidden="true" />}{busy ? 'Starting…' : 'Try the quiz again'}
          </button>
        )}
        {!limitReached && weak.length > 0 && onPractiseWeak && (
          <button
            type="button" class="btn alt" disabled={busy} aria-busy={busy || undefined}
            onClick={() => (saveState === 'saved' ? void startNext(() => onPractiseWeak(weak.map((c) => c.id))) : setConfirming('weak'))}
          >
            {busy && <span class="spinner" aria-hidden="true" />}{busy ? 'Starting…' : 'Practise my weak concepts'}
          </button>
        )}
        {saveState === 'failed' && onSaveAgain && (
          <button type="button" class="btn alt small-btn" onClick={onSaveAgain}>Save again</button>
        )}
        <a
          href={`#${id}-name`} class="back-to-top"
          onClick={(e) => {
            e.preventDefault();
            top.current?.focus();
            top.current?.scrollIntoView();
          }}
        >
          Back to top
        </a>
      </div>

      </WithRanking>
      {confirming && (
        <Dialog
          title="Continue without saving?"
          confirmLabel="Continue without saving"
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            const which = confirming;
            setConfirming(null);
            void startNext(which === 'weak' && onPractiseWeak ? () => onPractiseWeak(weak.map((c) => c.id)) : onRetry);
          }}
        >
          {saveState === 'unconfirmed' ? (
            <p>We are not sure your result was saved.</p>
          ) : saveState === 'refused' ? (
            <p>This result is not saved.</p>
          ) : (
            <>
              <p>Your result is not saved yet. Keep this page open.</p>
            </>
          )}
        </Dialog>
      )}
    </Layout>
  );
}

/** The student's own answer as short text, for the answers-off list. Built only from what this page already has. */
function yourAnswerText(q: StudentQuestion, answer: Answer | undefined): string {
  if (!answer) return 'No answer';
  const nameOf = (choiceId: string) => {
    const i = q.choices.findIndex((c) => c.id === choiceId);
    return i >= 0 ? choiceName(q.choices[i]!, i) : '';
  };
  if (answer.type === 'single') return nameOf(answer.choiceId) || 'No answer';
  if (answer.type === 'multiple') {
    const names = q.choices.filter((c) => answer.choiceIds.includes(c.id)).map((c) => choiceName(c, q.choices.indexOf(c)));
    return names.length > 0 ? names.join(', ') : 'No answer';
  }
  if (answer.type === 'order') {
    const names = answer.itemIds.map(nameOf).filter((n) => n !== '');
    return names.length > 0 ? names.join(', ') : 'No answer';
  }
  return answer.value.trim() || 'No answer';
}

/**
 * The blue stars of this try: "You earned ★★ 2 stars!" with a short pop once the score has shown (static with
 * reduced motion), or the encouraging line, the daily limit line, and the total with the place.
 */
function StarsEarned({ earned, limitReached, standing, ranking, practice }: { earned: number; limitReached: boolean; standing: Standing; ranking: boolean; practice: boolean }) {
  return (
    <div class="stars-earned">
      {earned > 0 ? (
        <p class="stars-won">
          You earned <span class="star-signs" aria-hidden="true">{'★'.repeat(earned)}</span> {earned === 1 ? '1 star' : `${earned} stars`}!
        </p>
      ) : !limitReached && <p class="stars-none">{NO_STAR}</p>}
      {limitReached && <p class="stars-limit">{STAR_LIMIT}</p>}
      <p class="stars-rule">{practice ? STAR_RULE_PRACTICE : STAR_RULE_EXAM}</p>
      {standing.stars > 0 ? (
        <p class="stars-total">
          Your stars on this link: <StarCount n={standing.stars} />
          {ranking && standing.place !== null && <> · {ordinal(standing.place)} of {standing.players}</>}
        </p>
      ) : ranking && <p class="stars-total soft">{FIRST_STAR}</p>}
    </div>
  );
}

const progressDate = (at: number): string =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(at);

/**
 * "Your progress on this device": this nickname's last tries on this device and how each concept is
 * going. The list lives only in this browser (see progress.ts); clearing it asks first and never
 * touches the teacher's saved results.
 */
function ProgressOnDevice({ id, nickname, progress, cleared, onClear }: {
  id: string; nickname: string; progress: ProgressEntry[]; cleared: boolean; onClear: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const clearButton = useRef<HTMLButtonElement>(null);
  const yesButton = useRef<HTMLButtonElement>(null);
  const clearedNote = useRef<HTMLParagraphElement>(null);
  const wasConfirming = useRef(false);
  // The buttons swap in place, so the keyboard would fall back to the page body: focus the first
  // confirm button when the question appears, the Clear button again when it is kept, and the
  // cleared note once the list is gone.
  useEffect(() => {
    if (confirming) {
      wasConfirming.current = true;
      yesButton.current?.focus();
    } else if (wasConfirming.current && !cleared) {
      wasConfirming.current = false;
      clearButton.current?.focus();
    }
  }, [confirming, cleared]);
  useEffect(() => {
    if (cleared) clearedNote.current?.focus();
  }, [cleared]);
  const recent = recentEntries(progress, 5);
  const trends = conceptTrends(progress);
  const ordered = [...progress].sort((a, b) => a.at - b.at);
  const latest = ordered[ordered.length - 1];
  const before = ordered[ordered.length - 2];
  const changeLine = latest && before
    ? entryPercent(latest) > entryPercent(before)
      ? `Your score went up: ${entryPercent(before)}% last time, ${entryPercent(latest)}% now. Keep going!`
      : entryPercent(latest) < entryPercent(before)
        ? `Your score went down this time: ${entryPercent(before)}% last time, ${entryPercent(latest)}% now. Every try helps you learn — practise the concepts above and go again!`
        : `Same score as last time: ${entryPercent(latest)}%. Steady work — practise the concepts above to climb!`
    : null;
  return (
    <section class="panel stack results-progress" aria-labelledby={`${id}-progress`}>
      <h2 id={`${id}-progress`}>Your progress on this device</h2>
      <p class="soft">
        This list is saved only on this device, for the nickname <span dir="auto">{nickname}</span>. It is not
        sent anywhere, and your teacher does not see this list.
      </p>
      {cleared ? (
        <p role="status" tabIndex={-1} ref={clearedNote}>Progress cleared. Your next finished try will start a new list.</p>
      ) : (
        <>
          {changeLine && <p class="progress-change">{changeLine}</p>}
          <div class="stack tight">
            <h3>Your last tries</h3>
            <ul class="progress-tries">
              {recent.map((e) => (
                <li key={e.tryId}>
                  <span class="progress-when">{progressDate(e.at)}</span>
                  <span class="progress-score">{e.score} of {e.total} · {entryPercent(e)}%</span>
                </li>
              ))}
            </ul>
          </div>
          {trends.length > 0 && (
            <div class="stack tight">
              <h3>How your concepts are going</h3>
              <ul class="progress-concepts">
                {trends.map((t) => (
                  <li key={t.id}>
                    <span class="progress-concept-line">
                      {t.title}: {t.latest}% ({t.change === null ? 'first time here' : t.change > 0 ? `up from ${t.previous}%` : t.change < 0 ? `down from ${t.previous}%` : 'same as last time'})
                    </span>
                    <span class="concept-bar" aria-hidden="true"><span style={`--fill: ${t.latest}%`} /></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {confirming ? (
            <div class="stack tight">
              <p>Clear this progress list? Your teacher's results stay saved.</p>
              <div class="row">
                <button
                  type="button" class="btn alt small-btn" ref={yesButton}
                  onClick={() => {
                    setConfirming(false);
                    onClear();
                  }}
                >
                  Yes, clear it
                </button>
                <button type="button" class="btn alt small-btn" onClick={() => setConfirming(false)}>Keep my progress</button>
              </div>
            </div>
          ) : (
            <div class="row">
              <button type="button" class="btn alt small-btn" ref={clearButton} onClick={() => setConfirming(true)}>Clear my progress on this device</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
