import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { studentMessage, toAppError } from '../data/errors';
import { recentEntries, type ProgressEntry } from './progress';
import type { Nickname, PublicQuiz } from '../data/student';
import { cleanNickname } from '../quiz/nickname';
import { availability } from '../quiz/settings';
import { cleanStudentId, STUDENT_ID_BAD_CHARS, STUDENT_ID_TOO_LONG } from '../quiz/studentId';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { Layout, type MenuItem } from '../ui/Layout';
import { DeviceStore } from './deviceStore';
import { clock } from './Quiz';

export const NICKNAME_MESSAGE = "Don't use your real name. Use the same nickname each time.";
/** The optional class name / student ID: only the quiz's teacher ever sees it. */
export const STUDENT_ID_LABEL = 'Class name / student ID';
export const STUDENT_ID_HINT = 'Optional.';
export const STUDENT_ID_PASSWORD_NOTE = 'Do not enter your Logiscool password.';
export const NOT_AVAILABLE = 'This quiz is not available. Ask your teacher for a new link.';
export const SLOW_START = 'Still loading. Check your internet, or try again in a few minutes.';
export const NO_STORAGE = "This device can't remember your try. Don't close this page.";
export const TRY_LIMIT_REACHED = 'You have used all your tries for this quiz on this device.';
export { START_PRIVACY } from '../privacy/copy';

/** "20 questions, chosen from 74" when each try draws some of the questions, else the number of questions. */
export function questionsText(quiz: Pick<PublicQuiz, 'questionCount' | 'questionsPerTry'>): string {
  return quiz.questionsPerTry < quiz.questionCount
    ? `${quiz.questionsPerTry} questions, chosen from ${quiz.questionCount}`
    : String(quiz.questionCount);
}
const SLOW_AFTER_MS = 15_000;

/** A try saved on this device that can continue. */
export type RunningTry = { nickname: string; key: string; secondsLeft: () => number };

export type StartProps = {
  quiz: PublicQuiz;
  /** The last nickname used on this device for this quiz ('' if none). */
  historyFor?: (key: string) => ProgressEntry[];
  savedNickname: string;
  storageOk: boolean;
  /** Something for this quiz is saved on this device, so Not you? Change can clear it. */
  hasSaved: boolean;
  running: RunningTry | null;
  /** Put the keyboard in the nickname box when the page opens (after Not you? Change). */
  focusNickname?: boolean;
  /** Tries started on this device for a nickname key. */
  triesUsed: (key: string) => number;
  /** Saves a new try. Resolves once the save is confirmed and the quiz is shown; rejects with an AppError. */
  onStart: (nickname: Nickname) => Promise<void>;
  /** Continues the saved try. Returns false when there was nothing to continue, so the page stays. */
  onContinue: () => boolean;
  onForget: () => void;
};

export const opensMessage = (opensAt: Date): string =>
  `This quiz opens on ${opensAt.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}.`;

/** Start opens the link again (a new page). Results works only on the page that finished a try. */
export const studentMenu = (quizId: string, current: 'start' | 'results', onResults?: () => void): MenuItem[] => [
  { id: 'start', label: 'Start', icon: 'start', current: current === 'start', href: `?quiz=${encodeURIComponent(quizId)}` },
  current === 'results'
    ? { id: 'results', label: 'Results', icon: 'results', current: true, onSelect: onResults ?? (() => undefined) }
    : { id: 'results', label: 'Results', icon: 'results', disabled: true },
];

/** The message for a start that was refused or failed. */
export function startError(e: unknown): string {
  const err = toAppError(e);
  if (err.kind === 'denied' || err.kind === 'unavailable') return NOT_AVAILABLE;
  return studentMessage(err);
}

/** localStorage, or null when the browser blocks it. */
function deviceStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Quiz details, nickname, privacy notice, and Continue for a try saved on this device. */
export function Start({ quiz, historyFor, savedNickname, storageOk, hasSaved, running, focusNickname, triesUsed, onStart, onContinue, onForget }: StartProps) {
  const id = useId();
  // The device memory for the optional student ID (the nickname arrives as a prop; the ID is read and
  // kept here, so the page that owns the try flow does not change). One store for this quiz.
  const storeRef = useRef<DeviceStore | null>(null);
  if (storeRef.current === null) storeRef.current = new DeviceStore(quiz.id, deviceStorage());
  const store = storeRef.current;
  const [nickname, setNickname] = useState(savedNickname);
  const [studentId, setStudentId] = useState(() => store.load().studentId ?? '');
  const [error, setError] = useState('');
  const [idError, setIdError] = useState('');
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [dialog, setDialog] = useState<'again' | 'forget' | null>(null);
  const [left, setLeft] = useState(() => running?.secondsLeft() ?? 0);
  const starting = useRef(false); // blocks a second click before the page updates
  const mounted = useRef(true);
  const expiredSent = useRef(false);
  const nicknameBox = useRef<HTMLInputElement>(null);
  const studentIdBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusNickname) nicknameBox.current?.focus();
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const s = running.secondsLeft();
      setLeft(s);
      // The page finishes a try whose time has run out, once. Not while a new try is being saved.
      if (s <= 0 && !expiredSent.current && !starting.current) {
        expiredSent.current = true;
        // Nothing changed (no try to finish), so a later tick may try again.
        if (!onContinue()) expiredSent.current = false;
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [running]);

  const clean = cleanNickname(nickname);
  const limitReached = quiz.tryLimit > 0 && clean.ok && triesUsed(clean.key) >= quiz.tryLimit;
  const last = limitReached && !running && savedNickname === nickname && historyFor
    ? recentEntries(historyFor(clean.key), 1)[0] : undefined;
  const againAllowed = running !== null && !(quiz.tryLimit > 0 && triesUsed(running.key) >= quiz.tryLimit);

  const start = async (raw: string) => {
    if (starting.current) return;
    setError('');
    setIdError('');
    const refuse = (message: string) => {
      setError(message);
      nicknameBox.current?.focus();
    };
    const checked = cleanNickname(raw);
    if (!checked.ok) {
      refuse(checked.message);
      return;
    }
    // The optional class name / student ID, checked exactly as the quiz server checks it. With the
    // form shown, the box is what counts (empty means not provided). Starting again over a running
    // try shows no box, so only the ID remembered for that try's nickname goes with it.
    let sid: string | undefined;
    if (running) {
      sid = store.studentIdFor(checked.key);
    } else {
      const checkedId = cleanStudentId(studentId);
      if (!checkedId.ok) {
        setIdError(checkedId.message);
        studentIdBox.current?.focus();
        return;
      }
      sid = checkedId.studentId;
    }
    const now = Date.now();
    const open = availability({ opensAt: quiz.opensAt?.getTime() ?? null, closesAt: quiz.closesAt?.getTime() ?? null }, now);
    if (open !== 'open') {
      refuse(open === 'notYet' && quiz.opensAt ? opensMessage(quiz.opensAt) : NOT_AVAILABLE);
      return;
    }
    if (quiz.tryLimit > 0 && triesUsed(checked.key) >= quiz.tryLimit) {
      refuse(TRY_LIMIT_REACHED);
      return;
    }
    starting.current = true;
    setBusy(true);
    setNickname(checked.nickname);
    if (sid) setStudentId(sid);
    // Remember the nickname and ID the student just confirmed, as one pair (an empty box clears the
    // remembered ID). Starting again keeps the memory as it was when that try started.
    if (!running) store.saveIdentity(checked.nickname, sid);
    // The same save keeps waiting: nothing is sent again.
    const slowTimer = setTimeout(() => { if (mounted.current) setSlow(true); }, SLOW_AFTER_MS);
    try {
      await onStart({ nickname: checked.nickname, key: checked.key, studentId: sid ?? null });
    } catch (e) {
      if (mounted.current) {
        const message = startError(e);
        // A student ID the quiz server refused is shown at its box, like the check above.
        if (message === STUDENT_ID_TOO_LONG || message === STUDENT_ID_BAD_CHARS) {
          setIdError(message);
          studentIdBox.current?.focus();
        } else {
          setError(message);
        }
      }
    } finally {
      clearTimeout(slowTimer);
      starting.current = false;
      if (mounted.current) {
        setBusy(false);
        setSlow(false);
      }
    }
  };

  // Continue stays until the new try is saved, so a failed start leaves the old try to continue.
  const confirmAgain = () => {
    setDialog(null);
    void start(running?.nickname ?? nickname);
  };

  return (
    <Layout
      area="student"
      title="Start"
      homeHref={`?quiz=${encodeURIComponent(quiz.id)}`}
      user={{ name: clean.ok ? clean.nickname : 'Welcome', detail: 'Student' }}
      menu={studentMenu(quiz.id, 'start')}
    >
      <section class="panel stack" aria-labelledby={`${id}-quiz`}>
        <h2 id={`${id}-quiz`} dir="auto">{quiz.name}</h2>
        <dl class="quiz-details">
          <div><dt>Course</dt><dd dir="auto">{quiz.courseName}</dd></div>
          <div><dt>Questions</dt><dd>{questionsText(quiz)}</dd></div>
          <div><dt>Time limit</dt><dd>{quiz.timeLimitMinutes} minutes</dd></div>
        </dl>
        <div class="how-it-works stack tight">
          <h3>How it works</h3>
          <ul>
            {quiz.practiceMode ? (
              <>
                <li>Check each answer as you go.</li>
                <li>After Check, you cannot change that answer.</li>
              </>
            ) : null}
            <li>You can skip a question and come back.</li>
            <li>You can finish when you reach the last question.</li>
            <li>If time runs out, the quiz finishes for you.</li>
          </ul>
        </div>
      </section>

      <section class="panel stack" aria-labelledby={`${id}-try`}>
        <div class="row between">
          <h2 id={`${id}-try`}>Your try</h2>
          {storageOk && hasSaved && !busy && (
            <button type="button" class="btn alt small-btn" onClick={() => setDialog('forget')}>Not you? Change</button>
          )}
        </div>
        {running ? (
          <>
            <p>You have an unfinished try as <strong dir="auto">{running.nickname}</strong>.</p>
            <p><span class="chip">Time left: {clock(left)}</span></p>
            <div class="row">
              <button type="button" class="btn" disabled={busy} aria-busy={busy || undefined} onClick={() => onContinue()}>Continue your try</button>
              {againAllowed && (
                <button type="button" class="btn alt" disabled={busy} aria-busy={busy || undefined} onClick={() => setDialog('again')}>
                  {busy && <span class="spinner" aria-hidden="true" />}{busy ? 'Starting…' : 'Start again'}
                </button>
              )}
            </div>
            {error && <p class="message error" role="alert">{error}</p>}
            {slow && <p class="message" role="status">{SLOW_START}</p>}
          </>
        ) : (
          <form
            class="stack start-form"
            onSubmit={(e) => {
              e.preventDefault();
              void start(nickname);
            }}
          >
            <div class="stack tight">
              <p class="small">Choose a made-up nickname. On a shared device, check that the saved name is yours. Leave the student ID blank unless your teacher asks for it.</p>
              <label for={`${id}-nickname`}>Nickname</label>
              <input
                id={`${id}-nickname`} type="text" dir="auto" autocomplete="off" autocapitalize="off" spellcheck={false}
                ref={nicknameBox} value={nickname} readOnly={busy}
                aria-describedby={[`${id}-hint`, ...(error ? [`${id}-error`] : [])].join(' ')}
                aria-invalid={error !== '' && !clean.ok ? true : undefined}
                onInput={(e) => { setNickname(e.currentTarget.value); setError(''); }}
              />
              <p id={`${id}-hint`} class="nickname-hint"><Icon name="alert" /><span>{NICKNAME_MESSAGE}</span></p>
              <p class="small">Your teacher can see your answers after you finish.</p>
            </div>
            <div class="stack tight">
              <label for={`${id}-student-id`}>{STUDENT_ID_LABEL}</label>
              <input
                id={`${id}-student-id`} type="text" dir="auto" autocomplete="off" autocapitalize="off" spellcheck={false}
                ref={studentIdBox} value={studentId} readOnly={busy}
                aria-describedby={[`${id}-student-id-hint`, `${id}-student-id-note`, ...(idError ? [`${id}-student-id-error`] : [])].join(' ')}
                aria-invalid={idError !== '' ? true : undefined}
                onInput={(e) => {
                  const v = e.currentTarget.value;
                  setStudentId(v);
                  setIdError('');
                  // Emptying the box removes the remembered ID from this device at once.
                  if (v.trim() === '') store.clearStudentId();
                }}
              />
              <div class="id-hints">
                <p id={`${id}-student-id-hint`} class="small">{STUDENT_ID_HINT}</p>
                <p id={`${id}-student-id-note`} class="nickname-hint"><Icon name="alert" /><span>{STUDENT_ID_PASSWORD_NOTE}</span></p>
              </div>
              {idError && <p id={`${id}-student-id-error`} class="message error" role="alert">{idError}</p>}
            </div>
            {quiz.tryLimit > 0 && clean.ok && (
              <p class="tries-left">Tries left on this device: {Math.max(0, quiz.tryLimit - triesUsed(clean.key))}</p>
            )}
            {last && <details><summary>View last score on this device</summary>
              <p>You scored {last.score} of {last.total}.</p>
            </details>}
            {limitReached && <p class="message" role="status">{TRY_LIMIT_REACHED}</p>}
            {error && <p id={`${id}-error`} class="message error" role="alert">{error}</p>}
            <div class="row">
              <button type="submit" class="btn start-btn" disabled={busy || limitReached} aria-busy={busy || undefined}>
                {busy && <span class="spinner" aria-hidden="true" />}{busy ? 'Starting…' : 'Start quiz'}
              </button>
            </div>
            {slow && <p class="message" role="status">{SLOW_START}</p>}
          </form>
        )}
        {!storageOk && <p class="message row"><Icon name="alert" /><span>{NO_STORAGE}</span></p>}
      </section>

      <p class="small"><a href="privacy.html">Privacy</a></p>

      {dialog === 'again' && (
        <Dialog title="Start again?" confirmLabel="Start again" onCancel={() => setDialog(null)} onConfirm={confirmAgain}>
          <p>If you start again, you won’t be able to return to your current try.</p>
          <p>Your teacher can see your answers after you finish the new try.</p>
        </Dialog>
      )}
      {dialog === 'forget' && (
        <Dialog
          title="Not you? Change"
          confirmLabel="Clear this device"
          onCancel={() => setDialog(null)}
          onConfirm={() => {
            setDialog(null);
            onForget();
          }}
        >
          <p>This clears your nickname, your class name / student ID and any unfinished try for this quiz from this device. You won’t be able to resume that try.</p>
        </Dialog>
      )}
    </Layout>
  );
}
