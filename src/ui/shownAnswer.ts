import type { Answer, QuestionInstance } from '../data/schema';
import type { Choice } from '../quiz/types';

/** An answer in a form that can be shown. No values means there is no answer. */
export type ShownAnswer = { ordered: boolean; values: ShownValue[] };
export type ShownValue = { text: string; drawing?: Choice['drawing']; mono?: boolean; out?: boolean };

/** The name people see for a choice. Drawings have neutral names. */
export function choiceName(choice: Choice, index: number): string {
  return choice.text ?? `Drawing ${index + 1}`;
}

function valuesFor(q: QuestionInstance, ids: readonly string[], ordered: boolean): ShownAnswer {
  const values: ShownValue[] = [];
  const add = (choice: Choice | undefined) => {
    if (choice) values.push({ text: choiceName(choice, q.choices.indexOf(choice)), drawing: choice.drawing, ...(choice.mono ? { mono: true } : {}), ...(choice.out ? { out: true } : {}) });
  };
  if (ordered) ids.forEach((id) => add(q.choices.find((c) => c.id === id)));
  else q.choices.filter((c) => ids.includes(c.id)).forEach(add);
  return { ordered, values };
}

/** The correct answer, from the answer key. */
export function correctAnswer(q: QuestionInstance): ShownAnswer {
  const key = q.key;
  if (key.type === 'single') return valuesFor(q, [key.choiceId], false);
  if (key.type === 'multiple') return valuesFor(q, key.choiceIds, false);
  if (key.type === 'order') return valuesFor(q, key.itemIds, true);
  return { ordered: false, values: key.accepted.map((text) => ({ text })) };
}

/** The student's answer. It is blank if there is none, or if it has the wrong type. */
export function givenAnswer(q: QuestionInstance, answer: Answer | undefined): ShownAnswer {
  if (!answer || answer.type !== q.key.type) return { ordered: false, values: [] };
  if (answer.type === 'single') return valuesFor(q, [answer.choiceId], false);
  if (answer.type === 'multiple') return valuesFor(q, answer.choiceIds, false);
  if (answer.type === 'order') return valuesFor(q, answer.itemIds, true);
  const text = answer.value.trim();
  return { ordered: false, values: text ? [{ text }] : [] };
}
