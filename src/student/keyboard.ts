import type { Answer } from '../data/schema';

/**
 * One key press, described in plain terms so the rules can be checked without a page.
 * `inEditable`: the key was pressed in a text field or other editable area, where keys type instead.
 * `inRadiogroup`: the key was pressed inside the choice radio group, whose arrow keys choose.
 * `inNav`: the key was pressed inside the question numbers, which move with their own arrow keys.
 */
export type KeyInput = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  dialogOpen?: boolean;
  inEditable?: boolean;
  inRadiogroup?: boolean;
  inNav?: boolean;
};

/** What a key press should do: set this answer, move to this question, or nothing. */
export type KeyAction = { kind: 'answer'; answer: Answer } | { kind: 'go'; to: number };

/** A question as far as the keys go: its answer kind and its choices in shown order. */
export type KeyQuestion = { answerType: Answer['type']; choices: readonly { id: string }[] };

/**
 * Keyboard answering. Keys 1 to 4 pick the choice with that number badge: a single-choice question takes it
 * as the answer, a multiple-choice question ticks or unticks it, keeping the shown order. Text and order
 * questions ignore 1 to 4. ArrowLeft and ArrowRight move between questions, except inside a text field, the
 * radio group or the question numbers, where those keys already do their own job. Modified, repeated and
 * dialog keys do nothing.
 */
export function keyAction(input: KeyInput, question: KeyQuestion, currentAnswer: Answer | undefined, index: number, count: number): KeyAction | null {
  if (input.ctrlKey || input.metaKey || input.altKey || input.repeat || input.dialogOpen || input.inEditable) return null;
  const n = ['1', '2', '3', '4'].indexOf(input.key);
  if (n >= 0) {
    const choice = question.choices[n];
    if (!choice) return null;
    if (question.answerType === 'single') return { kind: 'answer', answer: { type: 'single', choiceId: choice.id } };
    if (question.answerType === 'multiple') {
      const picked = new Set(currentAnswer?.type === 'multiple' ? currentAnswer.choiceIds : []);
      if (picked.has(choice.id)) picked.delete(choice.id);
      else picked.add(choice.id);
      return { kind: 'answer', answer: { type: 'multiple', choiceIds: question.choices.filter((c) => picked.has(c.id)).map((c) => c.id) } };
    }
    return null;
  }
  if (input.key === 'ArrowLeft' || input.key === 'ArrowRight') {
    if (input.inRadiogroup || input.inNav || count <= 0) return null;
    const to = input.key === 'ArrowLeft' ? index - 1 : index + 1;
    return to >= 0 && to < count ? { kind: 'go', to } : null;
  }
  return null;
}
