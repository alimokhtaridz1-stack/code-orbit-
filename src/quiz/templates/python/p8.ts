import type { TemplateDef } from '../../types';
import {
  boolSingle, drawn, fact, ind, int, n, OUT, outSingle, pick, py, row, single, typed,
} from './kit';

// ---------- Section 8: Mix (turtle and puzzles) ----------

const SHAPES: Record<number, string> = { 3: 'A triangle', 4: 'A square', 5: 'A pentagon', 6: 'A hexagon', 8: 'An octagon' };

// P8A: how far the turtle turns (lesson 11)
const tP8A: TemplateDef = drawn('P8A', 'How far the turtle turns', 'text', (rng) => ({ values: { k: pick(rng, [3, 4, 5, 6, 8, 9, 10, 12]) } }), (v) => {
  const k = n(v, 'k');
  return {
    prompt: `The turtle draws a shape with ${k} equal sides. How many degrees must it turn at each corner?`, notes: [],
    code: py(['import turtle', `for i in range(${k}):`, ind(1, 'turtle.forward(100)'), ind(1, 'turtle.left(?)')]),
    ...typed(360 / k),
    explanation: [`All the turns together make one full turn, 360 degrees. With ${k} corners, each turn is 360 / ${k} = ${360 / k}.`],
  };
});

// P8B: which shape (lesson 11)
const tP8B: TemplateDef = drawn('P8B', 'Which shape the turtle draws', 'single', (rng) => ({ values: { k: pick(rng, [3, 4, 5, 6]) } }), (v) => {
  const k = n(v, 'k');
  return {
    prompt: 'What does the turtle draw?', notes: [],
    code: py(['import turtle', `for i in range(${k}):`, ind(1, 'turtle.forward(100)'), ind(1, `turtle.left(${360 / k})`)]),
    ...single(SHAPES[k]!, [3, 4, 5, 6, 8].filter((x) => x !== k).map((x) => SHAPES[x]!)),
    explanation: [`The loop draws ${k} sides and turns 360 / ${k} = ${360 / k} degrees each time, so it is ${SHAPES[k]!.toLowerCase()}.`],
  };
});

// P8C: turtle commands
const tP8C = fact('P8C', 'Turtle commands', [
  {
    prompt: 'Which command moves the turtle without drawing?', correct: 'turtle.penup()', wrong: ['turtle.pendown()', 'turtle.hide()', 'turtle.begin_fill()'], mono: true,
    explanation: ['penup() lifts the pen, so the turtle moves without drawing. pendown() puts it back.'],
  },
  {
    prompt: 'Which command makes the turtle draw again after penup()?', correct: 'turtle.pendown()', wrong: ['turtle.draw()', 'turtle.penup()', 'turtle.end_fill()'], mono: true,
    explanation: ['pendown() puts the pen back down, so the turtle draws when it moves.'],
  },
  {
    prompt: 'Which command must come before drawing a shape that is filled with colour?', correct: 'turtle.begin_fill()', wrong: ['turtle.end_fill()', 'turtle.fill()', 'turtle.fill_start()'], mono: true,
    explanation: ['begin_fill() comes before the shape and end_fill() after it. Then the shape is filled.'],
  },
]);

// P8D: greatest common divisor (lesson 8)
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const tP8D: TemplateDef = drawn('P8D', 'Greatest common divisor', 'text', (rng) => {
  const g = int(rng, 2, 9);
  const [p, q] = [int(rng, 2, 7), int(rng, 2, 7)];
  return gcd(p, q) === 1 && p !== q ? { values: { a: g * p, b: g * q } } : null;
}, (v) => {
  const [a, b] = [n(v, 'a'), n(v, 'b')];
  const g = gcd(a, b);
  return {
    prompt: OUT, notes: [],
    code: py([`a = ${a}`, `b = ${b}`, 'while b != 0:', ind(1, 'a, b = b, a % b'), 'print(a)']),
    ...typed(g),
    explanation: [
      'Each turn, a takes the value of b, and b becomes the remainder of a divided by b.',
      row('Turn', 'a', 'b'),
      ...(() => { const r: string[] = []; let [x, y] = [a, b]; let k = 0; while (y !== 0) { [x, y] = [y, x % y]; r.push(row(++k, x, y)); } return r; })(),
      `When b is 0, a is the greatest common divisor: ${g}.`,
    ],
  };
});

// P8E: leap year (lesson 14)
const tP8E: TemplateDef = drawn('P8E', 'Leap years', 'single', (rng) => (
  { values: { y: pick(rng, [1900, 2000, 2024, 2023, 2100, 2400, 2020, 2019, 1996, 2200, 2028, 2026]) } }
), (v) => {
  const y = n(v, 'y');
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return {
    prompt: OUT, notes: [], code: py([`year = ${y}`, 'print(year % 4 == 0 and year % 100 != 0 or year % 400 == 0)']),
    ...boolSingle(leap),
    explanation: [
      'A year is a leap year when it divides by 4 but not by 100, or when it divides by 400.',
      y % 400 === 0 ? `${y} divides by 400: True.` : y % 100 === 0 ? `${y} divides by 100 but not by 400: False.` : y % 4 === 0 ? `${y} divides by 4 and not by 100: True.` : `${y} does not divide by 4: False.`,
    ],
  };
});

// P8F: bim bam (lesson 10)
const tP8F: TemplateDef = drawn('P8F', 'Bim bam', 'single', (rng) => {
  const kind = int(rng, 0, 3);
  const k = int(rng, 10, 60);
  const three = k % 3 === 0;
  const digit = String(k).includes('3');
  const got = three && digit ? 0 : three ? 1 : digit ? 2 : 3;
  return got === kind ? { values: { k } } : null;
}, (v) => {
  const k = n(v, 'k');
  const three = k % 3 === 0;
  const digit = String(k).includes('3');
  const out = three && digit ? 'bimbam' : three ? 'bim' : digit ? 'bam' : String(k);
  return {
    prompt: OUT, notes: [],
    code: py([
      `k = ${k}`, 'if k % 3 == 0 and "3" in str(k):', ind(1, 'print("bimbam")'), 'elif k % 3 == 0:', ind(1, 'print("bim")'),
      'elif "3" in str(k):', ind(1, 'print("bam")'), 'else:', ind(1, 'print(k)'),
    ]),
    ...outSingle(out, ['bimbam', 'bim', 'bam', String(k)].filter((x) => x !== out)),
    explanation: [`${k} ${three ? 'divides' : 'does not divide'} by 3 and ${digit ? 'has' : 'does not have'} the digit 3, so it prints ${out}.`],
  };
});

// P8G: count the divisors (lessons 5, 11)
const tP8G: TemplateDef = drawn('P8G', 'Counting divisors', 'text', (rng) => ({ values: { k: int(rng, 6, 30) } }), (v) => {
  const k = n(v, 'k');
  const ds = Array.from({ length: k }, (_, i) => i + 1).filter((d) => k % d === 0);
  return {
    prompt: OUT, notes: [],
    code: py([`n = ${k}`, 'count = 0', 'for d in range(1, n + 1):', ind(1, 'if n % d == 0:'), ind(2, 'count += 1'), 'print(count)']),
    ...typed(ds.length),
    explanation: [`The divisors of ${k} are ${ds.join(', ')}: ${ds.length}.${ds.length === 2 ? ` Only 1 and ${k}, so ${k} is a prime number.` : ''}`],
  };
});

// P8H: anagrams (lesson 14)
const ANAGRAMS: readonly [string, string, boolean][] = [
  ['Listen', 'silent', true], ['Night', 'thing', true], ['Heart', 'earth', true], ['Dusty', 'study', true], ['Below', 'elbow', true],
  ['Apple', 'paper', false], ['Lemon', 'melons', false], ['Robot', 'boot', false], ['Stone', 'notes', true], ['Tiger', 'tight', false],
];
const tP8H: TemplateDef = drawn('P8H', 'Anagrams with sorted', 'single', (rng) => ({ values: { i: int(rng, 0, ANAGRAMS.length - 1), lower: rng() < 0.75 ? 1 : 0 } }), (v) => {
  const [a, b, same] = ANAGRAMS[n(v, 'i')]!;
  const lower = n(v, 'lower') === 1;
  const value = lower ? same : false; // without lower(), the capital first letter makes them different
  return {
    prompt: OUT, notes: [],
    code: py([`a = "${a}"`, `b = "${b}"`, lower ? 'print(sorted(a.lower()) == sorted(b.lower()))' : 'print(sorted(a) == sorted(b))']),
    ...boolSingle(value),
    explanation: [
      'sorted puts the letters in order. Two words with the same letters give the same sorted list.',
      !lower && same ? `Without lower(), "${a[0]}" and "${a[0]!.toLowerCase()}" are different letters, so False.` : `"${a}" and "${b}" ${same ? 'have' : 'do not have'} the same letters: ${value ? 'True' : 'False'}.`,
    ],
  };
});

// P8I: can it be a triangle (lesson 10)
const tP8I: TemplateDef = drawn('P8I', 'Can it be a triangle?', 'single', (rng) => (
  { values: { a: int(rng, 2, 12), b: int(rng, 2, 12), c: int(rng, 2, 12) } }
), (v) => {
  const [a, b, c] = [n(v, 'a'), n(v, 'b'), n(v, 'c')];
  const ok = a + b > c && a + c > b && b + c > a;
  const out = ok ? 'triangle' : 'no triangle';
  return {
    prompt: OUT, notes: [],
    code: py([`a = ${a}`, `b = ${b}`, `c = ${c}`, 'if a + b > c and a + c > b and b + c > a:', ind(1, 'print("triangle")'), 'else:', ind(1, 'print("no triangle")')]),
    ...outSingle(out, [ok ? 'no triangle' : 'triangle', 'triangle\nno triangle', 'True']),
    explanation: [ok ? 'Every two sides together are longer than the third one, so it prints triangle.' : 'Two of the sides together are not longer than the third one, so it prints no triangle.'],
  };
});

// P8J: even or odd
const tP8J: TemplateDef = drawn('P8J', 'Even or odd', 'single', (rng) => ({ values: { k: int(rng, 3, 19) } }), (v) => {
  const k = n(v, 'k');
  const even = k % 2 === 0;
  const out = `${k} is ${even ? 'even' : 'odd'}`;
  return {
    prompt: OUT, notes: [],
    code: py([`n = ${k}`, 'if n % 2 == 0:', ind(1, 'print(n, "is even")'), 'else:', ind(1, 'print(n, "is odd")')]),
    ...outSingle(out, [`${k} is ${even ? 'odd' : 'even'}`, `${k}is ${even ? 'even' : 'odd'}`, `n is ${even ? 'even' : 'odd'}`]),
    explanation: [`${k} % 2 is ${k % 2}, so the ${even ? 'if' : 'else'} part runs. print puts a space between the number and the text.`],
  };
});

export const p8Templates: TemplateDef[] = [tP8A, tP8B, tP8C, tP8D, tP8E, tP8F, tP8G, tP8H, tP8I, tP8J];

