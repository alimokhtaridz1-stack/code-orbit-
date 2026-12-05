import { describe, expect, it } from 'vitest';
import {
  MAX_ANSWER_CHARS, MAX_PAYLOAD_BYTES, parseCheckInput, parseFinishInput, parseResumeInput, parseStartInput, PayloadError,
} from '../../functions/src/payload';
import { STUDENT_ID_MISSING } from '../../src/quiz/studentId';

const QUIZ = 'week-3-abcdefghjkmnpqrs';
const TRY = 'a'.repeat(32);
const base = { quizId: QUIZ, tryId: TRY, nicknameKey: 'star7' };

function refused(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(PayloadError);
    const m = (e as Error).message;
    // A plain sentence the page can show.
    expect(m).toMatch(/^[A-Z].*\.$/);
    return m;
  }
  throw new Error('expected the input to be refused');
}

describe('payload validation', () => {
  it('startTry: quiz ID, nickname, Logiscool username and an optional previous try ID', () => {
    expect(parseStartInput({ quizId: QUIZ, nickname: 'Star 7', studentId: 'sara7' })).toEqual({ quizId: QUIZ, nickname: 'Star 7', studentId: 'sara7' });
    expect(parseStartInput({ quizId: QUIZ, nickname: 'Star 7', studentId: 'sara7', previousTryId: TRY }))
      .toEqual({ quizId: QUIZ, nickname: 'Star 7', studentId: 'sara7', previousTryId: TRY });
    for (const bad of [
      null, 'x', [], {}, { quizId: QUIZ }, { quizId: 'Bad ID', nickname: 'Star' }, { quizId: QUIZ, nickname: 7 },
      { quizId: QUIZ, nickname: 'x'.repeat(101) }, { quizId: QUIZ, nickname: 'Star', previousTryId: 'A'.repeat(32) },
      { quizId: QUIZ, nickname: 'Star', previousTryId: 'a'.repeat(31) }, { quizId: QUIZ, nickname: 'Star', extra: 1 },
    ]) refused(() => parseStartInput(bad));
  });

  it('startTry: the Logiscool username is trimmed, and a missing or invalid one is refused', () => {
    expect(parseStartInput({ quizId: QUIZ, nickname: 'Star 7', studentId: ' 7B-14 ' }))
      .toEqual({ quizId: QUIZ, nickname: 'Star 7', studentId: '7B-14' });
    expect(parseStartInput({ quizId: QUIZ, nickname: 'Star 7', studentId: 'Year 7 B' }).studentId).toBe('Year 7 B');
    // Required since 2026-12-05: missing, empty and spaces-only are refused with the start page's message.
    expect(refused(() => parseStartInput({ quizId: QUIZ, nickname: 'Star 7' }))).toBe(STUDENT_ID_MISSING);
    expect(refused(() => parseStartInput({ quizId: QUIZ, nickname: 'Star 7', studentId: '' }))).toBe(STUDENT_ID_MISSING);
    expect(refused(() => parseStartInput({ quizId: QUIZ, nickname: 'Star 7', studentId: '   ' }))).toBe(STUDENT_ID_MISSING);
    expect(parseStartInput({ quizId: QUIZ, nickname: 'Star 7', studentId: 'x'.repeat(40) }).studentId).toHaveLength(40);
    // Refused, never silently dropped, with a friendly message the start page can show.
    expect(refused(() => parseStartInput({ quizId: QUIZ, nickname: 'Star 7', studentId: 'x'.repeat(41) }))).toMatch(/too long/);
    expect(refused(() => parseStartInput({ quizId: QUIZ, nickname: 'Star 7', studentId: '7B\n14' }))).toMatch(/cannot be used/);
    // The server shares the start page's check, so hidden direction-changing characters are refused too.
    expect(refused(() => parseStartInput({ quizId: QUIZ, nickname: 'Star 7', studentId: '7B\u202e14' }))).toMatch(/cannot be used/);
    expect(refused(() => parseStartInput({ quizId: QUIZ, nickname: 'Star 7', studentId: '7B\u200b14' }))).toMatch(/cannot be used/);
    expect(refused(() => parseStartInput({ quizId: QUIZ, nickname: 'Star 7', studentId: 7 }))).toMatch(/cannot be used/);
    refused(() => parseStartInput({ quizId: QUIZ, nickname: 'Star 7', studentId: null }));
    // The ID belongs to startTry only: other calls refuse it as unexpected.
    refused(() => parseResumeInput({ ...base, studentId: '7B-14' }));
    refused(() => parseFinishInput({ ...base, answers: {}, endedBy: 'student', studentId: '7B-14' }));
    refused(() => parseCheckInput({ ...base, questionId: 'q1', answer: { type: 'text', value: 'x' }, studentId: '7B-14' }));
  });

  it('resumeTry: try ID, nickname key and optional saved answers', () => {
    expect(parseResumeInput(base)).toEqual({ ...base, answers: {} });
    const answers = { q1: { type: 'single', choiceId: 'c2' } };
    expect(parseResumeInput({ ...base, answers })).toEqual({ ...base, answers });
    refused(() => parseResumeInput({ ...base, tryId: 'g'.repeat(32) }));
    refused(() => parseResumeInput({ ...base, nicknameKey: '' }));
    refused(() => parseResumeInput({ ...base, nicknameKey: 'x'.repeat(49) }));
    refused(() => parseResumeInput({ ...base, answers: [] }));
  });

  it('checkAnswer: one question ID and one answer', () => {
    const answer = { type: 'text', value: 'ten' };
    expect(parseCheckInput({ ...base, questionId: 'builtin-3A-v1', answer })).toEqual({ ...base, questionId: 'builtin-3A-v1', answer });
    refused(() => parseCheckInput({ ...base, questionId: '__x__', answer }));
    refused(() => parseCheckInput({ ...base, questionId: 'q1' }));
    refused(() => parseCheckInput({ ...base, questionId: 'q1', answer: { type: 'text' } }));
  });

  it('finishTry: answers and the finish reason', () => {
    const answers = {
      a: { type: 'single', choiceId: 'c1' }, b: { type: 'multiple', choiceIds: ['c1', 'c3'] },
      c: { type: 'text', value: 'hello' }, d: { type: 'order', itemIds: ['c2', 'c1'] },
    };
    expect(parseFinishInput({ ...base, answers, endedBy: 'student' })).toEqual({ ...base, answers, endedBy: 'student' });
    expect(parseFinishInput({ ...base, answers: {}, endedBy: 'timer' }).endedBy).toBe('timer');
    refused(() => parseFinishInput({ ...base, answers, endedBy: 'teacher' }));
    refused(() => parseFinishInput({ ...base, endedBy: 'student' }));
  });

  it('refuses answers of the wrong shape', () => {
    const finish = (answers: unknown) => parseFinishInput({ ...base, answers, endedBy: 'student' });
    for (const bad of [
      { q: null }, { q: 'c1' }, { q: { type: 'single' } }, { q: { type: 'single', choiceId: 3 } },
      { q: { type: 'single', choiceId: 'c1', extra: true } }, { q: { type: 'multiple', choiceIds: 'c1' } },
      { q: { type: 'multiple', choiceIds: [1] } }, { q: { type: 'order', itemIds: [null] } }, { q: { type: 'text', value: 1 } },
      { q: { type: 'essay', value: 'x' } }, { '__q__': { type: 'text', value: 'x' } }, { 'a b': { type: 'text', value: 'x' } },
      { q: { type: 'multiple', choiceIds: Array.from({ length: 21 }, (_, i) => `c${i}`) } },
      Object.fromEntries(Array.from({ length: 61 }, (_, i) => [`q${i}`, { type: 'text', value: 'x' }])),
    ]) refused(() => finish(bad));
  });

  it('an answer has at most 2,000 characters in total', () => {
    const finish = (answer: unknown) => parseFinishInput({ ...base, answers: { q: answer }, endedBy: 'student' });
    expect(MAX_ANSWER_CHARS).toBe(2000);
    expect(() => finish({ type: 'text', value: 'x'.repeat(2000) })).not.toThrow();
    expect(refused(() => finish({ type: 'text', value: 'x'.repeat(2001) }))).toMatch(/too long/);
    expect(refused(() => finish({ type: 'order', itemIds: Array.from({ length: 20 }, () => 'x'.repeat(101)) }))).toMatch(/too long/);
    // Characters, not UTF-16 units: 2,000 emoji are allowed.
    expect(() => finish({ type: 'text', value: '😀'.repeat(2000) })).not.toThrow();
  });

  it('a payload is at most 64 KB', () => {
    expect(MAX_PAYLOAD_BYTES).toBe(65536);
    const answers = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`q${i}`, { type: 'text', value: 'é'.repeat(1000) }]));
    // The student sees a plain sentence; the reason stays in the server log detail.
    expect(refused(() => parseFinishInput({ ...base, answers, endedBy: 'student' }))).toBe('Something went wrong. Try again.');
    try {
      parseFinishInput({ ...base, answers, endedBy: 'student' });
      throw new Error('expected the input to be refused');
    } catch (e) {
      expect((e as PayloadError).detail).toMatch(/too big/);
    }
    const fits = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`q${i}`, { type: 'text', value: 'x'.repeat(2000) }]));
    expect(() => parseFinishInput({ ...base, answers: fits, endedBy: 'student' })).not.toThrow();
  });

  it('does not keep prototype tricks', () => {
    const answers = JSON.parse('{"__proto__": {"type": "text", "value": "x"}}');
    refused(() => parseFinishInput({ ...base, answers, endedBy: 'student' }));
  });
});
