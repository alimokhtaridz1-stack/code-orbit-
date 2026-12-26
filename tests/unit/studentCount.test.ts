import { expect, it } from 'vitest';
import { questionsText } from '../../src/student/Start';
it('shows only the number of questions in the current try', () => {
  expect(questionsText({questionCount:74, questionsPerTry:20})).toBe('20');
  expect(questionsText({questionCount:74, questionsPerTry:74})).toBe('74');
});
