import { remember,tabStore,type Session } from './classSession';
import type {ClassInfo} from '../quiz/classes';
import { useEffect, useRef, useState } from 'preact/hooks';
import { AppError, studentMessage, toAppError } from '../data/errors';
import type { Answer } from '../data/schema';
import type {
  CheckReply, FinishReply, Nickname, PublicQuiz, StudentQuestion,
} from '../data/student';
import type { Standing } from '../quiz/stars';
import { conceptScores, orderWeakFirst, type GroupId } from '../quiz/concepts';
import { cleanNickname } from '../quiz/nickname';
import { availability } from '../quiz/settings';
import { QuizTimer } from '../quiz/timer';
import { Landing } from '../public/Landing';
import { Layout } from '../ui/Layout';
import { checksInOrder, DeviceStore, type FinishReason, type SavedTry } from './deviceStore';
import { lazyLoader } from './lazyData';
import { entryFromResult } from './progress';
import { Quiz, type CheckedQuestion, type PracticeProps } from './Quiz';
import type { RankingView } from './Ranking';
import { Results } from './Results';
import { rejectedSave, type Save } from './saveState';
import { NOT_AVAILABLE, opensMessage, Start, TRY_LIMIT_REACHED, type RunningTry } from './Start';
import { opensInText } from './opensIn';
import './student.css';

type Loaded = { quiz: PublicQuiz; store: DeviceStore };
/** `resumed`: a try continued from this device, whose earlier practice checks need their details again. */
type Running = { tryId: string; nickname: Nickname; questions: StudentQuestion[]; timer: QuizTimer; answers: Record<string, Answer>; resumed?: boolean; position?: number; reachedLast?: boolean; weakFirst?: boolean; marked?: string[] };
export type { SaveState } from './saveState';
/** A try shown on the results page. */
type Finished = {
  tryId: string; nickname: Nickname; reason: FinishReason; questions: StudentQuestion[]; answers: Record<string, Answer>;
  /** A weak-first practice try: its best streak counts in the order shown. */
  weakFirst?: boolean;
  /** Practice checks in the order made, for the best streak. */
  checks: CheckedQuestion[];
};
/**
 * A finish as it is sent to the quiz server, kept so Try again sends exactly the same. `late`: the time ran out
 * while the page was closed, so resumeTry finishes it on the server with these answers. `questions` is the
 * try's questions captured as the finish is sent, so its progress entry can still be made from the reply
 * even if a new try has replaced this one on the device by the time the reply arrives.
 */
type Sent = { tryId: string; nicknameKey: string; answers: Record<string, Answer>; endedBy: FinishReason; late: boolean; questions: StudentQuestion[] };
/** How a finish ended; `error` when it was refused or failed. */
type SendResult = { save: Save; error?: AppError };
type View =
  | { kind: 'noLink' }
  | { kind: 'loading' }
  | { kind: 'error'; error: AppError }
  | { kind: 'notYet'; opensAt: Date }
  | { kind: 'start'; loaded: Loaded }
  | { kind: 'quiz'; loaded: Loaded; run: Running }
  | { kind: 'finished'; loaded: Loaded; result: Finished; sent: Sent };

/** A finish still waiting this long while the browser is offline shows Not saved. Waiting this long at all too. */
const OFFLINE_FAILED_MS = 5_000;
const SLOW_FAILED_MS = 15_000;

const limitMs = (quiz: PublicQuiz): number => quiz.timeLimitMinutes * 60_000;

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
/** Emulator builds only: lets a browser test hold a finish, or choose an error the quiz server cannot be made to give. */
async function testFinishHooks(): Promise<void> {
  if (import.meta.env.VITE_USE_EMULATORS !== 'true') return;
  const w = window as FinishHooks;
  if (w.__codeOrbitFinishGate) await w.__codeOrbitFinishGate;
  const kind = w.__codeOrbitFinishFault;
  if (kind === 'connection' || kind === 'limit' || kind === 'invalid') throw new AppError(kind);
}

/**
 * The data layer (Firestore and the quiz server's SDKs), loaded on first use so the Firebase code stays
 * out of the page's first load. The page starts this import during its first render; every later use
 * gets the same loaded module. A failed load is forgotten (see lazyData.ts), so Try again can recover.
 */
const data = lazyLoader(() => import('../data/student'));

/** Sends a finish. A late one goes through resumeTry, which finishes a try whose time is over on the server. */
async function sendToServer(quizId: string, s: Sent): Promise<FinishReply> {
  const m = await data();
  if (s.late) {
    const r = await m.resumeTry(quizId, s, s.answers);
    if (r.status === 'finished') return r.result;
  }
  return m.finishTry(quizId, s, s.answers, s.endedBy);
}

export function quizIdFromAddress(search: string): string | null {
  return new URLSearchParams(search).get('quiz');
}

/** The student page: loads the quiz link, then shows Start, the quiz and the finished try. */
export function App({ quizId,classroom }: { quizId: string | null;classroom?:Session }) {
  const [mayRetry,allow]=useState(!classroom);
  const [classError,failClass]=useState(false);
  const starting=useRef(false);
  const [view, setView] = useState<View>(quizId === null ? { kind: 'noLink' } : { kind: 'loading' });
  const [saves, setSaves] = useState<Record<string, Save>>({});
  const [replies, setReplies] = useState<Record<string, FinishReply>>({});
  const [startKey, setStartKey] = useState(0);
  const [focusNickname, setFocusNickname] = useState(false);
  const sessionTries = useRef(new Map<string, number>()); // also counts when the device cannot remember
  const lastTry = useRef<{ tryId: string; nicknameKey: string } | undefined>(undefined); // the previous try when the device cannot remember
  const sending = useRef(new Map<string, Promise<SendResult>>()); // finishes waiting for the quiz server
  const checkLog = useRef(new Map<string, CheckedQuestion[]>()); // practice checks by try, in order (also when the device cannot remember)
  // The link's ranking: read when the page opens and after each finish, never live. Stars and places by nickname key.
  const [board, setBoard] = useState<RankingView['board']>({ state: 'loading' });
  const [standings, setStandings] = useState<Record<string, Standing>>({});
  const keepStanding = (key: string, s: Standing | undefined) => {
    if (s && Number.isInteger(s.stars)) setStandings((all) => ({ ...all, [key]: s }));
  };
  const refreshBoard = (quiz: PublicQuiz) => {
    if (!quiz.ranking) return;
    void data().then((m) => m.loadBoard(quiz.id)).then(
      (b) => setBoard({ state: 'ready', board: b }),
      // A board already shown stays; it is only a moment old.
      () => setBoard((now) => (now.state === 'ready' ? now : { state: 'failed' })),
    );
  };
  const rankingFor = (quiz: PublicQuiz, nickname: Nickname): RankingView | undefined => {
    if (!quiz.ranking) return undefined;
    const standing = standings[nickname.key];
    return {
      board,
      me: { nickname: nickname.nickname, key: nickname.key, ...(standing ? { standing } : {}) },
      onRetry: () => {
        setBoard({ state: 'loading' });
        refreshBoard(quiz);
      },
    };
  };

  const setSave = (tryId: string, s: Save) => setSaves((all) => ({ ...all, [tryId]: s }));

  // Start puts the keyboard in the nickname box once after Not you?, not again when it opens later.
  useEffect(() => {
    if (focusNickname) setFocusNickname(false);
  }, [focusNickname]);

  /** The device forgets the try once its finish is settled for good. Never a newer try that replaced it. */
  const doneOnDevice = (loaded: Loaded, tryId: string) => {
    if (loaded.store.load().current?.tryId === tryId) loaded.store.finishTry();
  };

  /**
   * Sends a finish once at a time (a second call gets the one already waiting). The quiz server marks it and
   * replies with the result; a repeat (after a lost reply or a reload) gives the stored result. A slow or offline
   * send says Not saved while it keeps waiting. The device keeps the try until the finish is settled for good.
   */
  const send = (loaded: Loaded, s: Sent): Promise<SendResult> => {
    const waiting = sending.current.get(s.tryId);
    if (waiting) return waiting;
    setSave(s.tryId, { state: 'saving', again: false });
    const began = Date.now();
    let offlineSince: number | null = null;
    const watch = setInterval(() => {
      const now = Date.now();
      offlineSince = navigator.onLine ? null : offlineSince ?? now;
      if ((offlineSince !== null && now - offlineSince >= OFFLINE_FAILED_MS) || now - began >= SLOW_FAILED_MS) {
        setSaves((all) => (all[s.tryId]?.state === 'saving' ? { ...all, [s.tryId]: { state: 'failed', again: false } } : all));
      }
    }, 1000);
    const done = testFinishHooks()
      .then(() => sendToServer(loaded.quiz.id, s))
      .then((reply): SendResult => {
        // Progress on this device: remember this result under its nickname (see progress.ts), made
        // from the questions captured when the finish was sent. The student may have chosen Continue
        // without saving and started a new try while this finish was waiting; the result still
        // counts. A resent finish records the same try once.
        const right: Record<string, boolean> = Object.create(null);
        for (const r of reply.results) right[r.questionId] = r.right === true;
        const entry = entryFromResult(s.tryId, Date.now(), reply.totalScore, reply.questionCount, conceptScores(s.questions, right));
        if (entry) loaded.store.saveProgress(s.nicknameKey, entry);
        doneOnDevice(loaded, s.tryId);
        if(classroom&&!loaded.store.load().current)loaded.store.forget();
        setReplies((all) => ({ ...all, [s.tryId]: reply }));
        keepStanding(s.nicknameKey, reply.stars?.standing);
        refreshBoard(loaded.quiz);
        setSave(s.tryId, { state: 'saved', again: false });
        return { save: { state: 'saved', again: false } };
      })
      .catch((e: unknown): SendResult => {
        const error = toAppError(e);
        const result = rejectedSave(error.kind);
        // Only connection problems and the limit can work later; then the device keeps the try for Try again.
        if (!result.again) doneOnDevice(loaded, s.tryId);
        setSave(s.tryId, result);
        return { save: result, error };
      })
      .finally(() => {
        clearInterval(watch);
        sending.current.delete(s.tryId);
      });
    sending.current.set(s.tryId, done);
    return done;
  };

  // A finish that failed for the connection is sent again as soon as the browser is back online.
  const shownSent = view.kind === 'finished' ? view : null;
  const shownSave = shownSent ? saves[shownSent.sent.tryId] : undefined;
  useEffect(() => {
    if (!shownSent || !(shownSave?.state === 'failed' && shownSave.again)) return;
    const again = () => { void send(shownSent.loaded, shownSent.sent); };
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [shownSent, shownSave]);

  /** Shows the finished try (when `show`) at once, and sends its finish. */
  const showAndSend = (loaded: Loaded, result: Finished, sent: Sent, show: boolean): Promise<SendResult> => {
    if (show) {
      lastTry.current = { tryId: result.tryId, nicknameKey: result.nickname.key };
      setView({ kind: 'finished', loaded, result, sent });
    }
    return send(loaded, sent);
  };

  /**
   * Finishes a try. The device freezes it first, so a reload can only send this same finish again, never
   * continue the try (Review Focus 2).
   */
  const finish = (loaded: Loaded, run: Pick<Running, 'tryId' | 'nickname' | 'questions' | 'weakFirst'>, answers: Record<string, Answer>, reason: FinishReason) => {
    loaded.store.markFinishing(run.tryId, reason, answers);
    const sent: Sent = { tryId: run.tryId, nicknameKey: run.nickname.key, answers, endedBy: reason, late: false, questions: run.questions };
    const checks = [...(checkLog.current.get(run.tryId) ?? [])];
    void showAndSend(loaded, { tryId: run.tryId, nickname: run.nickname, questions: run.questions, reason, answers, checks, ...(run.weakFirst ? { weakFirst: true } : {}) }, sent, true);
  };

  /** Adds a practice check to the try's list (once) and to the device (right or wrong only). */
  const keepCheck = (loaded: Loaded, tryId: string, questionId: string, right: boolean) => {
    const log = checkLog.current.get(tryId) ?? [];
    if (log.some((c) => c.questionId === questionId)) return;
    checkLog.current.set(tryId, [...log, { questionId, right }]);
    loaded.store.saveCheck(tryId, questionId, { right });
  };

  /**
   * Practice mode, when the quiz has it. A resumed try always asks resumeTry for the correct answers and
   * explanations of its earlier checks, because the device keeps only right or wrong (and may have missed a check
   * whose reply was lost, even when it has none).
   */
  const practiceFor = (loaded: Loaded, run: Running): PracticeProps | undefined => {
    if (!loaded.quiz.practiceMode) return undefined;
    const ref = { tryId: run.tryId, nicknameKey: run.nickname.key };
    const checks = [...(checkLog.current.get(run.tryId) ?? [])];
    const props: PracticeProps = {
      checks,
      check: async (questionId, answer) => {
        const reply = await (await data()).checkAnswer(loaded.quiz.id, ref, questionId, answer);
        keepCheck(loaded, run.tryId, questionId, reply.right === true);
        return reply;
      },
    };
    if (run.resumed) {
      props.details = async (): Promise<Record<string, CheckReply>> => {
        const saved = loaded.store.load().current;
        const reply = await (await data()).resumeTry(loaded.quiz.id, ref, saved?.tryId === run.tryId ? saved.answers : run.answers);
        if (reply.status !== 'running') return {};
        keepStanding(run.nickname.key, reply.standing);
        // Checks the server kept whose reply never arrived, in question order.
        for (const q of run.questions) {
          const c = Object.hasOwn(reply.checks, q.questionId) ? reply.checks[q.questionId] : undefined;
          if (c) keepCheck(loaded, run.tryId, q.questionId, c.right === true);
        }
        return reply.checks;
      };
    }
    return props;
  };

  const sentOf = (saved: SavedTry & { finishing: { endedBy: FinishReason } }): Sent =>
    ({ tryId: saved.tryId, nicknameKey: saved.nicknameKey, answers: saved.answers, endedBy: saved.finishing.endedBy, late: false, questions: saved.questions });

  /** A try whose Finish was pressed before the page closed: sends that same finish again and shows its result. */
  const refinish = (loaded: Loaded, saved: SavedTry & { finishing: { endedBy: FinishReason } }) => {
    const nickname = savedName(loaded.store.load().nickname, saved.nicknameKey);
    const result: Finished = {
      tryId: saved.tryId, nickname, reason: saved.finishing.endedBy, questions: saved.questions, answers: saved.answers, checks: checksInOrder(saved),
    };
    void showAndSend(loaded, result, sentOf(saved), true);
  };

  /**
   * A saved try whose time ran out while the page was closed: the device freezes it, and the quiz server finishes
   * it with its saved answers.
   */
  const finishLate = (loaded: Loaded, saved: SavedTry, show: boolean): Promise<SendResult> => {
    loaded.store.markFinishing(saved.tryId, 'timer', saved.answers);
    const nickname = savedName(loaded.store.load().nickname, saved.nicknameKey);
    const result: Finished = { tryId: saved.tryId, nickname, reason: 'timer', questions: saved.questions, answers: saved.answers, checks: checksInOrder(saved) };
    return showAndSend(loaded, result, { tryId: saved.tryId, nicknameKey: saved.nicknameKey, answers: saved.answers, endedBy: 'timer', late: true, questions: saved.questions }, show);
  };

  const load = async (id: string, prefetched?: Promise<PublicQuiz>) => {
    setView({ kind: 'loading' });
    try {
      const fault = testLoadFault();
      if (fault) throw fault;
      const quiz = await (prefetched ?? data().then((m) => m.loadQuiz(id)));
      // The quiz server wakes up while the student reads the Start page (see warmQuizServer).
      void data().then((m) => m.warmQuizServer());
      const store = new DeviceStore(quiz.id, classroom?tabStore():deviceStorage());
      const loaded: Loaded = { quiz, store };
      refreshBoard(quiz);
      const current = store.load().current;
      if (current) {
        const r = store.resumable(current.nicknameKey, Date.now(), limitMs(quiz));
        if (r.state === 'finishing') {
          refinish(loaded, r.saved);
          return;
        }
        if (r.state === 'expired') {
          void finishLate(loaded, r.saved, true);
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

  // The quiz starts loading during the first render, so the download overlaps the first paint of the
  // loading shell instead of waiting for effects to run. The promise is kept per quiz ID; a retry after
  // an error loads afresh through load().
  const boot = useRef<{ id: string; promise: Promise<PublicQuiz> } | null>(null);
  if (quizId !== null && boot.current?.id !== quizId) {
    const promise = data().then((m) => classroom?m.loadClassQuiz(quizId):m.loadQuiz(quizId));
    promise.catch(() => undefined); // the load below reports the failure; this only stops a stray warning
    boot.current = { id: quizId, promise };
  }

  useEffect(() => {
    if (quizId !== null) void load(quizId, boot.current?.id === quizId ? boot.current.promise : undefined);
  }, [quizId]);

  /** Asks the quiz server for a new try, and shows it only once the server has saved it. */
  const begin = async (loaded: Loaded, nickname: Nickname, fromResults = false, weakIds?: readonly GroupId[]): Promise<void> => {
    const { quiz, store } = loaded;
    store.saveNickname(nickname.nickname);
    const before = store.load();
    if (before.current) {
      const r = store.resumable(before.current.nicknameKey, Date.now(), limitMs(quiz));
      // A finished try (or one whose time ran out: a race with opening the page) stays on the device until its
      // finish is settled. If it cannot be sent now, the new try does not start, so the device can send it again.
      // Retry on the results page is different: the student saw that finish and chose to go on without it.
      const pending = r.state === 'expired' ? finishLate(loaded, r.saved, false)
        : r.state === 'finishing' ? send(loaded, sentOf(r.saved)) : null;
      if (pending && !fromResults) {
        const sent = await pending;
        if (sent.save.again && sent.error) throw sent.error;
      }
    }
    // The try this one follows, so questions and values change: a try it replaces, else the last one, when it
    // belongs to this nickname.
    const previousTryId = [before.current, lastTry.current, store.load().previous]
      .find((t) => t && t.nicknameKey === nickname.key)?.tryId;
    const reply = await (await data()).startTry(quiz.id, nickname, previousTryId,classroom);
    // A weak-first practice try: the same try the server drew, shown with the weak-concept questions first.
    // The server is told nothing new; only the order on this device changes.
    const questions = weakIds && weakIds.length > 0 ? orderWeakFirst(reply.questions, weakIds) : reply.questions;
    // The time counts from now, when the server's reply arrived. The server decides at the finish.
    const startedAt = Date.now();
    const durationMs = Math.min(limitMs(quiz), Math.max(0, reply.endsAt - reply.startedAt));
    const timer = new QuizTimer(durationMs / 1000, () => Date.now(), () => performance.now());
    store.startTry({
      tryId: reply.tryId, nicknameKey: nickname.key, startedAt, endsAt: startedAt + durationMs, seenAt: startedAt,
      questions, answers: {}, checks: {}, ...(weakIds && weakIds.length > 0 ? { weakFirst: true as const } : {}),
    });
    if(classroom){allow(false);remember({...classroom,details:quiz})}
    sessionTries.current.set(nickname.key, (sessionTries.current.get(nickname.key) ?? 0) + 1);
    lastTry.current = { tryId: reply.tryId, nicknameKey: nickname.key };
    keepStanding(nickname.key, reply.standing);
    checkLog.current.set(reply.tryId, []);
    setView({ kind: 'quiz', loaded, run: { tryId: reply.tryId, nickname, questions, timer, answers: {}, ...(weakIds && weakIds.length > 0 ? { weakFirst: true } : {}) } });
  };

  /** Starts the next try from the results page, with the same checks as Start. Rejects with an AppError. */
  const retry = async (loaded: Loaded, nickname: Nickname, weakIds?: readonly GroupId[]): Promise<void> => {
    const { quiz } = loaded;
    const open = availability({ opensAt: quiz.opensAt?.getTime() ?? null, closesAt: quiz.closesAt?.getTime() ?? null }, Date.now());
    if (open === 'notYet' && quiz.opensAt) throw new AppError('unavailable', opensMessage(quiz.opensAt));
    if (open !== 'open') throw new AppError('unavailable', NOT_AVAILABLE);
    if (quiz.tryLimit > 0 && triesUsed(loaded, nickname.key) >= quiz.tryLimit) throw new AppError('invalid', TRY_LIMIT_REACHED);
    await begin(loaded, nickname, true, weakIds);
  };

  const triesUsed = (loaded: Loaded, key: string): number =>
    Math.max(loaded.store.load().triesStarted[key] ?? 0, sessionTries.current.get(key) ?? 0);

  /** Continues the try saved on this device, with its answers and the time it has left. False if nothing changed. */
  const resume = (loaded: Loaded): boolean => {
    const { quiz, store } = loaded;
    const record = store.load();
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
      void finishLate(loaded, r.saved, true);
      return true;
    }
    if (r.state !== 'running') return false;
    const saved = r.saved;
    lastTry.current = { tryId: saved.tryId, nicknameKey: saved.nicknameKey };
    // Review Focus 1: the time used counts from the latest clock reading ever seen, so a clock set back adds nothing.
    const end = Math.min(saved.endsAt, saved.startedAt + limitMs(quiz));
    const usedBefore = Math.max(now, saved.seenAt) - saved.startedAt;
    const timer = new QuizTimer((end - saved.startedAt) / 1000, () => Date.now(), () => performance.now(), usedBefore);
    checkLog.current.set(saved.tryId, checksInOrder(saved));
    setView({
      kind: 'quiz', loaded,
      run: { tryId: saved.tryId, nickname: savedName(record.nickname, saved.nicknameKey), questions: saved.questions, timer, answers: saved.answers, resumed: true, position: saved.position ?? 0, ...(saved.reachedLast ? { reachedLast: true } : {}), ...(saved.weakFirst ? { weakFirst: true } : {}), ...(saved.marked ? { marked: saved.marked } : {}) },
    });
    return true;
  };

  useEffect(()=>{
    if(!classroom)return;
    if(view.kind==='start'&&!starting.current){
      starting.current=true;
      const n=cleanNickname(classroom.nickname);
      if(n.ok&&view.loaded.store.load().current?.nicknameKey===n.key&&resume(view.loaded))return;
      if(n.ok)void begin(view.loaded,n).catch(()=>failClass(true));
    }
    if(view.kind==='finished'){
      remember();
      let valid=true;
      const check=()=>data().then(m=>m.classes<ClassInfo>('join',{code:classroom.code,username:classroom.username}))
        .then(r=>{if(valid)allow(r.quizzes.some(q=>q.id===quizId))}).catch(()=>{if(valid)allow(false)});
      void check();
      window.addEventListener('focus',check);
      return ()=>{valid=false;window.removeEventListener('focus',check)};
    }
  },[view.kind]);
  if(classroom&&(classError||view.kind==='error'))return <Layout area="plain" title="My class"><section class="panel stack">
    <p>This quiz is unavailable. Check with your trainer.</p><a class="btn" href="/?class=">Exit</a>
  </section></Layout>;
  if(classroom&&view.kind==='start')return <LoadingQuiz/>;
  if (view.kind === 'noLink') {
    return (
      <Layout area="plain" title="Open your quiz link">
        <Landing />
      </Layout>
    );
  }
  if (view.kind === 'loading') return <LoadingQuiz />;
  if (view.kind === 'error') return <LoadError error={view.error} onRetry={() => quizId !== null && void load(quizId)} />;
  if (view.kind === 'notYet') {
    return <NotYet opensAt={view.opensAt} onRecheck={() => quizId !== null && void load(quizId)} />;
  }
  if (view.kind === 'start') {
    const { loaded } = view;
    const { quiz, store } = loaded;
    const record = store.load();
    const current = record.current;
    let running: RunningTry | null = null;
    if (current && !current.finishing) {
      const end = Math.min(current.endsAt, current.startedAt + limitMs(quiz));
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
        historyFor={key => store.progressFor(key)}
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
    const practice = practiceFor(loaded, run);
    const ranking = rankingFor(loaded.quiz, run.nickname);
    return (
      <Quiz
        key={run.tryId}
        quiz={loaded.quiz}
        nickname={run.nickname}
        questions={run.questions}
        timer={run.timer}
        answers={run.answers}
        onSave={(answers) => loaded.store.saveAnswers(answers, Date.now())}
        marked={run.marked ?? []}
        onMarkedChange={(marked) => loaded.store.saveMarked(run.tryId, marked)}
        initialIndex={run.position ?? 0}
        onNavigate={index => loaded.store.savePosition(run.tryId, index)}
        reachedLast={run.reachedLast === true}
        onReachedLast={() => loaded.store.saveReachedLast(run.tryId)}
        onFinish={(answers, reason) => finish(loaded, run, answers, reason)}
        {...(practice ? { practice } : {})}
        {...(ranking ? { ranking } : {})}
      />
    );
  }
  const { loaded, result, sent } = view;
  const save = saves[result.tryId] ?? { state: 'saving', again: false };
  const reply = replies[result.tryId];
  const ranking = rankingFor(loaded.quiz, result.nickname);
  return (
    <Results
      key={result.tryId}
      quiz={loaded.quiz}
      nickname={result.nickname.nickname}
      reason={result.reason}
      questions={result.questions}
      answers={result.answers}
      {...(loaded.quiz.practiceMode ? { checks: result.checks.map((c) => c.right) } : {})}
      {...(reply ? { reply } : {})}
      saveState={save.state}
      progress={loaded.store.progressFor(result.nickname.key)}
      onClearProgress={() => loaded.store.clearProgress(result.nickname.key)}
      classExit={classroom?()=>{remember();loaded.store.forget();location.replace("/?class=")}:undefined}
      limitReached={!mayRetry||loaded.quiz.tryLimit > 0 && triesUsed(loaded, result.nickname.key) >= loaded.quiz.tryLimit}
      {...(ranking ? { ranking } : {})}
      onRetry={() => retry(loaded, result.nickname)}
      onPractiseWeak={(ids) => retry(loaded, result.nickname, ids)}
      {...(result.weakFirst ? { weakFirst: true } : {})}
      {...(save.state === 'failed' && save.again ? { onSaveAgain: () => { void send(loaded, sent); } } : {})}
    />
  );
}

/**
 * While the quiz loads: the shape of the Start page as a quiet skeleton, so the page looks ready and
 * nothing jumps when the quiz arrives. Screen readers get the status line only; the skeleton is hidden
 * from them. A hint appears if it takes a while.
 */
function LoadingQuiz() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 8_000);
    return () => clearTimeout(t);
  }, []);
  return (
    <Layout area="plain" title="Quiz">
      <section class="panel stack" aria-busy="true">
        <p role="status" class="loading-line"><span class="spinner" aria-hidden="true" />Loading the quiz…</p>
        <div class="skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-title" />
          <span class="skeleton-line skeleton-short" />
          <span class="skeleton-box" />
          <span class="skeleton-line skeleton-input" />
          <span class="skeleton-line skeleton-button" />
        </div>
        {slow && <p class="soft" role="status">Still loading…</p>}
      </section>
    </Layout>
  );
}

/** Before the quiz opens: the exact time, a rough "how long", and a recheck the moment it opens. */
function NotYet({ opensAt, onRecheck }: { opensAt: Date; onRecheck: () => void }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      const wait = opensAt.getTime() - Date.now();
      if (wait <= 0) {
        onRecheck();
        return;
      }
      // Timers cannot wait longer than about 25 days, so a far-off opening re-arms instead.
      timer = setTimeout(arm, Math.min(wait + 250, 2_147_483_647));
    };
    arm();
    const tick = setInterval(() => setNow(new Date()), 30_000);
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(tick);
    };
  }, [opensAt]);
  return (
    <Layout area="plain" title="Not open yet">
      <section class="panel stack">
        <p>{opensMessage(opensAt)}</p>
        <p class="opens-in">{opensInText(opensAt, now)}</p>
        <div class="row">
          <button type="button" class="btn" onClick={onRecheck}>Try again</button>
        </div>
      </section>
    </Layout>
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
        <p role="alert">{unavailable ? NOT_AVAILABLE : studentMessage(error)}</p>
        {retry && (
          <div class="row">
            <button type="button" class="btn" onClick={onRetry}>Try again</button>
          </div>
        )}
      </section>
      {/* A link that cannot open lands on the public page below the message, so the visitor still finds their way. */}
      {unavailable && <Landing />}
    </Layout>
  );
}
