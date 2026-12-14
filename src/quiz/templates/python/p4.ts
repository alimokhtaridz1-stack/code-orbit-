import type { TemplateDef } from '../../types';
import {
  drawn, fact, FOREVER, ind, int, LAST_NUMBER, n, NOTHING, OUT, outSingle, pick, py, row, typed, typesNote,
} from './kit';

// ---------- Section 4: While loops ----------

const span = (a: number, b: number, step = 1): number[] => {
  const out: number[] = [];
  for (let i = a; step > 0 ? i < b : i > b; i += step) out.push(i);
  return out;
};
const line = (xs: readonly number[]) => xs.join(' ');

// P4A: a while line (quiz 2/4)
const whileForm = (cond: string) => ({
  prompt: 'Which line starts a while loop correctly?', correct: `while ${cond}:`, wrong: [`while ${cond}`, `while ${cond} do:`, `loop while ${cond}:`], mono: true,
  explanation: ['A while line is while, the condition, then a colon :.'],
});
const tP4A = fact('P4A', 'Writing a while line', [whileForm('x > y'), whileForm('lives > 0'), whileForm('count < 10')]);

// P4B: which numbers are printed (quiz 2/4)
const tP4B: TemplateDef = drawn('P4B', 'Numbers printed by a while loop', 'single', (rng) => {
  const a = int(rng, 0, 5);
  return { values: { a, b: a + int(rng, 3, 6) } };
}, (v) => {
  const [a, b] = [n(v, 'a'), n(v, 'b')];
  const out = line(span(a, b));
  return {
    prompt: OUT, notes: [], code: py([`x = ${a}`, `while x < ${b}:`, ind(1, 'print(x, end=" ")'), ind(1, 'x += 1')]),
    ...outSingle(out, [line(span(a, b + 1)), line(span(a + 1, b + 1)), line(span(a + 1, b))]),
    explanation: [`x starts at ${a} and goes up by 1. When x is ${b}, x < ${b} is False and the loop stops, so ${b} is not printed.`],
  };
});

// P4C: the value after the loop
const tP4C: TemplateDef = drawn('P4C', 'A variable after a while loop', 'text', (rng) => (
  { values: { a: int(rng, 0, 6), step: int(rng, 2, 5), lim: int(rng, 10, 25) } }
), (v) => {
  const [a, step, lim] = [n(v, 'a'), n(v, 'step'), n(v, 'lim')];
  let x = a;
  const seen = [x];
  while (x < lim) { x += step; seen.push(x); }
  return {
    prompt: OUT, notes: [], code: py([`num = ${a}`, `while num < ${lim}:`, ind(1, `num += ${step}`), 'print(num)']), ...typed(x),
    explanation: [
      row('Turn', 'num before', 'num after'),
      ...seen.slice(0, -1).map((y, k) => row(k + 1, y, y + step)),
      `At ${x}, num < ${lim} is False, so the loop stops and prints ${x}.`,
    ],
  };
});

// P4D: how many times the loop runs, or the last number printed (quiz 3/4)
const tP4D: TemplateDef = drawn('P4D', 'How many times a while loop runs', 'text', (rng) => (
  { values: { a: int(rng, 0, 5), step: int(rng, 2, 4), lim: int(rng, 10, 19), form: rng() < 0.6 ? 0 : 1 } }
), (v) => {
  const [a, step, lim, form] = [n(v, 'a'), n(v, 'step'), n(v, 'lim'), n(v, 'form')];
  const xs = span(a, lim, step);
  const table = [row('Turn', 'x before', 'x after'), ...xs.map((y, k) => row(k + 1, y, y + step))];
  if (form === 1) {
    return {
      prompt: LAST_NUMBER, notes: [], code: py([`x = ${a}`, `while x < ${lim}:`, ind(1, 'print(x)'), ind(1, `x += ${step}`)]),
      ...typed(xs[xs.length - 1]!),
      explanation: [...table, `x is printed before it goes up. The last x that is less than ${lim} is ${xs[xs.length - 1]}.`],
    };
  }
  return {
    prompt: OUT, notes: [], code: py([`x = ${a}`, 'count = 0', `while x < ${lim}:`, ind(1, `x += ${step}`), ind(1, 'count += 1'), 'print(count)']),
    ...typed(xs.length),
    explanation: [...table, `The loop runs ${xs.length} times. count goes up by 1 each time.`],
  };
});

// P4E: add 1 to n
const tP4E: TemplateDef = drawn('P4E', 'Adding numbers with a while loop', 'text', (rng) => ({ values: { m: int(rng, 3, 8) } }), (v) => {
  const m = n(v, 'm');
  const total = (m * (m + 1)) / 2;
  return {
    prompt: OUT, notes: [], code: py(['total = 0', 'i = 1', `while i <= ${m}:`, ind(1, 'total += i'), ind(1, 'i += 1'), 'print(total)']),
    ...typed(total), explanation: [`total = ${span(1, m + 1).join(' + ')} = ${total}.`],
  };
});

// P4F: digits with //= 10 (lesson 5)
const tP4F: TemplateDef = drawn('P4F', 'Digits with //= 10', 'text', (rng) => (
  { values: { num: int(rng, 100, 99999), form: rng() < 0.5 ? 0 : 1 } }
), (v) => {
  const [num, form] = [n(v, 'num'), n(v, 'form')];
  const digits = String(num).split('').map(Number);
  const r = form === 0 ? digits.length : digits.reduce((x, y) => x + y, 0);
  return {
    prompt: OUT, notes: [],
    code: py(form === 0
      ? [`num = ${num}`, 'count = 0', 'while num > 0:', ind(1, 'num //= 10'), ind(1, 'count += 1'), 'print(count)']
      : [`num = ${num}`, 'total = 0', 'while num > 0:', ind(1, 'total += num % 10'), ind(1, 'num //= 10'), 'print(total)']),
    ...typed(r),
    explanation: [
      'num //= 10 takes away the last digit, and num % 10 is the last digit.',
      form === 0 ? `${num} has ${digits.length} digits, so the loop runs ${digits.length} times.` : `The digits add up: ${digits.join(' + ')} = ${r}.`,
    ],
  };
});

// P4G: loops that never stop
const tP4G = fact('P4G', 'A loop that never stops', [
  {
    prompt: 'Which lines start a loop that never stops? Choose one or more.', right: ['while True:', 'while 1 == 1:'], wrong: ['while False:', 'while 1 > 2:'], mono: true,
    explanation: ['True and 1 == 1 are always True, so the loop never stops.', 'False and 1 > 2 are never True, so those loops never run.'],
  },
  {
    prompt: 'Which lines start a loop that never stops? Choose one or more.', right: ['while 5 > 2:', 'while True:'], wrong: ['while 2 > 5:', 'while 1 != 1:'], mono: true,
    explanation: ['5 > 2 and True are always True, so the loop never stops.', '2 > 5 and 1 != 1 are never True.'],
  },
]);

// P4H: Collatz (lesson 10)
const collatz = (k: number) => {
  const seen = [k];
  while (k !== 1) { k = k % 2 === 0 ? k / 2 : 3 * k + 1; seen.push(k); }
  return seen;
};
const SHORT = span(3, 41).filter((k) => collatz(k).length - 1 <= 10);
const tP4H: TemplateDef = drawn('P4H', 'Collatz steps', 'text', (rng) => ({ values: { k: pick(rng, SHORT) } }), (v) => {
  const k = n(v, 'k');
  const seen = collatz(k);
  return {
    prompt: OUT, notes: [],
    code: py([
      `n = ${k}`, 'steps = 0', 'while n != 1:', ind(1, 'if n % 2 == 0:'), ind(2, 'n = n // 2'), ind(1, 'else:'), ind(2, 'n = 3 * n + 1'),
      ind(1, 'steps += 1'), 'print(steps)',
    ]),
    ...typed(seen.length - 1),
    explanation: [
      row('Step', 'n before', 'n after'),
      ...seen.slice(0, -1).map((y, k) => row(k + 1, y, seen[k + 1]!)),
      `n is 1 after ${seen.length - 1} steps.`,
    ],
  };
});

// P4I: x += 1 missing
const tP4I: TemplateDef = drawn('P4I', 'A while loop that never stops', 'single', (rng) => (
  { values: { a: int(rng, 1, 3), form: rng() < 0.6 ? 0 : int(rng, 1, 2) } }
), (v) => {
  const [a, form] = [n(v, 'a'), n(v, 'form')];
  const b = a + 3;
  const lines = form === 1
    ? [`x = ${b}`, `while x < ${b}:`, ind(1, 'print(x, end=" ")'), ind(1, 'x += 1')]
    : [`x = ${a}`, `while x < ${b}:`, ind(1, 'print(x, end=" ")'), ...(form === 2 ? [ind(1, 'x += 1')] : [])];
  const out = form === 0 ? FOREVER : form === 1 ? NOTHING : line(span(a, b));
  return {
    prompt: OUT, notes: [], code: py(lines),
    ...outSingle(out, [FOREVER, NOTHING, line(span(a, b)), String(a)].filter((x) => x !== out)),
    explanation: [
      form === 0 ? `Nothing changes x, so x < ${b} stays True and the loop never stops.`
        : form === 1 ? `x starts at ${b}, so x < ${b} is False at once. The loop never runs.` : `x goes up by 1 each time, from ${a} to ${b - 1}.`,
    ],
  };
});

// P4J: common divisors (quiz 2/4)
const PAIRS: readonly [number, number][] = [[12, 18], [16, 24], [20, 30], [18, 24], [12, 30], [24, 36], [18, 27], [20, 28], [30, 45]];
const divisors = (k: number, upTo = k) => span(1, upTo + 1).filter((d) => k % d === 0);
const tP4J: TemplateDef = drawn('P4J', 'Common divisors with a while loop', 'single', (rng) => ({ values: { i: int(rng, 0, PAIRS.length - 1) } }), (v) => {
  const [a, b] = PAIRS[n(v, 'i')]!;
  const both = divisors(a).filter((d) => b % d === 0);
  return {
    prompt: OUT, notes: [],
    code: py([`a = ${a}`, `b = ${b}`, 'd = 1', 'while d <= a:', ind(1, 'if a % d == 0 and b % d == 0:'), ind(2, 'print(d, end=" ")'), ind(1, 'd += 1')]),
    ...outSingle(line(both), [line(divisors(a)), line(both.slice(1)), line(divisors(b).filter((d) => d <= a)), line(both.slice(0, -1))]),
    explanation: [`d goes from 1 to ${a}. It is printed when it divides both ${a} and ${b}: ${both.join(', ')}.`],
  };
});

// P4K: number guessing hint
const tP4K: TemplateDef = drawn('P4K', 'A number guessing hint', 'single', (rng) => {
  const secret = int(rng, 2, 9);
  const guess = int(rng, 1, 10);
  return guess === secret ? null : { values: { secret, guess } };
}, (v) => {
  const [secret, guess] = [n(v, 'secret'), n(v, 'guess')];
  const out = guess > secret ? 'Too big' : 'Too small';
  return {
    prompt: OUT, notes: [typesNote([guess])],
    code: py([`secret = ${secret}`, 'guess = int(input())', 'if guess > secret:', ind(1, 'print("Too big")'), 'else:', ind(1, 'print("Too small")')]),
    ...outSingle(out, ['Too big', 'Too small', 'Too big\nToo small', String(guess)].filter((x) => x !== out)),
    explanation: [`The guess is ${guess} and the secret is ${secret}, so it prints ${out}.`],
  };
});

// P4L: the last number of a countdown
const tP4L: TemplateDef = drawn('P4L', 'The last number of a countdown', 'text', (rng) => (
  { values: { a: int(rng, 10, 25), step: int(rng, 2, 5) } }
), (v) => {
  const [a, step] = [n(v, 'a'), n(v, 'step')];
  const xs = span(a, 0, -step);
  return {
    prompt: LAST_NUMBER, notes: [], code: py([`x = ${a}`, 'while x > 0:', ind(1, 'print(x)'), ind(1, `x -= ${step}`)]),
    ...typed(xs[xs.length - 1]!),
    explanation: [`x goes ${xs.join(', ')}. The next value, ${xs[xs.length - 1]! - step}, is not more than 0, so the loop stops.`],
  };
});

export const p4Templates: TemplateDef[] = [tP4A, tP4B, tP4C, tP4D, tP4E, tP4F, tP4G, tP4H, tP4I, tP4J, tP4K, tP4L];
