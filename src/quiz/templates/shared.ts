import { makeChoices } from '../choices';
import type { CodeNode, Parameters, RangeRule, Values } from '../types';
import { steps } from '../values';

/** Every built-in template is marked for both courses, except 9C and 9D. */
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

/** Wrong whole numbers near the answer: +1, -1, +2, -2 ... Only those that pass `allowed`. */
export function nearbyNumbers(correct: number, allowed: (n: number) => boolean): number[] {
  const out: number[] = [];
  for (let d = 1; d <= 8; d++) {
    for (const n of [correct + d, correct - d]) if (allowed(n)) out.push(n);
  }
  return out;
}

/** Choices that are numbers. Mistakes and nearby values that fail `allowed` are skipped. */
export function numberChoices(correct: number, mistakes: number[], allowed: (n: number) => boolean) {
  return makeChoices(
    String(correct),
    mistakes.filter(allowed).map(String),
    nearbyNumbers(correct, allowed).map(String),
  );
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
