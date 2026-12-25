// The quiz server's decisions, without Firebase: building a try from the fixed quiz copy, and marking it.
// The engine in src/quiz is bundled in, so the server and the teacher previews use the same code.
import { randomBytes } from 'node:crypto';
import type { Answer, Attempt, QuestionInstance } from '../../src/data/schema';
import type { TryReview } from '../../src/data/tryReview';
import { createAttempt } from '../../src/quiz/attempt';
import type { QuizContent } from '../../src/quiz/content';
import { drawnContent, drawnCounts, drawQuestions } from '../../src/quiz/draw';
import { isCorrect, scoreAttempt } from '../../src/quiz/marking';
import {
  correctOf, toStudentQuestion, withAnswerKey, type CheckReply, type FinishReply, type StudentQuestion,
} from '../../src/quiz/studentView';
import type { Rng, TemplateId } from '../../src/quiz/types';

/** What the page shows when a quiz's saved copy cannot be used. */
export const BAD_QUIZ = "This quiz cannot open because some saved information is broken. Ask your teacher for a new link.";

/**
 * Runs an engine step (building a try). An engine error's own text can name internal details, so the client
 * gets only the plain BAD_QUIZ message; the original goes to `log` (the server log).
 */
export function buildForClient<T>(run: () => T, log: (e: unknown) => void): { ok: true; value: T } | { ok: false; message: string } {
  try {
    return { ok: true, value: run() };
  } catch (e) {
    log(e);
    return { ok: false, message: BAD_QUIZ };
  }
}

/** A finish this long after the end counts as a timer finish. */
export const LATE_FINISH_MS = 5 * 60_000;

/** A finish more than 5 minutes after the try's end is late: it is still marked as a timer finish. */
export const isLateFinish = (endsAt: number, now: number): boolean => now > endsAt + LATE_FINISH_MS;

/** Random numbers from the server's cryptographic source. */
export const serverRng: Rng = () => randomBytes(4).readUInt32BE(0) / 4294967296;

/** A new try ID: 16 random bytes as 32 lowercase hexadecimal characters. */
export const newTryId = (): string => randomBytes(16).toString('hex');

/** What the server keeps for a try, and only the server reads (`attempts/{tryId}/private/built`). */
export type BuiltTry = {
  nicknameKey: string;
  attempt: Attempt;
  /** The drawn questions' 0-based positions in the quiz copy, ascending, and their IDs in that same order. */
  questionIndexes: number[];
  questionIds: string[];
  templateIds: Record<string, TemplateId>;
  /** Practice checks, by question ID. */
  checks: Record<string, { right: boolean; answer: Answer }>;
  /** The answers marked at the finish. */
  finalAnswers?: Record<string, Answer>;
};

/**
 * Draws the questions of a new try and builds them. `previous` is the same nickname's last try on this quiz:
 * its questions count as seen, and its values and order are not repeated.
 */
export function buildTry(
  content: QuizContent, perTry: number, shuffle: boolean, nicknameKey: string, rng: Rng, previous?: Attempt,
): { built: BuiltTry; counts: { questionCount: number; sectionCounts: Record<string, number> } } {
  const seen = new Set(previous?.questions.map((q) => q.questionId) ?? []);
  const questionIndexes = drawQuestions(content, perTry, rng, seen);
  const drawn = drawnContent(content, questionIndexes);
  const attempt = createAttempt(drawn, rng, previous, { shuffle, shuffleOrderItems: true });
  const templateIds: Record<string, TemplateId> = {};
  const questionIds: string[] = [];
  for (const s of drawn.sections) {
    for (const q of s.questions) {
      questionIds.push(q.id);
      if (q.kind === 'generated') templateIds[q.id] = q.templateId;
    }
  }
  return {
    built: { nicknameKey, attempt, questionIndexes, questionIds, templateIds, checks: {} },
    counts: drawnCounts(content, questionIndexes),
  };
}

export function studentQuestions(b: BuiltTry): StudentQuestion[] {
  return b.attempt.questions.map((q) => toStudentQuestion(q, Object.hasOwn(b.templateIds, q.questionId) ? b.templateIds[q.questionId] : undefined));
}

/** Use the student's shuffled choices and the original content index used to save each mark. */
export function teacherReview(built: BuiltTry, includeAnswers: boolean): TryReview {
  const answers = includeAnswers ? built.finalAnswers : undefined;
  const shown = studentQuestions(built);
  const indexes = new Map(built.questionIds.map((id, i) => [id, built.questionIndexes[i]]));
  return built.attempt.questions.map((q, i) => {
    const index = indexes.get(q.questionId);
    if (index === undefined) throw new Error('Missing question index');
    return {
      index,
      question: withAnswerKey(shown[i]!, correctOf(q), q.explanation),
      ...(answers ? { answer: Object.hasOwn(answers, q.questionId) ? answers[q.questionId]! : null } : {}),
    };
  });
}

export function checkReply(q: QuestionInstance, right: boolean): CheckReply {
  return { right, correct: correctOf(q), explanation: [...q.explanation] };
}

/** The finish fields saved on the try. */
export type FinishFields = {
  totalScore: number;
  sectionScores: Record<string, number>;
  secondsUsed: number;
  endedBy: 'student' | 'timer';
  questionResults: (0 | 1)[];
};

/**
 * Marks a try on the server. Practice checks win over the answers sent. The time used comes from the server
 * clock, capped at the time limit; a finish more than 5 minutes after the end is a timer finish.
 */
export function markTry(
  b: BuiltTry, sent: Record<string, Answer>, o: { startedAt: number; now: number; limitMinutes: number; endedBy: 'student' | 'timer'; sectionIds: string[] },
): { fields: FinishFields; answers: Record<string, Answer> } {
  const answers: Record<string, Answer> = {};
  for (const q of b.attempt.questions) {
    const id = q.questionId;
    if (Object.hasOwn(b.checks, id)) answers[id] = b.checks[id]!.answer;
    else if (Object.hasOwn(sent, id)) answers[id] = sent[id]!;
  }
  const score = scoreAttempt(b.attempt, answers);
  const limitMs = o.limitMinutes * 60_000;
  const sectionScores: Record<string, number> = {};
  for (const id of o.sectionIds) if (Object.hasOwn(score.bySection, id)) sectionScores[id] = score.bySection[id]!;
  return {
    answers,
    fields: {
      totalScore: score.total,
      sectionScores,
      secondsUsed: Math.min(o.limitMinutes * 60, Math.max(0, Math.floor((o.now - o.startedAt) / 1000))),
      endedBy: isLateFinish(o.startedAt + limitMs, o.now) ? 'timer' : o.endedBy,
      questionResults: b.questionIds.map((id): 0 | 1 => (score.correct[id] ? 1 : 0)),
    },
  };
}

/** finishTry's reply, from the saved finish fields. The answers are added only when the quiz shows them. */
export function finishReply(
  tryId: string, b: BuiltTry, f: FinishFields, sectionCounts: Record<string, number>, showAnswers: boolean,
): FinishReply {
  const answers = b.finalAnswers ?? {};
  const reply: FinishReply = {
    tryId,
    totalScore: f.totalScore,
    questionCount: b.attempt.questions.length,
    sectionScores: { ...f.sectionScores },
    sectionCounts: { ...sectionCounts },
    secondsUsed: f.secondsUsed,
    endedBy: f.endedBy,
    results: b.attempt.questions.map((q) => ({
      questionId: q.questionId,
      right: isCorrect(q, Object.hasOwn(answers, q.questionId) ? answers[q.questionId] : undefined),
    })),
  };
  if (showAnswers) {
    reply.answers = b.attempt.questions.map((q) => ({ questionId: q.questionId, correct: correctOf(q), explanation: [...q.explanation] }));
  }
  return reply;
}
