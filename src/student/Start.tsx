import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { toAppError } from '../data/errors';
import type { Nickname, Quiz } from '../data/student';
import { cleanNickname } from '../quiz/nickname';
import { availability } from '../quiz/settings';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { Layout, type MenuItem } from '../ui/Layout';
import { clock } from './Quiz';

export const NICKNAME_MESSAGE = 'Do not use your real name. Use the same nickname each time. Your teacher can see your nickname, scores, times and tries.';
export const NOT_AVAILABLE = 'This quiz is not available. Ask your teacher for a new link.';
export const SLOW_START = 'Still waiting. Check your connection. If this continues, the free daily limit may have been reached.';
export const NO_STORAGE = "This device can't remember your try. Don't close this page.";
export const TRY_LIMIT_REACHED = 'You have used all your tries for this quiz on this device.';
const SLOW_AFTER_MS = 15_000;

/** A try saved on this device that can continue. */
export type RunningTry = { nickname: string; secondsLeft: () => number };

export type StartProps = {
  quiz: Quiz;
  /** The last nickname used on this device for this quiz ('' if none). */
  savedNickname: string;
  storageOk: boolean;
  /** Something for this quiz is saved on this device, so Not you? can clear it. */
  hasSaved: boolean;
  running: RunningTry | null;
  /** Tries started on this device for a nickname key. */
  triesUsed: (key: string) => number;
  /** Saves a new try. Resolves once the save is confirmed and the quiz is shown; rejects with an AppError. */
  onStart: (nickname: Nickname) => Promise<void>;
  onContinue: () => void;
  onForget: () => void;
};

export const opensMessage = (opensAt: Date): string =>
  `This quiz opens on ${opensAt.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}.`;

export const studentMenu = (quizId: string, current: 'start' | 'results'): MenuItem[] => [
  { id: 'start', label: 'Start', icon: 'start', current: current === 'start', href: `?quiz=${encodeURIComponent(quizId)}` },
  current === 'results'
    ? { id: 'results', label: 'Results', icon: 'results', current: true, onSelect: () => undefined }
    : { id: 'results', label: 'Results', icon: 'results', disabled: true },
];

/** The message for a start that was refused or failed. */
function startError(e: unknown): string {
  const err = toAppError(e);
  if (err.kind === 'denied' || err.kind === 'unavailable') return NOT_AVAILABLE;
  return err.message;
}

/** Quiz details, nickname, privacy notice, and Continue for a try saved on this device. */
export function Start({ quiz, savedNickname, storageOk, hasSaved, running, triesUsed, onStart, onContinue, onForget }: StartProps) {
  const id = useId();
  const [nickname, setNickname] = useState(savedNickname);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [showRunning, setShowRunning] = useState(running !== null);
  const [dialog, setDialog] = useState<'again' | 'forget' | null>(null);
  const [left, setLeft] = useState(() => running?.secondsLeft() ?? 0);
  const starting = useRef(false); // blocks a second click before the page updates
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  useEffect(() => {
    if (!running || !showRunning) return;
    const tick = () => {
      const s = running.secondsLeft();
      setLeft(s);
      if (s <= 0) onContinue(); // the page finishes a try whose time has run out
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [running, showRunning]);

  const clean = cleanNickname(nickname);
  const limitReached = quiz.tryLimit > 0 && clean.ok && triesUsed(clean.key) >= quiz.tryLimit;

  const start = async (raw: string) => {
    if (starting.current) return;
    setError('');
    const checked = cleanNickname(raw);
    if (!checked.ok) {
      setError(checked.message);
      return;
    }
    const now = Date.now();
    const open = availability({ opensAt: quiz.opensAt?.getTime() ?? null, closesAt: quiz.closesAt?.getTime() ?? null }, now);
    if (open !== 'open') {
      setError(open === 'notYet' && quiz.opensAt ? opensMessage(quiz.opensAt) : NOT_AVAILABLE);
      return;
    }
    if (quiz.tryLimit > 0 && triesUsed(checked.key) >= quiz.tryLimit) {
      setError(TRY_LIMIT_REACHED);
      return;
    }
    starting.current = true;
    setBusy(true);
    setNickname(checked.nickname);
    // The same save keeps waiting: nothing is sent again.
    const slowTimer = setTimeout(() => { if (mounted.current) setSlow(true); }, SLOW_AFTER_MS);
    try {
      await onStart({ nickname: checked.nickname, key: checked.key });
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

  const confirmAgain = () => {
    setDialog(null);
    setShowRunning(false);
    void start(running?.nickname ?? nickname);
  };

  return (
    <Layout
      area="student"
      title="Start"
      user={{ name: clean.ok ? clean.nickname : 'Welcome', detail: 'Student' }}
      menu={studentMenu(quiz.id, 'start')}
    >
      <section class="panel stack" aria-labelledby={`${id}-quiz`}>
        <h2 id={`${id}-quiz`} dir="auto">{quiz.name}</h2>
        <dl class="quiz-details">
          <div><dt>Course</dt><dd dir="auto">{quiz.content.courseName}</dd></div>
          <div><dt>Questions</dt><dd>{quiz.questionCount}</dd></div>
          <div><dt>Sections</dt><dd>{quiz.sectionIds.length}</dd></div>
          <div><dt>Time limit</dt><dd>{quiz.timeLimitMinutes} minutes</dd></div>
        </dl>
      </section>

      <section class="panel stack" aria-labelledby={`${id}-try`}>
        <h2 id={`${id}-try`}>Your try</h2>
        {running && showRunning ? (
          <>
            <p>You have an unfinished try as <strong dir="auto">{running.nickname}</strong>.</p>
            <p><span class="chip">Time left: {clock(left)}</span></p>
            <div class="row">
              <button type="button" class="btn" onClick={onContinue}>Continue your try</button>
              <button type="button" class="btn alt small-btn" onClick={() => setDialog('again')}>Start again</button>
            </div>
          </>
        ) : (
          <form
            class="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void start(nickname);
            }}
          >
            <div class="stack tight">
              <label for={`${id}-nickname`}>Nickname</label>
              <input
                id={`${id}-nickname`} type="text" dir="auto" autocomplete="off" autocapitalize="off" spellcheck={false}
                value={nickname} readOnly={busy} aria-describedby={`${id}-hint`}
                aria-invalid={error !== '' && !clean.ok ? true : undefined}
                onInput={(e) => { setNickname(e.currentTarget.value); setError(''); }}
              />
              <p id={`${id}-hint`} class="soft small">{NICKNAME_MESSAGE}</p>
            </div>
            {limitReached && <p class="message" role="status">{TRY_LIMIT_REACHED}</p>}
            {error && <p class="message error" role="alert">{error}</p>}
            <div class="row">
              <button type="submit" class="btn" disabled={busy || limitReached}>{busy ? 'Starting...' : 'Start quiz'}</button>
            </div>
            {slow && <p class="message" role="status">{SLOW_START}</p>}
          </form>
        )}
        {!storageOk && <p class="message row"><Icon name="alert" /><span>{NO_STORAGE}</span></p>}
        {storageOk && hasSaved && !busy && (
          <div class="row">
            <button type="button" class="btn alt small-btn" onClick={() => setDialog('forget')}>Not you?</button>
          </div>
        )}
      </section>

      <section class="panel stack" aria-labelledby={`${id}-privacy`}>
        <h2 id={`${id}-privacy`}>Privacy</h2>
        <p>
          Firebase saves your nickname, scores, times and number of tries, and which questions were right or wrong.
          It does not save your answers.
        </p>
        {storageOk && (
          <p>
            This device stores your nickname and the try you are doing so you can continue it. It is removed when the try
            is saved. Use <strong>Not you?</strong> on shared computers.
          </p>
        )}
        <p><a href="privacy.html">Read the privacy page</a></p>
      </section>

      {dialog === 'again' && (
        <Dialog title="Start again?" confirmLabel="Start again" onCancel={() => setDialog(null)} onConfirm={confirmAgain}>
          <p>Your unfinished try will stay unfinished, and you cannot continue it. A new try starts now.</p>
        </Dialog>
      )}
      {dialog === 'forget' && (
        <Dialog
          title="Not you?"
          confirmLabel="Clear this device"
          onCancel={() => setDialog(null)}
          onConfirm={() => {
            setDialog(null);
            onForget();
          }}
        >
          <p>This removes the nickname and any unfinished try for this quiz from this device. An unfinished try cannot be continued after this.</p>
        </Dialog>
      )}
    </Layout>
  );
}
