import type { TemplateDef } from '../../types';
import {
  distinct, drawnTemplate, factTemplate, ind, int, LIST_NAMES, n, nums, numberSingle, pick, py, pyList, row, s, single, typed,
} from './kit';

// ---------- Section 5: Sum, count and conditional sum ----------

const total = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const sumCode = (L: string, xs: readonly number[], cond?: string, add = `${L}[i]`, start = 0): string[] => [
  'when started:',
  ind(1, `${L} = ${pyList(xs)}`),
  ind(1, `s = ${start}`),
  ind(1, `for i in range(len(${L})):`),
  ...(cond ? [ind(2, `if ${cond}:`), ind(3, `s += ${add}`)] : [ind(2, `s = s + ${add}`)]),
  ind(1, 'say(s)'),
];

// M5A: sum
const tM5A: TemplateDef = drawnTemplate('M5A', 'The sum of a list', 'single', (rng) => (
  { values: { L: pick(rng, LIST_NAMES), xs: distinct(rng, int(rng, 3, 5), 1, 15) } }
), (v) => {
  const [L, xs] = [s(v, 'L'), nums(v, 'xs')];
  return {
    prompt: 'This code runs the sum programming theorem. What does the actor say?', notes: [],
    code: py(sumCode(L, xs)),
    ...numberSingle(total(xs), [total(xs) - xs[xs.length - 1]!, total(xs) - xs[0]!, Math.max(...xs)], (m) => m >= 0),
    explanation: [`s starts at 0 and the loop adds every item: ${xs.join(' + ')} = ${total(xs)}.`],
  };
});

// M5B: which theorem (quiz 1/4)
const sumForm = (L: string, S: string) => ({
  prompt: 'Which programming theorem is this?',
  code: [`${S} = 0`, `for i in range(len(${L})):`, ind(1, `${S} = ${S} + ${L}[i]`)],
  correct: 'Sum', wrong: ['Minimum selection', 'Counting', 'Linear search'],
  explanation: [`${S} starts at 0 and every item is added to it, so at the end ${S} is the sum of the list.`],
});
const tM5B = factTemplate('M5B', 'Name the theorem: sum', [sumForm('N', 's'), sumForm('list1', 'total'), sumForm('scores', 'sum1')]);

// M5C: sum++ (quiz 1/4)
const plusForm = (S: string) => ({
  prompt: 'Which code is certainly NOT good for adding 1?',
  correct: `${S}++`, wrong: [`${S} += 1`, `${S} = ${S} + 1`, `${S} = 1 + ${S}`], mono: true,
  explanation: [`"${S}++" does not exist in Python. The other three all add 1 to ${S}.`],
});
const tM5C = factTemplate('M5C', 'Not a way to add', [plusForm('sum'), plusForm('total'), plusForm('count')]);

/** A list of different numbers where some, but not all, pass the test. */
const mixedList = (rng: () => number, test: (x: number, K: number) => boolean) => {
  const xs = distinct(rng, int(rng, 5, 6), 1, 15);
  const K = int(rng, 4, 12);
  const pass = xs.filter((x) => test(x, K)).length;
  return pass >= 2 && pass <= xs.length - 1 ? { values: { xs, K } } : null;
};

// M5D: conditional sum
const tM5D: TemplateDef = drawnTemplate('M5D', 'Sum only some items', 'text', (rng) => mixedList(rng, (x, K) => x < K), (v) => {
  const [xs, K] = [nums(v, 'xs'), n(v, 'K')];
  const small = xs.filter((x) => x < K);
  return {
    prompt: 'What does the actor say? Type a number.', notes: [],
    code: py(sumCode('myList', xs, `myList[i] < ${K}`)),
    ...typed(total(small)),
    explanation: [`Only the items less than ${K} are added: ${small.join(' + ')} = ${total(small)}.`],
  };
});

// M5E: fill the gap (practice exam Q3)
const tM5E: TemplateDef = drawnTemplate('M5E', 'Fill the condition for a sum', 'single', (rng) => mixedList(rng, (x, K) => x < K), (v) => {
  const [xs, K] = [nums(v, 'xs'), n(v, 'K')];
  return {
    prompt: `The code should add up the items that are less than ${K}. What goes in the gap?`, notes: [],
    code: py(['when started:', ind(1, `myList = ${pyList(xs)}`), ind(1, 'sum1 = 0'), ind(1, 'for i in range(0, len(myList)):'),
      ind(2, 'if ____:'), ind(3, 'sum1 += myList[i]'), ind(1, 'say(sum1)')]),
    ...single(`myList[i] < ${K}`, [`myList[i] > ${K}`, `i < ${K}`, `myList[i] == ${K}`], [], true),
    explanation: [
      `myList[i] is the item, i is only its place. To add the items less than ${K}, the condition is myList[i] < ${K}.`,
    ],
  };
});

// M5F: count
const tM5F: TemplateDef = drawnTemplate('M5F', 'Count the items greater than a number', 'text', (rng) => mixedList(rng, (x, K) => x > K), (v) => {
  const [xs, K] = [nums(v, 'xs'), n(v, 'K')];
  const big = xs.filter((x) => x > K);
  return {
    prompt: 'What does the actor say? Type a number.', notes: [],
    code: py(['when started:', ind(1, `list1 = ${pyList(xs)}`), ind(1, 'count = 0'), ind(1, 'for i in range(len(list1)):'),
      ind(2, `if list1[i] > ${K}:`), ind(3, 'count += 1'), ind(1, 'say(count)')]),
    ...typed(big.length),
    explanation: [`count goes up by 1 for each item greater than ${K}: ${big.join(', ')}. That is ${big.length} items.`],
  };
});

// M5G: count the even numbers
const tM5G: TemplateDef = drawnTemplate('M5G', 'Count the even numbers', 'text', (rng) => {
  const xs = distinct(rng, int(rng, 5, 6), 1, 20);
  const even = xs.filter((x) => x % 2 === 0).length;
  return even >= 1 && even < xs.length ? { values: { xs } } : null;
}, (v) => {
  const xs = nums(v, 'xs');
  const even = xs.filter((x) => x % 2 === 0);
  return {
    prompt: 'What does the actor say? Type a number.', notes: ['x % 2 is the remainder when x is divided by 2.'],
    code: py(['when started:', ind(1, `list1 = ${pyList(xs)}`), ind(1, 'count = 0'), ind(1, 'for i in range(len(list1)):'),
      ind(2, 'if list1[i] % 2 == 0:'), ind(3, 'count += 1'), ind(1, 'say(count)')]),
    ...typed(even.length),
    explanation: ['A number is even when the remainder after dividing by 2 is 0.', even.length === 1 ? `The only even number is ${even[0]}, so count is 1.` : `The even numbers are ${even.join(', ')}. That is ${even.length}.`],
  };
});

// M5H: a conditional sum needs a condition (quiz)
const tM5H = factTemplate('M5H', 'What a conditional sum needs', [
  { prompt: 'What do we always need for a conditional sum?', correct: 'A condition', wrong: ['A sorted list', 'A second list', 'A minimum'],
    explanation: ['A conditional sum adds only the items that pass a condition, for example "if list1[i] > 5:".'] },
  { prompt: 'What makes a conditional sum different from a sum?', correct: 'It adds only the items that pass a condition',
    wrong: ['It adds every item twice', 'It starts from the last item', 'It works only on sorted lists'],
    explanation: ['A sum adds every item. A conditional sum has an if inside the loop, so it adds only some items.'] },
]);

// M5I: not a theorem (quizzes 2/4, 4/4)
const tM5I = factTemplate('M5I', 'Which is not a programming theorem', [
  { prompt: 'Which one is NOT a programming theorem?', correct: 'Delete', wrong: ['Sum', 'Counting', 'Minimum selection'],
    explanation: ['Sum, counting, minimum and maximum selection, linear search and sorting are programming theorems. Delete is not.'] },
  { prompt: 'Which one is NOT a programming theorem?', correct: 'Delete', wrong: ['Linear search', 'Maximum selection', 'Conditional sum'],
    explanation: ['Linear search, maximum selection and conditional sum are programming theorems. Delete is not.'] },
]);

// M5J: find the mistake in a count
const tM5J: TemplateDef = drawnTemplate('M5J', 'Find the mistake in a count', 'single', (rng) => {
  const r = mixedList(rng, (x, K) => x > K);
  return r ? { values: { ...r.values, slip: pick(rng, ['adds-item', 'starts-one']) } } : null;
}, (v) => {
  const [xs, K, slip] = [nums(v, 'xs'), n(v, 'K'), s(v, 'slip')];
  const code = ['when started:', ind(1, `list1 = ${pyList(xs)}`), ind(1, slip === 'starts-one' ? 'count = 1' : 'count = 0'),
    ind(1, 'for i in range(len(list1)):'), ind(2, `if list1[i] > ${K}:`), ind(3, slip === 'adds-item' ? 'count += list1[i]' : 'count += 1'), ind(1, 'say(count)')];
  const bad = slip === 'adds-item' ? 6 : 3;
  return {
    prompt: `This code should count the items greater than ${K}. Which line has the mistake?`, notes: ['The lines are numbered on the left.'],
    code: py(code),
    ...single(`Line ${bad}`, [3, 4, 5, 6].filter((x) => x !== bad).map((x) => `Line ${x}`)),
    explanation: [slip === 'adds-item'
      ? 'Line 6 adds the item itself, so it makes a sum. To count, it must add 1: count += 1.'
      : 'Line 3 starts count at 1, so the answer is 1 too big. A count starts at 0.'],
  };
});

// M5K: the loop starts at 1 by mistake
const tM5K: TemplateDef = drawnTemplate('M5K', 'A sum that skips the first item', 'text', (rng) => (
  { values: { xs: distinct(rng, int(rng, 4, 5), 1, 15) } }
), (v) => {
  const xs = nums(v, 'xs');
  const got = total(xs.slice(1));
  return {
    prompt: 'This sum has a mistake. What does the actor say? Type a number.', notes: [],
    code: py(['when started:', ind(1, `list1 = ${pyList(xs)}`), ind(1, 's = 0'), ind(1, 'for i in range(1, len(list1)):'), ind(2, 's += list1[i]'), ind(1, 'say(s)')]),
    ...typed(got),
    explanation: [
      `range(1, len(list1)) starts at 1, so list1[0] = ${xs[0]} is never added.`,
      row('i', 'list1[i]', 's'),
      ...xs.slice(1).map((x, k) => row(k + 1, x, total(xs.slice(1, k + 2)))),
      `The actor says ${got}, not ${total(xs)}.`,
    ],
  };
});

// M5L: s starts at 0
const startForm = (S: string) => ({
  prompt: `What should ${S} be before the loop of a sum starts?`, correct: `${S} = 0`, wrong: [`${S} = 1`, `${S} = list1[0]`, `${S} = len(list1)`], mono: true,
  explanation: [`Nothing is added yet, so ${S} starts at 0. Any other start would be added to the result.`],
});
const tM5L = factTemplate('M5L', 'The start of a sum', [startForm('s'), startForm('sum1'), startForm('total')]);

export const m5Templates: TemplateDef[] = [tM5A, tM5B, tM5C, tM5D, tM5E, tM5F, tM5G, tM5H, tM5I, tM5J, tM5K, tM5L];
