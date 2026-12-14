import type { TemplateDef } from '../../types';
import {
  drawn, err, fact, inOrder, int, n, OUT, outSingle, pick, py, s, single, typed, typesNote, VARS,
} from './kit';

// ---------- Section 2: Variables and types ----------

// P2A: make a variable (quiz 2/4)
const tP2A: TemplateDef = drawn('P2A', 'Making a variable', 'single', (rng) => (
  { values: { x: pick(rng, VARS), k: int(rng, 2, 19) } }
), (v) => {
  const [x, k] = [s(v, 'x'), n(v, 'k')];
  return {
    prompt: `Which line makes a variable ${x} with the number ${k}?`, notes: [],
    ...single(`${x} = ${k}`, [`int ${x} = ${k}`, `${x} = str(${k})`, `${k} = ${x}`], [], true),
    explanation: [`The name goes on the left of =, the value on the right: ${x} = ${k}.`, `Python needs no type in front of the name, and str(${k}) would store text, not a number.`],
  };
});

// P2B: allowed variable names
const tP2B = fact('P2B', 'Allowed variable names', [
  {
    prompt: 'Which variable names are allowed in Python? Choose one or more.', right: ['my_score', '_lives'], wrong: ['2players', 'my-score'], mono: true,
    explanation: ['A name may use letters, digits and _, but it cannot start with a digit.', 'A - is a minus, so my-score is not one name.'],
  },
  {
    prompt: 'Which variable names are allowed in Python? Choose one or more.', right: ['player2', 'total_points'], wrong: ['my score', '1st_place'], mono: true,
    explanation: ['A name cannot have a space and cannot start with a digit.'],
  },
  {
    prompt: 'Which variable names are allowed in Python? Choose one or more.', right: ['speed', 'best_time_2'], wrong: ['for', 'best-time'], mono: true,
    explanation: ['for is a Python word, so it cannot be a name.', 'A - is a minus, so best-time is not one name.'],
  },
]);

// P2C: type()
const TYPED_VALUES: readonly [string, string][] = [
  ['7', 'int'], ['7.5', 'float'], ['"7"', 'str'], ['True', 'bool'], ['[7, 8, 9]', 'list'], ['"hello"', 'str'], ['0.5', 'float'], ['12', 'int'], ['False', 'bool'],
];
const cls = (t: string) => `<class '${t}'>`;
const tP2C: TemplateDef = drawn('P2C', 'The type of a value', 'single', (rng) => ({ values: { i: int(rng, 0, TYPED_VALUES.length - 1) } }), (v) => {
  const [lit, t] = TYPED_VALUES[n(v, 'i')]!;
  const others = ['int', 'str', 'float', 'bool', 'list'].filter((x) => x !== t);
  return {
    prompt: OUT, notes: [], code: py([`x = ${lit}`, 'print(type(x))']),
    ...outSingle(cls(t), (lit.startsWith('"') ? ['int', 'float', 'list', 'bool'] : others).filter((x) => x !== t).map(cls)),
    explanation: [
      t === 'int' ? 'A whole number is an int.' : t === 'float' ? 'A number with a decimal point is a float.' : t === 'str' ? 'Text in quotes is a str, even when it looks like a number.'
        : t === 'bool' ? 'True and False are bool values.' : 'Items in [ ] make a list.',
    ],
  };
});

// P2D: input always gives text
const tP2D: TemplateDef = drawn('P2D', 'What input() gives', 'single', (rng) => ({ values: { k: int(rng, 8, 15), form: int(rng, 0, 2) } }), (v) => {
  const [k, form] = [n(v, 'k'), n(v, 'form')];
  const line = form === 0 ? 'age = input()' : form === 1 ? 'age = int(input())' : 'age = float(input())';
  const t = form === 0 ? 'str' : form === 1 ? 'int' : 'float';
  return {
    prompt: OUT, notes: [typesNote([k])], code: py([line, 'print(type(age))']),
    ...outSingle(cls(t), ['str', 'int', 'float', 'bool'].filter((x) => x !== t).map(cls)),
    explanation: [form === 0 ? `input() always gives text, even when the user types ${k}. So age is a str.` : `input() gives the text "${k}", and ${t}() turns it into a ${t === 'int' ? 'whole number' : 'decimal number'}.`],
  };
});

// P2E: text + number (quiz 1/4)
const tP2E: TemplateDef = drawn('P2E', 'Text and a number with +', 'single', (rng) => ({ values: { age: int(rng, 8, 15), form: rng() < 0.6 ? 0 : 1 } }), (v) => {
  const [age, form] = [n(v, 'age'), n(v, 'form')];
  const sentence = `I am ${age} years old`;
  return {
    prompt: OUT, notes: [],
    code: py([`age = ${age}`, form === 0 ? 'print("I am " + age + " years old")' : 'print("I am " + str(age) + " years old")']),
    ...outSingle(form === 0 ? err('TypeError') : sentence, form === 0 ? [sentence, 'I am age years old', `I am${age}years old`] : [err('TypeError'), 'I am age years old', `I am${age}years old`]),
    explanation: form === 0
      ? ['+ cannot join text and a number. Python stops with a TypeError.', 'str(age) would turn the number into text first.']
      : ['str(age) turns the number into text, so + can join the texts.', `It prints: ${sentence}`],
  };
});

// P2F: int("7") + 3 and "7" + "3"
const tP2F: TemplateDef = drawn('P2F', 'Text numbers and int()', 'single', (rng) => ({ values: { a: int(rng, 2, 9), b: int(rng, 2, 9), form: int(rng, 0, 2) } }), (v) => {
  const [a, b, form] = [n(v, 'a'), n(v, 'b'), n(v, 'form')];
  const line = form === 0 ? `print(int("${a}") + ${b})` : form === 1 ? `print("${a}" + "${b}")` : `print("${a}" + ${b})`;
  const out = form === 0 ? String(a + b) : form === 1 ? `${a}${b}` : err('TypeError');
  return {
    prompt: OUT, notes: [], code: py([line]),
    ...outSingle(out, [String(a + b), `${a}${b}`, err('TypeError'), `${a} + ${b}`].filter((x) => x !== out)),
    explanation: [
      form === 0 ? `int("${a}") is the number ${a}, so ${a} + ${b} is ${a + b}.`
        : form === 1 ? `"${a}" and "${b}" are texts. + joins texts: ${a}${b}.` : '+ cannot join a text and a number, so Python stops with a TypeError.',
    ],
  };
});

// P2G: //, % and ** (quiz 1/4)
const tP2G: TemplateDef = drawn('P2G', 'Whole division, remainder and power', 'text', (rng) => {
  const op = pick(rng, ['//', '%', '**']);
  return op === '**' ? { values: { op, a: int(rng, 2, 6), b: int(rng, 2, 3) } } : { values: { op, a: int(rng, 11, 19), b: int(rng, 3, 7) } };
}, (v) => {
  const [op, a, b] = [s(v, 'op'), n(v, 'a'), n(v, 'b')];
  const r = op === '//' ? Math.floor(a / b) : op === '%' ? a % b : a ** b;
  return {
    prompt: OUT, notes: [], code: py([`print(${a} ${op} ${b})`]), ...typed(r),
    explanation: [
      op === '//' ? `// divides and keeps only the whole part: ${a} // ${b} is ${r}.`
        : op === '%' ? `% gives what is left after dividing: ${a} = ${b} * ${Math.floor(a / b)} + ${r}.` : `** is a power: ${a} ** ${b} is ${Array(b).fill(a).join(' * ')} = ${r}.`,
    ],
  };
});

// P2H: order of operations
const tP2H: TemplateDef = drawn('P2H', 'Order of operations', 'text', (rng) => (
  { values: { a: int(rng, 2, 9), b: int(rng, 2, 6), c: int(rng, 2, 5), form: int(rng, 0, 3) } }
), (v) => {
  const [a, b, c, form] = [n(v, 'a'), n(v, 'b'), n(v, 'c'), n(v, 'form')];
  const [expr, r, why] = form === 0 ? [`${a} + ${b} * ${c}`, a + b * c, `* comes before +: ${b} * ${c} is ${b * c}, then ${a} + ${b * c}.`]
    : form === 1 ? [`(${a} + ${b}) * ${c}`, (a + b) * c, `The brackets come first: ${a} + ${b} is ${a + b}, then times ${c}.`]
      : form === 2 ? [`${a} * ${b} - ${c}`, a * b - c, `* comes before -: ${a} * ${b} is ${a * b}, then minus ${c}.`]
        : [`${a} + ${c} ** 2`, a + c ** 2, `** comes first: ${c} ** 2 is ${c ** 2}, then ${a} + ${c ** 2}.`];
  return { prompt: OUT, notes: [], code: py([`print(${expr})`]), ...typed(r), explanation: [why, `So it prints ${r}.`] };
});

// P2I: put values in order, biggest first (exam Q8)
const tP2I: TemplateDef = drawn('P2I', 'Values from biggest to smallest', 'order', (rng) => {
  const a = int(rng, 3, 5);
  const b = int(rng, 6, 9);
  const c = int(rng, 100, 260);
  const d = int(rng, 7, 9);
  const e = int(rng, 20, 60);
  const items: [string, number][] = [[`${a} ** 3`, a ** 3], [`${a} * ${b}`, a * b], [`${c} // ${d}`, Math.floor(c / d)], [String(e), e], [`${b} ** 2`, b ** 2]];
  return new Set(items.map((x) => x[1])).size === 5 ? { values: { a, b, c, d, e } } : null;
}, (v) => {
  const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map((k) => n(v, k)) as [number, number, number, number, number];
  const items: [string, number][] = [[`${a} ** 3`, a ** 3], [`${a} * ${b}`, a * b], [`${c} // ${d}`, Math.floor(c / d)], [String(e), e], [`${b} ** 2`, b ** 2]];
  const sorted = [...items].sort((x, y) => y[1] - x[1]);
  return {
    prompt: 'Put these values in order, from the biggest to the smallest.', notes: [],
    ...inOrder(sorted.map((x) => x[0])),
    explanation: [sorted.map(([t, val]) => `${t} = ${val}`).join(', ')],
  };
});

// P2J: +=, -=, *=
const tP2J: TemplateDef = drawn('P2J', 'Changing a variable with +=, -= and *=', 'text', (rng) => {
  const ops = [pick(rng, ['+=', '-=']), '*=', pick(rng, ['+=', '-='])];
  return { values: { x: pick(rng, VARS), start: int(rng, 3, 12), ops, ks: [int(rng, 1, 6), int(rng, 2, 3), int(rng, 1, 5)] } };
}, (v) => {
  const [x, start] = [s(v, 'x'), n(v, 'start')];
  const ops = v.ops as string[];
  const ks = (v.ks as number[]).map(Number);
  let val = start;
  const steps: string[] = [];
  const lines = [`${x} = ${start}`];
  ops.forEach((op, i) => {
    const k = ks[i]!;
    val = op === '+=' ? val + k : op === '-=' ? val - k : val * k;
    lines.push(`${x} ${op} ${k}`);
    steps.push(`${x} ${op} ${k} makes it ${val}`);
  });
  lines.push(`print(${x})`);
  return { prompt: OUT, notes: [], code: py(lines), ...typed(val), explanation: [`${x} starts at ${start}. ${steps.join(', ')}.`] };
});

// P2K: / always gives a decimal number
const tP2K: TemplateDef = drawn('P2K', 'Division with / gives a decimal', 'single', (rng) => {
  const b = pick(rng, [2, 4, 5]);
  const even = rng() < 0.6;
  const q = int(rng, 2, 9);
  const a = even ? b * q : b * q + int(rng, 1, b - 1);
  return { values: { a, b, form: rng() < 0.75 ? 0 : 1 } };
}, (v) => {
  const [a, b, form] = [n(v, 'a'), n(v, 'b'), n(v, 'form')];
  const exact = a % b === 0;
  const whole = Math.floor(a / b);
  const slash = exact ? `${whole}.0` : String(a / b);
  const out = form === 0 ? slash : String(whole);
  return {
    prompt: OUT, notes: [], code: py([`print(${a} ${form === 0 ? '/' : '//'} ${b})`]),
    ...outSingle(out, [slash, String(whole), `${whole}.00`, String(whole + 1), `${a % b}`].filter((x) => x !== out)),
    explanation: [form === 0 ? `/ always gives a decimal number: ${a} / ${b} is ${slash}.` : `// keeps only the whole part: ${a} // ${b} is ${whole}.`],
  };
});

// P2L: text * number
const tP2L: TemplateDef = drawn('P2L', 'Text times a number', 'single', (rng) => (
  { values: { w: pick(rng, ['ha', 'ab', 'go', 'hi', 'la', 'yo']), k: int(rng, 2, 4), form: rng() < 0.75 ? 0 : 1 } }
), (v) => {
  const [w, k, form] = [s(v, 'w'), n(v, 'k'), n(v, 'form')];
  const out = form === 0 ? w.repeat(k) : `${w}${k}`;
  return {
    prompt: OUT, notes: [], code: py([`word = "${w}"`, form === 0 ? `print(word * ${k})` : `print(word + str(${k}))`]),
    ...outSingle(out, [w.repeat(k), Array(k).fill(w).join(' '), `${w}${k}`, err('TypeError')].filter((x) => x !== out)),
    explanation: [form === 0 ? `Text times ${k} repeats the text ${k} times: ${out}.` : `str(${k}) is the text "${k}", and + joins the texts: ${out}.`],
  };
});

// P2M: swap two values
const tP2M = fact('P2M', 'Swapping two values', [
  {
    prompt: 'Which lines swap the values of a and b? Choose one or more.', right: ['a, b = b, a', 'temp = a; a = b; b = temp'], wrong: ['a = b; b = a', 'temp = a; b = a; a = temp'], mono: true,
    explanation: ['a, b = b, a swaps both at once.', 'With a helper: keep a in temp, put b in a, then put temp in b.', 'a = b; b = a loses the first value of a.'],
  },
  {
    prompt: 'Which lines swap the values of a and b? Choose one or more.', right: ['b, a = a, b', 'x = b; b = a; a = x'], wrong: ['b = a; a = b', 'a = b, a'], mono: true,
    explanation: ['b, a = a, b swaps both at once.', 'With a helper: keep b in x, put a in b, then put x in a.', 'b = a; a = b loses the first value of b.'],
  },
]);

// P2N: int(), float() and str()
const tP2N: TemplateDef = drawn('P2N', 'int(), float() and str()', 'single', (rng) => (
  { values: { a: int(rng, 2, 9), b: int(rng, 1, 9), form: int(rng, 0, 2) } }
), (v) => {
  const [a, b, form] = [n(v, 'a'), n(v, 'b'), n(v, 'form')];
  if (form === 0) {
    return {
      prompt: OUT, notes: [], code: py([`print(int(${a}.${b}))`]),
      ...outSingle(String(a), [b >= 5 ? String(a + 1) : `${a}.0`, `${a}.${b}`, String(a + 1), `${a}.0`]),
      explanation: [`int() keeps only the whole part, it does not round: int(${a}.${b}) is ${a}.`],
    };
  }
  if (form === 1) {
    return {
      prompt: OUT, notes: [], code: py([`print(float(${a}))`]),
      ...outSingle(`${a}.0`, [String(a), `${a}.00`, err('TypeError')]),
      explanation: [`float() makes a decimal number: ${a}.0.`],
    };
  }
  return {
    prompt: OUT, notes: [], code: py([`print(str(${a}) + str(${b}))`]),
    ...outSingle(`${a}${b}`, [String(a + b), err('TypeError'), `${a} + ${b}`]),
    explanation: [`str() makes text, and + joins texts: "${a}" + "${b}" is ${a}${b}.`],
  };
});

export const p2Templates: TemplateDef[] = [tP2A, tP2B, tP2C, tP2D, tP2E, tP2F, tP2G, tP2H, tP2I, tP2J, tP2K, tP2L, tP2M, tP2N];

