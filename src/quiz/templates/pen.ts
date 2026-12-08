import { makeChoices } from '../choices';
import { normalDrawing, runPen, runPenState } from '../pen';
import type { Choice, CodeNode, PenCommand, QuestionBody, Segment, TemplateDef, Values } from '../types';
import { block, COURSES, loopNode, num, numberFields, rule, timesText } from './shared';

type Turn = 'left' | 'right';
const TURNS: readonly Turn[] = ['right', 'left'];

const turnOf = (v: Values, name: string): Turn => (v[name] === 'left' ? 'left' : 'right');
const other = (t: Turn): Turn => (t === 'left' ? 'right' : 'left');
const isTurn = (x: unknown): boolean => x === 'left' || x === 'right';

const down: PenCommand = { op: 'down' };
const up: PenCommand = { op: 'up' };
const move = (amount: number): PenCommand => ({ op: 'move', amount });
const right = (amount: number): PenCommand => ({ op: 'right', amount });
const left = (amount: number): PenCommand => ({ op: 'left', amount });
const turn = (t: Turn, amount: number): PenCommand => (t === 'left' ? left(amount) : right(amount));

function commandText(c: PenCommand): string {
  if (!('amount' in c)) return `pen ${c.op}`;
  if (c.op === 'move') return `move ${c.amount} steps`;
  return `turn ${c.op} ${c.amount} degrees`;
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
      `The actor starts facing up, with the pen up. The loop runs ${timesText(rounds)}. ` +
      'Put the commands inside the loop in an order that draws the target, in the same place: the dot is where the actor starts.',
    notes: [],
    target,
    choices: items.map((i): Choice => ({ id: i.id, text: commandText(i.command) })),
    key: { type: 'order', itemIds: items.map((i) => i.id), pen: { rounds, commands } },
    explanation: [
      `One right order is: ${items.map((i) => commandText(i.command)).join(', ')}.`,
      `The loop runs ${timesText(rounds)}, so these commands are done ${timesText(rounds)}.`,
      'The pen must be down before a move, or the move draws nothing.',
      'Another order is also right only if it draws the same lines in the same place, starting at the dot.',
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

const t1A: TemplateDef = {
  id: '1A', version: 1, title: 'Square with gaps', answerType: 'order', courseIds: COURSES,
  ranges: gapRules, usesWords: false,
  fields: (p) => numberFields(gapRules, p),
  isValid: (v) => num(v, 'L') > 0 && num(v, 'G') > 0 && num(v, 'L') !== num(v, 'G'),
  build: (v) => orderQuestion(4, gapItems(num(v, 'L'), num(v, 'G'), 'right', 90)),
};

const t1B: TemplateDef = {
  id: '1B', version: 1, title: 'Triangle with gaps', answerType: 'order', courseIds: COURSES,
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

const t1C: TemplateDef = {
  id: '1C', version: 1, title: 'Stairs', answerType: 'order', courseIds: COURSES,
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

const commandNode = (c: PenCommand): CodeNode =>
  block(c.op === 'down' || c.op === 'up' ? 'pen' : 'motion', commandText(c));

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
    notes: ['All drawings use the same scale.'],
    code: {
      style: 'blox',
      scripts: [[
        block('event', 'When Started'),
        ...correct.before.map(commandNode),
        loopNode(`repeat ${timesText(correct.rounds)}`, correct.body.map(commandNode)),
      ]],
    },
    choices: drawingChoices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `The loop runs ${timesText(correct.rounds)}.`,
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

const t2A: TemplateDef = {
  id: '2A', version: 1, title: 'Stairs drawing', answerType: 'single', courseIds: COURSES,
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

const t2B: TemplateDef = {
  id: '2B', version: 1, title: 'Square path', answerType: 'single', courseIds: COURSES,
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

const t2C: TemplateDef = {
  id: '2C', version: 1, title: 'Dashed line', answerType: 'single', courseIds: COURSES,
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

// ---------- The same ideas with fewer commands and fewer rounds ----------

const shapeRules = { L: rule(30, 60, 10, 'Side length L') };

const t1D: TemplateDef = {
  id: '1D', version: 1, title: 'Square', answerType: 'order', courseIds: COURSES,
  ranges: shapeRules, usesWords: false,
  fields: (p) => numberFields(shapeRules, p),
  isValid: (v) => num(v, 'L') > 0,
  build: (v) =>
    orderQuestion(4, [
      { id: 'down', command: down },
      { id: 'move-l', command: move(num(v, 'L')) },
      { id: 'turn', command: right(90) },
    ]),
};

const t1E: TemplateDef = {
  id: '1E', version: 1, title: 'Triangle', answerType: 'order', courseIds: COURSES,
  ranges: shapeRules, usesWords: false,
  fields: (p) => ({ ...numberFields(shapeRules, p), turn: TURNS }),
  isValid: (v) => num(v, 'L') > 0 && isTurn(v.turn),
  build: (v) =>
    orderQuestion(3, [
      { id: 'down', command: down },
      { id: 'move-l', command: move(num(v, 'L')) },
      { id: 'turn', command: turn(turnOf(v, 'turn'), 120) },
    ]),
};

const dashRules = {
  N: rule(2, 3, 1, 'Loop rounds N'),
  L: rule(20, 40, 10, 'Line length L'),
  G: rule(10, 20, 10, 'Gap length G'),
};

const t1F: TemplateDef = {
  id: '1F', version: 1, title: 'Dashes', answerType: 'order', courseIds: COURSES,
  ranges: dashRules, usesWords: false,
  fields: (p) => numberFields(dashRules, p),
  isValid: (v) => num(v, 'N') >= 1 && num(v, 'L') > 0 && num(v, 'G') > 0 && num(v, 'L') !== num(v, 'G'),
  build: (v) =>
    orderQuestion(num(v, 'N'), [
      { id: 'down', command: down },
      { id: 'move-l', command: move(num(v, 'L')) },
      { id: 'up', command: up },
      { id: 'move-g', command: move(num(v, 'G')) },
    ]),
};

const rules2D = { N: rule(2, 3, 1, 'Loop rounds N'), S: rule(20, 40, 10, 'Step length S') };

/** Up, then sideways: each round draws one step. */
function stepProgram(N: number, S: number, side: Turn): Program {
  return { before: [down], rounds: N, body: [move(S), turn(side, 90), move(S), turn(other(side), 90)] };
}

const t2D: TemplateDef = {
  id: '2D', version: 1, title: 'Steps', answerType: 'single', courseIds: COURSES,
  ranges: rules2D, usesWords: false,
  fields: (p) => ({ ...numberFields(rules2D, p), side: TURNS }),
  isValid: (v) => num(v, 'N') >= 2 && num(v, 'S') > 0 && isTurn(v.side),
  build: (v) => {
    const N = num(v, 'N');
    const S = num(v, 'S');
    const side = turnOf(v, 'side');
    return drawingQuestion(
      stepProgram(N, S, side),
      [stepProgram(N, S, other(side)), stepProgram(N - 1, S, side), stepProgram(N + 1, S, side)],
      `${N} steps going up and to the ${side}`,
    );
  },
};

const rules2E = { S: rule(30, 60, 10, 'Side length S') };

const t2E: TemplateDef = {
  id: '2E', version: 1, title: 'Square drawing', answerType: 'single', courseIds: COURSES,
  ranges: rules2E, usesWords: false,
  fields: (p) => ({ ...numberFields(rules2E, p), turn: TURNS }),
  isValid: (v) => num(v, 'S') > 0 && isTurn(v.turn),
  build: (v) => {
    const S = num(v, 'S');
    const t = turnOf(v, 'turn');
    return drawingQuestion(
      squarePathProgram(4, S, t, 90),
      [squarePathProgram(4, S, other(t), 90), squarePathProgram(3, S, t, 90), squarePathProgram(3, S, t, 120)],
      `a square that turns ${t} at every corner`,
    );
  },
};

const rules2F = {
  N: rule(2, 3, 1, 'Loop rounds N'),
  S: rule(20, 30, 10, 'Line length S'),
  G: rule(10, 20, 10, 'Gap length G'),
};

const t2F: TemplateDef = {
  id: '2F', version: 1, title: 'Dashes drawing', answerType: 'single', courseIds: COURSES,
  ranges: rules2F, usesWords: false,
  fields: (p) => numberFields(rules2F, p),
  isValid: (v) => num(v, 'N') >= 2 && num(v, 'S') > 0 && num(v, 'G') > 0,
  build: (v) => {
    const N = num(v, 'N');
    const S = num(v, 'S');
    const G = num(v, 'G');
    return drawingQuestion(
      dashedProgram(N, S, G, true),
      [dashedProgram(N, S, G, false), dashedProgram(N - 1, S, G, true), dashedProgram(N + 1, S, G, true)],
      `a dashed line with ${N} dashes`,
    );
  },
};

export const penTemplates: TemplateDef[] = [t1A, t1B, t1C, t2A, t2B, t2C, t1D, t1E, t1F, t2D, t2E, t2F];
