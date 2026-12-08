import type { TemplateDef } from '../../types';
import {
  averageAnswer, distinct, drawnTemplate, factTemplate, ind, int, n, nums, numberSingle, py, pyList, row, single, typed,
} from './kit';

// ---------- Section 6: Minimum, maximum and average ----------

const total = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

// M6A: minimum, with negative numbers
const tM6A: TemplateDef = drawnTemplate('M6A', 'The minimum of a list', 'single', (rng) => {
  const xs = distinct(rng, int(rng, 4, 6), -9, 19);
  const pos = xs.filter((x) => x > 0);
  return xs.some((x) => x < 0) && pos.length >= 2 && xs[0] !== Math.min(...xs) ? { values: { xs } } : null;
}, (v) => {
  const xs = nums(v, 'xs');
  const min = Math.min(...xs);
  return {
    prompt: 'What is the minimum of this list?', notes: [],
    code: py([`list1 = ${pyList(xs)}`]),
    ...single(String(min), [Math.max(...xs), Math.min(...xs.filter((x) => x > 0)), xs[0]!, ...xs].filter((x) => x !== min).map(String)),
    explanation: [`The minimum is the smallest item. Negative numbers are smaller than 0, so the minimum is ${min}.`],
  };
});

// M6B: maximum
const tM6B: TemplateDef = drawnTemplate('M6B', 'The maximum of a list', 'single', (rng) => {
  const xs = distinct(rng, int(rng, 4, 6), 1, 19);
  return xs[xs.length - 1] !== Math.max(...xs) ? { values: { xs } } : null;
}, (v) => {
  const xs = nums(v, 'xs');
  const sorted = [...xs].sort((a, b) => b - a);
  return {
    prompt: 'What is the maximum of this list?', notes: [],
    code: py([`list1 = ${pyList(xs)}`]),
    ...single(String(sorted[0]), [sorted[sorted.length - 1]!, xs[xs.length - 1]!, sorted[1]!, ...xs].filter((x) => x !== sorted[0]).map(String)),
    explanation: [`The maximum is the biggest item: ${sorted[0]}.`],
  };
});

// M6C: how to calculate the average (quiz 1/4)
const AVG_WRONG = ['Take the item in the middle of the list', 'Take the maximum minus the minimum', 'Add the maximum and the minimum, then divide by 2'];
const tM6C = factTemplate('M6C', 'How to calculate an average', [
  { prompt: 'How do we calculate the average of a list?', correct: 'Add all the items, then divide by the length of the list', wrong: AVG_WRONG,
    explanation: ['The average is the sum of all items divided by how many items there are.'] },
  { prompt: 'Which one gives the average of list1?', correct: 'The sum of list1 divided by len(list1)', wrong: ['The sum of list1 divided by 2', 'list1[len(list1) - 1] divided by 2', 'The sum of list1 times len(list1)'],
    explanation: ['The average is the sum of the items divided by the number of items, len(list1).'] },
]);

/** A list whose average is a whole number. */
const wholeAverage = (rng: () => number, min: number, max: number) => {
  const xs = distinct(rng, int(rng, 3, 5), min, max);
  return total(xs) % xs.length === 0 ? xs : null;
};
const averageCode = (L: string, xs: readonly number[]) => [
  'when started:', ind(1, `${L} = ${pyList(xs)}`), ind(1, 's = 0'), ind(1, `for i in range(len(${L})):`), ind(2, `s += ${L}[i]`), ind(1, `say(s / len(${L}))`),
];

// M6D: the average
const tM6D: TemplateDef = drawnTemplate('M6D', 'The average of a list', 'text', (rng) => {
  const xs = wholeAverage(rng, 1, 20);
  return xs ? { values: { xs } } : null;
}, (v) => {
  const xs = nums(v, 'xs');
  const avg = total(xs) / xs.length;
  return {
    prompt: 'What does the actor say? Type a number.', notes: [],
    code: py(averageCode('list1', xs)),
    ...averageAnswer(avg),
    explanation: [`The sum is ${xs.join(' + ')} = ${total(xs)}. There are ${xs.length} items: ${total(xs)} / ${xs.length} = ${avg}.`],
  };
});

// M6E: a text item in the list (quiz 2/4 Q2)
const tM6E: TemplateDef = drawnTemplate('M6E', 'The minimum when a text item is in the list', 'single', (rng) => {
  const xs = distinct(rng, int(rng, 3, 4), 2, 20);
  return { values: { xs, at: int(rng, 0, xs.length) } };
}, (v) => {
  const [xs, at] = [nums(v, 'xs'), n(v, 'at')];
  const items: (number | string)[] = [...xs.slice(0, at), 'min', ...xs.slice(at)];
  const min = Math.min(...xs);
  return {
    prompt: 'What is the minimum of the numbers in this list?', notes: [],
    code: py([`list1 = ${pyList(items)}`]),
    ...single(String(min), ['"min"', String(Math.max(...xs)), ...xs.filter((x) => x !== min).map(String)], [String(min + 1), String(min - 1)]),
    explanation: [`"min" is a text, not a number. The smallest number in the list is ${min}.`],
  };
});

// M6F: the minimum selection code (practice exam Q4)
const tM6F: TemplateDef = drawnTemplate('M6F', 'Minimum selection with while', 'single', (rng) => {
  const xs = distinct(rng, 5, 1, 80);
  return xs[0] !== Math.min(...xs) && xs[4] !== Math.min(...xs) ? { values: { xs } } : null;
}, (v) => {
  const xs = nums(v, 'xs');
  const min = Math.min(...xs);
  let cur = xs[0]!;
  const steps = [row('i', 'list1[i]', 'num1 after')];
  for (let i = 1; i < xs.length; i++) { if (cur > xs[i]!) cur = xs[i]!; steps.push(row(i, xs[i]!, cur)); }
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py(['when started:', ind(1, `list1 = ${pyList(xs)}`), ind(1, 'num1 = list1[0]'), ind(1, 'i = 1'), ind(1, 'while i < len(list1):'),
      ind(2, 'if num1 > list1[i]:'), ind(3, 'num1 = list1[i]'), ind(2, 'i += 1'), ind(1, 'say(num1)')]),
    ...numberSingle(min, [Math.max(...xs), xs[0]!, xs[4]!]),
    explanation: ['num1 starts as the first item. When an item is smaller, num1 takes it.', ...steps, `So num1 is the minimum, ${min}.`],
  };
});

// M6G: facts about min, max and sum
const tM6G = factTemplate('M6G', 'Facts about minimum and maximum', [
  { prompt: 'Can the minimum and the maximum of a list be equal?', correct: 'Yes, when all items are the same', wrong: ['No, never', 'Only in an empty list', 'Only when the list is sorted'],
    explanation: ['In [4, 4, 4], the smallest and the biggest item are both 4.'] },
  { prompt: 'Can the minimum of a list be bigger than its maximum?', correct: 'No, never', wrong: ['Yes, when the list has negative numbers', 'Yes, when the list is not sorted', 'Yes, when the list has 2 items'],
    explanation: ['The minimum is the smallest item, so it can never be bigger than the biggest item.'] },
  { prompt: 'Can the sum of a list be smaller than its maximum?', correct: 'Yes, when the list has negative numbers', wrong: ['No, never', 'Only in an empty list', 'Only when all items are equal'],
    explanation: ['In [5, -3], the maximum is 5 but the sum is 2.'] },
]);

// M6H: change the code to find the maximum
const maxForm = (loop: 'for' | 'while') => ({
  prompt: 'This code finds the minimum. What do we change so it finds the maximum?',
  code: loop === 'for'
    ? ['min1 = list1[0]', 'for i in range(1, len(list1)):', ind(1, 'if list1[i] < min1:'), ind(2, 'min1 = list1[i]')]
    : ['min1 = list1[0]', 'i = 1', 'while i < len(list1):', ind(1, 'if list1[i] < min1:'), ind(2, 'min1 = list1[i]'), ind(1, 'i += 1')],
  correct: 'Change < to > in the if line',
  wrong: ['Change min1 = list1[0] to min1 = 0', loop === 'for' ? 'Change range(1, len(list1)) to range(len(list1))' : 'Change i = 1 to i = 0', 'Change list1[0] to list1[1]'],
  explanation: ['To keep the bigger item, the if must check list1[i] > min1. Only the sign in the if line changes (a better name would be max1).'],
});
const tM6H = factTemplate('M6H', 'From minimum to maximum', [maxForm('for'), maxForm('while')]);

// M6I: why start with list1[0]
const tM6I = factTemplate('M6I', 'Why the minimum starts with the first item', [
  { prompt: 'Why does min1 start as list1[0] and not as 0?', correct: 'If all items are bigger than 0, min1 would stay 0, which is not in the list',
    wrong: ['Because lists count from 0', 'Because 0 is not a number', 'It does not matter, both give the same result'],
    explanation: ['With [5, 8, 3], starting at 0 gives 0, because no item is smaller than 0. Starting with an item of the list is always safe.'] },
  { prompt: 'Why does max1 start as list1[0] and not as 0?', correct: 'If all items are smaller than 0, max1 would stay 0, which is not in the list',
    wrong: ['Because lists count from 0', 'Because 0 is not a number', 'It does not matter, both give the same result'],
    explanation: ['With [-5, -8, -3], starting at 0 gives 0, because no item is bigger than 0. Starting with an item of the list is always safe.'] },
]);

// M6J: the index of the minimum
const tM6J: TemplateDef = drawnTemplate('M6J', 'The place of the minimum', 'text', (rng) => {
  const xs = distinct(rng, int(rng, 4, 6), 1, 30);
  return xs.indexOf(Math.min(...xs)) !== 0 ? { values: { xs } } : null;
}, (v) => {
  const xs = nums(v, 'xs');
  const at = xs.indexOf(Math.min(...xs));
  return {
    prompt: 'What does the actor say? Type a number.', notes: ['Python lists count from 0.'],
    code: py(['when started:', ind(1, `list1 = ${pyList(xs)}`), ind(1, 'mi = 0'), ind(1, 'for i in range(1, len(list1)):'),
      ind(2, 'if list1[i] < list1[mi]:'), ind(3, 'mi = i'), ind(1, 'say(mi)')]),
    ...typed(at),
    explanation: [`mi keeps the index of the smallest item so far. The smallest item is ${xs[at]}, at index ${at} (item number ${at + 1}).`],
  };
});

// M6K: the average time
const tM6K: TemplateDef = drawnTemplate('M6K', 'The average time', 'text', (rng) => {
  const xs = wholeAverage(rng, 5, 40);
  return xs ? { values: { xs } } : null;
}, (v) => {
  const xs = nums(v, 'xs');
  const avg = total(xs) / xs.length;
  return {
    prompt: 'A game saves each player\'s time in seconds in a list. What does the actor say? Type a number.', notes: [],
    code: py(averageCode('times', xs)),
    ...averageAnswer(avg),
    explanation: [`The times add up to ${total(xs)}. There are ${xs.length} times: ${total(xs)} / ${xs.length} = ${avg}.`],
  };
});

// M6L: maximum minus minimum
const tM6L: TemplateDef = drawnTemplate('M6L', 'Maximum minus minimum', 'text', (rng) => (
  { values: { xs: distinct(rng, int(rng, 4, 5), 1, 30) } }
), (v) => {
  const xs = nums(v, 'xs');
  const [mn, mx] = [Math.min(...xs), Math.max(...xs)];
  return {
    prompt: 'What does the actor say? Type a number.', notes: [],
    code: py(['when started:', ind(1, `list1 = ${pyList(xs)}`), ind(1, 'min1 = list1[0]'), ind(1, 'max1 = list1[0]'), ind(1, 'for i in range(1, len(list1)):'),
      ind(2, 'if list1[i] < min1:'), ind(3, 'min1 = list1[i]'), ind(2, 'if list1[i] > max1:'), ind(3, 'max1 = list1[i]'), ind(1, 'say(max1 - min1)')]),
    ...typed(mx - mn),
    explanation: [`The loop finds the minimum, ${mn}, and the maximum, ${mx}. ${mx} - ${mn} = ${mx - mn}.`],
  };
});

export const m6Templates: TemplateDef[] = [tM6A, tM6B, tM6C, tM6D, tM6E, tM6F, tM6G, tM6H, tM6I, tM6J, tM6K, tM6L];
