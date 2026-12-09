import { makeChoices } from '../choices';
import type { QuestionBody, TemplateDef, Values } from '../types';
import { block, COURSES, counted, loopNode, nearbyNumbers, num, POSITION_STEP, numberChoices, numberFields, rule, timesText } from './shared';

// ---------- Signals and cloning: every actor, the original and each clone, gets a signal ----------

const STAGE_X = 320;
const STAGE_Y = 180;
const onStage = (x: number, y: number): boolean => Math.abs(x) <= STAGE_X && Math.abs(y) <= STAGE_Y;
const at = (x: number, y: number): string => `x = ${x}, y = ${y}`;
type Spot = { x: number; y: number };

const SIGNAL_NOTE = 'Every actor gets the signal: the original actor and each clone. A clone starts where the actor is when it is made.';

// 11A and 11C: how many actors run the signal code

function countQuestion(N: number, K: number, mistakes: number[]): QuestionBody {
  const actors = N + 1;
  const answer = actors * K;
  const { choices, correctId } = numberChoices(answer, mistakes, (n) => n >= 0);
  return {
    prompt: 'total is a variable for all actors. What is the value of total when everything has finished?',
    notes: [SIGNAL_NOTE],
    code: {
      style: 'blox',
      scripts: [
        [
          block('event', 'When Started'),
          block('variable', 'set total to 0'),
          loopNode(`repeat ${timesText(N)}`, [block('clone', 'create clone of: self')]),
          block('signal', 'broadcast go'),
        ],
        [block('event', 'When I Receive go'), block('variable', `increment total by: ${K}`)],
      ],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `The loop makes ${counted(N, 'clone')}. With the original actor there are ${actors} actors.`,
      `The signal is sent once, and all ${actors} actors get it.`,
      `Each one adds ${K} to total, so total is ${actors} times ${K}, which is ${answer}.`,
      `So the final value of total is ${answer}.`,
    ],
  };
}

const rules11A = { N: rule(2, 5, 1, 'Clones N'), K: rule(2, 5, 1, 'Increase K') };
const rules11C = { N: rule(1, 3, 1, 'Clones N') };

const t11A: TemplateDef = {
  id: '11A', version: 1, title: 'Signal to the clones: add up', answerType: 'single',
  courseIds: COURSES, ranges: rules11A, usesWords: false,
  fields: (p) => numberFields(rules11A, p),
  isValid: (v) => Number.isInteger(num(v, 'N')) && num(v, 'N') >= 1 && Number.isInteger(num(v, 'K')) && num(v, 'K') >= 1,
  build: (v) => {
    const [N, K] = [num(v, 'N'), num(v, 'K')];
    return countQuestion(N, K, [N * K, K, (N + 2) * K]);
  },
};

const t11C: TemplateDef = {
  id: '11C', version: 1, title: 'Signal to the clones: count', answerType: 'single',
  courseIds: COURSES, ranges: rules11C, usesWords: false,
  fields: (p) => ({ ...numberFields(rules11C, p), K: [1] }),
  isValid: (v) => Number.isInteger(num(v, 'N')) && num(v, 'N') >= 1 && num(v, 'K') === 1,
  build: (v) => {
    const N = num(v, 'N');
    return countQuestion(N, 1, [N, 1, N + 2]);
  },
};

// 11B and 11D: clones move when the signal comes

/** The clones made in a row, D apart, then all moved up by U. */
function rowClones(X: number, Y: number, N: number, D: number, U: number): Spot[] {
  return Array.from({ length: N }, (_, i) => ({ x: X + i * D, y: Y + U }));
}

function positionQuestion(X: number, Y: number, N: number, D: number, U: number, K: number): QuestionBody {
  const clones = rowClones(X, Y, N, D, U);
  const answer = clones[K - 1]!;
  // Mistakes: forgetting the signal, or counting one clone too many or too few. x and y each repeat as often
  // in the wrong choices as in the right one, so "the choice most like the others" is not a way to guess.
  const mistakes: Spot[] = [
    { x: answer.x, y: Y },
    { x: answer.x + D, y: answer.y },
    { x: answer.x - D, y: answer.y },
    { x: answer.x + D, y: Y },
    { x: answer.x, y: answer.y + U },
  ];
  const nearby = nearbyNumbers(answer.y, () => true, POSITION_STEP).map((y): Spot => ({ x: answer.x, y }));
  const text = (s: Spot): string => at(s.x, s.y);
  const { choices, correctId } = makeChoices(
    text(answer),
    mistakes.filter((s) => onStage(s.x, s.y)).map(text),
    nearby.filter((s) => onStage(s.x, s.y)).map(text),
  );
  const loopBody = D === 0
    ? [block('clone', 'create clone of: self')]
    : [block('clone', 'create clone of: self'), block('motion', `increment X position by: ${D}`)];
  const made = D === 0
    ? [`The clone is made at ${at(X, Y)}.`]
    : clones.map((c, i) => `Clone ${i + 1} is made at ${at(c.x, Y)}.`);
  return {
    prompt: N === 1 ? 'Where is the clone when everything has finished?' : `Where is clone ${K} when everything has finished?`,
    notes: [SIGNAL_NOTE, 'X goes right and Y goes up.'],
    code: {
      style: 'blox',
      scripts: [
        [
          block('event', 'When Started'),
          block('motion', `go to X: ${X} Y: ${Y}`),
          ...(N === 1 ? loopBody : [loopNode(`repeat ${timesText(N)}`, loopBody)]),
          block('signal', 'broadcast up'),
        ],
        [block('event', 'When I Receive up'), block('motion', `increment Y position by: ${U}`)],
      ],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `The actor goes to ${at(X, Y)}.`,
      ...made,
      `Then the signal is sent once. Every actor gets it and moves up by ${U}.`,
      `So ${N === 1 ? 'the clone' : `clone ${K}`} is at ${text(answer)}.`,
    ],
  };
}

const rules11B = {
  N: rule(3, 4, 1, 'Clones N'),
  K: rule(2, 4, 1, 'Clone number K'),
  X: rule(-150, -50, 50, 'Start X'),
  Y: rule(-60, 0, 20, 'Start Y'),
  D: rule(30, 60, 10, 'Change of X (D)'),
  U: rule(20, 60, 20, 'Change of Y (U)'),
};

const valid11B = (v: Values): boolean => {
  const [N, K, X, Y, D, U] = ['N', 'K', 'X', 'Y', 'D', 'U'].map((n) => num(v, n)) as [number, number, number, number, number, number];
  if (!Number.isInteger(N) || !Number.isInteger(K) || K < 1 || K > N || D <= 0 || U <= 0) return false;
  return onStage(X + N * D, Y + 2 * U) && onStage(X, Y);
};

const t11B: TemplateDef = {
  id: '11B', version: 1, title: 'Signal moves the clones', answerType: 'single',
  courseIds: COURSES, ranges: rules11B, usesWords: false,
  fields: (p) => numberFields(rules11B, p),
  isValid: valid11B,
  build: (v) => positionQuestion(num(v, 'X'), num(v, 'Y'), num(v, 'N'), num(v, 'D'), num(v, 'U'), num(v, 'K')),
};

const rules11D = { X: rule(-50, 50, 50, 'Start X'), Y: rule(-50, 0, 50, 'Start Y'), U: rule(10, 50, 10, 'Change of Y (U)') };

const t11D: TemplateDef = {
  id: '11D', version: 1, title: 'Signal moves a clone', answerType: 'single',
  courseIds: COURSES, ranges: rules11D, usesWords: false,
  fields: (p) => numberFields(rules11D, p),
  isValid: (v) => num(v, 'U') > 0 && onStage(num(v, 'X'), num(v, 'Y')) && onStage(num(v, 'X'), num(v, 'Y') + 2 * num(v, 'U')),
  build: (v) => positionQuestion(num(v, 'X'), num(v, 'Y'), 1, 0, num(v, 'U'), 1),
};

export const signalCloneTemplates: TemplateDef[] = [t11A, t11B, t11C, t11D];
