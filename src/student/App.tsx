import { useEffect, useRef, useState } from 'preact/hooks';
import { AppError, toAppError } from '../data/errors';
import type { Answer, Attempt, FinishData, Score } from '../data/schema';
import { finishTry, loadQuiz, startTry, type Nickname, type Quiz as QuizData } from '../data/student';
import { createAttempt } from '../quiz/attempt';
import { questionResults, scoreAttempt } from '../quiz/marking';
import { cleanNickname } from '../quiz/nickname';
import { cryptoRng } from '../quiz/random';
import { availability } from '../quiz/settings';
import { QuizTimer } from '../quiz/timer';
import { Layout } from '../ui/Layout';
import { DeviceStore, type SavedTry } from './deviceStore';
import { Quiz, type FinishReason } from './Quiz';
import { contentVersion, fitsContent } from './tryCheck';
import { Results } from './Results';
import { rejectedSave, type Save } from './saveState';
import { NOT_AVAILABLE, opensMessage, Start, TRY_LIMIT_REACHED, type RunningTry } from './Start';
import './student.css';

type Loaded = { quiz: QuizData; store: DeviceStore; version: string };
type Running = { tryId: string; nickname: Nickname; attempt: Attempt; timer: QuizTimer; answers: Record<string, Answer> };
export type { SaveState } from './saveState';
/** A try shown on the results page. `data` is kept so the same result can be sent again. */
type Finished = {
  tryId: string; nickname: Nickname; reason: FinishReason; attempt: Attempt; answers: Record<string, Answer>;
  score: Score; data: FinishData;
};
type View =
  | { kind: 'noLink' }
  | { kind: 'loading' }
  | { kind: 'error'; error: AppError }
  | { kind: 'notYet'; opensAt: Date }
  | { kind: 'start'; loaded: Loaded }
  | { kind: 'quiz'; loaded: Loaded; run: Running }
  | { kind: 'finished'; loaded: Loaded; result: Finished };

/** A save still waiting this long while the browser is offline shows Not saved. Waiting this long at all too. */
const OFFLINE_FAILED_MS = 5_000;
const SLOW_FAILED_MS = 15_000;

const limitMs = (quiz: QuizData): number => quiz.timeLimitMinutes * 60_000;

/** localStorage, or null when the browser blocks it. */
function deviceStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Emulator builds only: lets a browser test choose a loading error that Firestore cannot be made to give. */
function testLoadFault(): AppError | undefined {
  if (import.meta.env.VITE_USE_EMULATORS !== 'true') return undefined;
  const kind = (window as { __codeOrbitLoadFault?: unknown }).__codeOrbitLoadFault;
  return kind === 'limit' || kind === 'connection' ? new AppError(kind) : undefined;
}

type FinishHooks = { __codeOrbitFinishGate?: Promise<void>; __codeOrbitFinishFault?: unknown };
/** Emulator builds only: lets a browser test hold a finish, or choose an error that Firestore cannot be made to give. */
async function testFinishHooks(): Promise<void> {
  if (import.meta.env.VITE_USE_EMULATORS !== 'true') return;
  const w = window as FinishHooks;
  if (w.__codeOrbitFinishGate) await w.__codeOrbitFinishGate;
  const kind = w.__codeOrbitFinishFault;
  if (kind === 'connection' || kind === 'limit' || kind === 'invalid') throw new AppError(kind);
}

export function quizIdFromAddress(search: string): string | null {
  return new URLSearchParams(search).get('quiz');
}

/** The student page: loads the quiz link, then shows Start, the quiz and the finished try. */
export function App({ quizId }: { quizId: string | null }) {
  const [view, setView] = useState<View>(quizId === null ? { kind: 'noLink' } : { kind: 'loading' });
  const [saves, setSaves] = useState<Record<string, Save>>({});
  const [startKey, setStartKey] = useState(0);
  const [focusNickname, setFocusNickname] = useState(false);
  const sessionTries = useRef(new Map<string, number>()); // also counts when the device cannot remember
  const lastAttempt = useRef<Attempt | undefined>(undefined); // the previous try when the device cannot remember
  const sending = useRef(new Set<string>()); // tries with a save waiting for Firebase

  const setSave = (tryId: string, s: Save) => setSaves((all) => ({ ...all, [tryId]: s }));

  // Start puts the keyboard in the nickname box once after Not you?, not again when it opens later.
  useEffect(() => {
    if (focusNickname) setFocusNickname(false);
  }, [focusNickname]);

  /** The device forgets the try once its finish is settled for good. Never a newer try that replaced it. */
  const doneOnDevice = (loaded: Loaded, tryId: string) => {
    if (loaded.store.load(loaded.version).current?.tryId === tryId) loaded.store.finishTry();
  };

  /** Sends a finish once. While offline it says Not saved but keeps the same save going. */
  const send = (loaded: Loaded, tryId: string, data: FinishData) => {
    if (sending.current.has(tryId)) return;
    sending.current.add(tryId);
    setSave(tryId, { state: 'saving', again: false });
    const began = Date.now();
    let offlineSince: number | null = null;
    const watch = setInterval(() => {
      const now = Date.now();
      offlineSince = navigator.onLine ? null : offlineSince ?? now;
      if ((offlineSince !== null && now - offlineSince >= OFFLINE_FAILED_MS) || now - began >= SLOW_FAILED_MS) {
        setSaves((all) => (all[tryId]?.state === 'saving' ? { ...all, [tryId]: { state: 'failed', again: false } } : all));
      }
    }, 1000);
    testFinishHooks()
      .then(() => finishTry(loaded.quiz, tryId, data))
      .then(() => {
        doneOnDevice(loaded, tryId);
        setSave(tryId, { state: 'saved', again: false });
      })
      .catch((e: unknown) => {
        const result = rejectedSave(toAppError(e).kind);
        // Only connection problems and the limit can work later; then the device keeps the try for Try again.
        if (!result.again) doneOnDevice(loaded, tryId);
        setSave(tryId, result);
      })
      .finally(() => {
        clearInterval(watch);
        sending.current.delete(tryId);
      });
  };

  /**
   * Scores a try, shows the results at once (when `show`), and sends the finish. The device freezes the try
   * first, so a reload can only send this same result again, never continue the try.
   */
  const finish = (loaded: Loaded, t: { tryId: string; nickname: Nickname; attempt: Attempt; answers: Record<string, Answer> }, reason: FinishReason, secondsUsed: number, show: boolean) => {
    const { quiz } = loaded;
    const score = scoreAttempt(t.attempt, t.answers);
    const data: FinishData = { score, secondsUsed, endedBy: reason, questionResults: questionResults(quiz.content, t.attempt, score) };
    if (show) loaded.store.markFinishing(t.tryId, data, t.answers);
    showAndSend(loaded, t, data, show);
  };

  const showAndSend = (loaded: Loaded, t: { tryId: string; nickname: Nickname; attempt: Attempt; answers: Record<string, Answer> }, data: FinishData, show: boolean) => {
    if (show) {
      lastAttempt.current = t.attempt;
      setView({ kind: 'finished', loaded, result: { ...t, reason: data.endedBy, score: data.score, data } });
    }
    send(loaded, t.tryId, data);
  };

  /** A try whose Finish was pressed before the page closed: sends that same result again and shows it. */
  const refinish = (loaded: Loaded, saved: SavedTry & { finishing: FinishData }) => {
    const nickname = savedName(loaded.store.load(loaded.version).nickname, saved.nicknameKey);
    showAndSend(loaded, { ...saved, nickname }, saved.finishing, true);
  };

  /** Finishes a saved try whose time ran out while the page was closed, with its saved answers. */
  const finishLate = (loaded: Loaded, saved: SavedTry, show: boolean) => {
    const used = Math.min(limitMs(loaded.quiz), Math.max(0, saved.seenAt - saved.startedAt, Date.now() - saved.startedAt));
    if (!show) loaded.store.finishTry(); // a new try replaces it on this device straight away
    const nickname = savedName(loaded.store.load(loaded.version).nickname, saved.nicknameKey);
    finish(loaded, { ...saved, nickname }, 'timer', used / 1000, show);
  };

  const load = async (id: string) => {
    setView({ kind: 'loading' });
    try {
      const fault = testLoadFault();
      if (fault) throw fault;
      const quiz = await loadQuiz(id);
      const store = new DeviceStore(quiz.id, deviceStorage());
      const loaded: Loaded = { quiz, store, version: contentVersion(quiz) };
      const record = store.load(loaded.version);
      if (record.current && !fitsContent(record.current.attempt, quiz.content)) store.discardTry();
      const current = store.load(loaded.version).current;
      if (current) {
        const r = store.resumable(current.nicknameKey, Date.now(), limitMs(quiz));
        if (r.state === 'finishing') {
          refinish(loaded, r.saved);
          return;
        }
        if (r.state === 'expired') {
          finishLate(loaded, r.saved, true);
          return;
        }
        if (r.state === 'running') {
          // A try that started before Closes can still finish.
          setView({ kind: 'start', loaded });
          return;
        }
      }
      const now = Date.now();
      const open = availability({ opensAt: quiz.opensAt?.getTime() ?? null, closesAt: quiz.closesAt?.getTime() ?? null }, now);
      if (open === 'notYet' && quiz.opensAt) setView({ kind: 'notYet', opensAt: quiz.opensAt });
      else if (open === 'closed') setView({ kind: 'error', error: new AppError('unavailable', NOT_AVAILABLE) });
      else setView({ kind: 'start', loaded });
    } catch (e) {
      setView({ kind: 'error', error: toAppError(e) });
    }
  };

  useEffect(() => {
    if (quizId !== null) void load(quizId);
  }, [quizId]);

  /** Makes the try, saves it, and shows it only after the save is confirmed. */
  const begin = async (loaded: Loaded, nickname: Nickname): Promise<void> => {
    const { quiz, store, version } = loaded;
    store.saveNickname(nickname.nickname);
    const before = store.load(version);
    if (before.current) {
      const r = store.resumable(before.current.nicknameKey, Date.now(), limitMs(quiz));
      // Race guard: opening the page already finishes a try whose time ran out.
      if (r.state === 'expired') finishLate(loaded, r.saved, false);
      // A finished try stays on the device (to send again after a reload) until the new try replaces it.
      if (r.state === 'finishing') send(loaded, r.saved.tryId, r.saved.finishing);
    }
    // The try this one follows, so values and order change: a try it replaces, else the last one.
    const previous = before.current?.attempt ?? lastAttempt.current ?? store.load(version).previous ?? undefined;
    let attempt: Attempt;
    try {
      attempt = createAttempt(quiz.content, cryptoRng, previous, { shuffle: quiz.shuffle });
    } catch (e) {
      throw new AppError('invalid', e instanceof Error ? e.message : 'This quiz cannot start.');
    }
    const { id: tryId, saved } = startTry(quiz, nickname);
    await saved;
    // The time starts now, when the save is confirmed (the rules check the time used against the server's start).
    const startedAt = Date.now();
    const timer = new QuizTimer(quiz.timeLimitMinutes * 60, () => Date.now(), () => performance.now());
    store.startTry({
      tryId, nicknameKey: nickname.key, contentVersion: version, startedAt, plannedEnd: startedAt + limitMs(quiz),
      seenAt: startedAt, attempt, answers: {},
    });
    sessionTries.current.set(nickname.key, (sessionTries.current.get(nickname.key) ?? 0) + 1);
    lastAttempt.current = attempt;
    setView({ kind: 'quiz', loaded, run: { tryId, nickname, attempt, timer, answers: {} } });
  };

  /** Starts the next try from the results page, with the same checks as Start. Rejects with an AppError. */
  const retry = async (loaded: Loaded, nickname: Nickname): Promise<void> => {
    const { quiz } = loaded;
    const open = availability({ opensAt: quiz.opensAt?.getTime() ?? null, closesAt: quiz.closesAt?.getTime() ?? null }, Date.now());
    if (open === 'notYet' && quiz.opensAt) throw new AppError('unavailable', opensMessage(quiz.opensAt));
    if (open !== 'open') throw new AppError('unavailable', NOT_AVAILABLE);
    if (quiz.tryLimit > 0 && triesUsed(loaded, nickname.key) >= quiz.tryLimit) throw new AppError('invalid', TRY_LIMIT_REACHED);
    await begin(loaded, nickname);
  };

  const triesUsed = (loaded: Loaded, key: string): number =>
    Math.max(loaded.store.load(loaded.version).triesStarted[key] ?? 0, sessionTries.current.get(key) ?? 0);

  /** Continues the try saved on this device, with its answers and the time it has left. False if nothing changed. */
  const resume = (loaded: Loaded): boolean => {
    const { quiz, store, version } = loaded;
    const record = store.load(version);
    const current = record.current;
    if (!current) {
      setView({ kind: 'start', loaded });
      return true;
    }
    const now = Date.now();
    const r = store.resumable(current.nicknameKey, now, limitMs(quiz));
    if (r.state === 'finishing') {
      refinish(loaded, r.saved);
      return true;
    }
    if (r.state === 'expired') {
      finishLate(loaded, r.saved, true);
      return true;
    }
    if (r.state !== 'running') return false;
    const saved = r.saved;
    lastAttempt.current = saved.attempt;
    const usedBefore = Math.max(now, saved.seenAt) - saved.startedAt;
    const timer = new QuizTimer(quiz.timeLimitMinutes * 60, () => Date.now(), () => performance.now(), usedBefore);
    setView({ kind: 'quiz', loaded, run: { tryId: saved.tryId, nickname: savedName(record.nickname, saved.nicknameKey), attempt: saved.attempt, timer, answers: saved.answers } });
    return true;
  };

  if (view.kind === 'noLink') {
    return (
      <Layout area="plain" title="Open your quiz link">
        <section class="panel stack">
          <p>Open the quiz link your teacher gave you.</p>
          <p class="soft">Teachers sign in to make quiz links and see results.</p>
          <p><a href="teacher.html">Teacher sign-in</a></p>
        </section>
      </Layout>
    );
  }
  if (view.kind === 'loading') {
    return (
      <Layout area="plain" title="Quiz">
        <section class="panel"><p role="status">Loading the quiz...</p></section>
      </Layout>
    );
  }
  if (view.kind === 'error') return <LoadError error={view.error} onRetry={() => quizId !== null && void load(quizId)} />;
  if (view.kind === 'notYet') {
    return (
      <Layout area="plain" title="Not open yet">
        <section class="panel stack">
          <p>{opensMessage(view.opensAt)}</p>
          <div class="row">
            <button type="button" class="btn" onClick={() => quizId !== null && void load(quizId)}>Try again</button>
          </div>
        </section>
      </Layout>
    );
  }
  if (view.kind === 'start') {
    const { loaded } = view;
    const { quiz, store, version } = loaded;
    const record = store.load(version);
    const current = record.current;
    let running: RunningTry | null = null;
    if (current && !current.finishing) {
      const end = Math.min(current.plannedEnd, current.startedAt + limitMs(quiz));
      running = {
        nickname: savedName(record.nickname, current.nicknameKey).nickname,
        key: current.nicknameKey,
        secondsLeft: () => Math.max(0, Math.floor((end - Math.max(Date.now(), current.seenAt)) / 1000)),
      };
    }
    return (
      <Start
        key={startKey}
        quiz={quiz}
        savedNickname={record.nickname}
        storageOk={store.available}
        hasSaved={record.nickname !== '' || current !== null}
        running={running}
        focusNickname={focusNickname}
        triesUsed={(key) => triesUsed(loaded, key)}
        onStart={(nickname) => begin(loaded, nickname)}
        onContinue={() => resume(loaded)}
        onForget={() => {
          store.forget();
          setFocusNickname(true);
          setStartKey((k) => k + 1);
        }}
      />
    );
  }
  if (view.kind === 'quiz') {
    const { loaded, run } = view;
    return (
      <Quiz
        key={run.tryId}
        quiz={loaded.quiz}
        nickname={run.nickname}
        attempt={run.attempt}
        timer={run.timer}
        answers={run.answers}
        onSave={(answers) => loaded.store.saveAnswers(answers, Date.now())}
        onFinish={(answers, reason) => finish(loaded, { tryId: run.tryId, nickname: run.nickname, attempt: run.attempt, answers }, reason, run.timer.used(), true)}
      />
    );
  }
  const { loaded, result } = view;
  const save = saves[result.tryId] ?? { state: 'saving', again: false };
  return (
    <Results
      key={result.tryId}
      quiz={loaded.quiz}
      nickname={result.nickname.nickname}
      reason={result.reason}
      attempt={result.attempt}
      answers={result.answers}
      score={result.score}
      saveState={save.state}
      limitReached={loaded.quiz.tryLimit > 0 && triesUsed(loaded, result.nickname.key) >= loaded.quiz.tryLimit}
      onRetry={() => retry(loaded, result.nickname)}
      {...(save.state === 'failed' && save.again ? { onSaveAgain: () => send(loaded, result.tryId, result.data) } : {})}
    />
  );
}

function savedName(nickname: string, key: string): Nickname {
  const c = cleanNickname(nickname);
  return c.ok && c.key === key ? { nickname: c.nickname, key } : { nickname: key, key };
}

function LoadError({ error, onRetry }: { error: AppError; onRetry: () => void }) {
  const unavailable = error.kind === 'unavailable' || error.kind === 'denied';
  const retry = error.kind === 'connection' || error.kind === 'limit' || error.kind === 'unknown';
  const title = unavailable ? 'Quiz not available' : retry ? 'Could not load the quiz' : 'This quiz cannot be opened';
  return (
    <Layout area="plain" title={title}>
      <section class="panel stack">
        <p role="alert">{unavailable ? NOT_AVAILABLE : error.message}</p>
        {retry && (
          <div class="row">
            <button type="button" class="btn" onClick={onRetry}>Try again</button>
          </div>
        )}
      </section>
    </Layout>
  );
}
