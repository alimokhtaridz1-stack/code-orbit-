import type { TemplateDef } from '../../types';
import { distinct, drawnTemplate, factTemplate, ind, int, n, numberSingle, pick, py, s, single, typed } from './kit';

// ---------- Section 4: Functions ----------

// M4A: a function with return
const tM4A: TemplateDef = drawnTemplate('M4A', 'A function that returns a number', 'single', (rng) => {
  const A = int(rng, 2, 5);
  const B = int(rng, 1, 9);
  const X = int(rng, 2, 9);
  return { values: { F: pick(rng, ['something', 'calc', 'points']), A, B, X } };
}, (v) => {
  const [F, A, B, X] = [s(v, 'F'), n(v, 'A'), n(v, 'B'), n(v, 'X')];
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py([`def ${F}(n):`, ind(1, `return n * ${A} + ${B}`), 'when started:', ind(1, `say(${F}(${X}))`)]),
    ...numberSingle(X * A + B, [X * (A + B), X * A, X + A + B], (m) => m >= 0),
    explanation: [`${F}(${X}) puts ${X} into n. It returns ${X} * ${A} + ${B} = ${X * A + B}. Multiplying comes before adding.`],
  };
});

// M4B: calling a function (quiz 1/4)
const callForm = (F: string) => ({
  prompt: `We wrote the function ${F}(). How do we call it?`,
  correct: `${F}()`, wrong: [`call ${F}`, `def ${F}()`, `${F}:`], mono: true,
  explanation: [`We call a function by its name with round brackets: ${F}(). "def" is only used to write the function.`],
});
const tM4B = factTemplate('M4B', 'Call a function', [callForm('minimum'), callForm('jump'), callForm('restart')]);

// M4C: myMath (practice exam Q8)
const tM4C: TemplateDef = drawnTemplate('M4C', 'A function with an if and a return', 'text', (rng) => (
  { values: { a: int(rng, 2, 6), b: int(rng, 2, 5), c: int(rng, 1, 8) } }
), (v) => {
  const [a, b, c] = [n(v, 'a'), n(v, 'b'), n(v, 'c')];
  const c2 = c < a ? a + 1 : c;
  return {
    prompt: 'What does the actor say? Type a number.', notes: [],
    code: py(['def myMath(a, b, c):', ind(1, 'if c < a:'), ind(2, 'c = a + 1'), ind(1, 'return a * b + c'), 'when started:', ind(1, `say(myMath(${a}, ${b}, ${c}))`)]),
    ...typed(a * b + c2),
    explanation: [
      `a = ${a}, b = ${b}, c = ${c}. c < a is ${c < a ? 'True' : 'False'}${c < a ? `, so c becomes ${a} + 1 = ${c2}` : ', so c stays'}.`,
      `The function returns a * b + c = ${a} * ${b} + ${c2} = ${a * b + c2}.`,
    ],
  };
});

// M4D: return one of two values
const tM4D: TemplateDef = drawnTemplate('M4D', 'A function with two returns', 'single', (rng) => {
  const [P, Q, K, X] = distinct(rng, 4, 1, 20) as [number, number, number, number];
  return { values: { P, Q, K, X } };
}, (v) => {
  const [P, Q, K, X] = [n(v, 'P'), n(v, 'Q'), n(v, 'K'), n(v, 'X')];
  const yes = X > K;
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py(['def check(x):', ind(1, `if x > ${K}:`), ind(2, `return ${P}`), ind(1, 'else:'), ind(2, `return ${Q}`), 'when started:', ind(1, `say(check(${X}))`)]),
    ...single(String(yes ? P : Q), [String(yes ? Q : P), String(X), String(K)]),
    explanation: [`x is ${X}. ${X} > ${K} is ${yes ? 'True' : 'False'}, so the function returns ${yes ? P : Q}.`],
  };
});

// M4E: return
const tM4E = factTemplate('M4E', 'The word that sends a value back', [
  { prompt: 'Which word sends a value back from a function?', correct: 'return', wrong: ['say', 'pass', 'def'], mono: true,
    explanation: ['"return" ends the function and gives the value back to where the function was called.'] },
  { prompt: 'Which line gives the result of a function back to the code that called it?', correct: 'return result', wrong: ['say(result)', 'def result', 'pass result'], mono: true,
    explanation: ['"return result" gives the value back. say only shows it on the stage.'] },
]);

// M4F: f(f(X))
const tM4F: TemplateDef = drawnTemplate('M4F', 'A function called twice', 'text', (rng) => (
  { values: { A: int(rng, 1, 4), X: int(rng, 1, 6) } }
), (v) => {
  const [A, X] = [n(v, 'A'), n(v, 'X')];
  const once = X * 2 + A;
  const twice = once * 2 + A;
  return {
    prompt: 'What does the actor say? Type a number.', notes: [],
    code: py(['def grow(x):', ind(1, `return x * 2 + ${A}`), 'when started:', ind(1, `say(grow(grow(${X})))`)]),
    ...typed(twice),
    explanation: [
      `The inner call runs first: grow(${X}) = ${X} * 2 + ${A} = ${once}.`,
      `Then grow(${once}) = ${once} * 2 + ${A} = ${twice}.`,
    ],
  };
});

// M4G: argument order
const tM4G: TemplateDef = drawnTemplate('M4G', 'The order of the values in a call', 'single', (rng) => {
  const [X, Y] = distinct(rng, 2, 1, 20) as [number, number];
  return { values: { X, Y } };
}, (v) => {
  const [X, Y] = [n(v, 'X'), n(v, 'Y')];
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py(['def f(a, b):', ind(1, 'return a - b'), 'when started:', ind(1, `say(f(${Y}, ${X}))`)]),
    ...numberSingle(Y - X, [X - Y, X + Y, Y]),
    explanation: [`The values go in order: a = ${Y} and b = ${X}. So a - b = ${Y} - ${X} = ${Y - X}.`],
  };
});

// M4H: count = addOne(count) in a loop
const tM4H: TemplateDef = drawnTemplate('M4H', 'A function used in a loop', 'text', (rng) => (
  { values: { S: int(rng, 0, 10), N: int(rng, 2, 6) } }
), (v) => {
  const [S, N] = [n(v, 'S'), n(v, 'N')];
  return {
    prompt: 'What does the actor say? Type a number.', notes: [],
    code: py(['def addOne(c):', ind(1, 'return c + 1'), 'when started:', ind(1, `count = ${S}`), ind(1, `for i in range(${N}):`), ind(2, 'count = addOne(count)'), ind(1, 'say(count)')]),
    ...typed(S + N),
    explanation: [`Each round, count gets 1 more. The loop runs ${N} times: ${S} + ${N} = ${S + N}.`],
  };
});

// M4I: a correct def line
const defForm = (F: string) => ({
  prompt: `Which line correctly starts a function called ${F}?`,
  correct: `def ${F}():`, wrong: [`def ${F}()`, `define ${F}():`, `${F}() def:`], mono: true,
  explanation: [`A function starts with "def", its name, round brackets and a colon: def ${F}():`],
});
const tM4I = factTemplate('M4I', 'Write a def line', [defForm('jump'), defForm('restart'), defForm('minimum')]);

// M4J: the function is never called
const neverForm = (F: string, word: string) => ({
  prompt: `The actor never says "${word}". Why?`,
  code: [`def ${F}():`, ind(1, `say("${word}")`), 'when started:', ind(1, 'score = 0'), ind(1, 'show()')],
  correct: `The function ${F} is never called`,
  wrong: ['"def" must come after "when started:"', 'say needs a number', 'The function needs a return'],
  explanation: [`Writing a function does not run it. "${F}()" must be written under "when started:" to run it.`],
});
const tM4J = factTemplate('M4J', 'Find the mistake: a function', [neverForm('greet', 'Hello'), neverForm('cheer', 'Well done'), neverForm('start', 'Go')]);

// M4K: how many parameters (311 quizzes 3/4, 4/4)
const PARAMS = ['a', 'b', 'c', 'd'];
const NAMES = ['twoThings', 'addThree', 'oneValue', 'compare', 'move4'];
const tM4K: TemplateDef = drawnTemplate('M4K', 'Count the parameters', 'single', (rng) => (
  { values: { F: pick(rng, NAMES), P: int(rng, 1, 4) } }
), (v) => {
  const [F, P] = [s(v, 'F'), n(v, 'P')];
  return {
    prompt: 'How many parameters does this function have?', notes: [],
    code: py([`def ${F}(${PARAMS.slice(0, P).join(', ')}):`, ind(1, `return ${PARAMS.slice(0, P).join(' + ')}`)]),
    ...numberSingle(P, [P + 1, P - 1, 0, 4], (m) => m >= 0 && m <= 5),
    explanation: [`The parameters are the names in the brackets: ${PARAMS.slice(0, P).join(', ')}. That is ${P}. The function's name does not count.`],
  };
});

// M4L: parameter, return value, local variable (311 quiz 3/4)
const TERMS = [
  'A value the function gets when it is called',
  'The value the function gives back',
  'A variable made inside a function, used only there',
  'A function that calls itself',
];
const termForm = (word: string, k: number) => ({
  prompt: `What is a ${word}?`, correct: TERMS[k]!, wrong: TERMS.filter((_, j) => j !== k),
  explanation: [
    'A parameter is a value the function gets: in def f(x):, x is a parameter.',
    'The return value is what the function gives back with "return".',
    'A local variable is made inside the function and can be used only there.',
  ],
});
const tM4L = factTemplate('M4L', 'Parameter, return value, local variable', [termForm('parameter', 0), termForm('return value', 1), termForm('local variable', 2)]);

// M4M: touching(Edge.any) (311 quiz 3/4)
const edgeForm = (act: string, does: string, others: string[]) => ({
  prompt: 'What does the actor do when it reaches the edge of the stage?',
  code: ['def atEdge():', ind(1, 'if (touching(Edge.any)):'), ind(2, 'return True'), ind(1, 'else:'), ind(2, 'return False'), 'when stage.started:', ind(1, 'for i in range(50):'), ind(2, 'move(10)'), ind(2, 'if atEdge():'), ind(3, act)],
  correct: does, wrong: others,
  explanation: ['atEdge() returns True when the actor touches any edge of the stage.', `Then the if runs ${act}.`],
});
const tM4M = factTemplate('M4M', 'A function that checks the edge', [
  edgeForm('turnLeft(180)', 'It turns around', ['It stops at once', 'It hides', 'Nothing, atEdge() is never used']),
  edgeForm('hide()', 'It disappears', ['It turns around', 'It says "Edge"', 'Nothing, atEdge() is never used']),
  edgeForm('say("Edge")', 'It says "Edge"', ['It turns around', 'It disappears', 'Nothing, atEdge() is never used']),
]);

export const m4Templates: TemplateDef[] = [tM4A, tM4B, tM4C, tM4D, tM4E, tM4F, tM4G, tM4H, tM4I, tM4J, tM4K, tM4L, tM4M];
