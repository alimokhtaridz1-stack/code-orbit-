import type { TemplateDef } from '../../types';
import {
  codeSingle, drawn, ind, inOrder, int, LAST, LAST_NUMBER, n, OUT, outSingle, pick, py, row, s, STARS, typed, WORDS,
} from './kit';

// ---------- Section 5: For loops and range ----------

const range = (a: number, b: number, step = 1): number[] => {
  const out: number[] = [];
  for (let i = a; step > 0 ? i < b : i > b; i += step) out.push(i);
  return out;
};
const line = (xs: readonly number[]) => xs.join(' ');

// P5A: range(n)
const tP5A: TemplateDef = drawn('P5A', 'The numbers of range(n)', 'single', (rng) => ({ values: { k: int(rng, 3, 7) } }), (v) => {
  const k = n(v, 'k');
  return {
    prompt: OUT, notes: [], code: py([`for i in range(${k}):`, ind(1, 'print(i, end=" ")')]),
    ...outSingle(line(range(0, k)), [line(range(1, k + 1)), line(range(0, k + 1)), line(range(1, k))]),
    explanation: [`range(${k}) starts at 0 and stops before ${k}: ${line(range(0, k))}. That is ${k} numbers.`],
  };
});

// P5B: the last number of range(a, b)
const tP5B: TemplateDef = drawn('P5B', 'The last number of range(a, b)', 'text', (rng) => {
  const a = int(rng, 1, 9);
  return { values: { a, b: a + int(rng, 3, 10) } };
}, (v) => {
  const [a, b] = [n(v, 'a'), n(v, 'b')];
  return {
    prompt: LAST_NUMBER, notes: [], code: py([`for i in range(${a}, ${b}):`, ind(1, 'print(i)')]), ...typed(b - 1),
    explanation: [`range(${a}, ${b}) starts at ${a} and stops before ${b}, so the last number is ${b - 1}.`],
  };
});

// P5C: range with a step
const tP5C: TemplateDef = drawn('P5C', 'range with a step', 'single', (rng) => {
  const step = int(rng, 2, 4);
  const a = int(rng, 0, 5);
  const b = a + step * int(rng, 3, 5) + int(rng, 0, step - 1);
  return { values: { a, b, step } };
}, (v) => {
  const [a, b, step] = [n(v, 'a'), n(v, 'b'), n(v, 'step')];
  const out = range(a, b, step);
  return {
    prompt: OUT, notes: [], code: py([`for i in range(${a}, ${b}, ${step}):`, ind(1, 'print(i, end=" ")')]),
    ...outSingle(line(out), [line(range(a, b + 1, step)), line(range(a + step, b, step)), line(range(a, b, step + 1)), line(range(a, b))]),
    explanation: [`Start at ${a} and add ${step} each time, stopping before ${b}: ${line(out)}.`],
  };
});

// P5D: counting down to 0 (lesson 7)
const tP5D: TemplateDef = drawn('P5D', 'Counting down with range', 'single', (rng) => ({ values: { k: int(rng, 5, 10) } }), (v) => {
  const k = n(v, 'k');
  return {
    prompt: `Which line counts down from ${k} to 0?`, notes: [],
    ...codeSingle(`for i in range(${k}, -1, -1):`, [`for i in range(${k}, 0, -1):`, `for i in range(${k}, -1):`, `for i in range(0, ${k}, -1):`]),
    explanation: [`A step of -1 counts down. range stops before the end, so to reach 0 the end must be -1: range(${k}, -1, -1).`],
  };
});

// P5E: for each letter, with end
const tP5E: TemplateDef = drawn('P5E', 'A for loop over the letters', 'single', (rng) => (
  { values: { w: pick(rng, ['cat', 'dog', 'sun', 'code', 'star', 'fish', 'game']), sep: pick(rng, ['-', '*', '.']) } }
), (v) => {
  const [w, sep] = [s(v, 'w'), s(v, 'sep')];
  const out = [...w].map((c) => c + sep).join('');
  return {
    prompt: OUT, notes: [], code: py([`for ch in "${w}":`, ind(1, `print(ch, end="${sep}")`)]),
    ...outSingle(out, [[...w].join(sep), `${w}${sep}`, [...w].join('\n')]),
    explanation: [`The loop takes one letter at a time. end="${sep}" puts ${sep} after every letter, also after the last one: ${out}`],
  };
});

// P5F: add with a for loop
const tP5F: TemplateDef = drawn('P5F', 'Adding numbers with a for loop', 'text', (rng) => {
  const a = int(rng, 1, 4);
  return { values: { a, b: a + int(rng, 3, 5) } };
}, (v) => {
  const [a, b] = [n(v, 'a'), n(v, 'b')];
  const xs = range(a, b + 1);
  const total = xs.reduce((x, y) => x + y, 0);
  return {
    prompt: OUT, notes: [], code: py(['total = 0', `for i in range(${a}, ${b} + 1):`, ind(1, 'total += i'), 'print(total)']),
    ...typed(total),
    explanation: [
      `range(${a}, ${b} + 1) gives ${xs.join(', ')}.`,
      row('i', 'total before', 'total after'),
      ...xs.map((i, k) => { const before = xs.slice(0, k).reduce((x, y) => x + y, 0); return row(i, before, before + i); }),
      `So it prints ${total}.`,
    ],
  };
});

// P5G: nested for loops
const tP5G: TemplateDef = drawn('P5G', 'Loops inside loops', 'text', (rng) => ({ values: { a: int(rng, 2, 5), b: int(rng, 2, 5) } }), (v) => {
  const [a, b] = [n(v, 'a'), n(v, 'b')];
  return {
    prompt: OUT, notes: [],
    code: py(['count = 0', `for i in range(${a}):`, ind(1, `for j in range(${b}):`), ind(2, 'count += 1'), 'print(count)']),
    ...typed(a * b),
    explanation: [`The inner loop runs ${b} times for each of the ${a} turns of the outer loop: ${a} * ${b} = ${a * b}.`],
  };
});

// P5H: a triangle of stars (lesson 11)
const tP5H: TemplateDef = drawn('P5H', 'A triangle of stars', 'text', (rng) => ({ values: { k: int(rng, 3, 6), plus: rng() < 0.6 ? 1 : 0 } }), (v) => {
  const [k, plus] = [n(v, 'k'), n(v, 'plus')];
  const rows = range(1, plus ? k + 1 : k);
  const total = rows.reduce((x, y) => x + y, 0);
  return {
    prompt: STARS, notes: [],
    code: py([`for i in range(1, ${plus ? `${k} + 1` : k}):`, ind(1, 'for j in range(i):'), ind(2, 'print("*", end="")'), ind(1, 'print()')]),
    ...typed(total),
    explanation: [`i goes ${rows.join(', ')}, and each row has i stars: ${rows.join(' + ')} = ${total}.`],
  };
});

// P5I: the even numbers (lesson 7)
const tP5I: TemplateDef = drawn('P5I', 'A range of even numbers', 'single', (rng) => ({ values: { top: pick(rng, [20, 50, 100]) } }), (v) => {
  const top = n(v, 'top');
  return {
    prompt: `Which loop gives the even numbers from 2 to ${top}?`, notes: [],
    ...codeSingle(`for i in range(2, ${top + 1}, 2):`, [`for i in range(2, ${top}, 2):`, `for i in range(0, ${top}, 2):`, `for i in range(2, ${top + 1}):`]),
    explanation: [`Start at 2 with a step of 2. range stops before the end, so the end must be more than ${top}: range(2, ${top + 1}, 2).`],
  };
});

// P5J: a times table
const tP5J: TemplateDef = drawn('P5J', 'The last line of a times table', 'single', (rng) => ({ values: { k: int(rng, 2, 9), m: int(rng, 4, 10) } }), (v) => {
  const [k, m] = [n(v, 'k'), n(v, 'm')];
  const row = (i: number) => `${k} x ${i} = ${k * i}`;
  return {
    prompt: LAST, notes: [], code: py([`for i in range(1, ${m}):`, ind(1, `print(${k}, "x", i, "=", ${k} * i)`)]),
    ...outSingle(row(m - 1), [row(m), `${k} x i = ${k} * i`, row(m + 1)]),
    explanation: [`range(1, ${m}) stops before ${m}, so the last i is ${m - 1}: ${row(m - 1)}.`],
  };
});

// P5K: count a letter with for and if
const tP5K: TemplateDef = drawn('P5K', 'Counting a letter with a for loop', 'text', (rng) => {
  const w = pick(rng, WORDS);
  return { values: { w, c: pick(rng, [...w]) } };
}, (v) => {
  const [w, c] = [s(v, 'w'), s(v, 'c')];
  const k = [...w].filter((x) => x === c).length;
  return {
    prompt: OUT, notes: [],
    code: py([`word = "${w}"`, 'count = 0', 'for ch in word:', ind(1, `if ch == "${c}":`), ind(2, 'count += 1'), 'print(count)']),
    ...typed(k), explanation: [`The loop looks at each letter of "${w}". "${c}" is there ${k} time${k === 1 ? '' : 's'}.`],
  };
});

// P5L: put the lines in order
const tP5L: TemplateDef = drawn('P5L', 'Put the lines of a loop in order', 'order', (rng) => ({ values: { k: int(rng, 4, 9), form: rng() < 0.6 ? 0 : 1 } }), (v) => {
  const [k, form] = [n(v, 'k'), n(v, 'form')];
  const lines = form === 0
    ? ['total = 0', `for i in range(1, ${k + 1}):`, ind(1, 'total += i'), 'print(total)']
    : ['result = 1', `for i in range(1, ${k + 1}):`, ind(1, 'result *= i'), 'print(result)'];
  return {
    prompt: form === 0 ? `Put the lines in order, so the program adds the numbers 1 to ${k} and prints the total.`
      : `Put the lines in order, so the program multiplies the numbers 1 to ${k} and prints the result.`,
    notes: [], ...inOrder(lines),
    explanation: ['First the variable gets its start value. Then the loop changes it, with the line inside the loop indented. The print comes last, after the loop.'],
  };
});

export const p5Templates: TemplateDef[] = [tP5A, tP5B, tP5C, tP5D, tP5E, tP5F, tP5G, tP5H, tP5I, tP5J, tP5K, tP5L];
