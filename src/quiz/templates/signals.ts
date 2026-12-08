import type { CodeNode, QuestionBody, TemplateDef, Values } from '../types';
import { block, counted, COURSES, loopNode, num, numberFields, rule, timesText } from './shared';

// ---------- Section 7: signals and timing (LEGO-style) ----------

type Step = { signal: true } | { wait: number };

const rulesBase = { N: rule(3, 6, 1, 'Loop rounds N'), K: rule(2, 6, 1, 'Turn number K') };
const rules7AB = { ...rulesBase, W: rule(2, 10, 1, 'Wait W (seconds)') };
const rules7C = {
  ...rulesBase,
  W1: rule(2, 10, 1, 'First wait W1 (seconds)'),
  W2: rule(2, 10, 1, 'Second wait W2 (seconds)'),
};

const stepNode = (s: Step): CodeNode =>
  'signal' in s ? block('signal', 'sign') : block('wait', `${s.wait} s`);

const stepText = (s: Step): string => ('signal' in s ? 'sends the signal' : `waits ${counted(s.wait, 'second')}`);

function question7(N: number, K: number, steps: Step[]): QuestionBody {
  // Runs the loop. The motor turns at the moment the signal is sent.
  let time = 0;
  const lines: string[] = [];
  let answer = 0;
  for (let round = 1; round <= K; round++) {
    const start = time;
    let turnAt = 0;
    for (const s of steps) {
      if ('signal' in s) turnAt = time;
      else time += s.wait;
    }
    if (round === K) answer = turnAt;
    lines.push(
      `Turn ${round}: the round starts at ${counted(start, 'second')}. It ${steps.map(stepText).join(', then ')}. ` +
        `The motor turns at ${counted(turnAt, 'second')}.`,
    );
  }
  return {
    prompt:
      'The motor turns once each time the signal is sent. ' +
      `How many seconds after A is pressed does turn ${K} happen?`,
    notes: ['Sending a signal and turning the motor take no time. Type a number.'],
    code: {
      style: 'lego',
      scripts: [
        [block('event', 'A'), loopNode(`${timesText(N)}`, steps.map(stepNode))],
        [block('event', 'sign'), block('motor', 'turn')],
      ],
    },
    choices: [],
    // Marking also takes the number with a unit of seconds ("6 s", "6 seconds"): see isCorrect.
    key: { type: 'text', accepted: [String(answer)] },
    explanation: [
      `Pressing A runs the loop ${timesText(N)}. Each signal makes the motor turn once.`,
      ...lines,
      `So turn ${K} happens ${counted(answer, 'second')} after A is pressed.`,
    ],
  };
}

/** K is from 2 to N. */
const validTurn = (v: Values): boolean => {
  const [N, K] = [num(v, 'N'), num(v, 'K')];
  return Number.isInteger(N) && Number.isInteger(K) && N >= 2 && K >= 2 && K <= N;
};
const validWait = (n: number): boolean => Number.isInteger(n) && n >= 1;

const t7A: TemplateDef = {
  id: '7A', version: 1, title: 'Signal first, then wait', answerType: 'text',
  courseIds: COURSES, ranges: rules7AB, usesWords: false,
  fields: (p) => numberFields(rules7AB, p),
  isValid: (v) => validTurn(v) && validWait(num(v, 'W')),
  build: (v) => question7(num(v, 'N'), num(v, 'K'), [{ signal: true }, { wait: num(v, 'W') }]),
};

const t7B: TemplateDef = {
  id: '7B', version: 1, title: 'Wait first, then signal', answerType: 'text',
  courseIds: COURSES, ranges: rules7AB, usesWords: false,
  fields: (p) => numberFields(rules7AB, p),
  isValid: (v) => validTurn(v) && validWait(num(v, 'W')),
  build: (v) => question7(num(v, 'N'), num(v, 'K'), [{ wait: num(v, 'W') }, { signal: true }]),
};

const t7C: TemplateDef = {
  id: '7C', version: 1, title: 'Wait, signal, wait again', answerType: 'text',
  courseIds: COURSES, ranges: rules7C, usesWords: false,
  fields: (p) => numberFields(rules7C, p),
  isValid: (v) =>
    validTurn(v) && validWait(num(v, 'W1')) && validWait(num(v, 'W2')) && num(v, 'W1') !== num(v, 'W2'),
  build: (v) =>
    question7(num(v, 'N'), num(v, 'K'), [{ wait: num(v, 'W1') }, { signal: true }, { wait: num(v, 'W2') }]),
};

// The same idea with fewer rounds and short waits.

const rulesShort = { N: rule(2, 3, 1, 'Loop rounds N'), K: rule(2, 3, 1, 'Turn number K') };
const rules7DE = { ...rulesShort, W: rule(1, 3, 1, 'Wait W (seconds)') };
const rules7F = { ...rulesShort, W1: rule(1, 2, 1, 'First wait W1 (seconds)'), W2: rule(1, 3, 1, 'Second wait W2 (seconds)') };

const t7D: TemplateDef = {
  id: '7D', version: 1, title: 'Signal, then a short wait', answerType: 'text',
  courseIds: COURSES, ranges: rules7DE, usesWords: false,
  fields: (p) => numberFields(rules7DE, p),
  isValid: (v) => validTurn(v) && validWait(num(v, 'W')),
  build: (v) => question7(num(v, 'N'), num(v, 'K'), [{ signal: true }, { wait: num(v, 'W') }]),
};

const t7E: TemplateDef = {
  id: '7E', version: 1, title: 'A short wait, then signal', answerType: 'text',
  courseIds: COURSES, ranges: rules7DE, usesWords: false,
  fields: (p) => numberFields(rules7DE, p),
  isValid: (v) => validTurn(v) && validWait(num(v, 'W')),
  build: (v) => question7(num(v, 'N'), num(v, 'K'), [{ wait: num(v, 'W') }, { signal: true }]),
};

const t7F: TemplateDef = {
  id: '7F', version: 1, title: 'Two short waits', answerType: 'text',
  courseIds: COURSES, ranges: rules7F, usesWords: false,
  fields: (p) => numberFields(rules7F, p),
  isValid: (v) =>
    validTurn(v) && validWait(num(v, 'W1')) && validWait(num(v, 'W2')) && num(v, 'W1') !== num(v, 'W2'),
  build: (v) =>
    question7(num(v, 'N'), num(v, 'K'), [{ wait: num(v, 'W1') }, { signal: true }, { wait: num(v, 'W2') }]),
};

export const signalTemplates: TemplateDef[] = [t7A, t7B, t7C, t7D, t7E, t7F];
