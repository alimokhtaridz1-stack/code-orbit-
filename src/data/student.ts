// What the student page loads and sends. It must never load Firebase Auth (checked in tests/rules/data.test.ts).
// The quiz copy with answers stays on the server: tries are built, checked and marked by the quiz server
// (Cloud Functions, functions/src/index.ts), so the browser never receives an answer key before the results.
//
// Load-path note (round 3): the student page loads this module with a dynamic import (see App.tsx), so the
// Firebase SDKs stay out of the page's first load. The page starts that import during its first render, and
// `warmQuizServer` wakes the quiz server while the student reads the Start page, so pressing Start does not
// pay for a cold start.
import {storageKey,tabStore} from '../student/classSession';
import { Timestamp,doc, getDocFromServer } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable, type Functions } from 'firebase/functions';
import { emulatorHosts, functionsRegion } from '../config';
import { cleanNickname } from '../quiz/nickname';
import { QUIZ_ID_PATTERN } from '../quiz/quizId';
import { cleanStudentId } from '../quiz/studentId';
import { DeviceStore } from '../student/deviceStore';
import type { CheckReply, FinishReply, ResumeReply, StartReply } from '../quiz/studentView';
import type { BoardRow } from '../quiz/stars';
import { AppError, toAppError, unavailable } from './errors';
import { EMULATORS, firebaseApp, firestore, splitHost } from './firebase';
import { parsePublicQuiz, type PublicQuiz } from './publicQuiz';
import type { Answer } from './schema';

export type { PublicQuiz } from './publicQuiz';
export type { CheckReply, FinishReply, ResumeReply, StartReply, StudentQuestion } from '../quiz/studentView';
/**
 * A student's nickname for a start. `studentId` is the optional class name / student ID (only the
 * quiz's teacher ever sees it): a string when the student gave one, `null` when the start page said
 * none was given, and missing when the start does not come from the start page (a retry after a
 * reload), in which case the ID remembered on this device for this nickname is used.
 */
export type Nickname = { nickname: string; key: string; studentId?: string | null };
/** The link's ranking: the top nicknames and star counts, and how many nicknames have stars. */
export type Board = { top: BoardRow[]; players: number };
/** A try on the quiz server: its ID and the nickname key that started it. */
export type TryRef = { tryId: string; nicknameKey: string };

/**
 * How long a call may wait. A cold start of the quiz server takes a few seconds; the page says "Starting…"
 * (and later that it is still waiting) meanwhile, and never gives up early.
 */
const CALL_TIMEOUT_MS = 70_000;

let server: Functions | undefined;

/** The quiz server's callable functions, in VITE_FUNCTIONS_REGION; the local emulator in emulator builds. */
function quizServer(): Functions {
  if (server) return server;
  const fns = getFunctions(firebaseApp(), functionsRegion());
  if (EMULATORS) {
    const [host, port] = splitHost(emulatorHosts().functions);
    connectFunctionsEmulator(fns, host, port);
  }
  server = fns;
  return fns;
}

let warmed = false;
/**
 * Gets the quiz server ready while the student is still on the Start page: sets up its client, then sends
 * one plain GET to the start function's address. A GET starts no try and reads nothing (the server only
 * accepts POST calls), but it wakes a sleeping server instance, so the real Start call does not wait for a
 * cold start. Runs once per page; failures are ignored, because the real call reports its own errors.
 */
export function warmQuizServer(): void {
  if (warmed) return;
  warmed = true;
  void (async () => {
    try {
      quizServer();
      const projectId = firebaseApp().options.projectId;
      if (!projectId) return;
      const region = functionsRegion();
      const url = EMULATORS
        ? `http://${emulatorHosts().functions}/${projectId}/${region}/startTry`
        : `https://${region}-${projectId}.cloudfunctions.net/startTry`;
      await fetch(url, { method: 'GET', mode: 'no-cors', credentials: 'omit' });
    } catch {
      // Warming up is best-effort only.
    }
  })();
}

/** Calls one quiz server function. Its refusals become AppErrors with the server's plain sentence. */
export async function classes<T>(action:string,fields:Record<string,unknown>={}){return call<T>('classroom',{action,...fields})}

async function call<O>(name: string, data: Record<string, unknown>): Promise<O> {
  // A plain copy: the Firebase client needs ordinary objects, and the device store keeps maps without a prototype.
  const plain = JSON.parse(JSON.stringify(data)) as Record<string, unknown>;
  try {
    return (await httpsCallable<Record<string, unknown>, O>(quizServer(), name, { timeout: CALL_TIMEOUT_MS })(plain)).data;
  } catch (e) {
    throw toAppError(e);
  }
}

/**
 * Loads the public part of a quiz from the server (never from a cache): no questions, which only the quiz
 * server and the teacher can read. A bad link, a missing quiz and a closed quiz all give the same
 * `unavailable` error. Saved data that is not valid gives `invalid`. Opens and Closes are returned for the page
 * to check (see availability in settings.ts).
 */
// A closed quiz is no longer public. Resume only an existing tab attempt with its validated public metadata.
export async function loadClassQuiz(id:string):Promise<PublicQuiz>{
  const store=tabStore();
  try{
    const saved=JSON.parse(store?.getItem(storageKey)??'null');
    if(saved?.quiz===id&&new DeviceStore(id,store).load().current&&saved.details){
      return parsePublicQuiz(id,{...saved.details,contentVersion:1,createdAt:Timestamp.fromDate(new Date(saved.details.createdAt))});
    }
  }catch{/* Invalid local metadata is never trusted. */}
  return loadQuiz(id);
}

export async function loadQuiz(id: string): Promise<PublicQuiz> {
  if (typeof id !== 'string' || !QUIZ_ID_PATTERN.test(id)) throw unavailable();
  let snap;
  try {
    snap = await getDocFromServer(doc(firestore(), 'quizzes', id));
  } catch (e) {
    const err = toAppError(e);
    // A closed quiz cannot be read, so the rules refuse it.
    throw err.kind === 'denied' || err.kind === 'unavailable' ? unavailable(e) : err;
  }
  if (!snap.exists()) throw unavailable();
  const quiz = parsePublicQuiz(id, snap.data());
  if (quiz.status !== 'open') throw unavailable();
  return quiz;
}

/**
 * The class name / student ID to send with a start, checked exactly as the quiz server checks it
 * (src/quiz/studentId.ts is shared). `null` from the start page means none was given, so nothing is
 * sent. A missing ID (a retry after a reload, where the nickname was rebuilt from the device) uses
 * the ID remembered on this device for this nickname, so the teacher still recognises the student.
 */
function startStudentId(quizId: string, key: string, given: string | null | undefined): string | undefined {
  if (given === null) return undefined;
  if (given !== undefined) {
    const sid = cleanStudentId(given);
    if (!sid.ok) throw new AppError('invalid', sid.message);
    return sid.studentId;
  }
  try {
    if (typeof window === 'undefined') return undefined;
    return new DeviceStore(quizId, window.localStorage).studentIdFor(key);
  } catch {
    return undefined;
  }
}

/**
 * Starts a try on the quiz server, which draws and builds the questions and saves the try. `previousTryId` is
 * this nickname's last try on this quiz (from this device or page), so the new one gets unseen questions and
 * new values first. The reply's questions have no answers. The optional class name / student ID goes with
 * the start only when one was given; the quiz server keeps it where only the quiz's teacher can read it.
 */
export async function startTry(quizId: string, nickname: Nickname, previousTryId?: string, classroom?:{code:string;username:string}): Promise<StartReply> {
  const clean = cleanNickname(nickname.nickname);
  if (!clean.ok) throw new AppError('invalid', clean.message);
  if (clean.nickname !== nickname.nickname || clean.key !== nickname.key) throw new AppError('invalid', 'The nickname is not valid.');
  const studentId = classroom?.username ?? startStudentId(quizId, clean.key, nickname.studentId);
  const reply = await call<StartReply>('startTry', {
    quizId, ...(classroom?{classCode:classroom.code}:{}), nickname: clean.nickname, reviewNotice: true, ...(previousTryId ? { previousTryId } : {}), ...(studentId ? { studentId } : {}),
  });
  if (!reply || !Array.isArray(reply.questions) || reply.questions.length === 0) throw new AppError('unknown');
  return reply;
}

/**
 * Continues a try. When its time is over, the server finishes it with these saved answers and returns the
 * result; a finished try returns its stored result.
 */
export function resumeTry(quizId: string, t: TryRef, answers: Record<string, Answer>): Promise<ResumeReply> {
  return call<ResumeReply>('resumeTry', { quizId, tryId: t.tryId, nicknameKey: t.nicknameKey, answers });
}

/** Practice mode: marks one answer, once per question. Later calls give the stored check. */
export function checkAnswer(quizId: string, t: TryRef, questionId: string, answer: Answer): Promise<CheckReply> {
  return call<CheckReply>('checkAnswer', { quizId, tryId: t.tryId, nicknameKey: t.nicknameKey, questionId, answer });
}

/**
 * Finishes a try: the server marks the answers and saves the result once. A repeated call (its reply was lost)
 * gives the stored result. The answers and explanations are in the reply only when the quiz shows answers.
 */
export function finishTry(quizId: string, t: TryRef, answers: Record<string, Answer>, endedBy: 'student' | 'timer'): Promise<FinishReply> {
  return call<FinishReply>('finishTry', { quizId, tryId: t.tryId, nicknameKey: t.nicknameKey, answers, endedBy });
}

/**
 * Reads the link's ranking once (from the server, never live). Only the quiz server writes it; it can be read
 * while the quiz is open with its ranking on. No board yet (no stars yet) gives an empty one.
 */
export async function loadBoard(quizId: string): Promise<Board> {
  let snap;
  try {
    snap = await getDocFromServer(doc(firestore(), 'quizzes', quizId, 'public', 'board'));
  } catch (e) {
    throw toAppError(e);
  }
  const d = snap.data();
  if (!d) return { top: [], players: 0 };
  const top: unknown = d.top;
  const rows = Array.isArray(top)
    ? top.filter((r): r is BoardRow => typeof r === 'object' && r !== null && typeof r.nickname === 'string' && r.nickname !== ''
      && Number.isInteger(r.stars) && r.stars > 0).slice(0, 10).map((r) => ({ nickname: r.nickname, stars: r.stars }))
    : [];
  const players = Number.isInteger(d.players) && d.players >= rows.length ? d.players as number : rows.length;
  return { top: rows, players };
}
