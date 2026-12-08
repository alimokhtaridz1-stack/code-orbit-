import type { CodeNode, QuestionBody, TemplateDef, Values } from '../../types';
import { block, loopNode } from '../shared';
import {
  drawnTemplate, factTemplate, ind, int, MIX_COURSES, n, pick, py, s, single, typed, VAR_NAMES,
} from './kit';

// ---------- Section 1: Mix basics: blocks, events and code ----------

const blox = (nodes: CodeNode[]) => ({ style: 'blox' as const, scripts: [nodes] });
const ifElse = (text: string, yes: CodeNode[], no: CodeNode[]): CodeNode[] => [
  { kind: 'if', text, body: yes },
  { kind: 'if', text: 'else', body: no },
];
const lines = (...xs: string[]): string => xs.join('\n');

// M1A: the range loop block as code (practice exam Q1)
const tM1A: TemplateDef = drawnTemplate('M1A', 'Range loop block as code', 'single', (rng) => {
  const A = int(rng, 0, 4);
  return { values: { A, B: A + int(rng, 3, 8), V: pick(rng, ['i', 'j', 'k']) } };
}, (v) => {
  const [A, B, V] = [n(v, 'A'), n(v, 'B'), s(v, 'V')];
  const head = `for ${V} in range(${A}, ${B}):`;
  const picked = single(
    lines('when started:', ind(1, head), ind(2, 'pass')),
    [
      lines('when started:', ind(1, head.slice(0, -1)), ind(2, 'pass')),
      lines('when started:', ind(1, head)),
      lines('when started:', head, ind(1, 'pass')),
    ], [], true,
  );
  return {
    prompt: 'Which code does the same as these blocks?',
    notes: [],
    code: blox([block('event', 'When Started'), loopNode(`get each item of range ${A} to ${B} as ${V}`, [])]),
    ...picked,
    explanation: [
      `The block becomes "${head}" under "when started:".`,
      'A line that starts a block of code ends with a colon, and the code inside it moves 4 spaces to the right.',
      'The loop is empty, so it needs "pass" inside it. A loop with nothing inside is an error in Python.',
    ],
  };
});

// M1B: increment block as code
const tM1B: TemplateDef = drawnTemplate('M1B', 'Increment block as code', 'single', (rng) => (
  { values: { V: pick(rng, VAR_NAMES), N: int(rng, 2, 9) } }
), (v) => {
  const [V, N] = [s(v, 'V'), n(v, 'N')];
  return {
    prompt: 'Which line of code does the same as this block?',
    notes: [],
    code: blox([block('variable', `increment ${V} by: ${N}`)]),
    ...single(`${V} += ${N}`, [`${V} =+ ${N}`, `${V}++ ${N}`, `${V} + ${N}`], [], true),
    explanation: [
      `"${V} += ${N}" adds ${N} to ${V}. It is the same as "${V} = ${V} + ${N}".`,
      `"${V} =+ ${N}" sets ${V} to ${N}. "++" is not Python. "${V} + ${N}" works out a number but does not keep it.`,
    ],
  };
});

// M1C: a negative increment as code
const tM1C: TemplateDef = drawnTemplate('M1C', 'Decrement block as code', 'single', (rng) => (
  { values: { V: pick(rng, VAR_NAMES), N: int(rng, 2, 9) } }
), (v) => {
  const [V, N] = [s(v, 'V'), n(v, 'N')];
  return {
    prompt: 'Which line of code does the same as this block?',
    notes: [],
    code: blox([block('variable', `decrement ${V} by: ${N}`)]),
    ...single(`${V} -= ${N}`, [`${V} --= ${N}`, `--${V}`, `${V} =- ${N}`], [], true),
    explanation: [
      `"${V} -= ${N}" takes ${N} away from ${V}. It is the same as "${V} = ${V} - ${N}".`,
      `"${V} =- ${N}" sets ${V} to -${N}. "--=" is not Python, and "--${V}" does not change ${V}.`,
    ],
  };
});

// M1D: random number (quiz 1/4)
const RANDOM_WRONG = ['randomRange(1, 10)', 'let i = random(1, 10)', 'Math.random.random(1, 10)'];
const tM1D = factTemplate('M1D', 'Random number in code', [
  {
    prompt: 'Which command does the same as the "random number" block?', correct: 'randrange(1, 10)', wrong: RANDOM_WRONG, mono: true,
    explanation: ['In Python, randrange gives a random whole number from a range. The other commands do not exist in Python.'],
  },
  {
    prompt: 'We want a random number for our game. Which command gives one in Python?', correct: 'randrange(1, 10)', wrong: RANDOM_WRONG, mono: true,
    explanation: ['randrange gives a random whole number from a range, like the "random number" block.'],
  },
]);

// M1E: list block as code
const tM1E: TemplateDef = drawnTemplate('M1E', 'List block as code', 'single', (rng) => (
  { values: { L: pick(rng, ['list1', 'myList', 'numbers']), a: int(rng, 1, 9), b: int(rng, 10, 19), c: int(rng, 20, 29) } }
), (v) => {
  const L = s(v, 'L');
  const xs = [n(v, 'a'), n(v, 'b'), n(v, 'c')];
  const j = xs.join(', ');
  return {
    prompt: 'Which line of code makes the same list as this block?',
    notes: [],
    code: blox([block('list', `define list ${L} with array of ${xs.join(' ')}`)]),
    ...single(`${L} = [${j}]`, [`create ${L} = [${j}]`, `${L} == [${j}]`, `${L} = [${xs.join(' ')}]`], [], true),
    explanation: [
      `A list in code is written in square brackets, with commas between the items: ${L} = [${j}].`,
      '"==" compares, it does not set. "create" is not a Python word.',
    ],
  };
});

// M1F: show a variable (lesson quizzes)
const tM1F: TemplateDef = drawnTemplate('M1F', 'Show a variable on the stage', 'single', (rng) => (
  { values: { V: pick(rng, VAR_NAMES) } }
), (v) => {
  const V = s(v, 'V');
  return {
    prompt: `We want to see the variable ${V} on the stage. Which command does this?`,
    notes: [],
    ...single(`showVariable(ref ${V})`, [`showVariable(${V})`, `show(ref ${V})`, `showVariable[ref ${V}]`], [], true),
    explanation: [`showVariable(ref ${V}) shows the variable on the stage. It needs round brackets and the word ref.`],
  };
});

// M1G: say block as code
const WORDS = ['Hello', 'Go', 'Well done', 'Ready', 'Win'];
const tM1G: TemplateDef = drawnTemplate('M1G', 'Say block as code', 'single', (rng) => ({ values: { W: pick(rng, WORDS) } }), (v) => {
  const W = s(v, 'W');
  return {
    prompt: 'Which line of code does the same as this block?',
    notes: [],
    code: blox([block('wait', `say ${W}`)]),
    ...single(`say("${W}")`, [`say ${W}`, `say("${W}"`, `Say = "${W}"`], [], true),
    explanation: [`Commands in code have round brackets. Text goes in quote marks: say("${W}").`],
  };
});

// M1H: how many times a range loop runs
const tM1H: TemplateDef = drawnTemplate('M1H', 'How many times a range loop runs', 'text', (rng) => {
  const A = int(rng, 1, 6);
  return { values: { A, B: A + int(rng, 2, 9) } };
}, (v) => {
  const [A, B] = [n(v, 'A'), n(v, 'B')];
  return {
    prompt: 'How many times does the actor say something? Type a number.',
    notes: [],
    code: py(['when started:', ind(1, `for i in range(${A}, ${B}):`), ind(2, 'say(i)')]),
    ...typed(B - A),
    explanation: [
      `range(${A}, ${B}) starts at ${A} and stops before ${B}: ${A} to ${B - 1}.`,
      `That is ${B} - ${A} = ${B - A} numbers, so the actor says something ${B - A} times.`,
    ],
  };
});

// M1I: if/else block as code
const tM1I: TemplateDef = drawnTemplate('M1I', 'If-else block as code', 'single', (rng) => (
  { values: { V: pick(rng, ['score', 'points', 'coins']), N: int(rng, 3, 15) } }
), (v) => {
  const [V, N] = [s(v, 'V'), n(v, 'N')];
  const right = lines(`if ${V} > ${N}:`, ind(1, 'say("Win")'), 'else:', ind(1, 'say("Try again")'));
  return {
    prompt: 'Which code does the same as these blocks?',
    notes: [],
    code: blox(ifElse(`if ${V} > ${N} then`, [block('wait', 'say Win')], [block('wait', 'say Try again')])),
    ...single(right, [
      lines(`if ${V} > ${N}`, ind(1, 'say("Win")'), 'else', ind(1, 'say("Try again")')),
      lines(`if ${V} > ${N}:`, 'say("Win")', 'else:', 'say("Try again")'),
      lines(`if ${V} > ${N}:`, ind(1, 'say("Win")'), ind(1, 'else:'), ind(2, 'say("Try again")')),
    ], [], true),
    explanation: [
      '"if" and "else" lines end with a colon.',
      'The code inside each part moves 4 spaces to the right. "else" lines up with its "if".',
    ],
  };
});

// M1J: pass (practice exam Q1)
const PASS_WRONG = ['skip', 'empty', 'stop'];
const tM1J = factTemplate('M1J', 'The word for an empty block', [
  {
    prompt: 'This loop has nothing to do yet. Which word must we write inside it?', code: ['when started:', ind(1, 'for i in range(2, 10):'), ind(2, '# nothing here yet')],
    correct: 'pass', wrong: PASS_WRONG, mono: true,
    explanation: ['A loop cannot be empty in Python. "pass" means "do nothing", so the code can run.'],
  },
  {
    prompt: 'This if has nothing to do yet. Which word must we write inside it?', code: ['when started:', ind(1, 'if 3 > 2:'), ind(2, '# nothing here yet')],
    correct: 'pass', wrong: PASS_WRONG, mono: true,
    explanation: ['An if cannot be empty in Python. "pass" means "do nothing", so the code can run.'],
  },
]);

// M1K: which line has a mistake
type Slip = 'equals' | 'colon-if' | 'colon-for';
const tM1K: TemplateDef = drawnTemplate('M1K', 'Find the line with a mistake', 'single', (rng) => (
  { values: { V: pick(rng, ['a', 'num', 'score']), N: int(rng, 2, 9), slip: pick(rng, ['equals', 'colon-if', 'colon-for'] as const) } }
), (v) => {
  const [V, N, slip] = [s(v, 'V'), n(v, 'N'), s(v, 'slip') as Slip];
  const code = [
    'when started:',
    ind(1, `${V} = 0`),
    ind(1, slip === 'colon-for' ? `for i in range(${N})` : `for i in range(${N}):`),
    ind(2, `${V} += 1`),
    ind(1, slip === 'equals' ? `if ${V} = ${N}:` : slip === 'colon-if' ? `if ${V} == ${N}` : `if ${V} == ${N}:`),
    ind(2, 'say("Done")'),
  ];
  const bad = slip === 'colon-for' ? 3 : 5;
  const why = slip === 'equals'
    ? `Line 5 uses "=" to compare. "=" sets a variable; to compare we use "==".`
    : slip === 'colon-if' ? 'Line 5 starts an if, so it must end with a colon.' : 'Line 3 starts a loop, so it must end with a colon.';
  return {
    prompt: 'Which line has a mistake?',
    notes: ['The lines are numbered on the left.'],
    code: py(code),
    ...single(`Line ${bad}`, [2, 3, 4, 5, 6].filter((x) => x !== bad).map((x) => `Line ${x}`)),
    explanation: [why],
  };
});

// M1L: set and change a variable, then say it
const tM1L: TemplateDef = drawnTemplate('M1L', 'Set and change a variable', 'text', (rng) => {
  const A = int(rng, 2, 12);
  const B = int(rng, 2, 9);
  const C = int(rng, 1, 9);
  return A + B - C >= 0 && C !== B ? { values: { V: pick(rng, VAR_NAMES), A, B, C } } : null;
}, (v) => {
  const [V, A, B, C] = [s(v, 'V'), n(v, 'A'), n(v, 'B'), n(v, 'C')];
  return {
    prompt: 'What does the actor say? Type a number.',
    notes: [],
    code: py(['when started:', ind(1, `${V} = ${A}`), ind(1, `${V} += ${B}`), ind(1, `${V} -= ${C}`), ind(1, `say(${V})`)]),
    ...typed(A + B - C),
    explanation: [`${V} starts at ${A}. Adding ${B} makes ${A + B}. Taking away ${C} makes ${A + B - C}.`],
  };
});

// M1M: not a starting event (311 quiz 1/4)
const EVENTS = ['when stage.started:', 'when cloned:', 'when stage.keyPressed("space"):'];
const tM1M = factTemplate('M1M', 'Which is not a starting event', [
  { prompt: 'Which one is NOT a starting event?', correct: 'setPosition(0, 0)', wrong: EVENTS, mono: true,
    explanation: ['Starting events begin with "when" and end with a colon. setPosition(0, 0) is a command that moves the actor.'] },
  { prompt: 'Which one is NOT a starting event?', correct: 'show()', wrong: EVENTS, mono: true,
    explanation: ['Starting events begin with "when" and end with a colon. show() is a command that makes the actor appear.'] },
  { prompt: 'Which one is NOT a starting event?', correct: 'move(100)', wrong: EVENTS, mono: true,
    explanation: ['Starting events begin with "when" and end with a colon. move(100) is a command that moves the actor.'] },
]);

// M1N: colon at the end of a starting event (311 quiz 1/4)
const tM1N = factTemplate('M1N', 'The end of a starting event', [
  { prompt: 'What do we need at the end of each starting event in code?', correct: ':', wrong: [';', '.', '()'], mono: true,
    explanation: ['A starting event, like "when started:", ends with a colon. The code under it moves 4 spaces to the right.'] },
  { prompt: 'Which sign is missing at the end of this line?  when stage.started', correct: ':', wrong: [';', '.', '()'], mono: true,
    explanation: ['Starting events end with a colon: "when stage.started:".'] },
]);

// M1O: syntax error or semantic error (311 quiz 1/4)
const ERROR_KINDS = ['Syntax error', 'Semantic error', 'No error', 'Both'];
const errorForm = (what: string, syntax: boolean) => ({
  prompt: `What kind of error is this? ${what}`,
  correct: syntax ? 'Syntax error' : 'Semantic error',
  wrong: ERROR_KINDS.filter((k) => k !== (syntax ? 'Syntax error' : 'Semantic error')),
  explanation: [
    'A syntax error is a mistake in how the code is written, so the program cannot run.',
    'A semantic error means the code runs, but it does something different from what we wanted.',
  ],
});
const tM1O = factTemplate('M1O', 'Syntax error or semantic error', [
  errorForm('A colon is missing at the end of "for i in range(5)".', true),
  errorForm('We wanted the actor to go right, but it goes left.', false),
  errorForm('A closing bracket is missing: say("Hello"', true),
  errorForm('The score should go up by 1, but the code adds 2.', false),
]);

// M1P: direction 0 is up (311 quiz 1/4)
const tM1P = factTemplate('M1P', 'Which direction goes up', [
  { prompt: 'Which direction goes upwards?', correct: '0', wrong: ['90', '180', '270'],
    explanation: ['In Scoolcode, direction 0 points up. 180 points the other way, down.'] },
  { prompt: 'Our actor should face up. Which direction do we set?', correct: '0', wrong: ['90', '180', '-90'],
    explanation: ['In Scoolcode, direction 0 points up. 180 points the other way, down.'] },
]);

// M1Q: show() (311 quiz 2/4)
const tM1Q = factTemplate('M1Q', 'Make the actor appear', [
  { prompt: 'We want our actor to appear. Which command do we use?', correct: 'show()', wrong: ['hide()', 'appear()', 'say("appear")'], mono: true,
    explanation: ['show() makes the actor appear. hide() makes it disappear.'] },
  { prompt: 'Our actor is hidden. Which command makes it appear again?', correct: 'show()', wrong: ['hide()', 'visible()', 'showVariable(ref actor)'], mono: true,
    explanation: ['show() makes the actor appear again.'] },
]);

// M1R: a pen loop draws a shape (311 quiz 2/4)
const SHAPES: Record<number, string> = { 3: 'A triangle', 4: 'A square', 5: 'A pentagon (5 sides)', 6: 'A hexagon (6 sides)' };
function penShape(N: number): QuestionBody {
  const others = [3, 4, 5, 6].filter((x) => x !== N).map((x) => SHAPES[x]!);
  return {
    prompt: 'What do we draw with this code?',
    notes: [],
    code: py(['when stage.started:', ind(1, 'pen.down()'), ind(1, `for i in range(${N}):`), ind(2, 'move(100)'), ind(2, `turnLeft(360 / ${N})`)]),
    ...single(SHAPES[N]!, [others[0]!, 'A straight line', others[1]!]),
    explanation: [
      `The loop runs ${N} times. Each time the actor draws a line of 100 and turns ${360 / N} degrees.`,
      `${N} equal lines with equal turns that add up to 360 make ${SHAPES[N]!.toLowerCase()}.`,
    ],
  };
}
const tM1R: TemplateDef = {
  id: 'M1R', version: 1, title: 'Shape drawn by a pen loop', answerType: 'single', courseIds: MIX_COURSES, ranges: {}, usesWords: false,
  fields: () => ({ N: [3, 4, 5, 6] }),
  isValid: () => true,
  build: (v: Values) => penShape(n(v, 'N')),
};

export const m1Templates: TemplateDef[] = [
  tM1A, tM1B, tM1C, tM1D, tM1E, tM1F, tM1G, tM1H, tM1I, tM1J, tM1K, tM1L, tM1M, tM1N, tM1O, tM1P, tM1Q, tM1R,
];

