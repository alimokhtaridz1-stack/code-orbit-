// Code Orbit quiz server: builds, checks and marks students' tries, so answer keys never reach a student's
// browser. Callable functions (2nd gen), no sign-in. Every input is checked by shape and size first
// (payload.ts); every error is a plain sentence the page can show.
import { classroomRequest, classStart, awardBranch } from './classes';
import { setGlobalOptions } from 'firebase-functions/v2';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import * as logger from 'firebase-functions/logger';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, Timestamp, type DocumentData, type Transaction } from 'firebase-admin/firestore';
import type { Answer, Attempt } from '../../src/data/schema';
import type { TryReview } from '../../src/data/tryReview';
import { contentSummary, decodeContent, InvalidContentError, isVersionError, UNSUPPORTED_MESSAGE, type QuizContent } from '../../src/quiz/content';
import { questionsPerTryOf } from '../../src/quiz/draw';
import { isCorrect } from '../../src/quiz/marking';
import { cleanNickname } from '../../src/quiz/nickname';
import { expireAtMillis } from '../../src/quiz/retention';
import { availability } from '../../src/quiz/settings';
import {
  boardOf, rankingKeys, standingOf, starsForTry, totalFor, type RankEntry, type Standing, type TryStars,
} from '../../src/quiz/stars';
import type { CheckReply, FinishReply, ResumeReply, StartReply, TryStarsReply } from '../../src/quiz/studentView';
import type { TemplateId } from '../../src/quiz/types';
import {
  BAD_QUIZ, buildForClient, buildTry, checkReply, finishReply, markTry, newTryId, serverRng, studentQuestions, teacherReview, type BuiltTry, type FinishFields,
} from './core';
import { cleanRosters, deleteExpiredTries } from './cleanup';
import { clientAddress, networkOf, parseCode } from './codeLock';
import { CodeRefusal, redeemCode } from './teacherCode';
import { addMissingStarterCourses, mayAddStarters } from './starterCourses';
import { checkNetworkLimit, checkStartLimit, StartLimited, type CountStart } from './startGate';
import {
  parseCheckInput, parseFinishInput, parseResumeInput, parseReviewInput, parseStartInput, PayloadError, type TryRef,
} from './payload';

// Next to the Firestore location chosen at setup (see SETUP.md).
const FUNCTIONS_REGION = process.env.FUNCTIONS_REGION || 'europe-west1';
// The daily cleanup only talks to Firestore through the Admin SDK, so it can run in another region if Cloud
// Scheduler is not offered in FUNCTIONS_REGION (SETUP.md section 13).
const SCHEDULE_REGION = process.env.SCHEDULE_REGION || FUNCTIONS_REGION;

setGlobalOptions({
  region: FUNCTIONS_REGION,
  minInstances: 0, // no fixed cost
  maxInstances: 10, // a cost ceiling
});
import { homeworkRequest, cleanHomework } from './homework';
initializeApp();
function parseClassroom(data:unknown){
  if(!data||typeof data!=='object'||Array.isArray(data))throw new PayloadError('Check the class details.');
  const fields=data as Record<string,unknown>;
  const keys=Object.keys(fields);
  if(typeof fields.action!=='string'||keys.length>12||keys.some(key=>{
    const value=fields[key];
    return key.length>24||(typeof value==='string'?value.length>(key==='contentJson'&&fields.action==='publish'?900000:120):
      typeof value!=='number'&&typeof value!=='boolean');
  }))throw new PayloadError('Check the class details.');
  return fields;
}
export const classroom = callable(parseClassroom,async (input,now,req)=>{
  if(input.action==='lookup'||input.action==='join'){
    try{
      const count=await checkNetworkLimit(db,networkOfRequest(req),now,'class');
      await count();
    }catch(err){
      if(err instanceof StartLimited)throw new HttpsError('resource-exhausted','Please wait a few minutes and try again.');
      throw err;
    }
  }
  return classroomRequest(req);
});
export const homework = onCall({ cors:true, maxInstances:4 },homeworkRequest);
export const purgeHomework = onSchedule({ schedule:'30 3 * * *', timeZone:'Asia/Dubai', region:SCHEDULE_REGION, maxInstances: 1, timeoutSeconds:540 },cleanHomework);
const db = getFirestore();

const MESSAGES = {
  notAvailable: 'This quiz is not available. Ask your teacher for a new link.',
  notYet: 'This quiz is not open yet. Try again when it opens.',
  badQuiz: BAD_QUIZ,
  noTry: 'This try was not found. Start a new try.',
  noQuestion: 'This question is not in this try.',
  practiceOff: 'Checking answers is turned off for this quiz.',
  finished: 'This try is already finished.',
  timeOver: 'The time for this try is over.',
  server: 'Something went wrong. Try again.',
  tooManyStarts: 'Too many tries were started. Wait a few minutes, then try again.',
} as const;

const fail = (code: 'not-found' | 'failed-precondition' | 'invalid-argument', message: string) => new HttpsError(code, message);

/** One callable: checks the input, runs, and turns any unexpected error into a plain sentence. */
function callable<I, O>(parse: (data: unknown) => I, run: (input: I, now: number, req: CallableRequest) => Promise<O>) {
  return onCall({ cors: true, enforceAppCheck: false }, async (req) => {
    let input: I;
    try {
      input = parse(req.data);
    } catch (e) {
      if (e instanceof PayloadError) {
        logger.warn('bad request', { detail: e.detail });
        throw fail('invalid-argument', e.message);
      }
      throw e;
    }
    try {
      return await run(input, Date.now(), req);
    } catch (e) {
      if (e instanceof HttpsError) throw e;
      logger.error('quiz server error', e);
      throw new HttpsError('internal', MESSAGES.server);
    }
  });
}

// ---------- Reading ----------

type QuizInfo = {
  status: string;
  opensAt: number | null;
  closesAt: number | null;
  timeLimitMinutes: number;
  questionCount: number;
  questionsPerTry: number;
  shuffle: boolean;
  showAnswers: boolean;
  practiceMode: boolean;
  /** Students see the link's ranking. A quiz saved before the setting has it on. */
  ranking: boolean;
};

const quizRef = (quizId: string) => db.collection('quizzes').doc(quizId);
const contentRef = (quizId: string) => quizRef(quizId).collection('private').doc('content');
const attemptRef = (quizId: string, tryId: string) => quizRef(quizId).collection('attempts').doc(tryId);
const builtRef = (quizId: string, tryId: string) => attemptRef(quizId, tryId).collection('private').doc('built');
/** The try's optional class name / student ID. Only the quiz's teacher reads it (firestore.rules); it is joined to the try by tryId. */
const identityRef = (quizId: string, tryId: string) => quizRef(quizId).collection('attemptIdentities').doc(tryId);
/** Every nickname key's star total on the link (server only), and the public top 10 (`public/board`). */
const rankingRef = (quizId: string) => quizRef(quizId).collection('private').doc('ranking');
const boardRef = (quizId: string) => quizRef(quizId).collection('public').doc('board');
const triesOfKey = (quizId: string, key: string) => quizRef(quizId).collection('attempts').where('nicknameKey', '==', key);

const ms = (v: unknown): number | null => (v instanceof Timestamp ? v.toMillis() : null);

function quizInfo(d: DocumentData): QuizInfo {
  const limit = d.timeLimitMinutes;
  if (!Number.isInteger(limit) || limit < 5 || limit > 120 || !Number.isInteger(d.questionCount) || d.questionCount < 1) {
    throw fail('failed-precondition', MESSAGES.badQuiz);
  }
  return {
    status: d.status,
    opensAt: ms(d.opensAt),
    closesAt: ms(d.closesAt),
    timeLimitMinutes: limit,
    questionCount: d.questionCount,
    questionsPerTry: questionsPerTryOf(d as { questionCount: number; questionsPerTry?: unknown }),
    shuffle: d.shuffle !== false,
    showAnswers: d.showAnswers === true,
    practiceMode: d.practiceMode === true,
    ranking: d.ranking !== false,
  };
}

function readContent(d: DocumentData | undefined, quiz: QuizInfo): QuizContent {
  if (!d || typeof d.contentJson !== 'string') throw fail('failed-precondition', MESSAGES.badQuiz);
  if (typeof d.contentVersion === 'number' && d.contentVersion > 1) throw fail('failed-precondition', UNSUPPORTED_MESSAGE);
  let content: QuizContent;
  try {
    content = decodeContent(d.contentJson);
  } catch (e) {
    if (e instanceof InvalidContentError) throw fail('failed-precondition', isVersionError(e) ? UNSUPPORTED_MESSAGE : MESSAGES.badQuiz);
    throw e;
  }
  if (contentSummary(content).questionCount !== quiz.questionCount) throw fail('failed-precondition', MESSAGES.badQuiz);
  return content;
}

function builtToDoc(b: BuiltTry): DocumentData {
  return {
    nicknameKey: b.nicknameKey,
    attemptJson: JSON.stringify(b.attempt),
    questionIndexes: b.questionIndexes,
    questionIds: b.questionIds,
    templateIds: b.templateIds,
    checksJson: JSON.stringify(b.checks),
  };
}

function builtFromDoc(d: DocumentData): BuiltTry {
  const b: BuiltTry = {
    nicknameKey: d.nicknameKey,
    attempt: JSON.parse(d.attemptJson) as Attempt,
    questionIndexes: d.questionIndexes,
    questionIds: d.questionIds,
    templateIds: (d.templateIds ?? {}) as Record<string, TemplateId>,
    checks: JSON.parse(d.checksJson ?? '{}') as BuiltTry['checks'],
  };
  if (typeof d.finalAnswersJson === 'string') b.finalAnswers = JSON.parse(d.finalAnswersJson) as Record<string, Answer>;
  return b;
}

type LoadedTry = { quiz: QuizInfo; attempt: DocumentData; built: BuiltTry; startedAt: number; endsAt: number };

/**
 * The quiz, the try and its built questions, read in a transaction. A missing quiz or try and a wrong
 * nickname key all give the same error. A closed quiz is fine: a try that started before can still finish.
 */
async function loadTry(tx: Transaction, r: TryRef): Promise<LoadedTry> {
  const [q, a, b] = await tx.getAll(quizRef(r.quizId), attemptRef(r.quizId, r.tryId), builtRef(r.quizId, r.tryId));
  const attempt = a!.data();
  const builtDoc = b!.data();
  if (!q!.exists || !attempt || !builtDoc || builtDoc.nicknameKey !== r.nicknameKey) throw fail('not-found', MESSAGES.noTry);
  const quiz = quizInfo(q!.data()!);
  const startedAt = ms(attempt.startedAt);
  if (startedAt === null) throw fail('failed-precondition', MESSAGES.badQuiz);
  return { quiz, attempt, built: builtFromDoc(builtDoc), startedAt, endsAt: startedAt + quiz.timeLimitMinutes * 60_000 };
}

const storedFields = (a: DocumentData): FinishFields => ({
  totalScore: a.totalScore, sectionScores: a.sectionScores ?? {}, secondsUsed: a.secondsUsed, endedBy: a.endedBy,
  questionResults: a.questionResults ?? [],
});

const sectionCountsOf = (a: DocumentData): Record<string, number> => ({ ...(a.sectionCounts ?? {}) });

const runningReply = (tryId: string, t: LoadedTry, standing: Standing): Extract<ResumeReply, { status: 'running' }> => {
  const checks: Record<string, CheckReply> = {};
  for (const q of t.built.attempt.questions) {
    const c = Object.hasOwn(t.built.checks, q.questionId) ? t.built.checks[q.questionId] : undefined;
    if (c) checks[q.questionId] = checkReply(q, c.right);
  }
  return {
    status: 'running', tryId, startedAt: t.startedAt, endsAt: t.endsAt, questionCount: t.built.attempt.questions.length,
    sectionCounts: sectionCountsOf(t.attempt), questions: studentQuestions(t.built), checks, standing,
  };
};

/**
 * Finishes a try once, inside the transaction, and awards its stars. A finished try gives
 * its stored result. Either way the reply has the nickname's stars and place, from its own saved tries (read in
 * the transaction, so exact) and `entries`, the ranking's totals for everyone else (read before the transaction,
 * for display only, so the ranking doc never holds up or retries a finish).
 */
async function finishIn(
  tx: Transaction, r: TryRef, t: LoadedTry, sent: Record<string, Answer>, endedBy: 'student' | 'timer', now: number,
  entries: RankEntry[],
): Promise<FinishReply> {
  const key = String(t.attempt.nicknameKey ?? t.built.nicknameKey);
  const own = (await tx.get(triesOfKey(r.quizId, key))).docs.map((x) => tryStars(x.id, x.data()));
  const starsReply = (earned: number, tries: TryStars[]): TryStarsReply => ({
    earned, limitReached: false, standing: standingFor(withKey(entries, key, tries), key, t.quiz.ranking),
  });
  if (t.attempt.status === 'finished') {
    const fields = storedFields(t.attempt);
    const reply = finishReply(r.tryId, t.built, fields, sectionCountsOf(t.attempt), t.quiz.showAnswers);
    const saved = Number.isInteger(t.attempt.stars) ? t.attempt.stars as number : null;
    // A try finished before stars existed has none, and no limit message.
    reply.stars = starsReply(saved ?? 0, own);
    return reply;
  }
  const sectionIds = [...new Set(t.built.attempt.questions.map((q) => q.sectionId))];
  const { fields, answers } = markTry(t.built, sent, { startedAt: t.startedAt, now, limitMinutes: t.quiz.timeLimitMinutes, endedBy, sectionIds });
  const stars = rawStars(t, fields.totalScore);
  await awardBranch(tx,t.attempt,stars);
  tx.update(attemptRef(r.quizId, r.tryId), { status: 'finished', finishedAt: Timestamp.fromMillis(now), ...fields, stars });
  tx.update(builtRef(r.quizId, r.tryId), { finalAnswersJson: JSON.stringify(answers) });
  const mine = own.filter((x) => x.id !== r.tryId);
  mine.push({ id: r.tryId, nicknameKey: key, nickname: String(t.attempt.nickname ?? ''), stars, startedAt: t.startedAt, finishedAt: now });
  const reply = finishReply(r.tryId, { ...t.built, finalAnswers: answers }, fields, sectionCountsOf(t.attempt), t.quiz.showAnswers);
  reply.stars = starsReply(stars, mine);
  return reply;
}

// ---------- Stars and the ranking ----------

/** A saved try as the stars rules read it. */
function tryStars(id: string, d: DocumentData): TryStars & { id: string } {
  const t: TryStars & { id: string } = {
    id, nicknameKey: String(d.nicknameKey ?? ''), nickname: String(d.nickname ?? ''), stars: d.stars, startedAt: ms(d.startedAt) ?? 0,
  };
  const f = d.status === 'finished' ? ms(d.finishedAt) : null;
  if (f !== null) t.finishedAt = f;
  return t;
}

/** The totals the ranking keeps (`private/ranking`), checked. */
function rankEntries(d: DocumentData | undefined): RankEntry[] {
  const list: unknown = d?.entries;
  if (!Array.isArray(list)) return [];
  return list.filter((e): e is RankEntry => typeof e === 'object' && e !== null && typeof e.key === 'string' && typeof e.nickname === 'string'
    && Number.isInteger(e.stars) && e.stars > 0 && typeof e.reachedAt === 'number');
}

/** A nickname key's standing; with the ranking off only its total. */
function standingFor(entries: RankEntry[], key: string, ranking: boolean): Standing {
  const s = standingOf(entries, key);
  return ranking ? s : { stars: s.stars, place: null, players: 0 };
}

/** The totals with one key's entry worked out again from its tries. */
function withKey(entries: RankEntry[], key: string, tries: readonly TryStars[]): RankEntry[] {
  const t = totalFor(tries);
  const rest = entries.filter((e) => e.key !== key);
  return t.stars > 0 ? [...rest, { key, ...t }] : rest;
}

/** The stars of a try marked with these fields: practice when the quiz has it or the try has checks. */
function rawStars(t: LoadedTry, totalScore: number): number {
  const checked = t.built.attempt.questions.filter((q) => Object.hasOwn(t.built.checks, q.questionId)).length;
  return starsForTry({ practice: t.quiz.practiceMode || checked > 0, score: totalScore, questionCount: t.built.attempt.questions.length, checked });
}

/** The ranking's totals for display only, read outside any transaction. Missing or unreadable gives none. */
async function displayTotals(quizId: string): Promise<RankEntry[]> {
  try {
    return rankEntries((await rankingRef(quizId).get()).data());
  } catch (e) {
    logger.warn('could not read the ranking totals', { quizId, error: e instanceof Error ? e.message : String(e) });
    return [];
  }
}

/** Writes the totals and, with the ranking on, the public top 10; a deleted quiz loses both. */
function writeRanking(tx: Transaction, quizId: string, quiz: DocumentData | undefined, entries: RankEntry[]): void {
  if (!quiz) {
    tx.delete(rankingRef(quizId));
    tx.delete(boardRef(quizId));
    return;
  }
  tx.set(rankingRef(quizId), { entries });
  if (quiz.ranking !== false) tx.set(boardRef(quizId), { ...boardOf(entries), updatedAt: FieldValue.serverTimestamp() });
  else tx.delete(boardRef(quizId));
}

/** Works out these nickname keys' totals again from their saved tries, and writes the ranking. Idempotent. */
async function recomputeKeys(quizId: string, keys: string[]): Promise<void> {
  await db.runTransaction(async (tx) => {
    const [quiz, totals] = await tx.getAll(quizRef(quizId), rankingRef(quizId));
    const tries = await Promise.all(keys.map(async (k) => (await tx.get(triesOfKey(quizId, k))).docs.map((x) => tryStars(x.id, x.data()))));
    let entries = rankEntries(totals!.data());
    keys.forEach((k, i) => { entries = withKey(entries, k, tries[i]!); });
    writeRanking(tx, quizId, quiz!.data(), entries);
  });
}

/**
 * Builds the whole ranking again from every try with stars, so a missed or failed update repairs itself. Runs
 * when the ranking is turned on or off.
 */
async function rebuildRanking(quizId: string): Promise<void> {
  await db.runTransaction(async (tx) => {
    const quiz = await tx.get(quizRef(quizId));
    const starred = await tx.get(quizRef(quizId).collection('attempts').where('stars', '>', 0));
    const byKey = new Map<string, TryStars[]>();
    for (const x of starred.docs) {
      const t = tryStars(x.id, x.data());
      byKey.set(t.nicknameKey, [...(byKey.get(t.nicknameKey) ?? []), t]);
    }
    let entries: RankEntry[] = [];
    for (const [k, tries] of byKey) entries = withKey(entries, k, tries);
    writeRanking(tx, quizId, quiz.data(), entries);
  });
}

/**
 * A try was started, finished, renamed or merged by its teacher, or deleted (by its teacher, by the daily
 * cleanup or by Firestore TTL, 30 days after it started): its nicknames' totals change, and a deleted try leaves
 * the totals and the board.
 * Retried on failure: recomputing is idempotent.
 */
export const rankOnTry = onDocumentWritten({ document: 'quizzes/{quizId}/attempts/{tryId}', retry: true }, async (event) => {
  const { quizId, tryId } = event.params;
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  const keys = rankingKeys(before ? tryStars(tryId, before) : undefined, after ? tryStars(tryId, after) : undefined);
  if (keys.length > 0) await recomputeKeys(quizId, keys);
});

/**
 * The ranking was turned on or off: the whole ranking is built again from the tries, and the board is written or
 * removed. A deleted quiz loses its ranking.
 */
export const rankOnQuiz = onDocumentWritten({ document: 'quizzes/{quizId}', retry: true }, async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before) return; // a new quiz has no stars yet
  if (!after) {
    const b = db.batch();
    b.delete(rankingRef(event.params.quizId));
    b.delete(boardRef(event.params.quizId));
    await b.commit();
    return;
  }
  if ((before.ranking !== false) === (after.ranking !== false)) return;
  await rebuildRanking(event.params.quizId);
});

/**
 * Once a day (03:00 in the UAE), deletes every try past its expireAt (30 days after it started) with its built
 * questions. This is the main guarantee; the Firestore TTL policies are a backstop. Deleting a try runs rankOnTry,
 * which removes it from the totals and the board. One copy at a time; a failed run is retried by Cloud Scheduler.
 */
export const cleanupOldTries = onSchedule({
  schedule: '0 3 * * *', timeZone: 'Asia/Dubai', region: SCHEDULE_REGION, maxInstances: 1, timeoutSeconds: 540, retryCount: 3,
}, async () => {
  const cleaned = await deleteExpiredTries(db, Date.now());
  logger.info('cleanupOldTries', cleaned);
  await cleanRosters(db, Date.now());
  // Also a daily backstop for starter courses that are new in the code (see starterCourses.ts).
  try {
    const r = await addMissingStarterCourses(db, { report: true });
    if (r.added.length + r.extended.length > 0) logger.info('starter courses', r);
  } catch (e) {
    logger.error('starter courses error', { name: e instanceof Error ? e.name : typeof e });
  }
});

// ---------- Functions ----------

/** The caller's network, as redeemTeacherCode reads it (see clientAddress and networkOf in codeLock.ts). */
function networkOfRequest(req: CallableRequest): string {
  const raw = req.rawRequest;
  return networkOf(clientAddress(raw?.headers?.['x-forwarded-for'], raw?.socket?.remoteAddress ?? raw?.ip));
}

/**
 * Starts a try: checks the quiz is open and the start limit (startGate.ts), draws and builds the questions, saves
 * the try.
 */
export const startTry = callable(parseStartInput, async (input, now, req): Promise<StartReply> => {
  const nick = cleanNickname(input.nickname);
  if (!nick.ok) throw fail('invalid-argument', nick.message);
  const q = await quizRef(input.quizId).get();
  if (!q.exists || q.get('status') !== 'open') throw fail('not-found', MESSAGES.notAvailable);
  const quiz = quizInfo(q.data()!);
  const open = availability({ opensAt: quiz.opensAt, closesAt: quiz.closesAt }, now);
  if (open === 'notYet') throw fail('failed-precondition', MESSAGES.notYet);
  if (open === 'closed') throw fail('not-found', MESSAGES.notAvailable);
  let countStart: CountStart;
  try {
    countStart = await checkStartLimit(db, { quizId: input.quizId, nicknameKey: nick.key, network: networkOfRequest(req) }, now);
  } catch (e) {
    if (e instanceof StartLimited) {
      // Only the kind of limit: never the nickname or the address.
      logger.warn('start limit', { reason: e.reason });
      throw new HttpsError('resource-exhausted', MESSAGES.tooManyStarts);
    }
    throw e;
  }
  const content = readContent((await contentRef(input.quizId).get()).data(), quiz);

  // The same nickname's previous try on this quiz: its questions count as seen and its values change.
  let previous: Attempt | undefined;
  if (input.previousTryId) {
    const p = (await builtRef(input.quizId, input.previousTryId).get()).data();
    if (p && p.nicknameKey === nick.key) previous = builtFromDoc(p).attempt;
  }

  const built = buildForClient(
    () => buildTry(content, quiz.questionsPerTry, quiz.shuffle, nick.key, serverRng, previous),
    (e) => logger.error('startTry could not build a try', { quizId: input.quizId, error: e instanceof Error ? e.message : String(e) }),
  );
  if (!built.ok) throw fail('failed-precondition', built.message);
  const made = built.value;
  const tryId = newTryId();
  // cleanupOldTries (daily) and the Firestore TTL backstop delete the try and its built questions after expireAt.
  const expireAt = Timestamp.fromMillis(expireAtMillis(now));
  await db.runTransaction(async batch=>{
  const current=q.get('classId')?(await batch.get(q.ref)).data():undefined;
  if(q.get('classId')&&!current)throw fail('not-found',MESSAGES.notAvailable);
  const scope=current?await classStart(batch,current,input.classCode,input.studentId,nick.nickname):{};
  batch.create(attemptRef(input.quizId, tryId), {
    ...scope,
    nickname: nick.nickname,
    nicknameKey: nick.key,
    status: 'started',
    startedAt: Timestamp.fromMillis(now),
    expireAt,
    questionCount: made.counts.questionCount,
    sectionCounts: made.counts.sectionCounts,
    questionIndexes: made.built.questionIndexes,
  });
  batch.create(builtRef(input.quizId, tryId), {
    ...builtToDoc(made.built), expireAt,
    ...(input.reviewNotice ? { reviewTeacherId: q.get('teacherId') } : {}),
  });
  // The optional class name / student ID, in the same batch so it can never be saved without its
  // try. It is never put on the try itself and never sent back to the student. It has the try's
  // expireAt, so the daily cleanup and the TTL backstop delete it with the try.
  if (input.studentId !== undefined) {
    batch.create(identityRef(input.quizId, tryId), { studentId: input.studentId, createdAt: Timestamp.fromMillis(now), expireAt });
  }
  });
  // Counted for the network only now that the try is saved. A failed count must not fail the start.
  await countStart().catch((e: unknown) => logger.warn('start limit count failed', { error: e instanceof Error ? e.message : String(e) }));
  const reply: StartReply = {
    tryId, startedAt: now, endsAt: now + quiz.timeLimitMinutes * 60_000, questionCount: made.counts.questionCount,
    sectionCounts: made.counts.sectionCounts, questions: studentQuestions(made.built),
  };
  // Only a quiz with its ranking on reads and sends the place.
  if (quiz.ranking) reply.standing = standingOf(await displayTotals(input.quizId), nick.key);
  return reply;
});

/** Read a finished attempt on demand. The private documents stay closed to all client SDKs. */
export const reviewTry = callable(parseReviewInput, async ({ quizId, tryId }, now, req): Promise<TryReview> => {
  const auth = req.auth;
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const provider = auth.token.firebase.sign_in_provider;
  const denied = () => new HttpsError('permission-denied', 'You cannot review this try.');
  if (auth.token.email_verified !== true || (provider !== 'google.com' && provider !== 'password')) throw denied();
  return db.runTransaction(async (tx) => {
    const [quiz, teacher, owner, removed] = await tx.getAll(
      quizRef(quizId), db.collection('teachers').doc(auth.uid),
      db.collection('owners').doc(auth.uid), db.collection('removedTeachers').doc(auth.uid),
    );
    if (quiz?.get('teacherId') !== auth.uid || removed?.exists ||
        (!teacher?.exists && !(provider === 'google.com' && owner?.exists))) throw denied();
    const attempt = await tx.get(attemptRef(quizId, tryId));
    const saved = (await tx.get(builtRef(quizId, tryId))).data();
    // Deleting a Firestore parent does not delete its subcollections. Do not inherit orphan tries.
    if (!quiz.createTime || !attempt.createTime || quiz.createTime.toMillis() > attempt.createTime.toMillis() ||
        attempt.get('status') !== 'finished' || !saved || (ms(attempt.get('expireAt')) ?? 0) <= now) {
      throw fail('not-found', 'This try is unavailable.');
    }
    if (saved.reviewTeacherId !== undefined && saved.reviewTeacherId !== auth.uid) throw denied();
    return teacherReview(builtFromDoc(saved), saved.reviewTeacherId === auth.uid);
  });
});

/** Continues a running try. Once its time is over, it finishes it with the saved answers sent. */
export const resumeTry = callable(parseResumeInput, async (input, now) => {
  const entries = await displayTotals(input.quizId);
  return db.runTransaction(async (tx): Promise<ResumeReply> => {
    const t = await loadTry(tx, input);
    if (t.attempt.status === 'finished' || now >= t.endsAt) {
      return { status: 'finished', result: await finishIn(tx, input, t, input.answers, 'timer', now, entries) };
    }
    return runningReply(input.tryId, t, standingFor(entries, String(t.attempt.nicknameKey ?? input.nicknameKey), t.quiz.ranking));
  });
});

/** Practice mode: marks one answer, once per question. Later calls give the stored result. */
export const checkAnswer = callable(parseCheckInput, (input, now) =>
  db.runTransaction(async (tx): Promise<CheckReply> => {
    const t = await loadTry(tx, input);
    if (!t.quiz.practiceMode) throw fail('failed-precondition', MESSAGES.practiceOff);
    const q = t.built.attempt.questions.find((x) => x.questionId === input.questionId);
    if (!q) throw fail('not-found', MESSAGES.noQuestion);
    const stored = Object.hasOwn(t.built.checks, q.questionId) ? t.built.checks[q.questionId] : undefined;
    if (stored) return checkReply(q, stored.right);
    if (t.attempt.status === 'finished') throw fail('failed-precondition', MESSAGES.finished);
    if (now > t.endsAt + 5_000) throw fail('failed-precondition', MESSAGES.timeOver);
    const right = isCorrect(q, input.answer);
    const checks = { ...t.built.checks, [q.questionId]: { right, answer: input.answer } };
    tx.update(builtRef(input.quizId, input.tryId), { checksJson: JSON.stringify(checks) });
    return checkReply(q, right);
  }));

/** Marks every question on the server and saves the result once. A repeated call gives the stored result. */
export const finishTry = callable(parseFinishInput, async (input, now) => {
  const entries = await displayTotals(input.quizId);
  return db.runTransaction(async (tx): Promise<FinishReply> =>
    finishIn(tx, input, await loadTry(tx, input), input.answers, input.endedBy, now, entries));
});


// ---------- Teacher code ----------

/**
 * The teacher code, in Secret Manager only (SETUP.md: `firebase functions:secrets:set TEACHER_INVITE_CODE`). Only
 * redeemTeacherCode can read it. Missing, empty or shorter than 12 characters (such as "off"): codes are off.
 */
const TEACHER_INVITE_CODE = defineSecret('TEACHER_INVITE_CODE');

const CODE_MESSAGES = {
  signIn: 'Sign in as a teacher first.',
  verify: 'Verify your email address first.',
  bad: 'Enter the teacher code.',
  server: 'Something went wrong. Try again.',
} as const;

/**
 * A signed-in teacher account with a verified email sends a code. The right one approves it at once (teachers/{uid},
 * approvedBy 'invite-code'); see teacherCode.ts for the locks. Nothing about the code or the guess is logged.
 */
export const redeemTeacherCode = onCall(
  { cors: true, enforceAppCheck: false, maxInstances: 2, secrets: [TEACHER_INVITE_CODE] },
  async (req) => {
    const token = req.auth?.token;
    const provider = token?.firebase?.sign_in_provider;
    if (!req.auth || !token || (provider !== 'google.com' && provider !== 'password')) throw new HttpsError('unauthenticated', CODE_MESSAGES.signIn);
    if (token.email_verified !== true || typeof token.email !== 'string' || !token.email) throw new HttpsError('permission-denied', CODE_MESSAGES.verify);
    const guess = parseCode(req.data);
    if (guess === null) throw new HttpsError('invalid-argument', CODE_MESSAGES.bad);
    const raw = req.rawRequest;
    const network = networkOf(clientAddress(raw?.headers?.['x-forwarded-for'], raw?.socket?.remoteAddress ?? raw?.ip));
    try {
      const reply = await redeemCode(db, { uid: req.auth.uid, email: token.email, name: typeof token.name === 'string' ? token.name : '', network },
        guess, TEACHER_INVITE_CODE.value(), Date.now());
      logger.info('teacher code', { result: reply.result });
      return reply;
    } catch (e) {
      if (e instanceof CodeRefusal) throw new HttpsError('failed-precondition', e.message);
      // Only the error's kind: never the request, which holds the guess.
      logger.error('teacher code error', { name: e instanceof Error ? e.name : typeof e, code: (e as { code?: unknown })?.code });
      throw new HttpsError('internal', CODE_MESSAGES.server);
    }
  },
);

/**
 * Any approved teacher or the owner (verified email): creates the starter courses that are missing in Firestore,
 * for example a course newly added to the code, and adds sections new in the code to saved starter courses. The
 * teacher pages call it on opening, so new course content works for every teacher at once. It never removes or
 * renames anything.
 */
export const addStarterCourses = onCall({ cors: true, enforceAppCheck: false, maxInstances: 2 }, async (req) => {
  const token = req.auth?.token;
  const provider = token?.firebase?.sign_in_provider;
  if (!req.auth || !token || (provider !== 'google.com' && provider !== 'password')) throw new HttpsError('unauthenticated', 'Sign in first.');
  if (token.email_verified !== true) throw new HttpsError('permission-denied', 'Verify your email first.');
  try {
    if (!(await mayAddStarters(db, req.auth.uid))) throw new HttpsError('permission-denied', 'Ask the site owner for access.');
    const r = await addMissingStarterCourses(db, { report: true });
    if (r.added.length + r.extended.length > 0) logger.info('starter courses', r);
    return { added: r.added };
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    logger.error('starter courses error', { name: e instanceof Error ? e.name : typeof e });
    throw new HttpsError('internal', 'Something went wrong. Try again.');
  }
});
