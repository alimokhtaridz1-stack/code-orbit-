import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Answer } from '../data/schema';
import { studentMessage } from '../data/errors';
import type { CheckReply, Nickname, PublicQuiz, StudentQuestion } from '../data/student';
import { currentStreak, milestoneReached } from '../quiz/streak';
import { withAnswerKey } from '../quiz/studentView';
import { timerWarning, type QuizTimer } from '../quiz/timer';
import { Dialog } from '../ui/Dialog';
import { Layout } from '../ui/Layout';
import { answerTypeOf, Question } from '../ui/Question';
import { Guide, guideStyles } from './Guide';
import { Icon } from '../ui/icons';
import { Verdict } from '../ui/Verdict';
import { Celebration, type Burst } from './Celebration';
import { WithRanking, type RankingView } from './Ranking';
import { STAR_RULE_EXAM, STAR_RULE_PRACTICE } from '../quiz/stars';
import type { FinishReason } from './deviceStore';
import { finishCheckItems, isAnswered, markedItems, unansweredItems } from './finishCheck';
import { keyAction, type KeyInput } from './keyboard';
import { isMarked, toggleMarked } from './marked';

export type { FinishReason } from './deviceStore';
export { isAnswered } from './finishCheck';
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
/** Practice checks encourage: a right answer is cheered, a wrong one points at the reason below. */
export const CHECK_WORDS = { good: 'Right! Nice work.', bad: 'Not right — see why below.' };
export const CHECK_DETAILS_MISSING = 'The correct answer could not be loaded. It may be on your results page.';
export type QuizProps = {
  quiz: PublicQuiz;
  nickname: Nickname;
  /** The try's questions as the quiz server sent them (no answers). */
  questions: StudentQuestion[];
  /** Started only after the quiz server saved the try. */
  timer: QuizTimer;
  /** Answers saved on this device, when a try continues after a refresh. */
  answers?: Record<string, Answer>;
  /**
   * Called after every change, and every 15 seconds so the device store sees the clock move on.
   * Returns true when the answers were written to the device; only then does the page say "Answer saved".
   */
  onSave?: (answers: Record<string, Answer>) => boolean | void;
  /** Questions marked for review, saved on this device. Marks are never sent to the quiz server. */
  marked?: string[];
  /** Called with the new marks whenever a question is marked or unmarked. */
  onMarkedChange?: (marked: string[]) => void;
  /** True when the student reached the last question before (a resumed try): Finish stays shown. */
  initialIndex?: number;
  onNavigate?: (index: number) => void;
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

/** True on phone-width screens, where the question numbers fold behind a button. */
function useNarrow(): boolean {
  const query = (): MediaQueryList | null => {
    try {
      return window.matchMedia('(max-width: 768px)');
    } catch {
      return null;
    }
  };
  const [narrow, setNarrow] = useState(() => query()?.matches ?? false);
  useEffect(() => {
    const q = query();
    if (!q) return undefined;
    const change = () => setNarrow(q.matches);
    q.addEventListener('change', change);
    return () => q.removeEventListener('change', change);
  }, []);
  return narrow;
}

export const clock = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** A key press described for keyboard answering: where it was pressed decides what it may do. */
function keyInputOf(e: KeyboardEvent): KeyInput {
  const el = e.target instanceof HTMLElement ? e.target : null;
  const field = el?.closest<HTMLInputElement>('input');
  // Radio buttons and checkboxes are choices, not text fields: the number keys still choose there.
  const inEditable = !!el && (el.isContentEditable || !!el.closest('textarea, select') || (!!field && field.type !== 'radio' && field.type !== 'checkbox'));
  return {
    key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, repeat: e.repeat,
    dialogOpen: !!document.querySelector('dialog[open]'),
    inEditable,
    // Arrows stay with the choices (radio group, tick boxes, the order list's rows) instead of changing the question.
    // The "Use this order" button is outside the list, so the arrows move on from there.
    inRadiogroup: !!el?.closest('[role="radiogroup"], .choices, .order-list'),
    inNav: !!el?.closest('.question-nav'),
  };
}

/** The question page. It has no main menu. Answers stay in page memory (and on the device, through onSave). */
export function Quiz({ initialIndex = 0, onNavigate, quiz, nickname, questions, timer, answers: initial, onSave, marked: markedBefore, onMarkedChange, reachedLast: reachedBefore = false, onReachedLast, onFinish, practice, ranking }: QuizProps) {
  const [index, setIndex] = useState(initialIndex);
  const [reachedLast, setReachedLast] = useState(reachedBefore);
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => ({ ...initial }));
  const [marked, setMarked] = useState<string[]>(() => [...(markedBefore ?? [])]);
  // The timer's warning words for screen readers. The ticking clock lives in TimerChip, so this page
  // re-renders only when the warning changes (at 5, 2 and 1 minutes), not every second.
  const [announce, setAnnounce] = useState(() => timerWarning(timer.remaining()).text);
  const [confirming, setConfirming] = useState(false);
  // The block guide: the student's own open/close choice for the shown question, when they made one.
  const [guideChoice, setGuideChoice] = useState<{ qid: string; open: boolean } | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const [navOpen, setNavOpen] = useState(false);
  const [navFocus, setNavFocus] = useState(initialIndex);
  const narrow = useNarrow();
  const navId = useId();
  const guideRegionId = useId();
  const navButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const seenGuides = useRef(new Set<string>());
  // The guide's starting state for the shown question, worked out as the question first renders so the
  // guide is part of the same paint (no second render after the question appears). `auto`: it opened
  // by itself because this code style is new in this try.
  const guideLatch = useRef<{ qid: string; open: boolean; auto: boolean } | null>(null);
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
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');
  const [burst, setBurst] = useState<Burst | null>(null);
  const checkedRef = useRef(checked);
  checkedRef.current = checked;
  const practiceRef = useRef(practice);
  practiceRef.current = practice;
  const detailsBusy = useRef(false);
  const checkBusy = useRef(false);
  const mounted = useRef(true);
  const result = useRef<HTMLDivElement>(null);
  const focusResult = useRef(false);
  useEffect(() => () => { mounted.current = false; }, []);

  const q = questions[index]!;
  const styles = useMemo(() => guideStyles(q), [q]);
  // Python code has no blocks, so its guide is named for the language.
  const guideName = styles.includes('python') ? 'Python guide' : 'block guide';
  const firstDrawingId = useMemo(
    () => questions.find((x) => x.target || x.choices.some((c) => c.drawing))?.questionId,
    [questions],
  );
  const gridNote = q.questionId === firstDrawingId ? 'full' as const : 'collapsed' as const;
  const multiple = answerTypeOf(q) === 'multiple';
  const answeredCount = useMemo(
    () => questions.filter((x) => isAnswered(answers[x.questionId])).length,
    [questions, answers],
  );
  const checkOf = useMemo(() => new Map(checked.map((c) => [c.questionId, c])), [checked]);
  const streak = useMemo(() => currentStreak(checked.map((c) => c.right)), [checked]);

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

  // Finishing, once only: the timer freezes, the leaving warning goes, and the page hands over.
  const finish = (reason: FinishReason) => {
    if (!timer.finishOnce(reason)) return;
    warnOnLeave.current = false;
    callbacks.current.onFinish(latest.current, reason);
  };
  finishRef.current = finish;

  // The regular device save, so the store sees the clock move on. It never changes what is shown, so
  // it lives apart from the ticking clock and causes no re-renders. A paused or sleeping tab runs no
  // timers, so it also checks as soon as the tab is back.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let lastSave = Date.now();
    const check = () => {
      if (signal.aborted) return;
      if (Date.now() - lastSave >= HEARTBEAT_MS || Date.now() < lastSave) {
        lastSave = Date.now();
        callbacks.current.onSave?.(latest.current);
      }
    };
    const interval = setInterval(check, 1000);
    signal.addEventListener('abort', () => clearInterval(interval));
    document.addEventListener('visibilitychange', check, { signal });
    window.addEventListener('focus', check, { signal });
    window.addEventListener('pageshow', check, { signal });
    return () => controller.abort();
  }, [timer]);

  // A resumed practice try: the correct answers and explanations of earlier checks come from the quiz server.
  // If they cannot be loaded, the student can ask again; a successful retry moves the keyboard to the result.
  const loadDetails = (fromRetry: boolean) => {
    const details = practiceRef.current?.details;
    if (!details || detailsBusy.current) return;
    detailsBusy.current = true;
    setDetailsLoading(true);
    details().then((all) => {
      if (!mounted.current) return;
      setReplies((now) => ({ ...all, ...now }));
      // A check the server kept but whose reply never arrived: added in question order.
      const known = new Set(checkedRef.current.map((c) => c.questionId));
      const added = questions.filter((x) => Object.hasOwn(all, x.questionId) && !known.has(x.questionId))
        .map((x) => ({ questionId: x.questionId, right: all[x.questionId]!.right === true }));
      if (added.length > 0) setChecked((now) => [...now, ...added.filter((a) => !now.some((c) => c.questionId === a.questionId))]);
      setDetailsFailed(false);
      if (fromRetry) focusResult.current = true;
    }, () => {
      if (mounted.current) setDetailsFailed(true);
    }).finally(() => {
      detailsBusy.current = false;
      if (mounted.current) setDetailsLoading(false);
    });
  };
  useEffect(() => {
    loadDetails(false);
  }, []);

  // After a check, the keyboard goes to its result, which says right or not right and shows the correct answer.
  useEffect(() => {
    if (focusResult.current && result.current) {
      focusResult.current = false;
      result.current.focus();
    }
  });

  // A guide opens the first time a question with its code style is shown. The latch is set as the
  // question first renders, so the guide paints with the question instead of in a second render.
  if (guideLatch.current?.qid !== q.questionId) {
    const auto = styles.some((st) => !seenGuides.current.has(st));
    styles.forEach((st) => seenGuides.current.add(st));
    guideLatch.current = { qid: q.questionId, open: auto, auto };
  }
  const guideOpen = guideChoice?.qid === q.questionId ? guideChoice.open : guideLatch.current.open;
  const setGuideOpen = (open: boolean) => setGuideChoice({ qid: q.questionId, open });

  // Keyboard and screen reader users start at the question, and stay with it after Previous, Next or a number.
  useEffect(() => {
    heading.current?.focus();
    setNavFocus(index);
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
    onNavigate?.(target);
  };
  const toggleMark = () => {
    const next = toggleMarked(marked, q.questionId);
    setMarked(next);
    onMarkedChange?.(next);
  };
  const answer = useCallback((questionId: string, a: Answer) => {
    if (checkedRef.current.some((c) => c.questionId === questionId)) return; // a checked question is locked
    const next = { ...latest.current, [questionId]: a };
    latest.current = next;
    setAnswers(next);
    // "Answer saved" only when the device really kept it (storage can be refused, for example in private mode).
    if (callbacks.current.onSave?.(next) === true) setSavedCount((n) => n + 1);
  }, []);
  // A steady handler for the shown question, so the question view is not rebuilt by unrelated changes.
  const answerCurrent = useCallback((a: Answer) => answer(q.questionId, a), [answer, q.questionId]);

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
      if (mounted.current) setCheckError(`${studentMessage(e)} Your answer is still here. Try Check again.`);
    } finally {
      checkBusy.current = false;
      if (mounted.current) setChecking(false);
    }
  };
  const shownCheck = checkOf.get(q.questionId);
  const shownReply = replies[q.questionId];

  // Keyboard answering: 1 to 4 choose, arrows move. Answers go through answer(), so a checked question
  // stays locked. The listener is registered once and reads the shown question from a ref updated on
  // every render, so a fast second arrow press can never meet a stale listener from the question
  // before (effects run after paint; refs are already current).
  const keyState = useRef({ index, questions });
  keyState.current = { index, questions };
  const goRef = useRef(go);
  goRef.current = go;
  // A layout effect, so the listener is there before the question is painted: a key pressed as soon as the
  // question shows is never lost.
  useLayoutEffect(() => {
    const controller = new AbortController();
    const onKey = (e: KeyboardEvent) => {
      const { index: at, questions: all } = keyState.current;
      const shown = all[at]!;
      const action = keyAction(keyInputOf(e), shown, latest.current[shown.questionId], at, all.length);
      if (!action) return;
      e.preventDefault();
      if (action.kind === 'answer') answer(shown.questionId, action.answer);
      else goRef.current(action.to);
    };
    window.addEventListener('keydown', onKey, { signal: controller.signal });
    return () => controller.abort();
  }, [answer]);

  const timerChip = <TimerChip timer={timer} onTimeUp={() => finishRef.current('timer')} onWarning={setAnnounce} />;

  const navKey = (e: KeyboardEvent, i: number) => {
    const last = questions.length - 1;
    const to = e.key === 'ArrowRight' ? Math.min(last, i + 1)
      : e.key === 'ArrowLeft' ? Math.max(0, i - 1)
        : e.key === 'Home' ? 0
          : e.key === 'End' ? last
            : null;
    if (to === null) return;
    e.preventDefault();
    setNavFocus(to);
    navButtons.current[to]?.focus();
  };

  return (
    <Layout area="plain" title={quiz.name} homeHref={new URLSearchParams(location.search).has('class')?'/?class=':`?quiz=${encodeURIComponent(quiz.id)}`} user={{ name: `You: ${nickname.nickname}` }}>
      <p class="visually-hidden" aria-live="polite">{announce}</p>
      <GuideAnnounce signal={guideLatch.current.auto ? q.questionId : null} name={guideName} />
      <WithRanking narrow="hide" rule={practice ? STAR_RULE_PRACTICE : STAR_RULE_EXAM} {...(ranking ? { view: ranking } : {})}>
      <div class="question-nav-wrap">
        {narrow && (
          <button
            type="button" class="btn alt small-btn nav-toggle" aria-expanded={navOpen} aria-controls={navId}
            onClick={() => setNavOpen((o) => !o)}
          >
            Question {index + 1} of {questions.length}
          </button>
        )}
        <nav class="question-nav" id={navId} aria-label="Questions" hidden={narrow && !navOpen}>
          {questions.map((x, i) => {
            const done = isAnswered(answers[x.questionId]);
            const c = checkOf.get(x.questionId);
            const flag = isMarked(marked, x.questionId);
            const state = `${c ? `checked, ${c.right ? 'right' : 'not right'}` : done ? 'answered' : 'not answered'}${flag ? ', marked for review' : ''}`;
            return (
              <button
                key={x.questionId} type="button"
                ref={(el) => { navButtons.current[i] = el; }}
                class={`question-link ${c ? (c.right ? 'checked-right' : 'checked-wrong') : done ? 'answered' : ''}`}
                tabIndex={i === navFocus ? 0 : -1}
                aria-current={i === index ? 'step' : undefined}
                aria-label={`Question ${i + 1}, ${state}`}
                onClick={() => go(i)}
                onFocus={() => setNavFocus(i)}
                onKeyDown={(e) => navKey(e, i)}
              >
                <span>{i + 1}</span>
                {c ? <Icon name={c.right ? 'check' : 'cross'} /> : done && <span class="nav-dot" aria-hidden="true" />}
                {flag && <Icon name="flag" class="nav-flag" />}
              </button>
            );
          })}
        </nav>
      </div>
      <section class="panel quiz-panel" aria-labelledby="question-heading">
        <div class="quiz-sticky-top">
          {timerChip}
          <div class="progress-row">
            <span class="progress-wrap">
              <progress max={questions.length} value={answeredCount} aria-label="Questions answered" />
              <span class="progress-tick" aria-hidden="true" style={{ insetInlineStart: `${((index + 0.5) / questions.length) * 100}%` }} />
            </span>
            <span class="progress-caption">Answered {answeredCount} of {questions.length}</span>
            {practice && (
              <span class="celebrate-at streak-at">
                <span class="streak-count"><Icon name="star" />In a row: {streak}</span>
                <Celebration burst={burst} align="end" />
              </span>
            )}
          </div>
          {/* Shown once the student has reached the last question, and kept after that (also after a reload).
              Not while a Check waits for the quiz server, so the results always include that check. */}
          {(reachedLast || index === questions.length - 1) && (
            <button type="button" class="btn quiz-finish" disabled={checking} onClick={() => setConfirming(true)}>Finish quiz</button>
          )}
        </div>
        <div class="row between">
          <h2 key={index} id="question-heading" class="question-heading" tabIndex={-1} ref={heading}>Question {index + 1} of {questions.length}</h2>
          <button
            type="button" class={`btn alt small-btn mark-toggle${isMarked(marked, q.questionId) ? ' marked' : ''}`}
            aria-pressed={isMarked(marked, q.questionId)} aria-label={isMarked(marked, q.questionId) ? 'Marked for review' : 'Mark for review'} onClick={toggleMark}
          >
            <Icon name="flag" />
            <span class="label-long">{isMarked(marked, q.questionId) ? 'Marked for review' : 'Mark for review'}</span>
            <span class="label-short">{isMarked(marked, q.questionId) ? 'Marked' : 'Mark'}</span>
          </button>
          {styles.length > 0 && (
            <button
              type="button" class="btn alt small-btn" ref={showGuide}
              aria-expanded={guideOpen} aria-controls={guideRegionId} aria-label={guideOpen ? `Hide ${guideName}` : `Show ${guideName}`}
              onClick={() => (guideOpen ? closeGuide() : setGuideOpen(true))}
            >
              <span class="label-long">{guideOpen ? `Hide ${guideName}` : `Show ${guideName}`}</span>
              <span class="label-short">{guideOpen ? 'Hide guide' : guideName.charAt(0).toUpperCase() + guideName.slice(1)}</span>
            </button>
          )}
        </div>
        <div id={guideRegionId} hidden={!guideOpen}>
          {guideOpen && styles.map((s) => <Guide key={s} style={s} onClose={closeGuide} />)}
        </div>
        {shownCheck ? (
          shownReply ? (
            <Question
              key={`${q.questionId} checked`}
              question={withAnswerKey(q, shownReply.correct, shownReply.explanation)}
              answer={answers[q.questionId]}
              onAnswer={() => undefined}
              review={{ correct: shownCheck.right, words: CHECK_WORDS, focusRef: result }}
              gridNote={gridNote}
            />
          ) : (
            <>
              <Question key={`${q.questionId} checked`} question={q} answer={answers[q.questionId]} onAnswer={() => undefined} review={{ correct: shownCheck.right }} gridNote={gridNote} />
              <div class="stack question-result" ref={result} tabIndex={-1}>
                <Verdict correct={shownCheck.right} words={CHECK_WORDS} />
                <p class="soft" role="status">{detailsFailed ? CHECK_DETAILS_MISSING : 'Loading the correct answer…'}</p>
                {detailsFailed && (
                  <div class="row">
                    <button
                      type="button" class="btn alt small-btn" disabled={detailsLoading} aria-busy={detailsLoading || undefined}
                      onClick={() => loadDetails(true)}
                    >
                      {detailsLoading && <span class="spinner" aria-hidden="true" />}Try loading again
                    </button>
                  </div>
                )}
              </div>
            </>
          )
        ) : (
          <Question
            key={q.questionId}
            question={q}
            answer={answers[q.questionId]}
            onAnswer={answerCurrent}
            gridNote={gridNote}
          />
        )}
        {multiple && !shownCheck && !practice && <p class="multiple-hint">Pick all that fit.</p>}
        <div class="quiz-bottom">
          {practice && !shownCheck && (
            <div class="check-row">
              <button
                type="button" class="btn" disabled={checking || !isAnswered(answers[q.questionId])} aria-busy={checking || undefined}
                onClick={() => void check()}
              >
                {checking && <span class="spinner" aria-hidden="true" />}{checking ? 'Checking…' : 'Check'}
              </button>
              {isAnswered(answers[q.questionId]) ? (
                <span class="lock-warning"><Icon name="alert" />You cannot change this answer after you press Check.</span>
              ) : (
                <span class="check-hint">Choose an answer, then Check</span>
              )}
              {multiple && <span class="multiple-hint">Make sure you picked all that fit.</span>}
            </div>
          )}
          {checkError && <p class="message error" role="alert">{checkError}</p>}
          <div class="row between quiz-actions">
            <div class="row">
              <button type="button" class="btn alt" disabled={index === 0} onClick={() => go(index - 1)}>Previous</button>
              <button type="button" class="btn" disabled={index === questions.length - 1} onClick={() => go(index + 1)}>Next</button>
            </div>
            <span class="answer-saved" aria-live="polite">{savedCount > 0 && <span key={savedCount}>Answer saved</span>}</span>
          </div>
          <p class="keyboard-hint">Keyboard: press 1–4 to choose an answer. Use the arrow keys to move between questions. In a text answer, press Tab first.</p>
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
          <FinishCheck
            items={finishCheckItems(questions, answers, marked)}
            onJump={(to) => {
              setConfirming(false);
              if (to === index) {
                // After the dialog closes (it would take the focus back), land on the question heading.
                requestAnimationFrame(() => heading.current?.focus());
              } else go(to);
            }}
          />
          <p>You cannot change your answers after this.</p>
        </Dialog>
      )}
    </Layout>
  );
}

/**
 * Says "Block guide opened." (or "Python guide opened.") to screen readers when a guide opens by itself for a new question
 * (`signal` is that question's ID). Its own tiny state keeps the announcement from re-rendering
 * the question view.
 */
function GuideAnnounce({ signal, name }: { signal: string | null; name: string }) {
  const [count, setCount] = useState(0);
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (signal !== null && signal !== last.current) {
      last.current = signal;
      setCount((n) => n + 1);
    }
  }, [signal]);
  return <p class="visually-hidden" aria-live="polite">{count > 0 && <span key={count}>{name.charAt(0).toUpperCase() + name.slice(1)} opened.</span>}</p>;
}

/**
 * The ticking clock. It owns the once-a-second update, so the question view beside it is not rebuilt
 * every second. It reports the warning words when they change, and calls onTimeUp once at zero. A
 * paused or sleeping tab runs no timers, so it also checks as soon as the tab is back.
 */
function TimerChip({ timer, onTimeUp, onWarning }: { timer: QuizTimer; onTimeUp: () => void; onWarning: (text: string) => void }) {
  const [left, setLeft] = useState(() => timer.remaining());
  const callbacks = useRef({ onTimeUp, onWarning });
  callbacks.current = { onTimeUp, onWarning };
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let fired = false;
    let warned = timerWarning(timer.remaining()).text;
    const tick = () => {
      if (signal.aborted) return;
      const remaining = timer.remaining();
      setLeft(remaining);
      const text = timerWarning(remaining).text;
      if (text !== warned) {
        warned = text;
        callbacks.current.onWarning(text);
      }
      if (remaining <= 0 && !fired) {
        fired = true;
        callbacks.current.onTimeUp();
      }
    };
    const interval = setInterval(tick, 1000);
    signal.addEventListener('abort', () => clearInterval(interval));
    document.addEventListener('visibilitychange', tick, { signal });
    window.addEventListener('focus', tick, { signal });
    window.addEventListener('pageshow', tick, { signal });
    tick();
    return () => controller.abort();
  }, [timer]);
  const warning = timerWarning(left);
  const timerLabel = warning.tier === 'one' ? 'Less than 1 minute left' : warning.tier === 'two' ? 'Less than 2 minutes left' : '';
  return (
    <span class={`chip timer ${warning.tier === 'one' ? 'low' : warning.tier === 'two' ? 'warn' : ''}`} role="timer">
      <span>Time left</span>
      <span class="timer-value">{clock(left)}</span>
      {timerLabel && <span class="timer-left-label">{timerLabel}</span>}
    </span>
  );
}

/** The finish check: what is not answered yet and what is marked, each a button back to its question. */
function FinishCheck({ items, onJump }: { items: ReturnType<typeof finishCheckItems>; onJump: (to: number) => void }) {
  const missing = unansweredItems(items);
  const flagged = markedItems(items);
  if (missing.length === 0 && flagged.length === 0) return <p>You have answered every question.</p>;
  const list = (label: string, group: typeof missing) => group.length > 0 && (
    <div class="finish-check-group">
      <p class="finish-check-label">{label}</p>
      <div class="row finish-check-list">
        {group.map((i) => (
          <button key={i.questionId} type="button" class="btn alt small-btn" onClick={() => onJump(i.index)}>
            Go to question {i.index + 1}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <>
      {list('Not answered yet:', missing)}
      {list('Marked for review:', flagged)}
    </>
  );
}
