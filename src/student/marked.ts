/** Questions a student marked for review. Marks live on this device only; they are never sent to the quiz server. */

/** The marks with this question added, or removed when it was already marked. A new list; nothing is changed. */
export function toggleMarked(marked: readonly string[], questionId: string): string[] {
  return marked.includes(questionId) ? marked.filter((id) => id !== questionId) : [...marked, questionId];
}

/** True when this question is marked for review. */
export const isMarked = (marked: readonly string[], questionId: string): boolean => marked.includes(questionId);

/**
 * The marked questions of a try, in question order (the order marks were made in does not matter).
 * A mark for a question that is not in the try is left out.
 */
export function markedInOrder<Q extends { questionId: string }>(questions: readonly Q[], marked: readonly string[]): Q[] {
  const set = new Set(marked);
  return questions.filter((q) => set.has(q.questionId));
}
