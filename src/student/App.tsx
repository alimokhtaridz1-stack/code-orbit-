import { useEffect, useRef, useState } from 'preact/hooks';
import { AppError, toAppError } from '../data/errors';
import type { Answer, Attempt, Score } from '../data/schema';
import { finishTry, loadQuiz, startTry, type Nickname, type Quiz as QuizData } from '../data/student';
import { createAttempt } from '../quiz/attempt';
import type { QuizContent } from '../quiz/content';
import { questionResults, scoreAttempt } from '../quiz/marking';
import { cleanNickname } from '../quiz/nickname';
import { cryptoRng } from '../quiz/random';
import { availability } from '../quiz/settings';
import { QuizTimer } from '../quiz/timer';
import { Layout } from '../ui/Layout';
import { DeviceStore, type SavedTry } from './deviceStore';
import { Quiz, type FinishReason } from './Quiz';
import { NOT_AVAILABLE, opensMessage, Start, studentMenu, type RunningTry } from './Start';
import './student.css';

type Loaded = { quiz: QuizData; store: DeviceStore; version: string };
type Running = { tryId: string; nickname: Nickname; attempt: Attempt; timer: QuizTimer; answers: Record<string, Answer> };
export type SaveState = 'saving' | 'saved' | 'failed' | 'unconfirmed';
type Finished = { tryId: string; nickname: string; reason: FinishReason; score: Score; questionCount: number };
type View =
  | { kind: 'noLink' }
  | { kind: 'loading' }
  | { kind: 'error'; error: AppError }
  | { kind: 'notYet'; opensAt: Date }
  | { kind: 'start'; loaded: Loaded }
  | { kind: 'quiz'; loaded: Loaded; run: Running }
  | { kind: 'finished'; loaded: Loaded; result: Finished };

const limitMs = (quiz: QuizData): number => quiz.timeLimitMinutes * 60_000;

/** Identifies this quiz's question copy, so a try saved for other content is never trusted. */
export function contentVersion(quiz: Pick<QuizData, 'id' | 'content'>): string {
  const text = JSON.stringify(quiz.content);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${quiz.id}:${text.length}:${h.toString(16)}`;
}

/** True when a saved attempt has exactly the quiz's questions, each in its own section. */
export function fitsContent(attempt: Attempt, content: QuizContent): boolean {
  const sectionOf = new Map<string, string>();
  for (const s of content.sections) for (const q of s.questions) sectionOf.set(q.id, s.id);
  const ids = new Set(attempt.questions.map((q) => q.questionId));
  return ids.size === sectionOf.size && attempt.questions.length === sectionOf.size &&
    attempt.questions.every((q) => sectionOf.get(q.questionId) === q.sectionId);
}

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

export function quizIdFromAddress(search: string): string | null {
  return new URLSearchParams(search).get('quiz');
}

/** The student page: loads the quiz link, then shows Start, the quiz and the finished try. */
export function App({ quizId }: { quizId: string | null }) {
  const [view, setView] = useState<View>(quizId === null ? { kind: 'noLink' } : { kind: 'loading' });
  const [saveStates, setSaveStates] = useState<Record<string, SaveState>>({});
  const [startKey, setStartKey] = useState(0);
  const sessionTries = useRef(new Map<string, number>()); // also counts when the device cannot remember

  const setSave = (tryId: string, s: SaveState) => setSaveStates((all) => ({ ...all, [tryId]: s }));

  /** Sends the finish once. The device forgets the try only when Firebase confirms it (or refuses it for good). */
  const finish = (loaded: Loaded, t: { tryId: string; nickname: string; attempt: Attempt; answers: Record<string, Answer> }, reason: FinishReason, secondsUsed: number, show: boolean) => {
    const { quiz, store } = loaded;
    const score = scoreAttempt(t.attempt, t.answers);
    if (show) {
      setSave(t.tryId, 'saving');
      setView({ kind: 'finished', loaded, result: { tryId: t.tryId, nickname: t.nickname, reason, score, questionCount: quiz.questionCount } });
    }
    finishTry(quiz, t.tryId, { score, secondsUsed, endedBy: reason, questionResults: questionResults(quiz.content, t.attempt, score) })
      .then(() => {
        if (show) store.finishTry();
        setSave(t.tryId, 'saved');
      })
      .catch((e: unknown) => {
        const err = toAppError(e);
        // A refused finish cannot work later (the try may already be finished, or the quiz deleted).
        if (show && err.kind === 'denied') store.finishTry();
        setSave(t.tryId, err.kind === 'denied' ? 'unconfirmed' : 'failed');
      });
  };

  /** Finishes a saved try whose time ran out while the page was closed, with its saved answers. */
  const finishLate = (loaded: Loaded, saved: SavedTry, show: boolean) => {
    const used = Math.min(limitMs(loaded.quiz), Math.max(0, saved.seenAt - saved.startedAt, Date.now() - saved.startedAt));
    if (!show) loaded.store.finishTry(); // a new try replaces it on this device straight away
    const nickname = savedName(loaded.store.load(loaded.version).nickname, saved.nicknameKey).nickname;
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
      if (r.state === 'expired') finishLate(loaded, r.saved, false);
    }
    let attempt: Attempt;
    try {
      attempt = createAttempt(quiz.content, cryptoRng, store.load(version).previous ?? undefined, { shuffle: quiz.shuffle });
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
    setView({ kind: 'quiz', loaded, run: { tryId, nickname, attempt, timer, answers: {} } });
  };

  /** Continues the try saved on this device, with its answers and the time it has left. */
  const resume = (loaded: Loaded) => {
    const { quiz, store, version } = loaded;
    const record = store.load(version);
    const current = record.current;
    if (!current) {
      setView({ kind: 'start', loaded });
      return;
    }
    const now = Date.now();
    const r = store.resumable(current.nicknameKey, now, limitMs(quiz));
    if (r.state === 'expired') {
      finishLate(loaded, r.saved, true);
      return;
    }
    if (r.state !== 'running') return;
    const saved = r.saved;
    const usedBefore = Math.max(now, saved.seenAt) - saved.startedAt;
    const timer = new QuizTimer(quiz.timeLimitMinutes * 60, () => Date.now(), () => performance.now(), usedBefore);
    setView({ kind: 'quiz', loaded, run: { tryId: saved.tryId, nickname: savedName(record.nickname, saved.nicknameKey), attempt: saved.attempt, timer, answers: saved.answers } });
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
    if (current) {
      const end = Math.min(current.plannedEnd, current.startedAt + limitMs(quiz));
      running = {
        nickname: savedName(record.nickname, current.nicknameKey).nickname,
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
        triesUsed={(key) => Math.max(record.triesStarted[key] ?? 0, sessionTries.current.get(key) ?? 0)}
        onStart={(nickname) => begin(loaded, nickname)}
        onContinue={() => resume(loaded)}
        onForget={() => {
          store.forget();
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
        onFinish={(answers, reason) => finish(loaded, { tryId: run.tryId, nickname: run.nickname.nickname, attempt: run.attempt, answers }, reason, run.timer.used(), true)}
      />
    );
  }
  return <FinishedTry quiz={view.loaded.quiz} result={view.result} save={saveStates[view.result.tryId] ?? 'saving'} />;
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

const SAVE_TEXT: Record<SaveState, string> = {
  saving: 'Saving...',
  saved: 'Saved',
  failed: 'Not saved. Keep this page open.',
  unconfirmed: 'Saving could not be confirmed. Ask your teacher to check.',
};

/** The end of a try: its score and whether it is saved. */
function FinishedTry({ quiz, result, save }: { quiz: QuizData; result: Finished; save: SaveState }) {
  return (
    <Layout area="student" title="Quiz finished" user={{ name: result.nickname, detail: 'Student' }} menu={studentMenu(quiz.id, 'results')}>
      <section class="panel stack">
        {result.reason === 'timer' && <p class="message">Time is up.</p>}
        <h2 dir="auto">{quiz.name}</h2>
        <p class="score">You scored {result.score.total} of {result.questionCount}.</p>
        <ul class="section-scores">
          {quiz.content.sections.map((s) => (
            <li key={s.id}><span dir="auto">{s.title}</span>: {result.score.bySection[s.id] ?? 0} of {s.questions.length}</li>
          ))}
        </ul>
        <p role="status" class={`save-state ${save}`}>{SAVE_TEXT[save]}</p>
      </section>
    </Layout>
  );
}
