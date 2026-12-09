import { makeChoices } from '../choices';
import type { CodeNode, QuestionBody, TemplateDef, Values } from '../types';
import {
  block, COURSES, loopNode, nearbyNumbers, num, numberChoices, numberFields, POSITION_STEP, roundsText, rule, timesText,
} from './shared';

// ---------- Section 3: variables and nested loops ----------

/** One thing an outer round does: add an amount, or run the inner loop that adds an amount each time. */
type Action = { add: number } | { inner: number; add: number };

const innerAdd = (times: number, add: number): Action => ({ inner: times, add });

function actionNode(a: Action): CodeNode {
  const add = block('variable', a.add < 0 ? `decrement total by: ${-a.add}` : `increment total by: ${a.add}`);
  return 'inner' in a ? loopNode(`repeat ${timesText(a.inner)}`, [add]) : add;
}

function actionText(a: Action): string {
  if (!('inner' in a)) return a.add >= 0 ? `adds ${a.add}` : `takes away ${-a.add}`;
  return `the inner loop adds ${a.add} ${timesText(a.inner)}, which is ${a.inner * a.add}`;
}

const actionAmount = (a: Action): number => ('inner' in a ? a.inner * a.add : a.add);

function nestedQuestion(
  outer: number,
  start: number,
  actions: Action[],
  mistakes: (answer: number) => number[],
): QuestionBody {
  let total = start;
  const roundLines: string[] = [];
  for (let round = 1; round <= outer; round++) {
    for (const a of actions) total += actionAmount(a);
    roundLines.push(`Outer round ${round}: ${actions.map(actionText).join(', then ')}. Now total is ${total}.`);
  }
  const { choices, correctId } = numberChoices(total, mistakes(total), (n) => n >= 0);
  return {
    prompt: 'What is the value of total when the code has finished?',
    notes: [],
    code: {
      style: 'blox',
      scripts: [[
        block('event', 'When Started'),
        block('variable', `set total to ${start}`),
        loopNode(`repeat ${timesText(outer)}`, actions.map(actionNode)),
      ]],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `total starts at ${start}.`,
      `The outer loop runs ${timesText(outer)}.`,
      ...roundLines,
      `So the final value of total is ${total}.`,
    ],
  };
}

const baseRules = {
  A: rule(2, 4, 1, 'Outer rounds A'),
  B: rule(2, 4, 1, 'Inner rounds B'),
  C: rule(0, 20, 1, 'Start value C'),
};
const rules3A = baseRules;
const rules3B = { ...baseRules, P: rule(1, 5, 1, 'Outer increase P'), Q: rule(1, 5, 1, 'Inner increase Q') };
const rules3C = { ...baseRules, P: rule(1, 3, 1, 'Outer decrease P'), Q: rule(2, 5, 1, 'Inner increase Q') };

const nestedValid = (v: Values): boolean => num(v, 'A') >= 1 && num(v, 'B') >= 1 && num(v, 'C') >= 0;

const t3A: TemplateDef = {
  id: '3A', version: 1, title: 'Nested loops: add the inner count', answerType: 'single',
  courseIds: COURSES, ranges: rules3A, usesWords: false,
  fields: (p) => numberFields(rules3A, p),
  isValid: nestedValid,
  build: (v) => {
    const [A, B, C] = [num(v, 'A'), num(v, 'B'), num(v, 'C')];
    return nestedQuestion(A, C, [innerAdd(B, B)], () => [C + A * B, C + B * B, C + A * B * (B - 1)]);
  },
};

const t3B: TemplateDef = {
  id: '3B', version: 1, title: 'Nested loops: two amounts', answerType: 'single',
  courseIds: COURSES, ranges: rules3B, usesWords: false,
  fields: (p) => numberFields(rules3B, p),
  isValid: (v) => nestedValid(v) && num(v, 'P') >= 1 && num(v, 'Q') >= 1,
  build: (v) => {
    const [A, B, C, P, Q] = [num(v, 'A'), num(v, 'B'), num(v, 'C'), num(v, 'P'), num(v, 'Q')];
    return nestedQuestion(A, C, [{ add: P }, innerAdd(B, Q)], () => [
      C + A * (P + Q),
      C + P + A * B * Q,
      C + (A - 1) * (P + B * Q),
    ]);
  },
};

const t3C: TemplateDef = {
  id: '3C', version: 1, title: 'Nested loops: take away', answerType: 'single',
  courseIds: COURSES, ranges: rules3C, usesWords: false,
  fields: (p) => numberFields(rules3C, p),
  // The answer must stay above 0 so that every choice can be a whole number from 0 up.
  isValid: (v) => nestedValid(v) && num(v, 'P') >= 1 && num(v, 'Q') >= 1 && num(v, 'B') * num(v, 'Q') > num(v, 'P'),
  build: (v) => {
    const [A, B, C, P, Q] = [num(v, 'A'), num(v, 'B'), num(v, 'C'), num(v, 'P'), num(v, 'Q')];
    return nestedQuestion(A, C, [innerAdd(B, Q), { add: -P }], () => [
      C + A * (Q - P),
      C + A * B * Q - P,
      C + A * B * Q,
    ]);
  },
};

// The same idea with smaller loops and numbers.

const rules3D = { A: rule(2, 3, 1, 'Outer rounds A'), B: rule(2, 4, 1, 'Inner rounds B') };
const rules3E = { A: rule(2, 3, 1, 'Outer rounds A'), B: rule(2, 2, 1, 'Inner rounds B'), C: rule(0, 10, 5, 'Start value C'), Q: rule(1, 3, 1, 'Inner increase Q') };
const rules3F = { A: rule(2, 2, 1, 'Outer rounds A'), B: rule(2, 3, 1, 'Inner rounds B'), P: rule(1, 3, 1, 'Outer increase P'), Q: rule(1, 2, 1, 'Inner increase Q') };

const t3D: TemplateDef = {
  id: '3D', version: 1, title: 'Nested loops: count by 1', answerType: 'single',
  courseIds: COURSES, ranges: rules3D, usesWords: false,
  fields: (p) => numberFields(rules3D, p),
  isValid: (v) => num(v, 'A') >= 1 && num(v, 'B') >= 1,
  build: (v) => {
    const [A, B] = [num(v, 'A'), num(v, 'B')];
    return nestedQuestion(A, 0, [innerAdd(B, 1)], () => [A + B, A, B]);
  },
};

const t3E: TemplateDef = {
  id: '3E', version: 1, title: 'Nested loops: add a number', answerType: 'single',
  courseIds: COURSES, ranges: rules3E, usesWords: false,
  fields: (p) => numberFields(rules3E, p),
  isValid: (v) => nestedValid(v) && num(v, 'Q') >= 1,
  build: (v) => {
    const [A, B, C, Q] = [num(v, 'A'), num(v, 'B'), num(v, 'C'), num(v, 'Q')];
    return nestedQuestion(A, C, [innerAdd(B, Q)], () => [C + A * Q, C + B * Q, A * B * Q]);
  },
};

const t3F: TemplateDef = {
  id: '3F', version: 1, title: 'Nested loops: add before the inner loop', answerType: 'single',
  courseIds: COURSES, ranges: rules3F, usesWords: false,
  fields: (p) => numberFields(rules3F, p),
  isValid: (v) => num(v, 'A') >= 1 && num(v, 'B') >= 1 && num(v, 'P') >= 1 && num(v, 'Q') >= 1,
  build: (v) => {
    const [A, B, P, Q] = [num(v, 'A'), num(v, 'B'), num(v, 'P'), num(v, 'Q')];
    return nestedQuestion(A, 0, [{ add: P }, innerAdd(B, Q)], () => [A * (P + Q), P + A * B * Q, P + B * Q]);
  },
};

// ---------- Section 4: clones and coordinates ----------

const STAGE_X = 320;
const STAGE_Y = 180;
const onStage = (x: number, y: number): boolean => Math.abs(x) <= STAGE_X && Math.abs(y) <= STAGE_Y;
const positionText = (x: number, y: number): string => `x = ${x}, y = ${y}`;

type CloneAction = 'clone' | { axis: 'x' | 'y'; by: number };
type Spot = { x: number; y: number };

function cloneActionNode(a: CloneAction): CodeNode {
  return a === 'clone'
    ? block('clone', 'create clone of: self')
    : block('motion', `increment ${a.axis.toUpperCase()} position by: ${a.by}`);
}

/** Runs the loop. Gives the position of each clone and the lines that tell what happened in each round. */
function runCloneLoop(start: Spot, actions: CloneAction[], rounds: number): { clones: Spot[]; lines: string[] } {
  const at = { ...start };
  const clones: Spot[] = [];
  const lines: string[] = [];
  for (let round = 1; round <= rounds; round++) {
    const parts = actions.map((a) => {
      if (a === 'clone') {
        clones.push({ ...at });
        return `clone ${round} is made at ${positionText(at.x, at.y)}`;
      }
      at[a.axis] += a.by;
      return `${a.axis} changes by ${a.by}`;
    });
    lines.push(`Round ${round}: ${parts.join('; then ')}.`);
  }
  return { clones, lines };
}

function cloneQuestion(
  rounds: number,
  K: number,
  start: Spot,
  actions: CloneAction[],
  changing: 'x' | 'y', // the coordinate that nearby answers change
): QuestionBody {
  const made = (count: number): Spot => runCloneLoop(start, actions, count).clones[count - 1]!;
  const { clones, lines } = runCloneLoop(start, actions, rounds);
  const answer = clones[K - 1]!;
  const text = (s: Spot): string => positionText(s.x, s.y);

  // Mistakes: one clone too early, one clone too late (or the start position if that is off the stage), x and y swapped.
  const late = made(K + 1);
  const mistakes: Spot[] = [
    made(K - 1),
    onStage(late.x, late.y) ? late : start,
    { x: answer.y, y: answer.x },
  ];
  const nearby = nearbyNumbers(answer[changing], () => true, POSITION_STEP).map((n): Spot => ({ ...answer, [changing]: n }));
  const { choices, correctId } = makeChoices(
    text(answer),
    mistakes.filter((s) => onStage(s.x, s.y)).map(text),
    nearby.filter((s) => onStage(s.x, s.y)).map(text),
  );

  return {
    prompt: `When the code has finished, where is clone ${K}?`,
    notes: [
      'Clone 1 is the first clone that is made. A clone starts where the actor is when it is made. Clones do not run any code that moves them.',
      'X goes right and Y goes up.',
    ],
    code: {
      style: 'blox',
      scripts: [[
        block('event', 'When Started'),
        block('motion', `go to X: ${start.x} Y: ${start.y}`),
        loopNode(`repeat ${timesText(rounds)}`, actions.map(cloneActionNode)),
      ]],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `The actor starts at ${text(start)}.`,
      ...lines.slice(0, K),
      ...(K < rounds
        ? [K + 1 === rounds
          ? `Round ${rounds} makes another clone. It does not move clone ${K}.`
          : `${roundsText(K + 1, rounds)} make other clones. They do not move clone ${K}.`]
        : []),
      `So clone ${K} is at ${text(answer)}.`,
    ],
  };
}

const rulesN = { N: rule(3, 5, 1, 'Clones N'), K: rule(2, 5, 1, 'Clone number K') };
const rulesStart = { X: rule(-150, -50, 10, 'Start X'), Y: rule(-60, 0, 10, 'Start Y') };
const rulesDX = { DX: rule(20, 40, 10, 'Change of X (DX)') };
const rulesDY = { DY: rule(20, 40, 10, 'Change of Y (DY)') };
const rules4A = { ...rulesN, ...rulesStart, ...rulesDY };
const rules4B = { ...rulesN, ...rulesStart, ...rulesDX };
const rules4C = { ...rulesN, ...rulesStart, ...rulesDX, ...rulesDY };

/** K is from 2 to N, and every clone is on the stage. */
function cloneValid(v: Values, actions: CloneAction[]): boolean {
  const N = num(v, 'N');
  const K = num(v, 'K');
  if (K < 2 || K > N) return false;
  const start = { x: num(v, 'X'), y: num(v, 'Y') };
  return runCloneLoop(start, actions, N).clones.every((c) => onStage(c.x, c.y));
}

const dx = (v: Values): CloneAction => ({ axis: 'x', by: num(v, 'DX') });
const dy = (v: Values): CloneAction => ({ axis: 'y', by: num(v, 'DY') });
const startOf = (v: Values): Spot => ({ x: num(v, 'X'), y: num(v, 'Y') });
const actions4A = (v: Values): CloneAction[] => ['clone', dy(v)];
const actions4B = (v: Values): CloneAction[] => [dx(v), 'clone'];
const actions4C = (v: Values): CloneAction[] => ['clone', dx(v), dy(v)];

const t4A: TemplateDef = {
  id: '4A', version: 1, title: 'Clones going up', answerType: 'single',
  courseIds: COURSES, ranges: rules4A, usesWords: false,
  fields: (p) => numberFields(rules4A, p),
  isValid: (v) => cloneValid(v, actions4A(v)),
  build: (v) => cloneQuestion(num(v, 'N'), num(v, 'K'), startOf(v), actions4A(v), 'y'),
};

const t4B: TemplateDef = {
  id: '4B', version: 1, title: 'Move, then clone', answerType: 'single',
  courseIds: COURSES, ranges: rules4B, usesWords: false,
  fields: (p) => numberFields(rules4B, p),
  isValid: (v) => cloneValid(v, actions4B(v)),
  build: (v) => cloneQuestion(num(v, 'N'), num(v, 'K'), startOf(v), actions4B(v), 'x'),
};

const t4C: TemplateDef = {
  id: '4C', version: 1, title: 'Clones on a slope', answerType: 'single',
  courseIds: COURSES, ranges: rules4C, usesWords: false,
  fields: (p) => numberFields(rules4C, p),
  isValid: (v) => cloneValid(v, actions4C(v)),
  build: (v) => cloneQuestion(num(v, 'N'), num(v, 'K'), startOf(v), actions4C(v), 'x'),
};

// The same idea with fewer clones and round numbers.

const rulesFew = { N: rule(2, 3, 1, 'Clones N'), K: rule(2, 3, 1, 'Clone number K') };
const rulesRoundStart = { X: rule(-100, 0, 50, 'Start X'), Y: rule(-50, 0, 50, 'Start Y') };
const rules4D = { ...rulesFew, ...rulesRoundStart, DY: rule(10, 30, 10, 'Change of Y (DY)') };
const rules4E = { ...rulesFew, ...rulesRoundStart, DX: rule(10, 30, 10, 'Change of X (DX)') };
const rules4F = { ...rulesFew, ...rulesRoundStart, DX: rule(10, 20, 10, 'Change of X (DX)'), DY: rule(10, 20, 10, 'Change of Y (DY)') };

const t4D: TemplateDef = {
  id: '4D', version: 1, title: 'Clones in a column', answerType: 'single',
  courseIds: COURSES, ranges: rules4D, usesWords: false,
  fields: (p) => numberFields(rules4D, p),
  isValid: (v) => cloneValid(v, actions4A(v)),
  build: (v) => cloneQuestion(num(v, 'N'), num(v, 'K'), startOf(v), actions4A(v), 'y'),
};

const t4E: TemplateDef = {
  id: '4E', version: 1, title: 'Clones in a row', answerType: 'single',
  courseIds: COURSES, ranges: rules4E, usesWords: false,
  fields: (p) => numberFields(rules4E, p),
  isValid: (v) => cloneValid(v, actions4B(v)),
  build: (v) => cloneQuestion(num(v, 'N'), num(v, 'K'), startOf(v), actions4B(v), 'x'),
};

const t4F: TemplateDef = {
  id: '4F', version: 1, title: 'Clones going up and right', answerType: 'single',
  courseIds: COURSES, ranges: rules4F, usesWords: false,
  fields: (p) => numberFields(rules4F, p),
  isValid: (v) => cloneValid(v, actions4C(v)),
  build: (v) => cloneQuestion(num(v, 'N'), num(v, 'K'), startOf(v), actions4C(v), 'x'),
};

// ---------- Section 8: loops and clones ----------

const MIN_CLONES = 2;
const MAX_CLONES = 10;
const MAX_ROUNDS = 1000;

/** Runs "repeat until counter [<|>] limit". Gives the counter at the start of each round and at the end. */
function runCounterLoop(start: number, compare: '<' | '>', limit: number, change: number) {
  const holds = (c: number): boolean => (compare === '<' ? c < limit : c > limit);
  const before: number[] = [];
  let counter = start;
  while (!holds(counter)) {
    if (before.length >= MAX_ROUNDS) return null; // never stops
    before.push(counter);
    counter += change;
  }
  return { before, end: counter, holds };
}

function counterQuestion(S: number, compare: '<' | '>', E: number, change: number, extra: number): QuestionBody {
  const run = runCounterLoop(S, compare, E, change)!;
  const clones = run.before.length;
  const check = (c: number): string => `${c} ${compare} ${E}`;
  const roundLines = run.before.map(
    (c, i) =>
      `Round ${i + 1}: counter is ${c}. The check "${check(c)}" is false, so a clone is made. ` +
      `counter changes to ${c + change}.`,
  );
  const positive = (n: number): boolean => n > 0;
  const { choices, correctId } = numberChoices(clones, [clones - 1, clones + 1, extra], positive, `${S},${E},${change}`);
  return {
    prompt: 'How many clones are created when the program starts?',
    notes: ['Only the original actor runs this code. Repeat until checks first and runs while the condition is false.'],
    code: {
      style: 'blox',
      scripts: [[
        block('event', 'When Started'),
        block('variable', `set counter to ${S}`),
        loopNode(`repeat until counter ${compare} ${E}`, [
          block('clone', 'create clone of: self'),
          block('variable', change < 0 ? `decrement counter by: ${-change}` : `increment counter by: ${change}`),
        ]),
      ]],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `counter starts at ${S}.`,
      ...roundLines,
      `Now counter is ${run.end}. The check "${check(run.end)}" is true, so the loop stops.`,
      `A clone is made in each round, so ${clones} clones are created.`,
    ],
  };
}

const rules8A = { S: rule(4, 10, 1, 'Start value S'), E: rule(1, 3, 1, 'Stop value E') };
const rules8B = { S: rule(8, 20, 1, 'Start value S'), E: rule(1, 3, 1, 'Stop value E'), D: rule(2, 3, 1, 'Step size D') };
const rules8C = {
  S: rule(0, 3, 1, 'Start value S'),
  E: rule(6, 15, 1, 'Stop value E'),
  D: rule(1, 3, 1, 'Step size D'),
};

/** The loop must make 2-10 clones. */
function clonesInRange(v: Values, compare: '<' | '>', sign: 1 | -1): boolean {
  const D = num(v, 'D');
  if (!(D > 0)) return false;
  const run = runCounterLoop(num(v, 'S'), compare, num(v, 'E'), sign * D);
  return run !== null && run.before.length >= MIN_CLONES && run.before.length <= MAX_CLONES;
}

const t8A: TemplateDef = {
  id: '8A', version: 1, title: 'Count down by 1', answerType: 'single',
  courseIds: COURSES, ranges: rules8A, usesWords: false,
  fields: (p) => ({ ...numberFields(rules8A, p), D: [1] }),
  isValid: (v) => num(v, 'D') === 1 && clonesInRange(v, '<', -1),
  build: (v) => counterQuestion(num(v, 'S'), '<', num(v, 'E'), -num(v, 'D'), num(v, 'S')),
};

const t8B: TemplateDef = {
  id: '8B', version: 1, title: 'Count down in bigger steps', answerType: 'single',
  courseIds: COURSES, ranges: rules8B, usesWords: false,
  fields: (p) => numberFields(rules8B, p),
  isValid: (v) => clonesInRange(v, '<', -1),
  build: (v) => counterQuestion(num(v, 'S'), '<', num(v, 'E'), -num(v, 'D'), num(v, 'S')),
};

const t8C: TemplateDef = {
  id: '8C', version: 1, title: 'Count up', answerType: 'single',
  courseIds: COURSES, ranges: rules8C, usesWords: false,
  fields: (p) => numberFields(rules8C, p),
  isValid: (v) => clonesInRange(v, '>', 1),
  build: (v) => counterQuestion(num(v, 'S'), '>', num(v, 'E'), num(v, 'D'), num(v, 'E')),
};

// The same idea with fewer clones.

const rules8D = { S: rule(3, 5, 1, 'Start value S'), E: rule(1, 2, 1, 'Stop value E') };
const rules8E = { S: rule(0, 1, 1, 'Start value S'), E: rule(2, 4, 1, 'Stop value E') };
const rules8F = { S: rule(5, 9, 1, 'Start value S'), E: rule(0, 1, 1, 'Stop value E') };

const t8D: TemplateDef = {
  id: '8D', version: 1, title: 'Count down from a small number', answerType: 'single',
  courseIds: COURSES, ranges: rules8D, usesWords: false,
  fields: (p) => ({ ...numberFields(rules8D, p), D: [1] }),
  isValid: (v) => num(v, 'D') === 1 && clonesInRange(v, '<', -1),
  build: (v) => counterQuestion(num(v, 'S'), '<', num(v, 'E'), -1, num(v, 'S') + 1),
};

const t8E: TemplateDef = {
  id: '8E', version: 1, title: 'Count up by 1', answerType: 'single',
  courseIds: COURSES, ranges: rules8E, usesWords: false,
  fields: (p) => ({ ...numberFields(rules8E, p), D: [1] }),
  isValid: (v) => num(v, 'D') === 1 && clonesInRange(v, '>', 1),
  build: (v) => counterQuestion(num(v, 'S'), '>', num(v, 'E'), 1, num(v, 'E')),
};

const t8F: TemplateDef = {
  id: '8F', version: 1, title: 'Count down by 2', answerType: 'single',
  courseIds: COURSES, ranges: rules8F, usesWords: false,
  fields: (p) => ({ ...numberFields(rules8F, p), D: [2] }),
  isValid: (v) => num(v, 'D') === 2 && clonesInRange(v, '<', -1),
  build: (v) => counterQuestion(num(v, 'S'), '<', num(v, 'E'), -2, num(v, 'S')),
};

export const calculateTemplates: TemplateDef[] = [
  t3A, t3B, t3C, t4A, t4B, t4C, t8A, t8B, t8C, t3D, t3E, t3F, t4D, t4E, t4F, t8D, t8E, t8F,
];
