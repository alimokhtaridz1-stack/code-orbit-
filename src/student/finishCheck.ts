import type { Answer } from '../data/schema';
import { isMarked } from './marked';

/** True when the answer says something: an empty text or no ticked box does not count. */
export function isAnswered(a: Answer | undefined): boolean {
  if (!a) return false;
  if (a.type === 'text') return a.value.trim() !== '';
  if (a.type === 'multiple') return a.choiceIds.length > 0;
  return true;
}

/** One question of the finish check: where it is, and whether it is answered and marked. */
export type FinishCheckItem = { index: number; questionId: string; answered: boolean; marked: boolean };

/** Every question of the try, in order, with its answered and marked state for the finish check. */
export function finishCheckItems(
  questions: readonly { questionId: string }[],
  answers: Record<string, Answer>,
  marked: readonly string[],
): FinishCheckItem[] {
  return questions.map((q, index) => ({
    index,
    questionId: q.questionId,
    answered: isAnswered(answers[q.questionId]),
    marked: isMarked(marked, q.questionId),
  }));
}

/** The questions not answered yet, in order. */
export const unansweredItems = (items: readonly FinishCheckItem[]): FinishCheckItem[] => items.filter((i) => !i.answered);

/** The questions marked for review, in order. */
export const markedItems = (items: readonly FinishCheckItem[]): FinishCheckItem[] => items.filter((i) => i.marked);
