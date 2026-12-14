import { makeChoices } from '../../choices';
import type { AnswerKey, Choice, CodeDisplay, QuestionBody, Rng, TemplateDef, TemplateId, Values } from '../../types';
import { block, nearbyNumbers } from '../shared';

/** Course 312 (Mix Advanced) has the Mix types. */
export const MIX_COURSES = ['312'];

/** Four spaces per level, as in Scoolcode. */
export const ind = (level: number, line: string): string => `${'    '.repeat(level)}${line}`;

/** Python code: one line per block, leading spaces kept. */
export const py = (lines: readonly string[]): CodeDisplay => ({ style: 'python', scripts: [lines.map((l) => block('step', l))] });

/** A list as Python shows it: [3, 7, 1]. Text items get quotes. */
export const pyList = (xs: readonly (number | string)[]): string =>
  `[${xs.map((x) => (typeof x === 'string' ? `"${x}"` : String(x))).join(', ')}]`;

/** What `say` shows for a list: [3, 7, 1]. Text items as Python shows them, in single quotes. */
export const shownList = (xs: readonly (number | string)[]): string =>
  `[${xs.map((x) => (typeof x === 'string' ? `'${x}'` : String(x))).join(', ')}]`;

/** Single choice, the code-font flag on every choice when `mono`. */
export function single(correct: string, mistakes: readonly string[], nearby: readonly string[] = [], mono = false): { choices: Choice[]; key: AnswerKey } {
  const { choices, correctId } = makeChoices(correct, mistakes, nearby);
  return { choices: mono ? choices.map((c) => ({ ...c, mono: true })) : choices, key: { type: 'single', choiceId: correctId } };
}

/** A number answer as 4 choices: mistakes first, then nearby numbers. */
export function numberSingle(correct: number, mistakes: readonly number[], allowed: (n: number) => boolean = () => true) {
  return single(String(correct), mistakes.filter((m) => m !== correct && allowed(m)).map(String), nearbyNumbers(correct, allowed).map(String));
}

/** Choose one or more: 4 choices, all the right ones and the rest, in an order that depends only on the texts. */
export function multiple(right: readonly string[], wrong: readonly string[], mono = false): { choices: Choice[]; key: AnswerKey } {
  const all = [...right, ...wrong];
  if (new Set(all).size !== 4 || all.length !== 4 || right.length === 0) throw new Error('A choose-one-or-more question needs 4 different choices');
  const { choices } = makeChoices(all[0]!, all.slice(1), []);
  const shown = choices.map((c) => (mono ? { ...c, mono: true } : c));
  const ids = shown.filter((c) => right.includes(c.text!)).map((c) => c.id).sort();
  return { choices: shown, key: { type: 'multiple', choiceIds: ids } };
}

/** A typed number answer. Extra accepted forms (5.0 for 5) can be added. */
export function typed(n: number, also: readonly string[] = []): { choices: Choice[]; key: AnswerKey } {
  return { choices: [], key: { type: 'text', accepted: [String(n), ...also] } };
}

/** A whole-number average is also accepted as 5.0, as Python shows it. */
export const averageAnswer = (n: number) => typed(n, [`${n}.0`]);

export type Variant = {
  prompt: string;
  notes?: string[];
  code?: readonly string[];
  /** Single choice: the right text and the wrong ones. */
  correct?: string;
  wrong?: readonly string[];
  /** Choose one or more: the right texts. */
  right?: readonly string[];
  mono?: boolean;
  /** The choices are console output (course 431). */
  out?: boolean;
  explanation: string[];
};

/**
 * A question with a few fixed forms (a fact, a rule). Each try takes another form, so a student does not get the
 * same one twice in a row. At least 2 forms.
 */
export function factTemplate(id: TemplateId, title: string, variants: readonly Variant[], courseIds: readonly string[] = MIX_COURSES): TemplateDef {
  if (variants.length < 2) throw new Error(`${id} needs 2 or more forms`);
  const multi = variants[0]!.right !== undefined;
  return {
    id, version: 1, title, answerType: multi ? 'multiple' : 'single', courseIds: [...courseIds], ranges: {}, usesWords: false,
    fields: () => ({ form: variants.map((_, i) => i) }),
    isValid: (v) => Number.isInteger(v.form) && Number(v.form) >= 0 && Number(v.form) < variants.length,
    build: (v) => {
      const f = variants[Number(v.form)]!;
      const picked = f.right ? multiple(f.right, f.wrong ?? [], f.mono) : single(f.correct!, f.wrong ?? [], [], f.mono);
      return {
        prompt: f.prompt, notes: f.notes ?? [], ...(f.code ? { code: py(f.code) } : {}),
        choices: f.out ? picked.choices.map((c) => ({ ...c, out: true })) : picked.choices, key: picked.key, explanation: f.explanation,
      };
    },
  };
}

/**
 * A question whose numbers are drawn on each try. `make` gets the rng and returns the question, or null when the
 * numbers do not fit (it is then drawn again). `size` is a small field, so the try has values to start from.
 */
export function drawnTemplate(
  id: TemplateId, title: string, answerType: TemplateDef['answerType'],
  make: (rng: Rng) => { values: Values } | null,
  build: (v: Values) => QuestionBody,
  courseIds: readonly string[] = MIX_COURSES,
): TemplateDef {
  return {
    id, version: 1, title, answerType, courseIds: [...courseIds], ranges: {}, usesWords: false,
    fields: () => ({ seed: [0] }),
    isValid: () => true,
    expand: (_v, rng) => {
      for (let i = 0; i < 200; i++) {
        const made = make(rng);
        if (made) return made.values;
      }
      throw new Error(`${id} could not draw values`);
    },
    build: (v) => build(v),
  };
}

// ---------- random helpers ----------

/** A whole number from min to max, both included. */
export const int = (rng: Rng, min: number, max: number): number => min + Math.floor(rng() * (max - min + 1));

/** One of the items. */
export const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;

/** `n` different whole numbers from min to max, in random order. */
export function distinct(rng: Rng, n: number, min: number, max: number): number[] {
  const pool = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  const out: number[] = [];
  for (let i = 0; i < n && pool.length > 0; i++) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]!);
  return out;
}

/** `n` whole numbers from min to max; they may repeat. */
export const numbers = (rng: Rng, n: number, min: number, max: number): number[] => Array.from({ length: n }, () => int(rng, min, max));

export const nums = (v: Values, name: string): number[] => (v[name] as number[]).map(Number);
export const n = (v: Values, name: string): number => Number(v[name]);
export const s = (v: Values, name: string): string => String(v[name]);

/** A variable name each try, from names students know. */
export const VAR_NAMES = ['num', 'score', 'points', 'count', 'speed', 'lives', 'coins'] as const;
export const LIST_NAMES = ['list1', 'myList', 'numbers', 'scores', 'points'] as const;

/** A step table line for the explanation: the screen shows lines that start with "|" as a table. */
export const row = (...cells: readonly (string | number)[]): string => `| ${cells.join(' | ')} |`;
