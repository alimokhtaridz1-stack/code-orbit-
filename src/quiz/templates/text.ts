import { makeChoices } from '../choices';
import type { CodeNode, QuestionBody, Rng, TemplateDef, Values } from '../types';
import { WORDS } from '../words';
import { block, COURSES, loopNode, num, numberChoices, numberFields, rule, timesText } from './shared';

// ---------- Section 9: text handling (plain-language steps) ----------

const wordOf = (v: Values): string => String(v.word);
const quote = (s: string): string => `"${s}"`;
const step = (text: string): CodeNode => block('step', text);

const rulesLetter = { I: rule(2, 7, 1, 'Letter number I') };
const rulesPoints = { M: rule(1.5, 2.5, 0.5, 'Points per letter M'), S: rule(1, 4, 1, 'Seconds S') };
const rulesBuild = { N: rule(3, 7, 1, 'Hashes N') };

/** The words come from the teacher's list if there is one, and from the built-in list if not. */
const fieldsWithWords = (rules: Record<string, ReturnType<typeof rule>>, p: Parameters<TemplateDef['fields']>[0]) => ({
  word: [...(p.words ?? WORDS)],
  ...numberFields(rules, p),
});

/** I is from 2 to the second-last letter. */
function validLetter(v: Values): boolean {
  const word = v.word;
  const I = num(v, 'I');
  return typeof word === 'string' && Number.isInteger(I) && I >= 2 && I <= word.length - 1;
}

/** Items on either side of position i (0-based), nearest first. */
function nearestFirst<T>(items: T[], i: number): T[] {
  const out: T[] = [];
  for (let d = 1; d < items.length; d++) {
    for (const j of [i + d, i - d]) if (j >= 0 && j < items.length) out.push(items[j]!);
  }
  return out;
}

// 9A: find a letter

function question9A(word: string, I: number): QuestionBody {
  const letters = word.split('');
  const letter = letters[I - 1]!;
  const { choices, correctId } = makeChoices(
    letter,
    [letters[I - 2]!, letters[I]!, letters[0]!],
    nearestFirst(letters, I - 1),
  );
  return {
    prompt: `What is the value of answer when the steps have finished? Letters are counted from 1.`,
    notes: [],
    code: { style: 'steps', scripts: [[step(`Set word to ${quote(word)}`), step(`Set answer to letter ${I} of word`)]] },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `Step 1: word is ${quote(word)}.`,
      `Step 2: letter ${I} of ${quote(word)} is ${letter}, so answer is ${letter}.`,
      `So the answer is ${letter}.`,
    ],
  };
}

const t9A: TemplateDef = {
  id: '9A', version: 1, title: 'Find a letter', answerType: 'single',
  courseIds: COURSES, ranges: rulesLetter, usesWords: true,
  fields: (p) => fieldsWithWords(rulesLetter, p),
  isValid: validLetter,
  build: (v) => question9A(wordOf(v), num(v, 'I')),
};

// 9B: move a letter

function question9B(word: string, I: number): QuestionBody {
  const letters = word.split('');
  const show = (list: string[]): string => list.join(', ');
  const copied = [...letters, letters[I - 1]!];
  const answer = [...letters.slice(0, I - 1), ...letters.slice(I), letters[I - 1]!];
  const moveNext = [...letters.slice(0, I), ...letters.slice(I + 1), letters[I]!];
  // Nearby answers swap two neighbouring letters of the right answer.
  const swaps = answer.slice(1).map((_, j) => {
    const out = [...answer];
    [out[j], out[j + 1]] = [out[j + 1]!, out[j]!];
    return show(out);
  });
  const { choices, correctId } = makeChoices(show(answer), [show(letters), show(copied), show(moveNext)], swaps);
  return {
    prompt: 'What is in the list letters when the steps have finished? Items are counted from 1.',
    notes: [],
    code: {
      style: 'steps',
      scripts: [[
        step(`Put the letters of the word into the list letters: ${show(letters)}`),
        step(`Copy item ${I} of letters to the end of letters`),
        step(`Delete item ${I} of letters`),
      ]],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `The list letters starts as: ${show(letters)}.`,
      `Step 2: copy item ${I} (${letters[I - 1]}) to the end: ${show(copied)}.`,
      `Step 3: delete item ${I} (the original ${letters[I - 1]}): ${show(answer)}.`,
      `So the final list is ${show(answer)}.`,
    ],
  };
}

const t9B: TemplateDef = {
  id: '9B', version: 1, title: 'Move a letter', answerType: 'single',
  courseIds: COURSES, ranges: rulesLetter, usesWords: true,
  fields: (p) => fieldsWithWords(rulesLetter, p),
  isValid: validLetter,
  build: (v) => question9B(wordOf(v), num(v, 'I')),
};

// 9C: word points

function question9C(word: string, M: number, S: number): QuestionBody {
  const length = word.length;
  const start = length * M;
  const answer = start - S;
  const lines: string[] = [];
  for (let second = 1; second <= S; second++) {
    lines.push(`Second ${second}: points goes down by 1 to ${start - second}.`);
  }
  const { choices, correctId } = numberChoices(answer, [start, start - (S + 1), length - S], (n) => n >= 0);
  return {
    prompt: `How many points are left after ${S} ${S === 1 ? 'second' : 'seconds'}?`,
    notes: ['Each time round the loop is one second.'],
    code: {
      style: 'steps',
      scripts: [[
        step(`Set word to ${quote(word)}`),
        step(`Set points to the length of word times ${M}`),
        loopNode(`Repeat ${timesText(S)}`, [step('Wait 1 second'), step('Take away 1 from points')]),
      ]],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `Step 1: word is ${quote(word)}.`,
      `Step 2: the length of ${quote(word)} is ${length}, and ${length} times ${M} is ${start}, so points is ${start}.`,
      ...lines,
      `So ${answer} points are left after ${S} ${S === 1 ? 'second' : 'seconds'}.`,
    ],
  };
}

const t9C: TemplateDef = {
  id: '9C', version: 1, title: 'Word points', answerType: 'single',
  courseIds: COURSES, ranges: rulesPoints, usesWords: true,
  fields: (p) => fieldsWithWords(rulesPoints, p),
  isValid: (v) => {
    const [M, S] = [num(v, 'M'), num(v, 'S')];
    return typeof v.word === 'string' && M > 0 && Number.isInteger(S) && S >= 1 && v.word.length * M - S >= 0;
  },
  build: (v) => question9C(wordOf(v), num(v, 'M'), num(v, 'S')),
};

// 9D: build text

const MAX_HASHES = 9;
/** The sign added in the loop. It changes with the values, so a student cannot learn one answer by heart. */
const MARKS = ['#', '*', '+'];

function question9D(N: number, mark: string, rng: Rng): QuestionBody {
  const dashes = (hashes: number): string => `-${mark.repeat(hashes)}-`;
  const answer = dashes(N);
  const lines: string[] = [];
  for (let round = 1; round <= N; round++) {
    lines.push(`Round ${round}: add "${mark}". text is "-${mark.repeat(round)}".`);
  }
  // Wrong answers with fewer or more signs. Which ones changes from question to question, so the right
  // answer is not always the middle length.
  const fewer = [N - 1, N - 2, N - 3].filter((h) => h >= 1);
  const more = [N + 1, N + 2, N + 3].filter((h) => h <= MAX_HASHES);
  const below = Math.min(fewer.length, Math.floor(rng() * 4));
  const wrong = [...fewer.slice(0, below), ...more, ...fewer.slice(below)].slice(0, 3).map(dashes);
  const { choices, correctId } = makeChoices(answer, wrong, [`-${mark.repeat(N)}`, `${mark.repeat(N)}-`]);
  return {
    prompt: 'What is text when the steps have finished?',
    notes: [],
    code: {
      style: 'steps',
      scripts: [[
        step('Set text to "-"'),
        loopNode(`Repeat ${timesText(N)}`, [step(`Add "${mark}" to the end of text`)]),
        step('Add "-" to the end of text'),
      ]],
    },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      'Step 1: text is "-".',
      ...lines,
      `Last step: add "-". text is "${answer}".`,
      `So the final text is ${answer}.`,
    ],
  };
}

const t9D: TemplateDef = {
  id: '9D', version: 1, title: 'Build text', answerType: 'single',
  courseIds: COURSES, ranges: rulesBuild, usesWords: false,
  fields: (p) => ({ ...numberFields(rulesBuild, p), mark: MARKS }),
  isValid: (v) => Number.isInteger(num(v, 'N')) && num(v, 'N') >= 1 && MARKS.includes(String(v.mark)),
  build: (v, rng) => question9D(num(v, 'N'), String(v.mark), rng),
};

// ---------- The same ideas with fewer steps and smaller numbers ----------

const rulesEarlyLetter = { I: rule(2, 3, 1, 'Letter number I') };

const t9E: TemplateDef = {
  id: '9E', version: 1, title: 'Find a letter near the start', answerType: 'single',
  courseIds: COURSES, ranges: rulesEarlyLetter, usesWords: true,
  fields: (p) => fieldsWithWords(rulesEarlyLetter, p),
  isValid: validLetter,
  build: (v) => question9A(wordOf(v), num(v, 'I')),
};

function question9F(word: string): QuestionBody {
  const length = word.length;
  const { choices, correctId } = numberChoices(length, [length - 1, length + 1, length + 2], (n) => n >= 1, word);
  return {
    prompt: 'What is the value of size when the steps have finished?',
    notes: [],
    code: { style: 'steps', scripts: [[step(`Set word to ${quote(word)}`), step('Set size to the length of word')]] },
    choices,
    key: { type: 'single', choiceId: correctId },
    explanation: [
      `Step 1: word is ${quote(word)}.`,
      `Step 2: ${quote(word)} has ${length} letters, so size is ${length}.`,
      `So the answer is ${length}.`,
    ],
  };
}

const t9F: TemplateDef = {
  id: '9F', version: 1, title: 'Length of a word', answerType: 'single',
  courseIds: COURSES, ranges: {}, usesWords: true,
  fields: (p) => fieldsWithWords({}, p),
  isValid: (v) => typeof v.word === 'string' && v.word.length >= 1,
  build: (v) => question9F(wordOf(v)),
};

const rulesWholePoints = { M: rule(1, 2, 1, 'Points per letter M'), S: rule(1, 2, 1, 'Seconds S') };

const t9G: TemplateDef = {
  id: '9G', version: 1, title: 'Word points in whole numbers', answerType: 'single',
  courseIds: COURSES, ranges: rulesWholePoints, usesWords: true,
  fields: (p) => fieldsWithWords(rulesWholePoints, p),
  isValid: (v) => {
    const [M, S] = [num(v, 'M'), num(v, 'S')];
    return typeof v.word === 'string' && Number.isInteger(M) && M >= 1 && Number.isInteger(S) && S >= 1 && v.word.length * M - S >= 0;
  },
  build: (v) => question9C(wordOf(v), num(v, 'M'), num(v, 'S')),
};

const rulesShortBuild = { N: rule(1, 3, 1, 'Hashes N') };

const t9H: TemplateDef = {
  id: '9H', version: 1, title: 'Build a short text', answerType: 'single',
  courseIds: COURSES, ranges: rulesShortBuild, usesWords: false,
  fields: (p) => ({ ...numberFields(rulesShortBuild, p), mark: MARKS }),
  isValid: (v) => Number.isInteger(num(v, 'N')) && num(v, 'N') >= 1 && MARKS.includes(String(v.mark)),
  build: (v, rng) => question9D(num(v, 'N'), String(v.mark), rng),
};

export const textTemplates: TemplateDef[] = [t9A, t9B, t9C, t9D, t9E, t9F, t9G, t9H];
