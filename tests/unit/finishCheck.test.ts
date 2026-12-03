import { describe, expect, it } from 'vitest';
import type { Answer } from '../../src/data/schema';
import { finishCheckItems, isAnswered, markedItems, unansweredItems } from '../../src/student/finishCheck';

describe('isAnswered', () => {
  it('counts a real answer, and not an empty one', () => {
    expect(isAnswered(undefined)).toBe(false);
    expect(isAnswered({ type: 'single', choiceId: 'a' })).toBe(true);
    expect(isAnswered({ type: 'multiple', choiceIds: [] })).toBe(false);
    expect(isAnswered({ type: 'multiple', choiceIds: ['a'] })).toBe(true);
    expect(isAnswered({ type: 'text', value: '  ' })).toBe(false);
    expect(isAnswered({ type: 'text', value: ' 7 ' })).toBe(true);
    expect(isAnswered({ type: 'order', itemIds: ['a', 'b'] })).toBe(true);
  });
});

describe('finishCheckItems', () => {
  const questions = [{ questionId: 'q1' }, { questionId: 'q2' }, { questionId: 'q3' }, { questionId: 'q4' }];
  const answers: Record<string, Answer> = {
    q1: { type: 'single', choiceId: 'a' },
    q3: { type: 'text', value: '' },
    q4: { type: 'multiple', choiceIds: ['b'] },
  };

  it('lists every question with its answered and marked state', () => {
    expect(finishCheckItems(questions, answers, ['q4', 'q2'])).toEqual([
      { index: 0, questionId: 'q1', answered: true, marked: false },
      { index: 1, questionId: 'q2', answered: false, marked: true },
      { index: 2, questionId: 'q3', answered: false, marked: false },
      { index: 3, questionId: 'q4', answered: true, marked: true },
    ]);
  });

  it('picks out the unanswered and the marked, in order', () => {
    const items = finishCheckItems(questions, answers, ['q4', 'q2']);
    expect(unansweredItems(items).map((i) => i.index)).toEqual([1, 2]);
    expect(markedItems(items).map((i) => i.index)).toEqual([1, 3]);
  });

  it('is all answered and unmarked for a complete try', () => {
    const full: Record<string, Answer> = {
      q1: { type: 'single', choiceId: 'a' }, q2: { type: 'single', choiceId: 'b' },
      q3: { type: 'text', value: 'x' }, q4: { type: 'multiple', choiceIds: ['a'] },
    };
    const items = finishCheckItems(questions, full, []);
    expect(unansweredItems(items)).toEqual([]);
    expect(markedItems(items)).toEqual([]);
  });
});
