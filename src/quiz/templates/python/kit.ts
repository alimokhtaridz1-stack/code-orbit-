import { hash } from '../../choices';
import type { AnswerKey, Choice, QuestionBody, Rng, TemplateDef, TemplateId, Values } from '../../types';
import { drawnTemplate, factTemplate, multiple, single, type Variant } from '../mix/kit';

export { distinct, int, n, nums, pick, py, row, s, typed } from '../mix/kit';
export type { Variant } from '../mix/kit';

/** Course 431 (Python Basic) has the Python types. */
export const PY_COURSES = ['431'];

/** Four spaces per level, as PyCharm puts them. */
export const ind = (level: number, line: string): string => `${'    '.repeat(level)}${line}`;

/** The question most Python types ask. */
export const OUT = 'What does this program print?';

/** Answers that are not console output: what happens instead. */
export const NOTHING = 'Nothing is printed';
export const FOREVER = 'It never stops';
const isPhrase = (t: string) => t === NOTHING || t === FOREVER || t.startsWith('Error (');

/** A fact question with a few fixed forms, for course 431. Phrases (Nothing is printed, errors) are never console-style. */
export function fact(id: TemplateId, title: string, variants: readonly Variant[]): TemplateDef {
  const t = factTemplate(id, title, variants, PY_COURSES);
  return {
    ...t,
    build: (v, rng) => {
      const b = t.build(v, rng);
      return { ...b, choices: b.choices.map(({ out, ...c }) => (out && !isPhrase(c.text ?? '') ? { ...c, out } : c)) };
    },
  };
}

/** A question whose values are drawn on each try, for course 431. */
export const drawn = (
  id: TemplateId, title: string, answerType: TemplateDef['answerType'],
  make: (rng: Rng) => { values: Values } | null, build: (v: Values) => QuestionBody,
): TemplateDef => drawnTemplate(id, title, answerType, make, build, PY_COURSES);

/** How Python prints a value: text as it is, lists with text items in single quotes. */
export function show(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map((e) => (typeof e === 'string' ? `'${e}'` : show(e))).join(', ')}]`;
  if (typeof x === 'boolean') return x ? 'True' : 'False';
  return String(x);
}

/** A list written in code: text items in double quotes. */
export const code = (xs: readonly (number | string | boolean)[]): string =>
  `[${xs.map((x) => (typeof x === 'string' ? `"${x}"` : typeof x === 'boolean' ? (x ? 'True' : 'False') : String(x))).join(', ')}]`;

/** The choice for a program that stops with an error. */
export const err = (name: string): string => `Error (${name})`;

/** Single choice whose choices are console output: shown like a console, line breaks kept. */
export function outSingle(correct: string, mistakes: readonly string[], nearby: readonly string[] = []): { choices: Choice[]; key: AnswerKey } {
  const r = single(correct, mistakes, nearby);
  return { choices: r.choices.map((c) => (isPhrase(c.text!) ? c : { ...c, out: true })), key: r.key };
}

/** Plain single choice (sentences, line numbers). */
export { single } from '../mix/kit';

/** The note that says what the user types, one answer per input(). */
export const typesNote = (answers: readonly (string | number)[]): string =>
  `The user types ${answers.join(', then ')}${answers.length > 1 ? ', each followed by Enter' : ' and presses Enter'}.`;

/** Questions about the last line printed, or how many numbers are printed. */
export const LAST = 'What is the last line this program prints?';
export const LAST_NUMBER = 'What is the last number this program prints?';

/** Single choice whose choices are lines of code. */
export const codeSingle = (correct: string, mistakes: readonly string[]) => single(correct, mistakes, [], true);

/** Choose one or more, in the code font when `mono`. */
export const many = (right: readonly string[], wrong: readonly string[], mono = false) => multiple(right, wrong, mono);

/** True or False printed, with two more printed values that a student might expect. */
export function boolSingle(value: boolean): { choices: Choice[]; key: AnswerKey } {
  return outSingle(value ? 'True' : 'False', [value ? 'False' : 'True', 'None', err('TypeError')]);
}

/**
 * Put in order: the items in a shown order that depends only on their texts (never on the right order), named c1,
 * c2 ... by shown position. The key is the right order. Code lines keep their spaces (`mono`).
 */
export function inOrder(right: readonly string[], mono = true): { choices: Choice[]; key: AnswerKey } {
  if (new Set(right).size !== right.length) throw new Error('Order items must differ');
  const setKey = [...right].sort().join('\u0000');
  const shown = [...right].sort((a, b) => hash(`${setKey}\u0001${a}`) - hash(`${setKey}\u0001${b}`));
  // Never shown already in the right order: that would give the answer away.
  if (shown.every((t, i) => t === right[i])) shown.push(shown.shift()!);
  const choices: Choice[] = shown.map((text, i) => ({ id: `c${i + 1}`, text, ...(mono ? { mono: true } : {}) }));
  const idOf = (text: string) => choices.find((c) => c.text === text)!.id;
  return { choices, key: { type: 'order', itemIds: right.map(idOf) } };
}

/** Names students know, for variables and lists. */
export const VARS = ['score', 'points', 'coins', 'lives', 'num', 'count', 'speed'] as const;
export const LISTS = ['numbers', 'scores', 'list1', 'my_list', 'points'] as const;
export const NAMES = ['Anna', 'Ben', 'Carla', 'David', 'Emma', 'Felix', 'Gina', 'Hugo', 'Ivy', 'Jack', 'Lena', 'Max', 'Nora', 'Omar', 'Rita', 'Sam'] as const;
export const WORDS = ['python', 'banana', 'school', 'rocket', 'planet', 'coffee', 'dragon', 'pirate', 'garden', 'turtle', 'robot', 'apple', 'cookie', 'jungle'] as const;
export const SENTENCES = [
  'i like python', 'we love coding', 'the cat is happy', 'my dog can run', 'code every day', 'have a nice day', 'hello from dubai',
] as const;

/** A question about how many stars are printed. */
export const STARS = 'How many stars (*) does this program print?';
