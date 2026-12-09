import { hash, makeChoices } from '../choices';
import type { CodeNode, Parameters, RangeRule, Values } from '../types';
import { steps } from '../values';

/** The step of nearby wrong positions on the stage (see nearbyNumbers). */
export const POSITION_STEP = 10;

/** Every built-in template is marked for both courses. */
export const COURSES = ['221', '212'];

export const rule = (min: number, max: number, step: number, label: string): RangeRule => ({ min, max, step, label });
export const num = (v: Values, name: string): number => Number(v[name]);

/** The numbers a template can use. The teacher's range replaces the default. */
export function numberFields(rules: Record<string, RangeRule>, p: Parameters): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [name, r] of Object.entries(rules)) out[name] = steps(p.ranges[name] ?? r, r.step);
  return out;
}

type BlockNode = Extract<CodeNode, { kind: 'block' }>;
export const block = (role: BlockNode['role'], text: string): CodeNode => ({ kind: 'block', role, text });
export const loopNode = (text: string, body: CodeNode[]): CodeNode => ({ kind: 'loop', text, body });

/**
 * Wrong whole numbers near the answer: +step, -step, +2 steps, -2 steps ... Only those that pass `allowed`.
 * Stage positions use a step of 10 (POSITION_STEP): their values are on a grid of 10, so a choice 1 away from
 * the answer would stand out and give it away.
 */
export function nearbyNumbers(correct: number, allowed: (n: number) => boolean, step = 1): number[] {
  const out: number[] = [];
  for (let d = 1; d <= 8; d++) {
    for (const n of [correct + d * step, correct - d * step]) if (allowed(n)) out.push(n);
  }
  return out;
}

/**
 * Choices that are numbers. Mistakes and nearby values that fail `allowed` are skipped.
 * Sorted from small to big, the answer must not always sit in the same place (for example always between
 * "one less" and "one more"), so the wrong numbers are picked to put it at a place that changes with the values:
 * 0 to 3 wrong numbers below it, the rest above. The first mistake is always kept; other mistakes come first
 * when they fit. `salt` (the question's values) varies the place when there are only a few different answers.
 */
export function numberChoices(correct: number, mistakes: number[], allowed: (n: number) => boolean, salt = '') {
  const candidates = [...mistakes.filter(allowed), ...nearbyNumbers(correct, allowed)]
    .filter((n, i, all) => n !== correct && all.indexOf(n) === i);
  const below = hash(`${correct}|${mistakes.join(',')}|${salt}`) % 4;
  const quota = { below, above: 3 - below };
  const wrong: number[] = [];
  // The first mistake is the most common one: it is always a choice.
  const first = candidates[0];
  if (first !== undefined && mistakes.includes(first)) {
    const side = first < correct ? 'below' : 'above';
    if (quota[side] === 0) { quota[side === 'below' ? 'above' : 'below']--; } else quota[side]--;
    wrong.push(first);
  }
  for (const n of candidates) {
    if (wrong.includes(n)) continue;
    if (wrong.length === 3) break;
    const side = n < correct ? 'below' : 'above';
    if (quota[side] > 0) { quota[side]--; wrong.push(n); }
  }
  // Not enough on one side (for example nothing below 0): fill with what is left.
  for (const n of candidates) {
    if (wrong.length === 3) break;
    if (!wrong.includes(n)) wrong.push(n);
  }
  return makeChoices(String(correct), wrong.map(String), []);
}

/** "1 second", "3 seconds". The plural adds "s". */
export const counted = (n: number, word: string): string => `${n} ${n === 1 ? word : `${word}s`}`;

/** "1 time", "3 times", for loop blocks and explanations. */
export const timesText = (n: number): string => counted(n, 'time');

/** The rounds from `first` to `last`: "Round 5", "Rounds 4 and 5" or "Rounds 3 to 5". */
export function roundsText(first: number, last: number): string {
  if (first === last) return `Round ${first}`;
  if (last === first + 1) return `Rounds ${first} and ${last}`;
  return `Rounds ${first} to ${last}`;
}
