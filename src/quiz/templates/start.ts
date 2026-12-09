import { makeChoices } from '../choices';
import type { QuestionBody, TemplateDef, Values } from '../types';
import { block, COURSES, nearbyNumbers, num, numberChoices, POSITION_STEP, numberFields, rule } from './shared';

// ---------- Start: what the code does when the program starts ----------

const STAGE_X = 320;
const STAGE_Y = 180;
const onStage = (x: number, y: number): boolean => Math.abs(x) <= STAGE_X && Math.abs(y) <= STAGE_Y;
const at = (x: number, y: number): string => `x = ${x}, y = ${y}`;
type Spot = { x: number; y: number };

/** Four position choices: the answer, the mistakes that are on the stage, then nearby x values. */
function positionChoices(answer: Spot, mistakes: Spot[]) {
  const nearby = nearbyNumbers(answer.x, () => true, POSITION_STEP).map((x): Spot => ({ x, y: answer.y }));
  return makeChoices(
    at(answer.x, answer.y),
    mistakes.filter((s) => onStage(s.x, s.y)).map((s) => at(s.x, s.y)),
    nearby.filter((s) => onStage(s.x, s.y)).map((s) => at(s.x, s.y)),
  );
}

const COORDINATE_NOTE = 'X goes right and Y goes up.';

// 10A: only the When Started script runs at the start

const rules10A = {
  X: rule(-100, 100, 50, 'Start X'),
  Y: rule(-100, 100, 50, 'Start Y'),
  A: rule(10, 50, 10, 'Change of X (A)'),
  B: rule(10, 50, 10, 'Change of Y (B)'),
  K: rule(10, 50, 10, 'Key change of X (K)'),
};

function question10A(X: number, Y: number, A: number, B: number, K: number): QuestionBody {
  const answer = { x: X + A, y: Y + B };
  const { choices, correctId } = positionChoices(answer, [
    { x: X + A + K, y: Y + B },
    { x: X, y: Y },
    { x: X + A, y: Y },
  ]);
  return {
    prompt: 'The program is started and no key is pressed. Where is the actor when the code has finished?',
    notes: [COORDINATE_NOTE],
    code: {
      style: 'blox',
      scripts: [
        [
          block('event', 'When Started'),
          block('motion', `go to X: ${X} Y: ${Y}`),
          block('motion', `increment X position by: ${A}`),
          block('motion', `increment Y position by: ${B}`),
        ],
        [block('event', 'When space Key Pressed'), block('motion', `increment X position by: ${K}`)],
      ],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      'Starting the program runs only the code under When Started.',
      `The actor goes to ${at(X, Y)}.`,
      `x changes by ${A} to ${X + A}, then y changes by ${B} to ${Y + B}.`,
      'The other script runs only when the space key is pressed, and no key is pressed.',
      `So the actor is at ${at(answer.x, answer.y)}.`,
    ],
  };
}

const t10A: TemplateDef = {
  id: '10A', version: 1, title: 'Which script runs at the start', answerType: 'single',
  courseIds: COURSES, ranges: rules10A, usesWords: false,
  fields: (p) => numberFields(rules10A, p),
  isValid: (v) => {
    const [X, Y, A, B, K] = ['X', 'Y', 'A', 'B', 'K'].map((n) => num(v, n)) as [number, number, number, number, number];
    return A !== 0 && B !== 0 && K !== 0 && onStage(X, Y) && onStage(X + A + K, Y + B) && onStage(X + A, Y + B);
  },
  build: (v) => question10A(num(v, 'X'), num(v, 'Y'), num(v, 'A'), num(v, 'B'), num(v, 'K')),
};

// 10B: a second "set" replaces the start value

const rules10B = {
  A: rule(1, 10, 1, 'First value A'),
  B: rule(1, 5, 1, 'First increase B'),
  C: rule(1, 10, 1, 'Second value C'),
  D: rule(1, 5, 1, 'Second increase D'),
};

function question10B(A: number, B: number, C: number, D: number): QuestionBody {
  const answer = C + D;
  const { choices, correctId } = numberChoices(answer, [A + B + C + D, A + B + D, A + B], (n) => n >= 0);
  return {
    prompt: 'What is the value of score when the code has finished?',
    notes: [],
    code: {
      style: 'blox',
      scripts: [[
        block('event', 'When Started'),
        block('variable', `set score to ${A}`),
        block('variable', `increment score by: ${B}`),
        block('variable', `set score to ${C}`),
        block('variable', `increment score by: ${D}`),
      ]],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `score is set to ${A}, then goes up by ${B} to ${A + B}.`,
      `"set score to ${C}" replaces that value, so score is ${C}. It does not add ${C}.`,
      `score goes up by ${D} to ${answer}.`,
      `So the final value of score is ${answer}.`,
    ],
  };
}

const t10B: TemplateDef = {
  id: '10B', version: 1, title: 'Set a value again', answerType: 'single',
  courseIds: COURSES, ranges: rules10B, usesWords: false,
  fields: (p) => numberFields(rules10B, p),
  isValid: (v) => ['A', 'B', 'C', 'D'].every((n) => Number.isInteger(num(v, n)) && num(v, n) >= 0) && num(v, 'A') + num(v, 'B') !== num(v, 'C'),
  build: (v) => question10B(num(v, 'A'), num(v, 'B'), num(v, 'C'), num(v, 'D')),
};

// 10C: where the actor starts

const rules10C = { X: rule(-50, 50, 50, 'Start X'), Y: rule(-50, 50, 50, 'Start Y'), DX: rule(10, 30, 10, 'Change of X (DX)') };

function question10C(X: number, Y: number, DX: number): QuestionBody {
  const answer = { x: X + DX, y: Y };
  const { choices, correctId } = positionChoices(answer, [{ x: X, y: Y }, { x: X, y: Y + DX }, { x: Y, y: X + DX }]);
  return {
    prompt: 'Where is the actor when the code has finished?',
    notes: [COORDINATE_NOTE],
    code: {
      style: 'blox',
      scripts: [[
        block('event', 'When Started'),
        block('motion', `go to X: ${X} Y: ${Y}`),
        block('motion', `increment X position by: ${DX}`),
      ]],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `The actor goes to ${at(X, Y)}.`,
      `x changes by ${DX} to ${X + DX}. y does not change.`,
      `So the actor is at ${at(answer.x, answer.y)}.`,
    ],
  };
}

const t10C: TemplateDef = {
  id: '10C', version: 1, title: 'Start position', answerType: 'single',
  courseIds: COURSES, ranges: rules10C, usesWords: false,
  fields: (p) => numberFields(rules10C, p),
  isValid: (v) => num(v, 'DX') !== 0 && onStage(num(v, 'X'), num(v, 'Y')) && onStage(num(v, 'X') + num(v, 'DX'), num(v, 'Y')),
  build: (v) => question10C(num(v, 'X'), num(v, 'Y'), num(v, 'DX')),
};

// 10D: the start value of a variable

const rules10D = { A: rule(1, 5, 1, 'Start value A'), B: rule(1, 5, 1, 'First increase B'), C: rule(1, 5, 1, 'Second increase C') };

function question10D(A: number, B: number, C: number): QuestionBody {
  const answer = A + B + C;
  const { choices, correctId } = numberChoices(answer, [A, A + B, B + C], (n) => n >= 0);
  return {
    prompt: 'What is the value of score when the code has finished?',
    notes: [],
    code: {
      style: 'blox',
      scripts: [[
        block('event', 'When Started'),
        block('variable', `set score to ${A}`),
        block('variable', `increment score by: ${B}`),
        block('variable', `increment score by: ${C}`),
      ]],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `score starts at ${A}.`,
      `It goes up by ${B} to ${A + B}, then by ${C} to ${answer}.`,
      `So the final value of score is ${answer}.`,
    ],
  };
}

const t10D: TemplateDef = {
  id: '10D', version: 1, title: 'Start value', answerType: 'single',
  courseIds: COURSES, ranges: rules10D, usesWords: false,
  fields: (p) => numberFields(rules10D, p),
  isValid: (v: Values) => ['A', 'B', 'C'].every((n) => Number.isInteger(num(v, n)) && num(v, n) >= 0),
  build: (v) => question10D(num(v, 'A'), num(v, 'B'), num(v, 'C')),
};

export const startTemplates: TemplateDef[] = [t10A, t10B, t10C, t10D];
