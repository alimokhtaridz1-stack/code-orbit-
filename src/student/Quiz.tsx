import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Answer } from '../data/schema';
import { studentMessage } from '../data/errors';
import type { CheckReply, Nickname, PublicQuiz, StudentQuestion } from '../data/student';
import { currentStreak, milestoneReached } from '../quiz/streak';
import { withAnswerKey } from '../quiz/studentView';
import type { QuizTimer } from '../quiz/timer';
import { Dialog } from '../ui/Dialog';
import { Layout } from '../ui/Layout';
import { Question } from '../ui/Question';
import { Guide, guideStyles } from './Guide';
import { Icon } from '../ui/icons';
import { Verdict } from '../ui/Verdict';
import { Celebration, type Burst } from './Celebration';
import { WithRanking, type RankingView } from './Ranking';
import type { FinishReason } from './deviceStore';

export type { FinishReason } from './deviceStore';
/** A practice check as the page knows it: right or wrong, in the order of checking. */
export type CheckedQuestion = { questionId: string; right: boolean };
/**
 * Practice mode: each question has a Check button. The quiz server marks the answer once and replies with the
 * correct answer and explanation; the question is then locked.
 */
export type PracticeProps = {
  /** Checks already made, in the order of checking (a resumed try: right or wrong only, until `details` arrive). */
  checks: CheckedQuestion[];
  /** Checks one answer on the quiz server and keeps it. Rejects with an AppError. */
  check: (questionId: string, answer: Answer) => Promise<CheckReply>;
  /**
   * A resumed try: asks the quiz server again for the correct answers and explanations of the checks made before
   * (the device keeps only right or wrong). It can add checks whose reply was lost, in question order.
   */
  details?: () => Promise<Record<string, CheckReply>>;
};
/** Practice checks say Right and Not right. */
export const CHECK_WORDS = { good: 'Right', bad: 'Not right' };
export const CHECK_DETAILS_MISSING = 'The correct answer could not be loaded. You may see it on your results.';
export type QuizProps = {
  quiz: PublicQuiz;
  nickname: Nickname;
  /** The try's questions as the quiz server sent them (no answers). */
  questions: StudentQuestion[];
  /** Started only after the quiz server saved the try. */
  timer: QuizTimer;
  /** Answers saved on this device, when a try continues after a refresh. */
  answers?: Record<string, Answer>;
  /** Called after every change, and every 15 seconds so the device store sees the clock move on. */
  onSave?: (answers: Record<string, Answer>) => void;
  /** True when the student reached the last question before (a resumed try): Finish stays shown. */
  reachedLast?: boolean;
  /** Called once, when the student first reaches the last question. */
  onReachedLast?: () => void;
  /** Called once, with the answers at that moment. */
  onFinish: (answers: Record<string, Answer>, reason: FinishReason) => void;
  /** Practice mode, when the quiz has it. */
  practice?: PracticeProps;
  /** The link's ranking, when the quiz has it on (shown on the left on wide screens only). */
  ranking?: RankingView;
};

const HEARTBEAT_MS = 15_000;

/** True when the answer says something: an empty text or no ticked box does not count. */
export function isAnswered(a: Answer | undefined): boolean {
  if (!a) return false;
  if (a.type === 'text') return a.value.trim() !== '';
  if (a.type === 'multiple') return a.choiceIds.length > 0;
  return true;
}

export const clock = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** The question page. It has no main menu. Answers stay in page memory (and on the device, through onSave). */
export function Quiz({ quiz, nickname, questions, timer, answers: initial, onSave, reachedLast: reachedBefore = false, onReachedLast, onFinish, practice, ranking }: QuizProps) {
  const [index, setIndex] = useState(0);
  const [reachedLast, setReachedLast] = useState(reachedBefore);
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => ({ ...initial }));
  const [left, setLeft] = useState(() => timer.remaining());
  const [confirming, setConfirming] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const seenGuides = useRef(new Set<string>());
  const latest = useRef(answers);
  const heading = useRef<HTMLHeadingElement>(null);
  const showGuide = useRef<HTMLButtonElement>(null);
  const guideClosed = useRef(false);
  const finishRef = useRef<(reason: FinishReason) => void>(() => undefined);
  const callbacks = useRef({ onSave, onFinish, onReachedLast });
  callbacks.current = { onSave, onFinish, onReachedLast };
  // Practice mode: the checks in the order made, the server's replies, and the streak celebration.
  const [checked, setChecked] = useState<CheckedQuestion[]>(() => [...(practice?.checks ?? [])]);
  const [replies, setReplies] = useState<Record<string, CheckReply>>({});
  const [detailsFailed, setDetailsFailed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');
  const [burst, setBurst] = useState<Burst | null>(null);
  const checkedRef = useRef(checked);
  checkedRef.current = checked;
  const checkBusy = useRef(false);
  const mounted = useRef(true);
  const result = useRef<HTMLDivElement>(null);
  const focusResult = useRef(false);
  useEffect(() => () => { mounted.current = false; }, []);

  const q = questions[index]!;
  const styles = guideStyles(q);
  const answeredCount = questions.filter((x) => isAnswered(answers[x.questionId])).length;
  const checkOf = new Map(checked.map((c) => [c.questionId, c]));
  const streak = currentStreak(checked.map((c) => c.right));
  const unanswered = questions.length - answeredCount;

  // The leaving warning is added before the page is painted, so it is there as soon as the try shows.
  const warnOnLeave = useRef(true);
  useLayoutEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (!warnOnLeave.current) return;
      e.preventDefault();
      e.returnValue = ''; // older browsers need this to show the warning
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  // The timer and the regular device save. The controller only removes listeners.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let lastSave = Date.now();
    const finish = (reason: FinishReason) => {
      if (!timer.finishOnce(reason)) return;
      warnOnLeave.current = false;
      controller.abort();
      callbacks.current.onFinish(latest.current, reason);
    };
    const tick = () => {
      if (signal.aborted) return;
      const remaining = timer.remaining();
      setLeft(remaining);
      if (remaining <= 0) {
        finish('timer');
        return;
      }
      if (Date.now() - lastSave >= HEARTBEAT_MS || Date.now() < lastSave) {
        lastSave = Date.now();
        callbacks.current.onSave?.(latest.current);
      }
    };
    const interval = setInterval(tick, 1000);
    signal.addEventListener('abort', () => clearInterval(interval));
    // A paused or sleeping tab runs no timers, so check as soon as it is back.
    document.addEventListener('visibilitychange', tick, { signal });
    window.addEventListener('focus', tick, { signal });
    window.addEventListener('pageshow', tick, { signal });
    finishRef.current = finish;
    tick();
    return () => controller.abort();
  }, [timer]);

  // A resumed practice try: the correct answers and explanations of earlier checks come from the quiz server.
  useEffect(() => {
    if (!practice?.details) return;
    practice.details().then((all) => {
      if (!mounted.current) return;
      setReplies((now) => ({ ...all, ...now }));
      // A check the server kept but whose reply never arrived: added in question order.
      const known = new Set(checkedRef.current.map((c) => c.questionId));
      const added = questions.filter((x) => Object.hasOwn(all, x.questionId) && !known.has(x.questionId))
        .map((x) => ({ questionId: x.questionId, right: all[x.questionId]!.right === true }));
      if (added.length > 0) setChecked((now) => [...now, ...added.filter((a) => !now.some((c) => c.questionId === a.questionId))]);
    }, () => {
      if (mounted.current) setDetailsFailed(true);
    });
  }, []);

  // After a check, the keyboard goes to its result, which says right or not right and shows the correct answer.
  useEffect(() => {
    if (focusResult.current && result.current) {
      focusResult.current = false;
      result.current.focus();
    }
  });

  // A guide opens the first time a question with its code style is shown.
  useEffect(() => {
    const unseen = styles.filter((st) => !seenGuides.current.has(st));
    unseen.forEach((st) => seenGuides.current.add(st));
    setGuideOpen(unseen.length > 0);
  }, [q.questionId]);

  // Keyboard and screen reader users start at the question, and stay with it after Previous, Next or a number.
  useEffect(() => {
    heading.current?.focus();
  }, [index]);

  useEffect(() => {
    if (!guideOpen && guideClosed.current) {
      guideClosed.current = false;
      (showGuide.current ?? heading.current)?.focus();
    }
  }, [guideOpen]);
  const closeGuide = () => {
    guideClosed.current = true;
    setGuideOpen(false);
  };

  const go = (to: number) => {
    setCheckError('');
    const target = Math.max(0, Math.min(questions.length - 1, to));
    if (target === questions.length - 1 && !reachedLast) {
      setReachedLast(true);
      callbacks.current.onReachedLast?.();
    }
    setIndex(target);
  };
  const answer = (questionId: string, a: Answer) => {
    if (checkOf.has(questionId)) return; // a checked question is locked
    const next = { ...latest.current, [questionId]: a };
    latest.current = next;
    setAnswers(next);
    callbacks.current.onSave?.(next);
  };

  /** Practice: the quiz server marks this answer once; the question is locked and shows the result. */
  const check = async () => {
    const questionId = q.questionId;
    const a = latest.current[questionId];
    if (!practice || !a || !isAnswered(a) || checkBusy.current || checkedRef.current.some((c) => c.questionId === questionId)) return;
    checkBusy.current = true;
    setChecking(true);
    setCheckError('');
    try {
      const reply = await practice.check(questionId, a);
      if (!mounted.current) return;
      const before = checkedRef.current;
      if (!before.some((c) => c.questionId === questionId)) {
        const after = [...before, { questionId, right: reply.right === true }];
        checkedRef.current = after;
        setChecked(after);
        const reached = milestoneReached(after.map((c) => c.right));
        if (reached !== null) setBurst((b) => ({ streak: reached, seq: (b?.seq ?? 0) + 1 }));
      }
      setReplies((all) => ({ ...all, [questionId]: reply }));
      focusResult.current = true;
    } catch (e) {
      if (mounted.current) setCheckError(studentMessage(e));
    } finally {
      checkBusy.current = false;
      if (mounted.current) setChecking(false);
    }
  };
  const shownCheck = checkOf.get(q.questionId);
  const shownReply = replies[q.questionId];

  const low = left <= 60;
  const announce = left <= 60 ? '1 minute left.' : left <= 300 ? '5 minutes left.' : '';
  const timerChip = (
    <span class={`chip timer ${low ? 'low' : ''}`} role="timer">
      <span>Time left</span>
      <span class="timer-value">{clock(left)}</span>
    </span>
  );

  return (
    <Layout area="plain" title={quiz.name} user={{ name: nickname.nickname }} extra={timerChip}>
      <p class="visually-hidden" aria-live="polite">{announce}</p>
      <WithRanking narrow="hide" {...(ranking ? { view: ranking } : {})}>
      <nav class="question-nav" aria-label="Questions">
        {questions.map((x, i) => {
          const done = isAnswered(answers[x.questionId]);
          const c = checkOf.get(x.questionId);
          const state = c ? `checked, ${c.right ? 'right' : 'not right'}` : done ? 'answered' : 'not answered';
          return (
            <button
              key={x.questionId} type="button"
              class={`question-link ${done || c ? 'answered' : ''} ${c && !c.right ? 'checked-wrong' : ''}`}
              aria-current={i === index ? 'step' : undefined}
              aria-label={`Question ${i + 1}, ${state}`}
              onClick={() => go(i)}
            >
              <span>{i + 1}</span>
              {(done || c) && <Icon name={c && !c.right ? 'cross' : 'check'} />}
            </button>
          );
        })}
      </nav>
      <section class="panel stack quiz-panel" aria-labelledby="question-heading">
        <div class="row between">
          <h2 id="question-heading" tabIndex={-1} ref={heading}>Question {index + 1} of {questions.length}</h2>
          {styles.length > 0 && !guideOpen && (
            <button type="button" class="btn alt small-btn" ref={showGuide} onClick={() => setGuideOpen(true)}>Show block guide</button>
          )}
        </div>
        <div class="progress-row">
          <progress max={questions.length} value={answeredCount} aria-label="Questions answered" />
          <span class="small soft">Answered {answeredCount} of {questions.length}</span>
          {practice && (
            <span class="celebrate-at streak-at">
              <span class="streak-count"><Icon name="star" />In a row: {streak}</span>
              <Celebration burst={burst} align="end" />
            </span>
          )}
        </div>
        {guideOpen && styles.map((s) => <Guide key={s} style={s} onClose={closeGuide} />)}
        {shownCheck ? (
          shownReply ? (
            <Question
              key={`${q.questionId} checked`}
              question={withAnswerKey(q, shownReply.correct, shownReply.explanation)}
              answer={answers[q.questionId]}
              onAnswer={() => undefined}
              review={{ correct: shownCheck.right, words: CHECK_WORDS, focusRef: result }}
            />
          ) : (
            <>
              <Question key={`${q.questionId} checked`} question={q} answer={answers[q.questionId]} onAnswer={() => undefined} review={{ correct: shownCheck.right }} />
              <div class="stack question-result" ref={result} tabIndex={-1}>
                <Verdict correct={shownCheck.right} words={CHECK_WORDS} />
                <p class="soft" role="status">{detailsFailed ? CHECK_DETAILS_MISSING : 'Loading the correct answer...'}</p>
              </div>
            </>
          )
        ) : (
          <Question
            key={q.questionId}
            question={q}
            answer={answers[q.questionId]}
            onAnswer={(a) => answer(q.questionId, a)}
          />
        )}
        {practice && !shownCheck && (
          <div class="check-row">
            <button
              type="button" class="btn" disabled={checking || !isAnswered(answers[q.questionId])}
              onClick={() => void check()}
            >
              {checking ? 'Checking...' : 'Check'}
            </button>
            <span class="small soft">You cannot change this answer after Check.</span>
          </div>
        )}
        {checkError && <p class="message error" role="alert">{checkError}</p>}
        <div class="row between quiz-actions">
          <div class="row">
            <button type="button" class="btn alt" disabled={index === 0} onClick={() => go(index - 1)}>Previous</button>
            <button type="button" class="btn alt" disabled={index === questions.length - 1} onClick={() => go(index + 1)}>Next</button>
          </div>
          {/* Not while a Check waits for the quiz server, so the results always include that check. */}
          {(reachedLast || index === questions.length - 1) && (
            <button type="button" class="btn" disabled={checking} onClick={() => setConfirming(true)}>Finish quiz</button>
          )}
        </div>
      </section>
      </WithRanking>
      {confirming && (
        <Dialog
          title="Finish the quiz?"
          confirmLabel="Yes"
          cancelLabel="No"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            finishRef.current('student');
          }}
        >
          <p>
            {unanswered === 0
              ? 'You have answered every question.'
              : `You have ${unanswered} unanswered ${unanswered === 1 ? 'question' : 'questions'}.`}
          </p>
          <p>You cannot change your answers after this.</p>
        </Dialog>
      )}
    </Layout>
  );
}
