import type { TemplateDef } from '../../types';
import {
  distinct, drawnTemplate, factTemplate, ind, int, multiple, n, numberSingle, numbers, pick, py, pyList, row, s, single, typed, VAR_NAMES,
} from './kit';

// ---------- Section 2: Conditions and loops ----------

// M2A: compare with ==
const tM2A = factTemplate('M2A', 'Compare two variables', [
  { prompt: 'How can we compare two variables?', correct: 'variable1 == variable2', wrong: ['variable1 ?= variable2', 'variable1 = variable2', 'variable1 not= variable2'], mono: true,
    explanation: ['"==" checks if two values are equal. "=" sets a variable.'] },
  { prompt: 'Which sign checks if a and b are equal?', correct: 'a == b', wrong: ['a = b', 'a === b', 'a => b'], mono: true,
    explanation: ['"a == b" is True when a and b are equal. "a = b" would set a to the value of b.'] },
]);

// M2B: not
const tM2B = factTemplate('M2B', 'Negate a condition', [
  { prompt: 'What do we use to negate a condition (turn True into False)?', correct: 'not', wrong: ['!', '<>', '!!'], mono: true,
    explanation: ['"not" turns True into False and False into True, for example "not (a > b)".'] },
  { prompt: 'Which word makes "if a > b:" check the opposite?', correct: 'not', wrong: ['no', 'else', 'never'], mono: true,
    explanation: ['"if not (a > b):" runs its code when a > b is False.'] },
]);

/** Four different numbers 1-20 for a, b, c, d. */
const fourValues = (rng: () => number) => {
  const [a, b, c, d] = distinct(rng, 4, 1, 20) as [number, number, number, number];
  return { a, b, c, d };
};

// M2C: and
const tM2C: TemplateDef = drawnTemplate('M2C', 'A condition with and', 'single', (rng) => {
  // About half the tries make the condition True, so the else value is not the safe guess.
  const want = rng() < 0.5;
  for (let i = 0; i < 100; i++) {
    const v = fourValues(rng);
    if ((v.a > v.b && v.c < v.d) === want) return { values: v };
  }
  return null;
}, (v) => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((x) => n(v, x)) as [number, number, number, number];
  const first = a > b;
  const second = c < d;
  const yes = first && second;
  return {
    prompt: 'What does the actor say?',
    notes: [],
    code: py(['when started:', ind(1, `a = ${a}`), ind(1, `b = ${b}`), ind(1, `c = ${c}`), ind(1, `d = ${d}`),
      ind(1, 'if a > b and c < d:'), ind(2, 'say(c)'), ind(1, 'else:'), ind(2, 'say(d)')]),
    ...single(String(yes ? c : d), [String(yes ? d : c), String(a), String(b)]),
    explanation: [
      `a > b is ${first ? 'True' : 'False'} (${a} > ${b}). c < d is ${second ? 'True' : 'False'} (${c} < ${d}).`,
      `"and" needs both to be True, so the condition is ${yes ? 'True' : 'False'} and the actor says ${yes ? `c, which is ${c}` : `d, which is ${d}`}.`,
    ],
  };
});

// M2D: not
const tM2D: TemplateDef = drawnTemplate('M2D', 'A condition with not', 'single', (rng) => ({ values: fourValues(rng) }), (v) => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((x) => n(v, x)) as [number, number, number, number];
  const inner = a > b;
  return {
    prompt: 'What does the actor say?',
    notes: [],
    code: py(['when started:', ind(1, `a = ${a}`), ind(1, `b = ${b}`), ind(1, 'if not (a > b):'), ind(2, `say(${c})`), ind(1, 'else:'), ind(2, `say(${d})`)]),
    ...single(String(inner ? d : c), [String(inner ? c : d), String(a), String(b)]),
    explanation: [
      `a > b is ${inner ? 'True' : 'False'} (${a} > ${b}). "not" turns it into ${inner ? 'False' : 'True'}.`,
      `So the actor says ${inner ? d : c}.`,
    ],
  };
});

// M2E: simple if/else
const tM2E: TemplateDef = drawnTemplate('M2E', 'If-else: what is said', 'single', (rng) => {
  const x = int(rng, 1, 15);
  const K = int(rng, 2, 14);
  const A = int(rng, 2, 9);
  const B = int(rng, 1, 9);
  return x !== K && A !== B && x - B >= 0 ? { values: { V: pick(rng, VAR_NAMES), x, K, A, B } } : null;
}, (v) => {
  const [V, x, K, A, B] = [s(v, 'V'), n(v, 'x'), n(v, 'K'), n(v, 'A'), n(v, 'B')];
  const yes = x > K;
  const answer = yes ? x + A : x - B;
  return {
    prompt: 'What does the actor say?',
    notes: [],
    code: py(['when started:', ind(1, `${V} = ${x}`), ind(1, `if ${V} > ${K}:`), ind(2, `${V} += ${A}`), ind(1, 'else:'), ind(2, `${V} -= ${B}`), ind(1, `say(${V})`)]),
    ...numberSingle(answer, [yes ? x - B : x + A, x], (m) => m >= 0),
    explanation: [
      `${V} is ${x}. ${x} > ${K} is ${yes ? 'True' : 'False'}, so the ${yes ? 'if' : 'else'} part runs.`,
      yes ? `${V} becomes ${x} + ${A} = ${answer}.` : `${V} becomes ${x} - ${B} = ${answer}.`,
    ],
  };
});

// M2F: nested if/else (practice exam Q2)
function nested(a0: number, b0: number, c0: number): { a: number; b: number; c: number; path: string } {
  let [a, b, c] = [a0, b0, c0];
  let path: string;
  if (b < c && a > b) { c = a + b; path = 'first'; } else if (a < b) { a = b + 1; path = 'second'; } else { c = a - b; path = 'third'; }
  return { a, b, c, path };
}
const tM2F: TemplateDef = drawnTemplate('M2F', 'Nested if-else', 'text', (rng) => {
  const [a, b, c] = numbers(rng, 3, 1, 9) as [number, number, number];
  return { values: { a, b, c } };
}, (v) => {
  const [a, b, c] = [n(v, 'a'), n(v, 'b'), n(v, 'c')];
  const r = nested(a, b, c);
  const first = b < c && a > b;
  const steps = [
    `b < c is ${b < c ? 'True' : 'False'} and a > b is ${a > b ? 'True' : 'False'}, so the first condition is ${first ? 'True' : 'False'}.`,
  ];
  if (r.path === 'first') steps.push(`c = a + b = ${a} + ${b} = ${r.c}.`);
  else {
    steps.push(`In the else part, a < b is ${a < b ? 'True' : 'False'}.`);
    steps.push(r.path === 'second' ? `a = b + 1 = ${b} + 1 = ${r.a}.` : `c = a - b = ${a} - ${b} = ${r.c}.`);
  }
  steps.push(`a + b + c = ${r.a} + ${r.b} + ${r.c} = ${r.a + r.b + r.c}.`);
  return {
    prompt: 'What does the actor say? Type a number.',
    notes: [],
    code: py(['when started:', ind(1, `a = ${a}`), ind(1, `b = ${b}`), ind(1, `c = ${c}`), ind(1, 'if b < c and a > b:'), ind(2, 'c = a + b'),
      ind(1, 'else:'), ind(2, 'if a < b:'), ind(3, 'a = b + 1'), ind(2, 'else:'), ind(3, 'c = a - b'), ind(1, 'say(a + b + c)')]),
    ...typed(r.a + r.b + r.c),
    explanation: steps,
  };
});

/** The values a while loop "num += S" goes through, from start while num < L. */
function whileSteps(start: number, L: number, S: number): number[] {
  const out = [start];
  let x = start;
  while (x < L) { x += S; out.push(x); }
  return out;
}

// M2G: while loop end value (quiz 1/4)
const tM2G: TemplateDef = drawnTemplate('M2G', 'While loop: the end value', 'single', (rng) => {
  const start = pick(rng, [0, 0, 1, 2]);
  const S = int(rng, 2, 5);
  const L = int(rng, 6, 20);
  const vals = whileSteps(start, L, S);
  return vals[vals.length - 1] !== L && vals.length >= 3 ? { values: { V: pick(rng, ['num', 'x', 'steps']), start, S, L } } : null;
}, (v) => {
  const [V, start, S, L] = [s(v, 'V'), n(v, 'start'), n(v, 'S'), n(v, 'L')];
  const vals = whileSteps(start, L, S);
  const end = vals[vals.length - 1]!;
  return {
    prompt: `What is ${V} when the loop has finished?`,
    notes: [],
    code: py(['when stage.started:', ind(1, `${V} = ${start}`), ind(1, `while (${V} < ${L}):`), ind(2, `${V} += ${S}`), ind(1, `showVariable(ref ${V})`)]),
    ...numberSingle(end, [L, end - S, end + S], (m) => m >= 0),
    explanation: [
      `${V} goes ${vals.join(', ')}.`,
      `At ${end} the condition ${V} < ${L} is False, so the loop stops. ${V} is ${end}, not ${L}.`,
    ],
  };
});

// M2H: how many times a while loop runs
const tM2H: TemplateDef = drawnTemplate('M2H', 'While loop: how many times', 'text', (rng) => {
  const start = int(rng, 0, 3);
  const S = int(rng, 2, 4);
  const L = int(rng, 7, 20);
  return whileSteps(start, L, S).length >= 3 ? { values: { start, S, L } } : null;
}, (v) => {
  const [start, S, L] = [n(v, 'start'), n(v, 'S'), n(v, 'L')];
  const vals = whileSteps(start, L, S);
  const times = vals.length - 1;
  return {
    prompt: 'How many times does the code inside the loop run? Type a number.',
    notes: [],
    code: py(['when started:', ind(1, `i = ${start}`), ind(1, `while i < ${L}:`), ind(2, `i += ${S}`)]),
    ...typed(times),
    explanation: [
      row('Round', 'i before', 'i after'),
      ...vals.slice(0, -1).map((x, k) => row(k + 1, x, x + S)),
      `After round ${times}, i is ${vals[vals.length - 1]}, and ${vals[vals.length - 1]} < ${L} is False. So the loop runs ${times} times.`,
    ],
  };
});

// M2I: for loop adds
const tM2I: TemplateDef = drawnTemplate('M2I', 'For loop adds to a variable', 'text', (rng) => (
  { values: { V: pick(rng, VAR_NAMES), X: int(rng, 0, 10), N: int(rng, 2, 6), K: int(rng, 2, 5) } }
), (v) => {
  const [V, X, N, K] = [s(v, 'V'), n(v, 'X'), n(v, 'N'), n(v, 'K')];
  return {
    prompt: 'What does the actor say? Type a number.',
    notes: [],
    code: py(['when started:', ind(1, `${V} = ${X}`), ind(1, `for i in range(${N}):`), ind(2, `${V} += ${K}`), ind(1, `say(${V})`)]),
    ...typed(X + N * K),
    explanation: [`The loop runs ${N} times and adds ${K} each time: ${X} + ${N} × ${K} = ${X + N * K}.`],
  };
});

// M2J: last number of a range
const tM2J: TemplateDef = drawnTemplate('M2J', 'Last number of a range loop', 'single', (rng) => {
  const A = int(rng, 0, 5);
  return { values: { A, B: A + int(rng, 3, 9) } };
}, (v) => {
  const [A, B] = [n(v, 'A'), n(v, 'B')];
  return {
    prompt: 'What is the last number the actor says?',
    notes: [],
    code: py(['when started:', ind(1, `for i in range(${A}, ${B}):`), ind(2, 'say(i)')]),
    ...numberSingle(B - 1, [B, A, B + 1], (m) => m >= 0),
    explanation: [`range(${A}, ${B}) gives ${A} to ${B - 1}. It stops before ${B}, so the last number is ${B - 1}.`],
  };
});

// M2K: text plus a number (practice exam Q5)
const tM2K: TemplateDef = drawnTemplate('M2K', 'Text grows in a loop', 'single', (rng) => (
  { values: { W: pick(rng, ['Logiscool', 'Code', 'Game', 'Robot']), N: int(rng, 2, 4) } }
), (v) => {
  const [W, N] = [s(v, 'W'), n(v, 'N')];
  const digits = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i).join('');
  const answer = W + digits(0, N - 1);
  return {
    prompt: 'What does the actor say?',
    notes: [],
    code: py(['when started:', ind(1, `text1 = "${W}"`), ind(1, `for i in range(${N}):`), ind(2, 'text1 = text1 + i'), ind(1, 'say(text1)')]),
    ...single(answer, [W + digits(1, N), W + digits(0, N), W + String(N)]),
    explanation: [
      `range(${N}) gives ${digits(0, N - 1).split('').join(', ')}. Each round adds i to the end of the text.`,
      'In Scoolcode, text + number joins them as text.',
      `So the text becomes ${answer}.`,
    ],
  };
});

// M2L: find the mistake: == (4 and 5) (quiz 1/4)
const tM2L: TemplateDef = drawnTemplate('M2L', 'Find the mistake in a count', 'single', (rng) => (
  { values: { grades: numbers(rng, int(rng, 6, 9), 1, 5) } }
), (v) => {
  const grades = (v.grades as number[]).map(Number);
  return {
    prompt: 'This code should count the 4 and 5 grades in the list, but it does not work. Where is the mistake?',
    notes: [],
    code: py([`notes = ${pyList(grades)}`, 'when stage.started:', ind(1, 'numbers = 0'), ind(1, 'for i in range(len(notes)):'),
      ind(2, 'if (notes[i] == (4 and 5)):'), ind(3, 'numbers += 1'), ind(1, 'showVariable(ref numbers)')]),
    ...single('In the if condition (line 5)', ['In the for loop (line 4)', 'In numbers += 1 (line 6)', 'In showVariable (line 7)']),
    explanation: [
      'A grade cannot be equal to "4 and 5". The condition must check each one: notes[i] >= 4 counts the 4 and 5 grades.',
    ],
  };
});

// M2M: nested for loops
const tM2M: TemplateDef = drawnTemplate('M2M', 'Nested loops: how many times', 'text', (rng) => (
  { values: { A: int(rng, 2, 5), B: int(rng, 2, 5) } }
), (v) => {
  const [A, B] = [n(v, 'A'), n(v, 'B')];
  return {
    prompt: 'How many times does the actor say "Hi"? Type a number.',
    notes: [],
    code: py(['when started:', ind(1, `for i in range(${A}):`), ind(2, `for j in range(${B}):`), ind(3, 'say("Hi")')]),
    ...typed(A * B),
    explanation: [`The outer loop runs ${A} times. Each time, the inner loop runs ${B} times: ${A} × ${B} = ${A * B}.`],
  };
});

// M2N: while with an if inside
const tM2N: TemplateDef = drawnTemplate('M2N', 'While loop with an if', 'text', (rng) => {
  const N = int(rng, 5, 10);
  const K = int(rng, 1, N - 2);
  return { values: { N, K } };
}, (v) => {
  const [N, K] = [n(v, 'N'), n(v, 'K')];
  const count = N - 1 - K;
  return {
    prompt: 'What does the actor say? Type a number.',
    notes: [],
    code: py(['when started:', ind(1, 'i = 0'), ind(1, 'count = 0'), ind(1, `while i < ${N}:`), ind(2, `if i > ${K}:`), ind(3, 'count += 1'), ind(2, 'i += 1'), ind(1, 'say(count)')]),
    ...typed(count),
    explanation: [
      count === 1
        ? `i goes from 0 to ${N - 1}. count goes up only when i > ${K}, so only for i = ${N - 1}. count is 1.`
        : `i goes from 0 to ${N - 1}. count goes up only when i > ${K}: for i = ${K + 1} to ${N - 1}. That is ${count} numbers.`,
    ],
  };
});

// M2O: = and == (311 quiz 1/4)
const tM2O = factTemplate('M2O', 'The difference between = and ==', [
  { prompt: 'What is the difference between "=" and "=="?', correct: '"=" sets a value, "==" compares two values',
    wrong: ['"=" compares two values, "==" sets a value', 'There is no difference', '"==" is only used for text'],
    explanation: ['"x = 5" puts 5 into x. "x == 5" asks if x is equal to 5, and gives True or False.'] },
  { prompt: 'What does "x == 5" do?', correct: 'It checks if x is equal to 5',
    wrong: ['It puts 5 into x', 'It adds 5 to x', 'It shows 5 on the stage'],
    explanation: ['"==" compares. It gives True or False and does not change x.'] },
]);

// M2P: which do NOT increase by K (311 quizzes 2/4, 4/4), choose one or more
const tM2P: TemplateDef = drawnTemplate('M2P', 'Which lines do not add', 'multiple', (rng) => (
  { values: { V: pick(rng, ['var', 'score', 'num']), K: int(rng, 1, 5) } }
), (v) => {
  const [V, K] = [s(v, 'V'), n(v, 'K')];
  return {
    prompt: `Which lines do NOT increase ${V} by ${K}? Choose one or more.`,
    notes: [],
    ...multiple([`${V}++`, `${V} + ${K} = ${V}`], [`${V} += ${K}`, `${V} = ${V} + ${K}`], true),
    explanation: [
      `"${V} += ${K}" and "${V} = ${V} + ${K}" both add ${K}.`,
      `"${V}++" does not exist in Python. In "${V} + ${K} = ${V}" the variable must be on the left of "=".`,
    ],
  };
});

// M2Q: % (311 quiz)
const tM2Q: TemplateDef = drawnTemplate('M2Q', 'The remainder sign %', 'single', (rng) => {
  const B = int(rng, 2, 6);
  const A = int(rng, B + 1, 29);
  return A % B !== 0 ? { values: { A, B, form: pick(rng, [0, 1, 1]) } } : null;
}, (v) => {
  const [A, B] = [n(v, 'A'), n(v, 'B')];
  if (n(v, 'form') === 0) {
    return {
      prompt: 'What do we use "%" for in Python?', notes: [],
      ...single('Division with remainder: it gives the remainder', ['Percent of a number', 'Division without remainder', 'Comparing two numbers']),
      explanation: [`"%" gives the remainder of a division. For example ${A} % ${B} = ${A % B}.`],
    };
  }
  return {
    prompt: `What is ${A} % ${B}?`, notes: [],
    ...numberSingle(A % B, [Math.floor(A / B), B - (A % B), A % B + 1], (m) => m >= 0),
    explanation: [`${A} ÷ ${B} is ${Math.floor(A / B)}, remainder ${A % B}. "%" gives the remainder, so ${A} % ${B} = ${A % B}.`],
  };
});

export const m2Templates: TemplateDef[] = [
  tM2A, tM2B, tM2C, tM2D, tM2E, tM2F, tM2G, tM2H, tM2I, tM2J, tM2K, tM2L, tM2M, tM2N, tM2O, tM2P, tM2Q,
];
