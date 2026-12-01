import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Answer } from '../data/schema';
import type { Nickname, PublicQuiz, StudentQuestion } from '../data/student';
import type { QuizTimer } from '../quiz/timer';
import { Dialog } from '../ui/Dialog';
import { Layout } from '../ui/Layout';
import { Question } from '../ui/Question';
import { Guide, guideStyles } from './Guide';
import { Icon } from '../ui/icons';
import type { FinishReason } from './deviceStore';

export type { FinishReason } from './deviceStore';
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
  /** Called once, with the answers at that moment. */
  onFinish: (answers: Record<string, Answer>, reason: FinishReason) => void;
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
export function Quiz({ quiz, nickname, questions, timer, answers: initial, onSave, onFinish }: QuizProps) {
  const [index, setIndex] = useState(0);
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
  const callbacks = useRef({ onSave, onFinish });
  callbacks.current = { onSave, onFinish };

  const q = questions[index]!;
  const styles = guideStyles(q);
  const answeredCount = questions.filter((x) => isAnswered(answers[x.questionId])).length;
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
    setIndex(Math.max(0, Math.min(questions.length - 1, to)));
  };
  const answer = (questionId: string, a: Answer) => {
    const next = { ...latest.current, [questionId]: a };
    latest.current = next;
    setAnswers(next);
    callbacks.current.onSave?.(next);
  };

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
      <nav class="question-nav" aria-label="Questions">
        {questions.map((x, i) => {
          const done = isAnswered(answers[x.questionId]);
          return (
            <button
              key={x.questionId} type="button" class={`question-link ${done ? 'answered' : ''}`}
              aria-current={i === index ? 'step' : undefined}
              aria-label={`Question ${i + 1}, ${done ? 'answered' : 'not answered'}`}
              onClick={() => go(i)}
            >
              <span>{i + 1}</span>
              {done && <Icon name="check" />}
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
        </div>
        {guideOpen && styles.map((s) => <Guide key={s} style={s} onClose={closeGuide} />)}
        <Question
          key={q.questionId}
          question={q}
          answer={answers[q.questionId]}
          onAnswer={(a) => answer(q.questionId, a)}
        />
        <div class="row between quiz-actions">
          <div class="row">
            <button type="button" class="btn alt" disabled={index === 0} onClick={() => go(index - 1)}>Previous</button>
            <button type="button" class="btn alt" disabled={index === questions.length - 1} onClick={() => go(index + 1)}>Next</button>
          </div>
          <button type="button" class="btn" onClick={() => setConfirming(true)}>Finish quiz</button>
        </div>
      </section>
      {confirming && (
        <Dialog
          title="Finish the quiz?"
          confirmLabel="Finish"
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
