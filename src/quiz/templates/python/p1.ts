import type { TemplateDef } from '../../types';
import {
  boolSingle, drawn, fact, int, n, OUT, outSingle, pick, py, s, SENTENCES, single, typed, WORDS, NAMES,
} from './kit';

// ---------- Section 1: Printing and text ----------

const title = (t: string) => t.replace(/\b[a-z]/g, (c) => c.toUpperCase());
const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
const METHODS = ['upper', 'lower', 'title', 'capitalize'] as const;
const apply = (m: string, t: string) => (m === 'upper' ? t.toUpperCase() : m === 'lower' ? t.toLowerCase() : m === 'title' ? title(t) : capitalize(t));

// P1A: print and input (quiz 1/4, 2/4)
const tP1A = fact('P1A', 'print, input and .py files', [
  {
    prompt: 'Which Python function shows something in the console?', correct: 'print()', wrong: ['console.log()', 'println()', 'terminal.write()'], mono: true,
    explanation: ['print() shows text and values in the console.'],
  },
  {
    prompt: 'Which Python function asks the user for an answer?', correct: 'input()', wrong: ['ask()', 'rawinput()', 'read()'], mono: true,
    explanation: ['input() waits until the user types an answer and presses Enter.'],
  },
  {
    prompt: 'Which file name is a Python file?', correct: 'game.py', wrong: ['game.pyt', 'game.pyth', 'game.pt'], mono: true,
    explanation: ['Python files end with .py.'],
  },
]);

// P1B: input on a new line, choose one or more (quiz 1/4)
const newLineForm = (q: string) => ({
  prompt: 'Which lines let the user type the answer on a new line? Choose one or more.',
  right: [`input("${q}\\n")`, `input("${q}" + "\\n")`], wrong: [`input("${q}")\\n`, `input("${q}"\\n)`], mono: true,
  explanation: ['\\n starts a new line. It must be inside the quotes, or joined to the text with +.'],
});
const tP1B = fact('P1B', 'A new line with \\n', [newLineForm('What is your name?'), newLineForm('How old are you?'), newLineForm('What is your favourite game?')]);

// P1C: upper, lower, title, capitalize
const tP1C: TemplateDef = drawn('P1C', 'upper, lower, title and capitalize', 'single', (rng) => (
  { values: { t: pick(rng, SENTENCES), m: pick(rng, METHODS) } }
), (v) => {
  const [t, m] = [s(v, 't'), s(v, 'm')];
  const out = apply(m, t);
  return {
    prompt: OUT, notes: [],
    code: py([`text = "${t}"`, `print(text.${m}())`]),
    ...outSingle(out, METHODS.filter((x) => x !== m).map((x) => apply(x, t))),
    explanation: [
      m === 'upper' ? 'upper() makes every letter a capital letter.' : m === 'lower' ? 'lower() makes every letter small.'
        : m === 'title' ? 'title() makes the first letter of every word a capital letter.' : 'capitalize() makes only the first letter of the text a capital letter.',
      `So the program prints: ${out}`,
    ],
  };
});

// P1D: where the method goes (quiz 1/4)
const methodForm = (t: string, m: 'capitalize' | 'upper', other: 'title' | 'capitalize') => ({
  prompt: m === 'capitalize' ? 'Which line prints the text with only its first letter as a capital letter?' : 'Which line prints the text in capital letters?',
  correct: `print("${t}".${m}())`, wrong: [`print("${t}").${m}()`, `print("${t}".${other}())`, `print("${t}").${other}()`], mono: true,
  explanation: [`The method goes right after the text, inside print: "${t}".${m}().`, m === 'capitalize'
    ? 'title() would make the first letter of every word a capital letter.' : 'capitalize() would change only the first letter.'],
});
const tP1D = fact('P1D', 'Where a text method goes', [
  methodForm('i want to be upper case.', 'capitalize', 'title'), methodForm('we like python', 'upper', 'capitalize'), methodForm('hello world', 'capitalize', 'title'),
]);

// P1E: len of a word
const tP1E: TemplateDef = drawn('P1E', 'The length of a word', 'text', (rng) => ({ values: { w: pick(rng, WORDS) } }), (v) => {
  const w = s(v, 'w');
  return {
    prompt: OUT, notes: [], code: py([`word = "${w}"`, 'print(len(word))']), ...typed(w.length),
    explanation: [`len gives the number of letters: "${w}" has ${w.length}.`],
  };
});

// P1F: words with split
const tP1F: TemplateDef = drawn('P1F', 'Counting words with split', 'text', (rng) => ({ values: { t: pick(rng, SENTENCES) } }), (v) => {
  const t = s(v, 't');
  const words = t.split(' ');
  return {
    prompt: OUT, notes: [], code: py([`text = "${t}"`, 'words = text.split(" ")', 'print(len(words))']), ...typed(words.length),
    explanation: [`split(" ") cuts the text at each space and gives a list of words: ${words.length} words.`],
  };
});

// P1G: count a letter
const tP1G: TemplateDef = drawn('P1G', 'Counting a letter', 'text', (rng) => {
  const w = pick(rng, WORDS);
  return { values: { w, c: pick(rng, [...w]) } };
}, (v) => {
  const [w, c] = [s(v, 'w'), s(v, 'c')];
  const k = [...w].filter((x) => x === c).length;
  return {
    prompt: OUT, notes: [], code: py([`word = "${w}"`, `print(word.count("${c}"))`]), ...typed(k),
    explanation: [`count gives how many times "${c}" is in "${w}": ${k}.`],
  };
});

// P1H: find
const tP1H: TemplateDef = drawn('P1H', 'find: the first place of a letter', 'single', (rng) => {
  const w = pick(rng, WORDS);
  const missing = 'xzqkv'.split('').filter((c) => !w.includes(c));
  return { values: { w, c: rng() < 0.75 ? pick(rng, [...w]) : pick(rng, missing) } };
}, (v) => {
  const [w, c] = [s(v, 'w'), s(v, 'c')];
  const i = w.indexOf(c);
  const r = i < 0
    ? outSingle('-1', ['0', String(w.length), 'False'])
    : outSingle(String(i), [String(i + 1), '-1', String(w.lastIndexOf(c) !== i ? w.lastIndexOf(c) : w.length)], [String(i + 2), String(i + 3)]);
  return {
    prompt: OUT, notes: [], code: py([`word = "${w}"`, `print(word.find("${c}"))`]), ...r,
    explanation: [i < 0 ? `"${c}" is not in "${w}", so find gives -1.` : `Text counts from 0. The first "${c}" in "${w}" is at place ${i}.`],
  };
});

// P1I: replace
const tP1I: TemplateDef = drawn('P1I', 'replace', 'single', (rng) => {
  const w = pick(rng, WORDS);
  const a = pick(rng, [...w]);
  const b = pick(rng, 'xyzo'.split('').filter((x) => !w.includes(x)));
  return { values: { w, a, b } };
}, (v) => {
  const [w, a, b] = [s(v, 'w'), s(v, 'a'), s(v, 'b')];
  const out = w.split(a).join(b);
  const first = w.replace(a, b);
  return {
    prompt: OUT, notes: [], code: py([`word = "${w}"`, `print(word.replace("${a}", "${b}"))`]),
    ...outSingle(out, [first, w, w.split(a).join(''), `${w}${b}`, w.split(b).join(a) + b]),
    explanation: [`replace changes every "${a}" into "${b}": ${out}`],
  };
});

// P1J: sep and end
const tP1J: TemplateDef = drawn('P1J', 'print with sep and end', 'single', (rng) => {
  const [a, b, c] = [pick(rng, NAMES), pick(rng, ['likes', 'loves', 'plays']), pick(rng, ['chess', 'games', 'music', 'football'])];
  return { values: { a, b, c, form: int(rng, 0, 2), sep: pick(rng, ['-', '*', '+']) } };
}, (v) => {
  const [a, b, c, form, sp] = [s(v, 'a'), s(v, 'b'), s(v, 'c'), n(v, 'form'), s(v, 'sep')];
  if (form === 0) {
    return {
      prompt: OUT, notes: [], code: py([`print("${a}", "${b}", "${c}", sep="${sp}")`]),
      ...outSingle(`${a}${sp}${b}${sp}${c}`, [`${a} ${b} ${c}`, `${a}${b}${c}`, `${a}${sp}${b}${sp}${c}${sp}`]),
      explanation: [`print puts sep between the values instead of a space: ${a}${sp}${b}${sp}${c}`],
    };
  }
  if (form === 1) {
    return {
      prompt: OUT, notes: [], code: py([`print("${a}", end=" ")`, `print("${b}", end=" ")`, `print("${c}")`]),
      ...outSingle(`${a} ${b} ${c}`, [`${a}\n${b}\n${c}`, `${a}${b}${c}`, `${a}\n${b} ${c}`]),
      explanation: ['end=" " ends the line with a space instead of a new line, so the next print goes on the same line.'],
    };
  }
  return {
    prompt: OUT, notes: [], code: py([`print("${a}", "${b}")`, `print("${c}")`]),
    ...outSingle(`${a} ${b}\n${c}`, [`${a} ${b} ${c}`, `${a}${b}\n${c}`, `${a}\n${b}\n${c}`]),
    explanation: ['print puts a space between its values and starts a new line at the end. The second print is on the next line.'],
  };
});

// P1K: f-strings (lesson 14)
const tP1K: TemplateDef = drawn('P1K', 'f-strings', 'single', (rng) => (
  { values: { name: pick(rng, NAMES), age: int(rng, 8, 14), k: int(rng, 2, 5) } }
), (v) => {
  const [name, age, k] = [s(v, 'name'), n(v, 'age'), n(v, 'k')];
  const out = `In ${k} years ${name} will be ${age + k}`;
  return {
    prompt: OUT, notes: [],
    code: py([`name = "${name}"`, `age = ${age}`, `print(f"In ${k} years {name} will be {age + ${k}}")`]),
    ...outSingle(out, [`In ${k} years {name} will be {age + ${k}}`, `In ${k} years name will be age + ${k}`, `In ${k} years ${name} will be ${age}${k}`]),
    explanation: ['In an f-string, Python works out what is inside { } and puts the value there.', `age + ${k} is ${age + k}.`],
  };
});

// P1L: %s and %d (lesson 3)
const tP1L: TemplateDef = drawn('P1L', 'Text with %s and %d', 'single', (rng) => (
  { values: { name: pick(rng, NAMES), age: int(rng, 8, 15) } }
), (v) => {
  const [name, age] = [s(v, 'name'), n(v, 'age')];
  const out = `My name is ${name} and I am ${age} years old`;
  return {
    prompt: OUT, notes: [],
    code: py([`name = "${name}"`, `age = ${age}`, 'print("My name is %s and I am %d years old" % (name, age))']),
    ...outSingle(out, ['My name is %s and I am %d years old', 'My name is name and I am age years old', `My name is ${age} and I am ${name} years old`]),
    explanation: ['%s and %d are places for values. The values after % fill them in order: first name, then age.'],
  };
});

// P1M: comments
const tP1M: TemplateDef = drawn('P1M', 'Which line is a comment', 'single', (rng) => (
  { values: { at: int(rng, 0, 3), a: int(rng, 2, 9), b: int(rng, 1, 5), multi: rng() < 0.3 ? 1 : 0 } }
), (v) => {
  const [at, a, b, multi] = [n(v, 'at'), n(v, 'a'), n(v, 'b'), n(v, 'multi')];
  const lines = [`score = ${a}`, `score += ${b}`, 'print(score)'];
  lines.splice(at, 0, multi ? '"""Add points to the score"""' : '# Add points to the score');
  return {
    prompt: 'Which line is a comment, so it never runs?', notes: [], code: py(lines),
    ...single(`Line ${at + 1}`, [1, 2, 3, 4].filter((x) => x !== at + 1).map((x) => `Line ${x}`)),
    explanation: [multi ? 'Text in triple quotes """ """ on its own works as a comment.' : 'A line that starts with # is a comment. Python skips it.'],
  };
});

// P1N: startswith and endswith. Capital and small letters are different.
const tP1N: TemplateDef = drawn('P1N', 'startswith and endswith', 'single', (rng) => {
  const w = title(pick(rng, WORDS)); // "Python": a capital first letter
  const end = rng() < 0.5;
  const real = end ? w[w.length - 1]! : w[0]!;
  const kind = int(rng, 0, 2); // 0 the real letter, 1 the same letter in the other case, 2 a letter not in the word
  const other = real === real.toUpperCase() ? real.toLowerCase() : real.toUpperCase();
  const asked = kind === 0 ? real : kind === 1 ? other : pick(rng, 'xzqj'.split(''));
  return { values: { w, end: end ? 1 : 0, asked } };
}, (v) => {
  const [w, end, asked] = [s(v, 'w'), n(v, 'end'), s(v, 'asked')];
  const value = end ? w.endsWith(asked) : w.startsWith(asked);
  return {
    prompt: OUT, notes: [], code: py([`word = "${w}"`, `print(word.${end ? 'endswith' : 'startswith'}("${asked}"))`]),
    ...boolSingle(value),
    explanation: [
      `"${w}" ${end ? 'ends' : 'starts'} with "${end ? w[w.length - 1] : w[0]}", so the answer is ${value ? 'True' : 'False'}.`,
      ...(!value && asked.toLowerCase() === (end ? w[w.length - 1]! : w[0]!).toLowerCase() ? ['Capital and small letters are different.'] : []),
    ],
  };
});

export const p1Templates: TemplateDef[] = [tP1A, tP1B, tP1C, tP1D, tP1E, tP1F, tP1G, tP1H, tP1I, tP1J, tP1K, tP1L, tP1M, tP1N];
