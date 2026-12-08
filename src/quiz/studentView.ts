import type { QuestionInstance } from '../data/schema';
import type { Standing } from './stars';
import type { AnswerKey, AnswerType, QuestionBody, TemplateId } from './types';

/**
 * A question as the quiz server sends it to a student: the question body without its answer key, explanation
 * or value key. Choices are already shuffled and named by position (c1, c2, ...), so their IDs say nothing.
 * The target drawing of a pen question stays, because it is part of the question. `templateId` is not secret:
 * the results page groups questions by concept with it.
 */
export type StudentQuestion = Omit<QuestionBody, 'key' | 'explanation'> & {
  questionId: string;
  sectionId: string;
  answerType: AnswerType;
  templateId?: TemplateId;
};

/** The correct answer in the shown choice IDs (or the accepted texts), without the pen commands. */
export type CorrectAnswer =
  | Extract<AnswerKey, { type: 'single' | 'multiple' | 'text' }>
  | { type: 'order'; itemIds: string[] };

/** Copies only the fields a student may see. Nothing else of the question is copied. */
export function toStudentQuestion(q: QuestionInstance, templateId?: TemplateId): StudentQuestion {
  const out: StudentQuestion = {
    questionId: q.questionId,
    sectionId: q.sectionId,
    answerType: q.key.type,
    prompt: q.prompt,
    notes: [...q.notes],
    choices: q.choices.map((c) => structuredClone(c)),
  };
  if (q.code) out.code = structuredClone(q.code);
  if (q.target) out.target = structuredClone(q.target);
  if (q.picture) out.picture = { file: q.picture.file, alt: q.picture.alt };
  if (templateId) out.templateId = templateId;
  return out;
}

/** A student question with the correct answer and explanation from the quiz server, to show in review mode. */
export function withAnswerKey(q: StudentQuestion, correct: CorrectAnswer, explanation: readonly string[]): QuestionInstance {
  const { answerType: _type, templateId: _template, ...body } = q;
  return { ...body, key: correct, explanation: [...explanation] };
}

export function correctOf(q: QuestionInstance): CorrectAnswer {
  const key = q.key;
  if (key.type === 'order') return { type: 'order', itemIds: [...key.itemIds] };
  return structuredClone(key);
}

/** startTry's reply. Times are milliseconds since the epoch, from the server clock. */
export type StartReply = {
  tryId: string;
  startedAt: number;
  endsAt: number;
  questionCount: number;
  sectionCounts: Record<string, number>;
  questions: StudentQuestion[];
  /** This nickname's stars and place on this link, as the ranking last saw them. */
  standing?: Standing;
};
/** checkAnswer's reply (practice mode). */
export type CheckReply = { right: boolean; correct: CorrectAnswer; explanation: string[] };
/**
 * finishTry's reply. `results` is in the order shown. `answers` (in the order shown) is there only when the
 * quiz shows answers.
 */
export type FinishReply = {
  tryId: string;
  totalScore: number;
  questionCount: number;
  sectionScores: Record<string, number>;
  sectionCounts: Record<string, number>;
  secondsUsed: number;
  endedBy: 'student' | 'timer';
  results: { questionId: string; right: boolean }[];
  answers?: { questionId: string; correct: CorrectAnswer; explanation: string[] }[];
  /** Blue stars, from the quiz server. Missing in replies from before stars existed. */
  stars?: TryStarsReply;
};
/**
 * The stars a try earned (after the daily limit), whether the limit held some back, and the nickname's total and
 * place on this link. With the ranking off, `place` is null and `players` 0.
 */
export type TryStarsReply = { earned: number; limitReached: boolean; standing: Standing };
/** resumeTry's reply: the running try, or the result when it has finished (also when its time ran out). */
export type ResumeReply =
  | (StartReply & { status: 'running'; checks: Record<string, CheckReply> })
  | { status: 'finished'; result: FinishReply };
