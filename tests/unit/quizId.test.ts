import { describe, expect, it } from 'vitest';
import {
  QUIZ_CODE_ALPHABET,
  QUIZ_ID_PATTERN,
  isValidLabel,
  makeQuizCode,
  makeQuizId,
  suggestLabel,
} from '../../src/quiz/quizId';

describe('isValidLabel', () => {
  it('accepts ali-221-week3', () => {
    expect(isValidLabel('ali-221-week3')).toBe(true);
  });
  it('rejects bad labels', () => {
    for (const bad of ['-abc', 'abc-', 'a--b', 'AB', 'ab', 'a'.repeat(41), 'مرحبا']) {
      expect(isValidLabel(bad)).toBe(false);
    }
    expect(isValidLabel('a'.repeat(40))).toBe(true);
  });
});

describe('suggestLabel', () => {
  it('joins the parts', () => {
    expect(suggestLabel({ teacherFirstName: 'Ali', courseId: '221', quizName: 'Week 3 practice!' })).toBe(
      'ali-221-week-3-practice',
    );
  });
  it('cuts to 40 without trailing hyphen', () => {
    const label = suggestLabel({ teacherFirstName: 'Ali', courseId: '221', quizName: 'a'.repeat(33) + ' tail' });
    expect(label.length).toBeLessThanOrEqual(40);
    expect(label.endsWith('-')).toBe(false);
    expect(label).toBe('ali-221-' + 'a'.repeat(32));
    const hyphenCut = suggestLabel({ teacherFirstName: 'Ali', courseId: '221', quizName: 'a'.repeat(31) + ' b' });
    expect(hyphenCut).toBe('ali-221-' + 'a'.repeat(31));
  });
  it('drops accents and non-Latin names, keeping course and quiz words', () => {
    expect(suggestLabel({ teacherFirstName: 'Zoë', courseId: '221', quizName: 'Quiz' })).toBe('zoe-221-quiz');
    expect(suggestLabel({ teacherFirstName: 'علي', courseId: '221', quizName: 'Week 3' })).toBe('221-week-3');
  });
  it("falls back to 'quiz' when the result is empty or shorter than 3 characters", () => {
    expect(suggestLabel({ teacherFirstName: 'علي', courseId: '', quizName: '' })).toBe('quiz');
    expect(suggestLabel({ teacherFirstName: 'a', courseId: '', quizName: '' })).toBe('quiz');
    expect(isValidLabel(suggestLabel({ teacherFirstName: '', courseId: '1', quizName: '' }))).toBe(true);
  });
});

describe('makeQuizCode', () => {
  it('is 16 chars from the alphabet', () => {
    const code = makeQuizCode();
    expect(code).toHaveLength(16);
    for (const ch of code) expect(QUIZ_CODE_ALPHABET).toContain(ch);
  });
  it('rejects bytes >= 248 so all letters are equally likely', () => {
    const bytes = [255, 248, 0, ...Array(15).fill(31)];
    let i = 0;
    const code = makeQuizCode((n) => Uint8Array.from({ length: n }, () => bytes[i++ % bytes.length]!));
    expect(code[0]).toBe('2');
    expect(code).toHaveLength(16);
  });
  it('keeps requesting bytes until it has 16 chars', () => {
    const calls: number[] = [];
    const code = makeQuizCode((n) => {
      calls.push(n);
      return new Uint8Array(n).fill(calls.length === 1 ? 250 : 1);
    });
    expect(code).toBe('3'.repeat(16));
    expect(calls.length).toBeGreaterThan(1);
  });
});

describe('makeQuizId / QUIZ_ID_PATTERN', () => {
  it('matches a made id and rejects a 15-char code', () => {
    const code = makeQuizCode();
    expect(QUIZ_ID_PATTERN.test(makeQuizId('ali-221', code))).toBe(true);
    expect(QUIZ_ID_PATTERN.test('ali-221-' + code.slice(0, 15))).toBe(false);
    expect(QUIZ_ID_PATTERN.test('ali-221-' + code + 'x')).toBe(false);
    expect(QUIZ_ID_PATTERN.test('ab-' + code)).toBe(false);
    expect(QUIZ_ID_PATTERN.test('ali-221-' + code.replace(/./, '1'))).toBe(false);
  });
  it('throws on an invalid label', () => {
    expect(() => makeQuizId('A--b')).toThrow();
  });
  it('max length is 57', () => {
    expect(makeQuizId('a'.repeat(40))).toHaveLength(57);
  });
});
