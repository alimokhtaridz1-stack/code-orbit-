import { makeChoices } from '../choices';
import { shuffle } from '../random';
import type { CodeNode, QuestionBody, Rng, TemplateDef, Values } from '../types';
import { block, COURSES, counted, loopNode, nearbyNumbers, num, POSITION_STEP, numberChoices, numberFields, rule, timesText } from './shared';

// ---------- One-step questions in the style of the lesson quizzes ----------

const at = (x: number, y: number): string => `x = ${x}, y = ${y}`;
const ifElse = (text: string, yes: CodeNode[], no: CodeNode[]): CodeNode[] => [
  { kind: 'if', text, body: yes },
  { kind: 'if', text: 'else', body: no },
];
const isWhole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);
const STAGE_NOTE = 'The stage is 640 wide and 360 high: x goes from -320 to 320 and y from -180 to 180.';

// 12A: which corner the actor is near

const rules12A = { X: rule(-300, 300, 50, 'Position X'), Y: rule(-150, 150, 30, 'Position Y') };
const CORNERS = ['top right', 'top left', 'bottom right', 'bottom left'] as const;
const cornerText = (c: string): string => `Near the ${c} corner`;

const t12A: TemplateDef = {
  id: '12A', version: 1, title: 'Which corner is the actor near', answerType: 'single',
  courseIds: COURSES, ranges: rules12A, usesWords: false,
  fields: (p) => numberFields(rules12A, p),
  // Clearly in a corner: at least 200 from the middle sideways and 120 up or down.
  isValid: (v) => Math.abs(num(v, 'X')) >= 200 && Math.abs(num(v, 'X')) <= 320 && Math.abs(num(v, 'Y')) >= 120 && Math.abs(num(v, 'Y')) <= 180,
  build: (v) => {
    const [X, Y] = [num(v, 'X'), num(v, 'Y')];
    const corner = `${Y > 0 ? 'top' : 'bottom'} ${X > 0 ? 'right' : 'left'}`;
    const { choices, correctId } = makeChoices(cornerText(corner), CORNERS.filter((c) => c !== corner).map(cornerText), []);
    return {
      prompt: 'Which corner of the stage is the actor near when the code has finished?',
      notes: ['The middle of the stage is x = 0, y = 0. X goes right and Y goes up.'],
      code: { style: 'blox', scripts: [[block('event', 'When Started'), block('motion', `go to X: ${X} Y: ${Y}`)]] },
      choices,
      key: { type: 'single', choiceId: correctId },
      explanation: [
        `x is ${X}, which is ${X > 0 ? 'more' : 'less'} than 0, so the actor is on the ${X > 0 ? 'right' : 'left'}.`,
        `y is ${Y}, which is ${Y > 0 ? 'more' : 'less'} than 0, so the actor is at the ${Y > 0 ? 'top' : 'bottom'}.`,
        `So the actor is near the ${corner} corner.`,
      ],
    };
  },
};

// 12B: where the actor is after some clicks

const rules12B = {
  X: rule(-60, 60, 20, 'Start X'),
  Y: rule(-60, 60, 30, 'Start Y'),
  N: rule(1, 3, 1, 'Clicks N'),
  D: rule(10, 30, 10, 'Change of Y (D)'),
};

function clicked(X: number, Y: number, D: number, n: number): { x: number; y: number } {
  return { x: X * 2 ** n, y: Y + n * D };
}

const t12B: TemplateDef = {
  id: '12B', version: 1, title: 'Click the actor', answerType: 'single',
  courseIds: COURSES, ranges: rules12B, usesWords: false,
  fields: (p) => numberFields(rules12B, p),
  // The actor stays on the stage after every click.
  isValid: (v) => num(v, 'X') !== 0 && isWhole(num(v, 'N')) && num(v, 'N') >= 1 && num(v, 'D') > 0
    && Math.abs(num(v, 'X') * 2 ** num(v, 'N')) <= 320 && Math.abs(num(v, 'Y') + num(v, 'N') * num(v, 'D')) <= 180,
  build: (v) => {
    const [X, Y, N, D] = [num(v, 'X'), num(v, 'Y'), num(v, 'N'), num(v, 'D')];
    const answer = clicked(X, Y, D, N);
    const text = (s: { x: number; y: number }): string => at(s.x, s.y);
    const lines = Array.from({ length: N }, (_, i) => {
      const s = clicked(X, Y, D, i + 1);
      return `Click ${i + 1}: x doubles and y goes up by ${D}. The actor is now at ${text(s)}.`;
    });
    const { choices, correctId } = makeChoices(
      text(answer),
      [clicked(X, Y, D, N - 1), clicked(X, Y, D, N + 1), { x: X + 2 * N, y: Y + N * D }, { x: answer.x, y: Y + D }].map(text),
      nearbyNumbers(answer.y, () => true, POSITION_STEP).map((y) => at(answer.x, y)),
    );
    return {
      prompt: `The program is started, then the actor is clicked ${N === 1 ? 'once' : counted(N, 'time')}. Where is the actor then?`,
      notes: [STAGE_NOTE],
      code: {
        style: 'blox',
        scripts: [
          [block('event', 'When Started'), block('motion', `go to X: ${X} Y: ${Y}`)],
          [
            block('event', 'When This Actor Clicked'),
            block('motion', 'set X position to X position * 2'),
            block('motion', `increment Y position by: ${D}`),
          ],
        ],
      },
      choices,
      key: { type: 'single', choiceId: correctId },
      explanation: [
        `The actor starts at ${at(X, Y)}.`,
        ...lines,
        `So the actor is at ${text(answer)}.`,
      ],
    };
  },
};

// 12C and 12D: lists, counted from 1

const rules12C = { L: rule(4, 6, 1, 'List length L'), K: rule(1, 6, 1, 'Item number K') };
const rules12D = { L: rule(4, 6, 1, 'List length L'), D: rule(1, 5, 1, 'Deleted item D'), P: rule(2, 6, 1, 'Position P') };
const MAX_ITEM = 20;

/** L different numbers from 1 to 20. */
function expandList(v: Values, rng: Rng): Values {
  const L = num(v, 'L');
  if (!isWhole(L) || L < 1 || L > MAX_ITEM) return v;
  const list = shuffle(Array.from({ length: MAX_ITEM }, (_, i) => i + 1), rng).slice(0, L);
  return { ...v, list };
}

function validList(v: Values): boolean {
  const L = num(v, 'L');
  if (!isWhole(L) || L < 2) return false;
  if (v.list === undefined) return true;
  const list: unknown = v.list;
  return Array.isArray(list) && list.length === L && (list as unknown[]).every((n) => isWhole(n) && n >= 1 && n <= MAX_ITEM)
    && new Set(list).size === L;
}

const listCode = (list: number[], extra: CodeNode[] = []): CodeNode[] => [
  block('event', 'When Started'),
  block('list', 'set myList to array of'),
  ...list.map((n) => block('list', `add ${n} to myList as last`)),
  ...extra,
];

const t12C: TemplateDef = {
  id: '12C', version: 1, title: 'Find an item in a list', answerType: 'single',
  courseIds: COURSES, ranges: rules12C, usesWords: false,
  fields: (p) => numberFields(rules12C, p),
  isValid: (v) => validList(v) && isWhole(num(v, 'K')) && num(v, 'K') >= 1 && num(v, 'K') <= num(v, 'L'),
  expand: expandList,
  build: (v) => {
    const list = v.list as number[];
    const K = num(v, 'K');
    const item = list[K - 1]!;
    const { choices, correctId } = makeChoices(
      String(item),
      [list[K - 2], list[K], K, list[K + 1]].filter((n): n is number => n !== undefined).map(String),
      list.map(String).concat(nearbyNumbers(item, (n) => n >= 0).map(String)),
    );
    return {
      prompt: `What is item ${K} of myList when the code has finished?`,
      notes: ['Items are counted from 1: item 1 is the first item.'],
      code: { style: 'blox', scripts: [listCode(list)] },
      choices,
      key: { type: 'single', choiceId: correctId },
      explanation: [
        `myList is: ${list.join(', ')}.`,
        `Counting from 1, item ${K} is ${item}.`,
        `So the answer is ${item}.`,
      ],
    };
  },
};

const t12D: TemplateDef = {
  id: '12D', version: 1, title: 'Delete an item from a list', answerType: 'single',
  courseIds: COURSES, ranges: rules12D, usesWords: false,
  fields: (p) => numberFields(rules12D, p),
  isValid: (v) => {
    const [L, D, P] = [num(v, 'L'), num(v, 'D'), num(v, 'P')];
    return validList(v) && isWhole(D) && isWhole(P) && D >= 1 && D < P && P <= L;
  },
  expand: expandList,
  build: (v) => {
    const list = v.list as number[];
    const [D, P] = [num(v, 'D'), num(v, 'P')];
    const value = list[P - 1]!;
    const after = list.filter((_, i) => i !== D - 1);
    const answer = P - 1;
    const { choices, correctId } = numberChoices(answer, [P, P + 1, D], (n) => n >= 1);
    return {
      prompt: `After the code has finished, which item of myList is ${value}?`,
      notes: ['Items are counted from 1: item 1 is the first item.'],
      code: { style: 'blox', scripts: [listCode(list, [block('list', `delete item ${D} of myList`)])] },
      choices,
      key: { type: 'single', choiceId: correctId },
      explanation: [
        `Before the delete, myList is: ${list.join(', ')}. ${value} is item ${P}.`,
        `Item ${D} (${list[D - 1]}) is deleted, so every item after it moves one place forward.`,
        `Now myList is: ${after.join(', ')}.`,
        `So ${value} is item ${answer}.`,
      ],
    };
  },
};

// 12E: clones made in two loops

const rules12E = { A: rule(2, 4, 1, 'Outer rounds A'), B: rule(2, 5, 1, 'Inner rounds B') };

const t12E: TemplateDef = {
  id: '12E', version: 1, title: 'Clones from two loops', answerType: 'single',
  courseIds: COURSES, ranges: rules12E, usesWords: false,
  fields: (p) => numberFields(rules12E, p),
  isValid: (v) => isWhole(num(v, 'A')) && isWhole(num(v, 'B')) && num(v, 'A') >= 1 && num(v, 'B') >= 1,
  build: (v) => {
    const [A, B] = [num(v, 'A'), num(v, 'B')];
    const answer = A * B;
    const { choices, correctId } = numberChoices(answer, [A + B, answer + 1, B], (n) => n >= 0);
    return {
      prompt: 'How many clones are made when the program is started?',
      notes: ['Only the original actor runs this code.'],
      code: {
        style: 'blox',
        scripts: [[
          block('event', 'When Started'),
          loopNode(`repeat ${timesText(A)}`, [loopNode(`repeat ${timesText(B)}`, [block('clone', 'create clone of: self')])]),
        ]],
      },
      choices,
      key: { type: 'single', choiceId: correctId },
      explanation: [
        `The inner loop makes ${counted(B, 'clone')} each time it runs.`,
        `The outer loop runs it ${timesText(A)}, so ${A} times ${B} is ${answer}.`,
        `So ${answer} clones are made.`,
      ],
    };
  },
};

// 12F: what number a clone says

const rules12F = { N: rule(2, 6, 1, 'Clones N') };

const t12F: TemplateDef = {
  id: '12F', version: 1, title: 'What clone id says', answerType: 'single',
  courseIds: COURSES, ranges: rules12F, usesWords: false,
  fields: (p) => ({ ...numberFields(rules12F, p), who: ['original', 'last'] }),
  isValid: (v) => isWhole(num(v, 'N')) && num(v, 'N') >= 2 && (v.who === 'original' || v.who === 'last'),
  build: (v) => {
    const N = num(v, 'N');
    const original = v.who === 'original';
    const answer = original ? 0 : N;
    const { choices, correctId } = numberChoices(answer, original ? [1, N, N + 1] : [N - 1, N + 1, 0], (n) => n >= 0, JSON.stringify(v));
    return {
      prompt: original ? 'What number does the original actor say?' : 'What number does the last clone say?',
      notes: ['The last clone is the one made last.'],
      code: {
        style: 'blox',
        scripts: [
          [
            block('event', 'When Started'),
            block('wait', 'say clone id'),
            loopNode(`repeat ${timesText(N)}`, [block('clone', 'create clone of: self')]),
          ],
          [block('event', 'When I Start as a Clone'), block('wait', 'say clone id')],
        ],
      },
      choices,
      key: { type: 'single', choiceId: correctId },
      explanation: [
        'clone id is 0 for the original actor. The clones get 1, 2, 3 ... in the order they are made.',
        original
          ? 'The original actor runs When Started, so it says its own clone id, which is 0.'
          : `The loop makes ${counted(N, 'clone')}, so the last clone is clone ${N}. It runs When I Start as a Clone and says ${N}.`,
        `So the answer is ${answer}.`,
      ],
    };
  },
};

// 12G: clones never run When Started

const rules12G = { N: rule(2, 5, 1, 'Clones N') };

const t12G: TemplateDef = {
  id: '12G', version: 1, title: 'Who runs When Started', answerType: 'single',
  courseIds: COURSES, ranges: rules12G, usesWords: false,
  fields: (p) => ({ ...numberFields(rules12G, p), ask: ['started', 'clone'] }),
  isValid: (v) => isWhole(num(v, 'N')) && num(v, 'N') >= 2 && (v.ask === 'started' || v.ask === 'clone'),
  build: (v) => {
    const N = num(v, 'N');
    const started = v.ask === 'started';
    const answer = started ? 1 : N;
    const { choices, correctId } = numberChoices(answer, started ? [N, N + 1, 0] : [N + 1, 1, N - 1], (n) => n >= 0);
    return {
      prompt: started ? 'How many actors say "Hello"?' : 'How many actors say "Hi"?',
      notes: [],
      code: {
        style: 'blox',
        scripts: [
          [
            block('event', 'When Started'),
            block('wait', 'say Hello'),
            loopNode(`repeat ${timesText(N)}`, [block('clone', 'create clone of: self')]),
          ],
          [block('event', 'When I Start as a Clone'), block('wait', 'say Hi')],
        ],
      },
      choices,
      key: { type: 'single', choiceId: correctId },
      explanation: [
        'Only the original actor runs When Started. A clone never runs it.',
        `The loop makes ${counted(N, 'clone')}, and each clone runs When I Start as a Clone.`,
        started ? 'So only 1 actor says "Hello".' : `So ${N} actors say "Hi".`,
      ],
    };
  },
};

// 12H: broadcast, or broadcast and wait

const rules12H = { W: rule(1, 5, 1, 'Wait W (seconds)') };

const t12H: TemplateDef = {
  id: '12H', version: 1, title: 'Broadcast and wait', answerType: 'single',
  courseIds: COURSES, ranges: rules12H, usesWords: false,
  fields: (p) => ({ ...numberFields(rules12H, p), wait: [true, false] }),
  isValid: (v) => isWhole(num(v, 'W')) && num(v, 'W') >= 1 && typeof v.wait === 'boolean',
  build: (v) => {
    const W = num(v, 'W');
    const andWait = v.wait === true;
    const answer = andWait ? W : 0;
    const { choices, correctId } = numberChoices(answer, andWait ? [0, W + 1, 1] : [W, 1, W + 1], (n) => n >= 0, JSON.stringify(v));
    return {
      prompt: 'How many seconds after the start does the cat say "Done"?',
      notes: ['The first script is the cat\'s. The second script is the dog\'s. Saying something takes no time.'],
      code: {
        style: 'blox',
        scripts: [
          [block('event', 'When Started'), block('signal', andWait ? 'broadcast go and wait' : 'broadcast go'), block('wait', 'say Done')],
          [block('event', 'When I Receive go'), block('wait', `wait ${counted(W, 'second')}`), block('wait', 'say Ready')],
        ],
      },
      choices,
      key: { type: 'single', choiceId: correctId },
      explanation: andWait
        ? [
          '"broadcast go and wait" starts the dog\'s code, then waits until that code has finished.',
          `The dog's code waits ${counted(W, 'second')}, so the cat waits ${counted(W, 'second')} too.`,
          `So the cat says "Done" after ${counted(W, 'second')}.`,
        ]
        : [
          '"broadcast go" starts the dog\'s code and does not wait for it.',
          'The cat goes on at once.',
          'So the cat says "Done" after 0 seconds.',
        ],
    };
  },
};

// 12I and 12J: an if with two messages

/**
 * Three shapes, so that each of the 4 choices can be right:
 * - else: if ... then say A, else say B;
 * - after: if ... then say A, and say B after the if (it always runs);
 * - only: if ... then say A, and nothing else.
 */
const SHAPES = ['else', 'after', 'only'] as const;
type Shape = (typeof SHAPES)[number];

function ifQuestion(
  condition: string, holds: boolean, yes: string, no: string, before: CodeNode[], why: string, shape: Shape,
): QuestionBody {
  const says = (m: string): string => `It says "${m}"`;
  const both = `It says "${yes}", then "${no}"`;
  const nothing = 'It says nothing';
  const correct = shape === 'else' ? says(holds ? yes : no)
    : shape === 'after' ? (holds ? both : says(no))
      : (holds ? says(yes) : nothing);
  const all = [says(yes), says(no), nothing, both];
  const { choices, correctId } = makeChoices(correct, all.filter((c) => c !== correct), []);
  const ifNodes = shape === 'else'
    ? ifElse(`if ${condition} then`, [block('wait', `say ${yes}`)], [block('wait', `say ${no}`)])
    : [{ kind: 'if' as const, text: `if ${condition} then`, body: [block('wait', `say ${yes}`)] }, ...(shape === 'after' ? [block('wait', `say ${no}`)] : [])];
  const runs = shape === 'else'
    ? `The condition is ${holds}, so only the ${holds ? 'first' : '"else"'} part runs.`
    : `The condition is ${holds}, so the inside of the if ${holds ? 'runs' : 'does not run'}.`
      + (shape === 'after' ? ` "say ${no}" is after the if, so it always runs.` : '');
  return {
    prompt: 'What does the actor say?',
    notes: [],
    code: { style: 'blox', scripts: [[block('event', 'When Started'), ...before, ...ifNodes]] },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [why, runs, `So the answer is: ${correct}.`],
  };
}

const validShape = (v: Values): boolean => SHAPES.includes(v.shape as Shape);

const rules12I = { A: rule(10, 30, 1, 'Number A'), B: rule(2, 5, 1, 'Divide by B') };

const t12I: TemplateDef = {
  id: '12I', version: 1, title: 'Remainder with mod', answerType: 'single',
  courseIds: COURSES, ranges: rules12I, usesWords: false,
  fields: (p) => ({ ...numberFields(rules12I, p), shape: [...SHAPES] }),
  isValid: (v) => isWhole(num(v, 'A')) && isWhole(num(v, 'B')) && num(v, 'B') >= 2 && validShape(v),
  build: (v) => {
    const [A, B] = [num(v, 'A'), num(v, 'B')];
    const r = A % B;
    return ifQuestion(
      `${A} mod ${B} = 0`, r === 0, 'No remainder', 'Remainder', [],
      `${A} mod ${B} is what is left after dividing ${A} by ${B}, which is ${r}.`, v.shape as Shape,
    );
  },
};

const rules12J = { A: rule(1, 9, 1, 'Value of a'), B: rule(1, 9, 1, 'Value of b'), C: rule(5, 12, 1, 'Value of c') };

const t12J: TemplateDef = {
  id: '12J', version: 1, title: 'Add two values in an if', answerType: 'single',
  courseIds: COURSES, ranges: rules12J, usesWords: false,
  fields: (p) => ({ ...numberFields(rules12J, p), shape: [...SHAPES] }),
  // a + b is c, one more or one less: about 1 in 3 is true.
  isValid: (v) => ['A', 'B', 'C'].every((n) => isWhole(num(v, n))) && Math.abs(num(v, 'A') + num(v, 'B') - num(v, 'C')) <= 1 && validShape(v),
  build: (v) => {
    const [A, B, C] = [num(v, 'A'), num(v, 'B'), num(v, 'C')];
    return ifQuestion(
      'value of a + value of b = value of c', A + B === C, 'Yes', 'No',
      [block('variable', `set a to ${A}`), block('variable', `set b to ${B}`), block('variable', `set c to ${C}`)],
      `a + b is ${A} + ${B}, which is ${A + B}, and c is ${C}.`, v.shape as Shape,
    );
  },
};

export const extraTemplates: TemplateDef[] = [t12A, t12B, t12C, t12D, t12E, t12F, t12G, t12H, t12I, t12J];
