import type { Choice } from './types';

const CHOICE_COUNT = 4;

/** FNV-1a (32 bit) with a final avalanche step, so nearby texts get unrelated hashes. */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Makes 4 different choices: the correct one, then mistakes, then nearby values.
 * The choices come back in a fixed order that depends only on the set of 4 texts
 * (a hash of each text with the whole set), never on which one is correct.
 * Ids c1-c4 follow that order, so an id does not show the answer.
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
  const setKey = [...picked].sort().join('\u0000');
  const ordered = picked
    .map((text) => ({ text, h: hash(`${setKey}\u0001${text}`) }))
    .sort((a, b) => a.h - b.h || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
  const choices = ordered.map(({ text }, i): Choice => ({ id: `c${i + 1}`, text }));
  const correctId = choices.find((c) => c.text === correct)!.id;
  return { choices, correctId };
}
