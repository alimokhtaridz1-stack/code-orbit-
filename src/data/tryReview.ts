import type { Answer, QuestionInstance } from './schema';
import { isAnswer, isQuestion } from '../student/deviceStore';

/** In the order presented to the student, linked to the saved content indexes. */
export type TryReview = {
  index: number;
  question: QuestionInstance;
  /** Missing for legacy private tries. Null means the student skipped this question. */
  answer?: Answer | null;
}[];

const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(s => typeof s === 'string');
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function isTryReview(value: unknown, indexes: number[]): value is TryReview {
  const expected = new Set(indexes);
  return Array.isArray(value) && value.length === indexes.length && value.every((row: unknown) => {
    if (!object(row) || typeof row.index !== 'number' || !expected.delete(row.index)) return false;
    if (!object(row.question)) return false;
    const { key, explanation, ...body } = row.question;
    return object(key) && (key.type === 'text' ? strings(key.accepted) : isAnswer(key)) &&
      strings(explanation) && isQuestion({ ...body, answerType: key.type }) &&
      (row.answer == null || isAnswer(row.answer));
  });
}
