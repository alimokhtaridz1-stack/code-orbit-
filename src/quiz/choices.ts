import type { Choice } from './types';

const CHOICE_COUNT = 4;

/**
 * Makes 4 different choices: the correct one, then mistakes, then nearby values.
 * Ids go by sorted text, so the id does not show which choice is correct.
 * Throws if there are not enough different values.
 */
export function makeChoices(
  correct: string,
  mistakes: readonly string[],
  nearby: readonly string[],
): { choices: Choice[]; correctId: string } {
  const picked = [correct];
  for (const value of [...mistakes, ...nearby]) {
    if (picked.length === CHOICE_COUNT) break;
    if (!picked.includes(value)) picked.push(value);
  }
  if (picked.length < CHOICE_COUNT) throw new Error('Not enough different choices');
  const sorted = [...picked].sort();
  const choices = sorted.map((text, i): Choice => ({ id: `c${i + 1}`, text }));
  const correctId = choices.find((c) => c.text === correct)!.id;
  return { choices, correctId };
}
