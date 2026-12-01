// Code Orbit quiz server: builds, checks and marks students' tries, so answer keys never reach a student's
// browser. Callable functions (2nd gen), no sign-in. Every input is checked by shape and size first
// (payload.ts); every error is a plain sentence the page can show.
import { setGlobalOptions } from 'firebase-functions/v2';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, type DocumentData, type Transaction } from 'firebase-admin/firestore';
import type { Answer, Attempt } from '../../src/data/schema';
import { contentSummary, decodeContent, InvalidContentError, isVersionError, UNSUPPORTED_MESSAGE, type QuizContent } from '../../src/quiz/content';
import { questionsPerTryOf } from '../../src/quiz/draw';
import { isCorrect } from '../../src/quiz/marking';
import { cleanNickname } from '../../src/quiz/nickname';
import { availability } from '../../src/quiz/settings';
import type { CheckReply, FinishReply, ResumeReply, StartReply } from '../../src/quiz/studentView';
import type { TemplateId } from '../../src/quiz/types';
import {
  BAD_QUIZ, buildForClient, buildTry, checkReply, finishReply, markTry, newTryId, serverRng, studentQuestions, type BuiltTry, type FinishFields,
} from './core';
import {
  parseCheckInput, parseFinishInput, parseResumeInput, parseStartInput, PayloadError, type TryRef,
} from './payload';

setGlobalOptions({
  // Next to the Firestore location chosen at setup (see SETUP.md).
  region: process.env.FUNCTIONS_REGION || 'europe-west1',
  minInstances: 0, // no fixed cost
  maxInstances: 10, // a cost ceiling
});
initializeApp();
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
  server: 'Something went wrong on the quiz server. Try again.',
} as const;

const fail = (code: 'not-found' | 'failed-precondition' | 'invalid-argument', message: string) => new HttpsError(code, message);

/** One callable: checks the input, runs, and turns any unexpected error into a plain sentence. */
function callable<I, O>(parse: (data: unknown) => I, run: (input: I, now: number) => Promise<O>) {
  return onCall({ cors: true, enforceAppCheck: false }, async (req) => {
    let input: I;
    try {
      input = parse(req.data);
    } catch (e) {
      if (e instanceof PayloadError) throw fail('invalid-argument', e.message);
      throw e;
    }
    try {
      return await run(input, Date.now());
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
};

const quizRef = (quizId: string) => db.collection('quizzes').doc(quizId);
const contentRef = (quizId: string) => quizRef(quizId).collection('private').doc('content');
const attemptRef = (quizId: string, tryId: string) => quizRef(quizId).collection('attempts').doc(tryId);
const builtRef = (quizId: string, tryId: string) => attemptRef(quizId, tryId).collection('private').doc('built');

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

const runningReply = (tryId: string, t: LoadedTry): Extract<ResumeReply, { status: 'running' }> => {
  const checks: Record<string, CheckReply> = {};
  for (const q of t.built.attempt.questions) {
    const c = Object.hasOwn(t.built.checks, q.questionId) ? t.built.checks[q.questionId] : undefined;
    if (c) checks[q.questionId] = checkReply(q, c.right);
  }
  return {
    status: 'running', tryId, startedAt: t.startedAt, endsAt: t.endsAt, questionCount: t.built.attempt.questions.length,
    sectionCounts: sectionCountsOf(t.attempt), questions: studentQuestions(t.built), checks,
  };
};

/** Finishes a try once, inside the transaction. A finished try gives its stored result. */
function finishIn(
  tx: Transaction, r: TryRef, t: LoadedTry, sent: Record<string, Answer>, endedBy: 'student' | 'timer', now: number,
): FinishReply {
  if (t.attempt.status === 'finished') {
    return finishReply(r.tryId, t.built, storedFields(t.attempt), sectionCountsOf(t.attempt), t.quiz.showAnswers);
  }
  const sectionIds = [...new Set(t.built.attempt.questions.map((q) => q.sectionId))];
  const { fields, answers } = markTry(t.built, sent, { startedAt: t.startedAt, now, limitMinutes: t.quiz.timeLimitMinutes, endedBy, sectionIds });
  tx.update(attemptRef(r.quizId, r.tryId), { status: 'finished', finishedAt: Timestamp.fromMillis(now), ...fields });
  tx.update(builtRef(r.quizId, r.tryId), { finalAnswersJson: JSON.stringify(answers) });
  return finishReply(r.tryId, { ...t.built, finalAnswers: answers }, fields, sectionCountsOf(t.attempt), t.quiz.showAnswers);
}

// ---------- Functions ----------

/** Starts a try: checks the quiz is open, draws and builds the questions, saves the try. */
export const startTry = callable(parseStartInput, async (input, now): Promise<StartReply> => {
  const nick = cleanNickname(input.nickname);
  if (!nick.ok) throw fail('invalid-argument', nick.message);
  const q = await quizRef(input.quizId).get();
  if (!q.exists || q.get('status') !== 'open') throw fail('not-found', MESSAGES.notAvailable);
  const quiz = quizInfo(q.data()!);
  const open = availability({ opensAt: quiz.opensAt, closesAt: quiz.closesAt }, now);
  if (open === 'notYet') throw fail('failed-precondition', MESSAGES.notYet);
  if (open === 'closed') throw fail('not-found', MESSAGES.notAvailable);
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
  const batch = db.batch();
  batch.create(attemptRef(input.quizId, tryId), {
    nickname: nick.nickname,
    nicknameKey: nick.key,
    status: 'started',
    startedAt: Timestamp.fromMillis(now),
    questionCount: made.counts.questionCount,
    sectionCounts: made.counts.sectionCounts,
    questionIndexes: made.built.questionIndexes,
  });
  batch.create(builtRef(input.quizId, tryId), builtToDoc(made.built));
  await batch.commit();
  return {
    tryId, startedAt: now, endsAt: now + quiz.timeLimitMinutes * 60_000, questionCount: made.counts.questionCount,
    sectionCounts: made.counts.sectionCounts, questions: studentQuestions(made.built),
  };
});

/** Continues a running try. Once its time is over, it finishes it with the saved answers sent. */
export const resumeTry = callable(parseResumeInput, (input, now) =>
  db.runTransaction(async (tx): Promise<ResumeReply> => {
    const t = await loadTry(tx, input);
    if (t.attempt.status === 'finished' || now >= t.endsAt) {
      return { status: 'finished', result: finishIn(tx, input, t, input.answers, 'timer', now) };
    }
    return runningReply(input.tryId, t);
  }));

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
export const finishTry = callable(parseFinishInput, (input, now) =>
  db.runTransaction(async (tx): Promise<FinishReply> => finishIn(tx, input, await loadTry(tx, input), input.answers, input.endedBy, now)));

