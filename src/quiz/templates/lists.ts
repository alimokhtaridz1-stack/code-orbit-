import { makeChoices } from '../choices';
import { shuffle } from '../random';
import type { CodeNode, QuestionBody, RangeRule, Rng, TemplateDef, Values } from '../types';
import { block, COURSES, loopNode, num, numberChoices, numberFields, rule, timesText } from './shared';

const ifNode = (text: string, body: CodeNode[]): CodeNode => ({ kind: 'if', text, body });

/** A whole number from lo to hi, both included. */
const draw = (rng: Rng, lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));
const isWhole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);
const isListOfWholes = (x: unknown): x is number[] => Array.isArray(x) && x.every(isWhole);

// ---------- Section 5: lists and random numbers ----------

type Statement = { text: string; correct: boolean; why: string };
type Kind5 = 'A' | 'B' | 'C';

const rules5 = {
  N: rule(5, 10, 1, 'Rounds N'),
  LO: rule(1, 3, 1, 'Lowest number LO'),
  SPAN: rule(2, 4, 1, 'Size of the range (HI - LO)'),
};
const rules5T = { ...rules5, T: rule(1, 7, 1, 'Number T') };

function statements5(kind: Kind5, N: number, LO: number, HI: number, T: number): Statement[] {
  const yes = (text: string, why: string): Statement => ({ text, correct: true, why });
  const no = (text: string, why: string): Statement => ({ text, correct: false, why });
  if (kind === 'A') {
    return [
      yes(`Every item in myList is ${T}.`, `Only the number ${T} is ever added.`),
      yes('myList can be empty.', `The random number may never be ${T}.`),
      yes(`myList has at most ${N} items.`, `There are ${N} rounds, and a round adds at most one item.`),
      no(`myList always has ${N} items.`, `A round adds nothing when the number is not ${T}.`),
      no(`myList always contains ${T}.`, `The random number may never be ${T}.`),
      no(`myList can contain a number other than ${T}.`, `Only the number ${T} is ever added.`),
    ];
  }
  if (kind === 'B') {
    return [
      yes(`myList always has ${N} items.`, `Every one of the ${N} rounds adds an item.`),
      yes(`Every item in myList is from ${LO} to ${HI}.`, `The random number is always from ${LO} to ${HI}.`),
      yes('The same number can be in myList more than once.', 'The random number can be the same in two rounds.'),
      no(`myList always contains every number from ${LO} to ${HI}.`, 'The random numbers may miss some numbers.'),
      no('No number can be in myList twice.', 'The random number can be the same in two rounds.'),
      no('myList can be empty.', `Every one of the ${N} rounds adds an item.`),
    ];
  }
  return [
    yes(`Every item in myList is greater than ${T}.`, `Only a number greater than ${T} is added.`),
    yes('myList can be empty.', `Every random number may be ${T} or less.`),
    yes(`myList has at most ${N} items.`, `There are ${N} rounds, and a round adds at most one item.`),
    no(`myList always has ${N} items.`, `A round adds nothing when the number is ${T} or less.`),
    no(`myList can contain ${T}.`, `${T} is not greater than ${T}, so it is never added.`),
    no(`myList always contains ${HI}.`, `The random number may never be ${HI}.`),
  ];
}

function question5(kind: Kind5, v: Values, rng: Rng): QuestionBody {
  const N = num(v, 'N');
  const LO = num(v, 'LO');
  const HI = LO + num(v, 'SPAN');
  const T = kind === 'B' ? 0 : num(v, 'T');
  const all = statements5(kind, N, LO, HI, T);
  const correctCount = draw(rng, 1, 3);
  const shown = shuffle(
    [
      ...shuffle(all.filter((s) => s.correct), rng).slice(0, correctCount),
      ...shuffle(all.filter((s) => !s.correct), rng).slice(0, 4 - correctCount),
    ],
    rng,
  );
  const choices = shown.map((s, i) => ({ id: `c${i + 1}`, text: s.text }));

  const add = block('list', 'add value of number to myList as last');
  const pick = block('variable', `set number to pick random ${LO} to ${HI}`);
  const body: CodeNode[] =
    kind === 'A' ? [pick, ifNode(`if value of number = ${T} then`, [add])]
    : kind === 'C' ? [pick, ifNode(`if ${T} < value of number then`, [add])]
    : [pick, add];
  const rule5 =
    kind === 'A' ? `A number is added only when it is ${T}.`
    : kind === 'C' ? `A number is added only when it is greater than ${T}.`
    : 'Every number is added.';

  return {
    prompt:
      `The list myList starts empty. The code picks a random whole number from ${LO} to ${HI} in each round. ` +
      'Which statements are definitely true when the code has finished? Choose all of them.',
    notes: ['"Can" means it is possible when the program runs.', '"Every item" is also true for an empty list.'],
    code: {
      style: 'blox',
      scripts: [[block('event', 'When Started'), block('list', 'set myList to array of'), loopNode(`repeat ${timesText(N)}`, body)]],
    },
    choices,
    key: { type: 'multiple', choiceIds: choices.filter((_, i) => shown[i]!.correct).map((c) => c.id) },
    explanation: [
      `myList starts empty. The loop runs ${timesText(N)} and picks a number from ${LO} to ${HI} each time. ${rule5}`,
      ...shown.map((s) => `"${s.text}" is ${s.correct ? 'true' : 'false'}. ${s.why}`),
      `So ${correctCount} of the 4 statements ${correctCount === 1 ? 'is' : 'are'} definitely true.`,
    ],
  };
}

function valid5(v: Values, kind: Kind5): boolean {
  const N = num(v, 'N');
  const LO = num(v, 'LO');
  const SPAN = num(v, 'SPAN');
  if (![N, LO, SPAN].every(Number.isInteger) || N < 2 || LO < 1 || SPAN < 1) return false;
  if (kind === 'B') return true;
  const T = num(v, 'T');
  return Number.isInteger(T) && T >= LO && T <= LO + SPAN - (kind === 'C' ? 1 : 0);
}

function template5(kind: Kind5, title: string, id: '5A' | '5B' | '5C' | '5F' = kind === 'A' ? '5A' : kind === 'B' ? '5B' : '5C', rules: Record<string, RangeRule> = kind === 'B' ? rules5 : rules5T): TemplateDef {
  return {
    id,
    version: 1, title, answerType: 'multiple',
    courseIds: COURSES, ranges: rules, usesWords: false,
    fields: (p) => numberFields(rules, p),
    isValid: (v) => valid5(v, kind),
    build: (v, rng) => question5(kind, v, rng),
  };
}

// ---------- Section 6: list items and conditions ----------

/** The size of the list, the checks, the biggest item and the biggest increase. */
type ListShape = { size: number; checks: number; maxItem: number; maxIncrease: number };
const LONG: ListShape = { size: 9, checks: 4, maxItem: 99, maxIncrease: 9 };
const SHORT: ListShape = { size: 5, checks: 3, maxItem: 20, maxIncrease: 5 };

const rules6AB = { T: rule(30, 70, 1, 'Limit T') };
const rules6C = { L: rule(5, 7, 1, 'List length L') };
const rules6DE = { T: rule(5, 15, 1, 'Limit T') };
const rules6F = { L: rule(4, 5, 1, 'List length L') };

function valid6AB(v: Values, shape: ListShape = LONG): boolean {
  const T = v.T;
  if (!isWhole(T) || T < 2 || T > shape.maxItem) return false; // one item must fit below T and one at or above it
  if (v.list === undefined && v.positions === undefined && v.increases === undefined) return true;
  const { list, positions, increases } = v;
  if (!isListOfWholes(list) || !isListOfWholes(positions) || !isListOfWholes(increases)) return false;
  if (list.length !== shape.size || list.some((n) => n < 1 || n > shape.maxItem)) return false;
  if (positions.length !== shape.checks || positions.some((p, i) => p < 1 || p > shape.size || (i > 0 && p <= positions[i - 1]!))) {
    return false;
  }
  if (increases.length !== shape.checks || new Set(increases).size !== shape.checks || increases.some((n) => n < 1 || n > shape.maxIncrease)) {
    return false;
  }
  const trueChecks = positions.filter((p) => list[p - 1]! < T).length;
  return trueChecks >= 1 && trueChecks <= shape.checks - 1;
}

/** Builds the list, the checked positions and the increases directly, so no retry is needed. */
function expand6AB(v: Values, rng: Rng, shape: ListShape = LONG): Values {
  if (!valid6AB({ T: num(v, 'T') }, shape)) return v;
  const T = num(v, 'T');
  const all = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);
  const positions = shuffle(all(shape.size), rng).slice(0, shape.checks).sort((a, b) => a - b);
  const trueCount = draw(rng, 1, shape.checks - 1);
  const trueChecks = new Set(shuffle(all(shape.checks).map((n) => n - 1), rng).slice(0, trueCount));
  const list = Array.from({ length: shape.size }, () => draw(rng, 1, shape.maxItem));
  positions.forEach((p, i) => {
    list[p - 1] = trueChecks.has(i) ? draw(rng, 1, T - 1) : draw(rng, T, shape.maxItem);
  });
  const increases = shuffle(all(shape.maxIncrease), rng).slice(0, shape.checks);
  return { ...v, list, positions, increases };
}

function question6AB(kind: 'count' | 'sum', v: Values): QuestionBody {
  const T = num(v, 'T');
  const list = v.list as number[];
  const positions = v.positions as number[];
  const increases = v.increases as number[];

  let total = 0;
  let times = 0;
  let lastTrue = 0;
  const lines = positions.map((pos, i) => {
    const value = list[pos - 1]!;
    const head = `Check ${i + 1}: item ${pos} is ${value}. ${value} < ${T} is ${value < T}`;
    if (value >= T) return `${head}, so total stays ${total}.`;
    total += increases[i]!;
    times++;
    lastTrue = increases[i]!;
    return `${head}, so total goes up by ${increases[i]} and is now ${total}.`;
  });

  const { choices, correctId } =
    kind === 'count'
      ? makeChoices(String(times), [], positions.length >= 4 ? ['1', '2', '3', '4'] : ['0', '1', '2', '3'])
      : numberChoices(total, [times, increases.reduce((s, n) => s + n, 0), total - lastTrue], (n) => n >= 0, JSON.stringify(v));

  return {
    prompt:
      kind === 'count'
        ? 'Count how many times total increases when the code has finished.'
        : 'What is the final value of total when the code has finished?',
    notes: [`The list goals is: ${list.join(', ')}. Item 1 is the first item.`],
    code: {
      style: 'blox',
      scripts: [[
        block('event', 'When Started'),
        block('variable', 'set total to 0'),
        ...positions.map((pos, i) =>
          ifNode(`if item ${pos} of goals variable < ${T} then`, [block('variable', `increment total by: ${increases[i]}`)]),
        ),
      ]],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      'total starts at 0. Each check looks at one item of the list.',
      ...lines,
      kind === 'count'
        ? `So total increases ${times} ${times === 1 ? 'time' : 'times'}.`
        : `So the final value of total is ${total}.`,
    ],
  };
}

function template6AB(id: '6A' | '6B' | '6D' | '6E', title: string, kind: 'count' | 'sum', shape: ListShape = LONG): TemplateDef {
  const rules = shape === LONG ? rules6AB : rules6DE;
  return {
    id, version: 1, title, answerType: 'single',
    courseIds: COURSES, ranges: rules, usesWords: false,
    fields: (p) => numberFields(rules, p),
    isValid: (v) => valid6AB(v, shape),
    expand: (v, rng) => expand6AB(v, rng, shape),
    build: (v) => question6AB(kind, v),
  };
}

const countUps = (list: number[]): number => list.slice(1).filter((n, i) => list[i]! < n).length;

function valid6C(v: Values, maxItem = LONG.maxItem): boolean {
  const L = v.L;
  if (!isWhole(L) || L < 3 || L > maxItem) return false;
  if (v.list === undefined) return true;
  const { list } = v;
  if (!isListOfWholes(list) || list.length !== L || new Set(list).size !== L) return false;
  if (list.some((n) => n < 1 || n > maxItem)) return false;
  const ups = countUps(list);
  return ups >= 1 && ups <= L - 2;
}

/** Picks L different numbers directly, then breaks a straight run so there is a true and a false check. */
function expand6C(v: Values, rng: Rng, maxItem = LONG.maxItem): Values {
  if (!valid6C({ L: num(v, 'L') }, maxItem)) return v;
  const L = num(v, 'L');
  const list = shuffle(Array.from({ length: maxItem }, (_, i) => i + 1), rng).slice(0, L);
  const ups = countUps(list);
  if (ups === 0 || ups === L - 1) [list[1], list[2]] = [list[2]!, list[1]!];
  return { ...v, list };
}

function question6C(v: Values): QuestionBody {
  const list = v.list as number[];
  const L = list.length;
  let score = 0;
  const lines: string[] = [];
  for (let i = 0; i < L - 1; i++) {
    const [a, b] = [list[i]!, list[i + 1]!];
    const head = `Pair ${i + 1}: ${a} and ${b}. ${a} < ${b} is ${a < b}`;
    if (a < b) {
      score++;
      lines.push(`${head}, so score is now ${score}.`);
    } else lines.push(`${head}, so score stays ${score}.`);
  }
  const falseChecks = L - 1 - score;
  const { choices, correctId } = numberChoices(score, [falseChecks, L - 1, L], (n) => n >= 0, JSON.stringify(v));
  return {
    prompt: 'What is the value of score when the steps have finished?',
    notes: [`The list numbers is: ${list.join(', ')}. Item 1 is the first item.`],
    code: {
      style: 'steps',
      scripts: [[
        block('step', 'Set score to 0'),
        block('step', 'Set index to 1'),
        loopNode(`Repeat while index is less than ${L}`, [
          ifNode('If item index of numbers is smaller than the next item', [block('step', 'Add 1 to score')]),
          block('step', 'Add 1 to index'),
        ]),
      ]],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `score starts at 0 and index starts at 1. The list has ${L} items.`,
      ...lines,
      `The loop stops when index is ${L}, so the last item is only used as the right-hand number.`,
      `So the final score is ${score}.`,
    ],
  };
}

const t6C: TemplateDef = {
  id: '6C', version: 1, title: 'Count the increasing pairs', answerType: 'single',
  courseIds: COURSES, ranges: rules6C, usesWords: false,
  fields: (p) => numberFields(rules6C, p),
  isValid: (v) => valid6C(v),
  expand: (v, rng) => expand6C(v, rng),
  build: (v) => question6C(v),
};

const t6F: TemplateDef = {
  id: '6F', version: 1, title: 'Pairs going up', answerType: 'single',
  courseIds: COURSES, ranges: rules6F, usesWords: false,
  fields: (p) => numberFields(rules6F, p),
  isValid: (v) => valid6C(v, SHORT.maxItem),
  expand: (v, rng) => expand6C(v, rng, SHORT.maxItem),
  build: (v) => question6C(v),
};

// ---------- More list questions: fill a list, count its items ----------

const rules5D = { N: rule(3, 4, 1, 'Rounds N'), S: rule(1, 5, 1, 'Start number S'), D: rule(1, 2, 1, 'Increase D') };
const rules5E = { N: rule(2, 6, 1, 'Rounds N'), V: rule(1, 9, 1, 'Number V') };
const rules5F = { N: rule(2, 4, 1, 'Rounds N'), LO: rule(1, 1, 1, 'Lowest number LO'), SPAN: rule(1, 2, 1, 'Size of the range (HI - LO)') };

const listText = (items: number[]): string => items.join(', ');

function question5D(N: number, S: number, D: number): QuestionBody {
  const items = Array.from({ length: N }, (_, i) => S + i * D);
  const lines = items.map((n, i) => `Round ${i + 1}: number is ${n}, so ${n} is added. myList is now: ${listText(items.slice(0, i + 1))}.`);
  const plus = (k: number) => Array.from({ length: k }, (_, i) => S + i * D);
  const { choices, correctId } = makeChoices(
    listText(items),
    // One list one item too short or too long, not both: else the right answer is always the middle length.
    [listText(plus((N + S) % 2 === 0 ? N - 1 : N + 1)), listText(items.map((n) => n + D)), listText(items.map(() => S))],
    [listText(items.map((n) => n + 1)), listText(items.map((n) => n - 1))],
  );
  return {
    prompt: 'What is in myList when the code has finished?',
    notes: ['Items are shown in order, item 1 first.'],
    code: {
      style: 'blox',
      scripts: [[
        block('event', 'When Started'),
        block('list', 'set myList to array of'),
        block('variable', `set number to ${S}`),
        loopNode(`repeat ${timesText(N)}`, [
          block('list', 'add value of number to myList as last'),
          block('variable', `increment number by: ${D}`),
        ]),
      ]],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `myList starts empty and number starts at ${S}. Each round adds number to the end, then makes it ${D} bigger.`,
      ...lines,
      `So myList is ${listText(items)}.`,
    ],
  };
}

const t5D: TemplateDef = {
  id: '5D', version: 1, title: 'Fill a list', answerType: 'single',
  courseIds: COURSES, ranges: rules5D, usesWords: false,
  fields: (p) => numberFields(rules5D, p),
  isValid: (v) => [num(v, 'N'), num(v, 'S'), num(v, 'D')].every(Number.isInteger) && num(v, 'N') >= 2 && num(v, 'D') >= 1,
  build: (v) => question5D(num(v, 'N'), num(v, 'S'), num(v, 'D')),
};

function question5E(N: number, V: number): QuestionBody {
  const answer = N + 1;
  const { choices, correctId } = numberChoices(answer, [N, N + 2, 1], (n) => n >= 0, `${N},${V}`);
  return {
    prompt: 'How many items are in myList when the code has finished?',
    notes: [],
    code: {
      style: 'blox',
      scripts: [[
        block('event', 'When Started'),
        block('list', 'set myList to array of'),
        loopNode(`repeat ${timesText(N)}`, [block('list', `add ${V} to myList as last`)]),
        block('list', `add ${V + 1} to myList as last`),
      ]],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      'myList starts empty.',
      `The loop runs ${timesText(N)} and adds one item each time, so myList has ${N} items.`,
      `The last block adds one more item after the loop.`,
      `So myList has ${answer} items.`,
    ],
  };
}

const t5E: TemplateDef = {
  id: '5E', version: 1, title: 'Count the items in a list', answerType: 'single',
  courseIds: COURSES, ranges: rules5E, usesWords: false,
  fields: (p) => numberFields(rules5E, p),
  isValid: (v) => Number.isInteger(num(v, 'N')) && num(v, 'N') >= 1 && Number.isInteger(num(v, 'V')),
  build: (v) => question5E(num(v, 'N'), num(v, 'V')),
};

export const listTemplates: TemplateDef[] = [
  template5('A', 'Lists: add only one number'),
  template5('B', 'Lists: add every number'),
  template5('C', 'Lists: add only bigger numbers'),
  template6AB('6A', 'List checks: how many times', 'count'),
  template6AB('6B', 'List checks: final value', 'sum'),
  t6C,
  t5D,
  t5E,
  template5('B', 'Lists: random numbers in a short loop', '5F', rules5F),
  template6AB('6D', 'List checks: count the yes answers', 'count', SHORT),
  template6AB('6E', 'List checks: add up', 'sum', SHORT),
  t6F,
];
