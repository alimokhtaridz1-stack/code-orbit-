import { makeChoices } from '../choices';
import { normalDrawing, runPen, runPenState } from '../pen';
import type {
  Choice, CodeNode, Parameters, PenCommand, QuestionBody, RangeRule, Segment, Template, Values,
} from '../types';
import { steps } from '../values';

type Turn = 'left' | 'right';
const COURSES = ['221', '212'];
const TURNS: readonly Turn[] = ['right', 'left'];

const rule = (min: number, max: number, step: number, label: string): RangeRule => ({ min, max, step, label });
const num = (v: Values, name: string): number => Number(v[name]);
const turnOf = (v: Values, name: string): Turn => (v[name] === 'left' ? 'left' : 'right');
const other = (t: Turn): Turn => (t === 'left' ? 'right' : 'left');
const isTurn = (x: unknown): boolean => x === 'left' || x === 'right';

/** The numbers a template can use. The teacher's range replaces the default. */
function numberFields(rules: Record<string, RangeRule>, p: Parameters): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [name, r] of Object.entries(rules)) out[name] = steps(p.ranges[name] ?? r, r.step);
  return out;
}

const down: PenCommand = { op: 'down' };
const up: PenCommand = { op: 'up' };
const move = (amount: number): PenCommand => ({ op: 'move', amount });
const right = (amount: number): PenCommand => ({ op: 'right', amount });
const left = (amount: number): PenCommand => ({ op: 'left', amount });
const turn = (t: Turn, amount: number): PenCommand => (t === 'left' ? left(amount) : right(amount));

function commandText(c: PenCommand): string {
  if (!('amount' in c)) return `pen ${c.op}`;
  if (c.op === 'move') return `move ${c.amount}`;
  return `turn ${c.op} ${c.amount}`;
}

const repeatCommands = (rounds: number, body: readonly PenCommand[]): PenCommand[] =>
  Array.from({ length: rounds }, () => body).flat();

const fmt = (n: number): string => String(Number(n.toFixed(6)) + 0);

// ---------- Section 1: put the commands in order ----------

type Item = { id: string; command: PenCommand };

function orderQuestion(rounds: number, items: Item[]): QuestionBody {
  const target = runPen(repeatCommands(rounds, items.map((i) => i.command)));
  const commands: Record<string, PenCommand> = {};
  for (const item of items) commands[item.id] = item.command;
  return {
    prompt:
      `The actor starts facing up, with the pen up. The loop runs ${rounds} times. ` +
      'Put the commands inside the loop in an order that draws the target.',
    notes: [],
    target,
    choices: items.map((i): Choice => ({ id: i.id, text: commandText(i.command) })),
    key: { type: 'order', itemIds: items.map((i) => i.id), pen: { rounds, commands } },
    explanation: [
      `One right order is: ${items.map((i) => commandText(i.command)).join(', ')}.`,
      `The loop runs ${rounds} times, so these commands are done ${rounds} times.`,
      'The pen must be down before a move, or the move draws nothing.',
      'Another order is also right if it makes the same drawing.',
    ],
  };
}

function gapItems(L: number, G: number, t: Turn, angle: number): Item[] {
  return [
    { id: 'down', command: down },
    { id: 'move-l', command: move(L) },
    { id: 'up', command: up },
    { id: 'move-g', command: move(G) },
    { id: 'turn', command: turn(t, angle) },
  ];
}

const gapRules = { L: rule(30, 60, 10, 'Line length L'), G: rule(10, 20, 10, 'Gap length G') };

const t1A: Template = {
  id: '1A', version: 1, title: 'Square with gaps', answerType: 'order', sectionId: 's1', courseIds: COURSES,
  ranges: gapRules, usesWords: false,
  fields: (p) => numberFields(gapRules, p),
  isValid: (v) => num(v, 'L') > 0 && num(v, 'G') > 0 && num(v, 'L') !== num(v, 'G'),
  build: (v) => orderQuestion(4, gapItems(num(v, 'L'), num(v, 'G'), 'right', 90)),
};

const t1B: Template = {
  id: '1B', version: 1, title: 'Triangle with gaps', answerType: 'order', sectionId: 's1', courseIds: COURSES,
  ranges: gapRules, usesWords: false,
  fields: (p) => ({ ...numberFields(gapRules, p), turn: TURNS }),
  isValid: (v) => num(v, 'L') > 0 && num(v, 'G') > 0 && num(v, 'L') !== num(v, 'G') && isTurn(v.turn),
  build: (v) => orderQuestion(3, gapItems(num(v, 'L'), num(v, 'G'), turnOf(v, 'turn'), 120)),
};

const stairRules = {
  N: rule(3, 5, 1, 'Loop rounds N'),
  A: rule(20, 50, 10, 'First move A'),
  B: rule(20, 50, 10, 'Second move B'),
};

const t1C: Template = {
  id: '1C', version: 1, title: 'Stairs', answerType: 'order', sectionId: 's1', courseIds: COURSES,
  ranges: stairRules, usesWords: false,
  fields: (p) => numberFields(stairRules, p),
  isValid: (v) => num(v, 'N') >= 1 && num(v, 'A') > 0 && num(v, 'B') > 0 && num(v, 'A') !== num(v, 'B'),
  build: (v) =>
    orderQuestion(num(v, 'N'), [
      { id: 'down', command: down },
      { id: 'move-a', command: move(num(v, 'A')) },
      { id: 'right', command: right(90) },
      { id: 'move-b', command: move(num(v, 'B')) },
      { id: 'left', command: left(90) },
    ]),
};

// ---------- Section 2: choose the drawing ----------

type Program = { before: PenCommand[]; rounds: number; body: PenCommand[] };

const commandNode = (c: PenCommand): CodeNode => ({
  kind: 'block', role: c.op === 'down' || c.op === 'up' ? 'pen' : 'motion', text: commandText(c),
});

function drawingQuestion(correct: Program, wrong: Program[], shape: string): QuestionBody {
  const drawingOf = (p: Program): Segment[] => runPen([...p.before, ...repeatCommands(p.rounds, p.body)]);
  const byText = new Map<string, Segment[]>();
  const canon = (p: Program): string => {
    const segs = drawingOf(p);
    const text = normalDrawing(segs);
    if (!byText.has(text)) byText.set(text, segs);
    return text;
  };
  const correctText = canon(correct);
  const { choices, correctId } = makeChoices(correctText, wrong.map(canon), []);
  const drawingChoices = choices.map((c): Choice => ({ id: c.id, drawing: byText.get(c.text!)! }));

  const roundLines = Array.from({ length: correct.rounds }, (_, i) => {
    const end = runPenState([...correct.before, ...repeatCommands(i + 1, correct.body)]);
    return `Round ${i + 1}: ${correct.body.map(commandText).join(', ')}. The actor is now at (${fmt(end.x)}, ${fmt(end.y)}).`;
  });
  return {
    prompt: 'The actor starts at (0, 0), facing up, with the pen up. Which drawing does this code make?',
    notes: ['All drawings use the same scale. The dot marks the start.'],
    code: {
      style: 'blox',
      scripts: [[
        { kind: 'block', role: 'event', text: 'When Started' },
        ...correct.before.map(commandNode),
        { kind: 'loop', text: `repeat ${correct.rounds}`, body: correct.body.map(commandNode) },
      ]],
    },
    choices: drawingChoices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `The loop runs ${correct.rounds} times.`,
      ...roundLines,
      `The pen is down for the moves that draw, so the picture is ${shape}.`,
    ],
  };
}

const rules2A = { N: rule(2, 4, 1, 'Loop rounds N'), S: rule(20, 40, 10, 'Step length S') };

function stairsProgram(N: number, S: number, first: Turn, secondMovePenUp: boolean): Program {
  const body = [turn(first, 90), move(S), turn(other(first), 90)];
  if (secondMovePenUp) body.push(up, move(S), down);
  else body.push(move(S));
  return { before: [down], rounds: N, body };
}

const t2A: Template = {
  id: '2A', version: 1, title: 'Stairs drawing', answerType: 'single', sectionId: 's2', courseIds: COURSES,
  ranges: rules2A, usesWords: false,
  fields: (p) => ({ ...numberFields(rules2A, p), first: TURNS }),
  isValid: (v) => num(v, 'N') >= 2 && num(v, 'S') > 0 && isTurn(v.first),
  build: (v) => {
    const N = num(v, 'N');
    const S = num(v, 'S');
    const first = turnOf(v, 'first');
    return drawingQuestion(
      stairsProgram(N, S, first, false),
      [
        stairsProgram(N, S, other(first), false),
        stairsProgram(N - 1, S, first, false),
        stairsProgram(N + 1, S, first, false),
        stairsProgram(N, S, first, true),
      ],
      `stairs going up and to the ${first}`,
    );
  },
};

const rules2B = { N: rule(2, 4, 1, 'Loop rounds N'), S: rule(30, 70, 10, 'Side length S') };

function squarePathProgram(N: number, S: number, t: Turn, angle: number): Program {
  return { before: [down], rounds: N, body: [move(S), turn(t, angle)] };
}

const t2B: Template = {
  id: '2B', version: 1, title: 'Square path', answerType: 'single', sectionId: 's2', courseIds: COURSES,
  ranges: rules2B, usesWords: false,
  fields: (p) => ({ ...numberFields(rules2B, p), turn: TURNS }),
  isValid: (v) => num(v, 'N') >= 2 && num(v, 'S') > 0 && isTurn(v.turn),
  build: (v) => {
    const N = num(v, 'N');
    const S = num(v, 'S');
    const t = turnOf(v, 'turn');
    return drawingQuestion(
      squarePathProgram(N, S, t, 90),
      [
        squarePathProgram(N, S, other(t), 90),
        squarePathProgram(N - 1, S, t, 90),
        squarePathProgram(N, S, t, 60),
        squarePathProgram(N, S, t, 120),
      ],
      `a path that turns ${t} at every corner`,
    );
  },
};

const rules2C = {
  N: rule(2, 5, 1, 'Loop rounds N'),
  S: rule(20, 40, 10, 'Line length S'),
  G: rule(10, 20, 10, 'Gap length G'),
};

function dashedProgram(N: number, S: number, G: number, lift: boolean): Program {
  return { before: [], rounds: N, body: lift ? [down, move(S), up, move(G)] : [down, move(S), move(G)] };
}

const t2C: Template = {
  id: '2C', version: 1, title: 'Dashed line', answerType: 'single', sectionId: 's2', courseIds: COURSES,
  ranges: rules2C, usesWords: false,
  fields: (p) => numberFields(rules2C, p),
  isValid: (v) => num(v, 'N') >= 2 && num(v, 'S') > 0 && num(v, 'G') > 0,
  build: (v) => {
    const N = num(v, 'N');
    const S = num(v, 'S');
    const G = num(v, 'G');
    return drawingQuestion(
      dashedProgram(N, S, G, true),
      [
        dashedProgram(N, S, G, false),
        dashedProgram(N - 1, S, G, true),
        dashedProgram(N + 1, S, G, true),
        dashedProgram(N, G, S, true),
      ],
      `a dashed line with ${N} dashes`,
    );
  },
};

export const penTemplates: Template[] = [t1A, t1B, t1C, t2A, t2B, t2C];
