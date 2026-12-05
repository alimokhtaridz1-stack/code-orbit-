import { describe, expect, it } from 'vitest';
import { isMarked, markedInOrder, toggleMarked } from '../../src/student/marked';

describe('toggleMarked', () => {
  it('adds a mark, then takes it away again', () => {
    expect(toggleMarked([], 'q1')).toEqual(['q1']);
    expect(toggleMarked(['q1'], 'q2')).toEqual(['q1', 'q2']);
    expect(toggleMarked(['q1', 'q2'], 'q1')).toEqual(['q2']);
  });

  it('never changes the list it was given', () => {
    const before = ['q1'];
    toggleMarked(before, 'q2');
    toggleMarked(before, 'q1');
    expect(before).toEqual(['q1']);
  });
});

describe('isMarked and markedInOrder', () => {
  const questions = [{ questionId: 'q1' }, { questionId: 'q2' }, { questionId: 'q3' }];

  it('says whether a question is marked', () => {
    expect(isMarked(['q2'], 'q2')).toBe(true);
    expect(isMarked(['q2'], 'q1')).toBe(false);
    expect(isMarked([], 'q1')).toBe(false);
  });

  it('gives the marked questions in question order, whatever order they were marked in', () => {
    expect(markedInOrder(questions, ['q3', 'q1']).map((q) => q.questionId)).toEqual(['q1', 'q3']);
    expect(markedInOrder(questions, []).map((q) => q.questionId)).toEqual([]);
  });

  it('leaves out a mark for a question that is not in the try', () => {
    expect(markedInOrder(questions, ['q9', 'q2']).map((q) => q.questionId)).toEqual(['q2']);
  });
});
