import { describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase/firestore';
import { AppError } from '../../src/data/errors';
import { parseQuiz, UNSUPPORTED_MESSAGE } from '../../src/data/quizDoc';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, builtInQuestions, contentSummary, encodeContent } from '../../src/quiz/content';

const ID = 'class-a-23456789abcdefgh';
const content = buildContent(STARTER_COURSES[0]!, builtInQuestions('221').slice(0, 2));
const saved = (o: Record<string, unknown> = {}) => ({
  teacherId: 't1', label: 'class-a', name: 'Quiz', status: 'open', createdAt: Timestamp.now(), contentVersion: 1,
  contentJson: encodeContent(content), ...contentSummary(content), timeLimitMinutes: 10, opensAt: null, closesAt: null,
  tryLimit: 0, shuffle: true, showAnswers: true, ...o,
});
const error = (f: () => unknown): AppError => {
  try { f(); } catch (e) { return e as AppError; }
  throw new Error('expected an error');
};

describe('parseQuiz', () => {
  it('reads a valid quiz', () => {
    expect(parseQuiz(ID, saved()).questionCount).toBe(2);
  });
  it('a question type version this site does not know gets its own message', () => {
    const e = error(() => parseQuiz(ID, saved({ contentJson: encodeContent(content).replace('"templateVersion":1', '"templateVersion":2') })));
    expect(e).toBeInstanceOf(AppError);
    expect(e.kind).toBe('invalid');
    expect(e.message).toBe(UNSUPPORTED_MESSAGE);
    expect(error(() => parseQuiz(ID, saved({ contentVersion: 2 }))).message).toBe(UNSUPPORTED_MESSAGE);
    expect(error(() => parseQuiz(ID, saved({ contentJson: encodeContent(content).replace('"version":1', '"version":2') }))).message).toBe(UNSUPPORTED_MESSAGE);
  });
  it('damaged questions keep the general message', () => {
    expect(error(() => parseQuiz(ID, saved({ contentJson: '{"version":1' }))).message).toMatch(/not valid \(questions\)/);
  });
});
