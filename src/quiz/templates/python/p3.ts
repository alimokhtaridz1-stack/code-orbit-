import type { TemplateDef } from '../../types';
import {
  boolSingle, code, distinct, drawn, err, fact, ind, int, n, NOTHING, OUT, outSingle, pick, py, s, single, typed, typesNote, VARS,
} from './kit';

// ---------- Section 3: Conditions ----------

// P3A: comparison operators (quiz 2/4)
const tP3A = fact('P3A', 'Comparison operators', [
  {
    prompt: 'Which operators compare two values? Choose one or more.', right: ['==', '<='], wrong: ['=', '<>'], mono: true,
    explanation: ['== checks if two values are equal, <= checks less than or equal.', '= stores a value. <> is not Python.'],
  },
  {
    prompt: 'Which operators compare two values? Choose one or more.', right: ['!=', '>='], wrong: ['=>', '+='], mono: true,
    explanation: ['!= checks not equal, >= checks greater than or equal.', '=> is not Python, and += adds to a variable.'],
  },
  {
    prompt: 'Which operators compare two values? Choose one or more.', right: ['>', '=='], wrong: ['=', '=<'], mono: true,
    explanation: ['> and == compare.', '= stores a value. Less than or equal is written <=, not =<.'],
  },
]);

// P3B: an if line
const ifForm = (cond: string) => ({
  prompt: 'Which line starts an if correctly?', correct: `if ${cond}:`, wrong: [`if ${cond}`, `if ${cond} then:`, `if ${cond} {`], mono: true,
  explanation: ['An if line ends with a colon :. The lines inside it get spaces in front.'],
});
const tP3B = fact('P3B', 'Writing an if line', [ifForm('x > y'), ifForm('score >= 10'), ifForm('lives == 0')]);

// P3C: is there a problem? (quiz 2/4)
const PROBLEMS = ['Yes: a colon : is missing', 'Yes: a line inside the if needs spaces in front', 'Yes: = should be ==', 'No, the code is fine'] as const;
const tP3C: TemplateDef = drawn('P3C', 'Is there a problem with this code?', 'single', (rng) => (
  { values: { x: pick(rng, VARS), k: int(rng, 2, 20), form: int(rng, 0, 3) } }
), (v) => {
  const [x, k, form] = [s(v, 'x'), n(v, 'k'), n(v, 'form')];
  const lines = [
    `${x} = ${k}`,
    form === 0 ? `if ${x} > 5` : form === 2 ? `if ${x} = ${k}:` : `if ${x} > 5:`,
    form === 1 ? 'print("big")' : ind(1, 'print("big")'),
    'print("done")',
  ];
  return {
    prompt: 'Is there a problem with this code?', notes: [], code: py(lines),
    ...single(PROBLEMS[form]!, PROBLEMS.filter((_, i) => i !== form)),
    explanation: [
      form === 0 ? 'Line 2 needs a colon at the end: an if line always ends with :.'
        : form === 1 ? 'Line 3 belongs to the if, so it needs 4 spaces in front.'
          : form === 2 ? '= stores a value. To compare, the if needs ==.' : 'The if line ends with a colon and the line inside it has spaces in front. The code is fine.',
    ],
  };
});

// P3D: if and else
const WORD_PAIRS: readonly [string, string][] = [['big', 'small'], ['win', 'lose'], ['yes', 'no'], ['teen', 'child'], ['hot', 'cold']];
const tP3D: TemplateDef = drawn('P3D', 'if and else', 'single', (rng) => (
  { values: { x: pick(rng, VARS), a: int(rng, 1, 20), k: int(rng, 5, 15), w: int(rng, 0, WORD_PAIRS.length - 1), op: pick(rng, ['>', '>=', '<']) } }
), (v) => {
  const [x, a, k, op] = [s(v, 'x'), n(v, 'a'), n(v, 'k'), s(v, 'op')];
  const [yes, no] = WORD_PAIRS[n(v, 'w')]!;
  const ok = op === '>' ? a > k : op === '>=' ? a >= k : a < k;
  const out = ok ? yes : no;
  return {
    prompt: OUT, notes: [],
    code: py([`${x} = ${a}`, `if ${x} ${op} ${k}:`, ind(1, `print("${yes}")`), 'else:', ind(1, `print("${no}")`)]),
    ...outSingle(out, [ok ? no : yes, `${yes}\n${no}`, `"${out}"`]),
    explanation: [`${x} is ${a}, so ${a} ${op} ${k} is ${ok ? 'True' : 'False'}. The ${ok ? 'if' : 'else'} part runs: ${out}.`],
  };
});

// P3E: grade ladder
const tP3E: TemplateDef = drawn('P3E', 'if, elif and else', 'single', (rng) => (
  { values: { score: rng() < 0.4 ? pick(rng, [90, 75, 50]) : int(rng, 20, 100) } }
), (v) => {
  const score = n(v, 'score');
  const g = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 50 ? 'C' : 'D';
  return {
    prompt: OUT, notes: [],
    code: py([
      `score = ${score}`, 'if score >= 90:', ind(1, 'print("A")'), 'elif score >= 75:', ind(1, 'print("B")'),
      'elif score >= 50:', ind(1, 'print("C")'), 'else:', ind(1, 'print("D")'),
    ]),
    ...outSingle(g, ['A', 'B', 'C', 'D'].filter((x) => x !== g)),
    explanation: ['Python checks from the top and runs only the first part whose condition is True.', `${score} >= 90 is ${score >= 90 ? 'True' : 'False'}${score < 90 ? `, ${score} >= 75 is ${score >= 75 ? 'True' : 'False'}` : ''}${score < 75 ? `, ${score} >= 50 is ${score >= 50 ? 'True' : 'False'}` : ''}. So it prints ${g}.`],
  };
});

// P3F: and, or, not
const tP3F: TemplateDef = drawn('P3F', 'and, or and not', 'single', (rng) => (
  { values: { a: int(rng, 1, 9), b: int(rng, 1, 9), c: int(rng, 1, 9), d: int(rng, 1, 9), op: pick(rng, ['and', 'or', 'not']) } }
), (v) => {
  const [a, b, c, d, op] = [n(v, 'a'), n(v, 'b'), n(v, 'c'), n(v, 'd'), s(v, 'op')];
  const left = a > b;
  const right = c < d;
  const value = op === 'and' ? left && right : op === 'or' ? left || right : !left;
  const expr = op === 'not' ? `not ${a} > ${b}` : `${a} > ${b} ${op} ${c} < ${d}`;
  return {
    prompt: OUT, notes: [], code: py([`print(${expr})`]), ...boolSingle(value),
    explanation: [
      op === 'not' ? `${a} > ${b} is ${left ? 'True' : 'False'}, and not turns it around: ${value ? 'True' : 'False'}.`
        : `${a} > ${b} is ${left ? 'True' : 'False'} and ${c} < ${d} is ${right ? 'True' : 'False'}. ${op === 'and' ? 'and needs both to be True' : 'or needs at least one to be True'}: ${value ? 'True' : 'False'}.`,
    ],
  };
});

// P3G: and comes before or (exam Q7)
const tP3G: TemplateDef = drawn('P3G', 'and comes before or', 'single', (rng) => {
  const [x, y] = [int(rng, 2, 9), int(rng, 2, 9)];
  const k = int(rng, 2, 4);
  const A = x > y;
  const C = y % k === 0;
  // Most tries: reading from left to right gives another answer than Python.
  return x === y || (rng() < 0.7 && !(A && !C)) ? null : { values: { x, y, k } };
}, (v) => {
  const [x, y, k] = [n(v, 'x'), n(v, 'y'), n(v, 'k')];
  const [A, B, C] = [x > y, x % 2 === 0, y % k === 0];
  const value = A || (B && C);
  const tf = (t: boolean) => (t ? 'True' : 'False');
  return {
    prompt: OUT, notes: [], code: py([`x = ${x}`, `y = ${y}`, `z = x > y or x % 2 == 0 and y % ${k} == 0`, 'print(z)']),
    ...boolSingle(value),
    explanation: [
      'and comes before or, like * comes before +.',
      `x > y is ${tf(A)}. x % 2 == 0 and y % ${k} == 0 is ${tf(B)} and ${tf(C)}, so ${tf(B && C)}.`,
      `${tf(A)} or ${tf(B && C)} is ${tf(value)}.`,
    ],
  };
});

// P3H: nested if (quiz 4/4)
const tP3H: TemplateDef = drawn('P3H', 'An if inside an if', 'text', (rng) => (
  { values: { a: int(rng, 1, 20), p: int(rng, 2, 6), q: int(rng, 1, 4), r: int(rng, 10, 30) } }
), (v) => {
  const [a, p, q, r] = [n(v, 'a'), n(v, 'p'), n(v, 'q'), n(v, 'r')];
  let x = a;
  let why: string;
  if (x > 10) {
    if (x % 2 === 0) { x += p; why = `${a} > 10 and ${a} is even, so x += ${p}.`; } else { x -= q; why = `${a} > 10 but ${a} is odd, so x -= ${q}.`; }
  } else if (x > 5) { x *= 2; why = `${a} is not > 10 but it is > 5, so x *= 2.`; } else { x += r; why = `${a} is not > 10 and not > 5, so the else part runs: x += ${r}.`; }
  return {
    prompt: OUT, notes: [],
    code: py([
      `x = ${a}`, 'if x > 10:', ind(1, 'if x % 2 == 0:'), ind(2, `x += ${p}`), ind(1, 'else:'), ind(2, `x -= ${q}`),
      'elif x > 5:', ind(1, 'x *= 2'), 'else:', ind(1, `x += ${r}`), 'print(x)',
    ]),
    ...typed(x), explanation: [why, `So it prints ${x}.`],
  };
});

// P3I: "@" in a text
const EMAILS = ['anna@mail.com', 'ben.school.net', 'sam@code.org', 'lena_home.com', 'max@game.io', 'rita.mail.com'] as const;
const tP3I: TemplateDef = drawn('P3I', 'in: is a letter in the text?', 'single', (rng) => ({ values: { e: pick(rng, EMAILS) } }), (v) => {
  const e = s(v, 'e');
  const value = e.includes('@');
  return {
    prompt: OUT, notes: [], code: py([`email = "${e}"`, 'print("@" in email)']), ...boolSingle(value),
    explanation: [`in checks if "@" is somewhere in the text. "${e}" ${value ? 'has' : 'has no'} @, so ${value ? 'True' : 'False'}.`],
  };
});

// P3J: input gives text, so "5" is not 5
const tP3J: TemplateDef = drawn('P3J', 'input() text and a number', 'single', (rng) => ({ values: { k: int(rng, 2, 9), form: int(rng, 0, 2) } }), (v) => {
  const [k, form] = [n(v, 'k'), n(v, 'form')];
  const lines = form === 1 ? ['answer = int(input())', `if answer == ${k}:`] : form === 2 ? ['answer = input()', `if answer == "${k}":`] : ['answer = input()', `if answer == ${k}:`];
  const out = form === 0 ? 'wrong' : 'right';
  return {
    prompt: OUT, notes: [typesNote([k])],
    code: py([...lines, ind(1, 'print("right")'), 'else:', ind(1, 'print("wrong")')]),
    ...outSingle(out, [form === 0 ? 'right' : 'wrong', 'right\nwrong', err('TypeError')]),
    explanation: [
      form === 0 ? `input() gives the text "${k}". Text is never equal to the number ${k}, so the else part runs.`
        : form === 1 ? `int(input()) turns the text into the number ${k}, so answer == ${k} is True.` : `input() gives the text "${k}", and it is compared with the text "${k}": True.`,
    ],
  };
});

// P3K: what ends an if block (quiz 2/4)
const tP3K = fact('P3K', 'Where an if block ends', [
  {
    prompt: 'How does Python know where the lines inside an if end?', correct: 'The next line has fewer spaces in front',
    wrong: ['A line with endif', 'A closing } bracket', 'An empty line'],
    explanation: ['The lines inside an if have spaces in front. The first line with fewer spaces is outside the if.'],
  },
  {
    prompt: OUT, code: ['lives = 0', 'if lives > 0:', ind(1, 'print("play")'), 'print("end")'], correct: 'end', wrong: ['play\nend', 'play', NOTHING], out: true,
    explanation: ['lives > 0 is False, so the line inside the if is skipped.', 'print("end") has no spaces in front: it is outside the if and always runs.'],
  },
  {
    prompt: OUT, code: ['lives = 0', 'if lives > 0:', ind(1, 'print("play")'), ind(1, 'print("end")')], correct: NOTHING, wrong: ['play\nend', 'end', 'play'], out: true,
    explanation: ['Both print lines have spaces in front, so both are inside the if.', 'lives > 0 is False, so nothing is printed.'],
  },
]);

// P3L: operator meanings
const tP3L = fact('P3L', 'What each operator means', [
  { prompt: 'Which one means "not equal"?', correct: '!=', wrong: ['not', 'and', 'or'], mono: true, explanation: ['!= checks that two values are different.'] },
  { prompt: 'Which one is True only when both sides are True?', correct: 'and', wrong: ['or', 'not', '!='], mono: true, explanation: ['and needs both sides to be True.'] },
  { prompt: 'Which one is True when at least one side is True?', correct: 'or', wrong: ['and', 'not', '!='], mono: true, explanation: ['or needs at least one side to be True.'] },
  { prompt: 'Which one turns True into False?', correct: 'not', wrong: ['!=', 'and', 'or'], mono: true, explanation: ['not turns True into False and False into True.'] },
]);

// P3M: which quadrant (lesson 8)
const tP3M: TemplateDef = drawn('P3M', 'Which part of the grid', 'single', (rng) => (
  { values: { x: pick(rng, [-1, 1]) * int(rng, 1, 9), y: pick(rng, [-1, 1]) * int(rng, 1, 9) } }
), (v) => {
  const [x, y] = [n(v, 'x'), n(v, 'y')];
  const out = x > 0 && y > 0 ? 'top right' : x < 0 && y > 0 ? 'top left' : x < 0 && y < 0 ? 'bottom left' : 'bottom right';
  return {
    prompt: OUT, notes: [],
    code: py([
      `x = ${x}`, `y = ${y}`, 'if x > 0 and y > 0:', ind(1, 'print("top right")'), 'elif x < 0 and y > 0:', ind(1, 'print("top left")'),
      'elif x < 0 and y < 0:', ind(1, 'print("bottom left")'), 'else:', ind(1, 'print("bottom right")'),
    ]),
    ...outSingle(out, ['top right', 'top left', 'bottom left', 'bottom right'].filter((t) => t !== out)),
    explanation: [`x is ${x > 0 ? 'more' : 'less'} than 0 and y is ${y > 0 ? 'more' : 'less'} than 0, so it prints ${out}.`],
  };
});

// P3N: == or is
const tP3N: TemplateDef = drawn('P3N', '== or is', 'single', (rng) => ({ values: { xs: distinct(rng, 3, 1, 9), form: int(rng, 0, 2) } }), (v) => {
  const [xs, form] = [(v.xs as number[]).map(Number), n(v, 'form')];
  const lines = form === 2 ? [`a = ${code(xs)}`, 'b = a', 'print(a is b)'] : [`a = ${code(xs)}`, `b = ${code(xs)}`, form === 0 ? 'print(a == b)' : 'print(a is b)'];
  const value = form !== 1;
  return {
    prompt: OUT, notes: [], code: py(lines), ...boolSingle(value),
    explanation: [
      form === 0 ? '== checks if the two lists have the same items: they do.'
        : form === 1 ? 'is checks if a and b are the very same list. They are two lists that only look the same, so False.' : 'b = a makes b another name for the same list, so a is b is True.',
    ],
  };
});

export const p3Templates: TemplateDef[] = [tP3A, tP3B, tP3C, tP3D, tP3E, tP3F, tP3G, tP3H, tP3I, tP3J, tP3K, tP3L, tP3M, tP3N];

