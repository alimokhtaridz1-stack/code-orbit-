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
  it('joins the course and the quiz name, with no teacher name', () => {
    expect(suggestLabel({ courseId: '221', quizName: 'Week 3 practice!' })).toBe('221-week-3-practice');
  });
  it('two teachers with the same course and quiz name get the same label; the code keeps links apart', () => {
    const label = suggestLabel({ courseId: '212', quizName: 'Loops' });
    expect(label).toBe('212-loops');
    const a = makeQuizId(label);
    const b = makeQuizId(label);
    expect(a).not.toBe(b);
    expect(QUIZ_ID_PATTERN.test(a)).toBe(true);
    expect(QUIZ_ID_PATTERN.test(b)).toBe(true);
  });
  it('cuts to 40 without trailing hyphen', () => {
    const label = suggestLabel({ courseId: '221', quizName: 'a'.repeat(37) + ' tail' });
    expect(label.length).toBeLessThanOrEqual(40);
    expect(label.endsWith('-')).toBe(false);
    expect(label).toBe('221-' + 'a'.repeat(36));
    const hyphenCut = suggestLabel({ courseId: '221', quizName: 'a'.repeat(35) + ' b' });
    expect(hyphenCut).toBe('221-' + 'a'.repeat(35));
  });
  it('drops accents and non-Latin words, keeping course and quiz words', () => {
    expect(suggestLabel({ courseId: '221', quizName: 'Zoë quiz' })).toBe('221-zoe-quiz');
    expect(suggestLabel({ courseId: '221', quizName: 'علي Week 3' })).toBe('221-week-3');
  });
  it("falls back to 'quiz' when the result is empty or shorter than 3 characters", () => {
    expect(suggestLabel({ courseId: '', quizName: '' })).toBe('quiz');
    expect(suggestLabel({ courseId: '', quizName: 'a' })).toBe('quiz');
    expect(isValidLabel(suggestLabel({ courseId: '1', quizName: '' }))).toBe(true);
    expect(suggestLabel({ courseId: '221', quizName: '' })).toBe('221');
  });
  it('existing links with a teacher name in the label stay valid IDs', () => {
    expect(QUIZ_ID_PATTERN.test(makeQuizId('mokhtari-212-week-1'))).toBe(true);
    expect(isValidLabel('mokhtari-212-week-1')).toBe(true);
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
