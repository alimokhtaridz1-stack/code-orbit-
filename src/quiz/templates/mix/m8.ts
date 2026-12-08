import type { TemplateDef } from '../../types';
import { distinct, drawnTemplate, factTemplate, ind, int, n, nums, py, pyList, row, shownList, single, typed } from './kit';

// ---------- Section 8: Sorting and swap ----------

const SWAP_DEF = ['def Swap(a, b):', ind(1, 'temp = list1[a]'), ind(1, 'list1[a] = list1[b]'), ind(1, 'list1[b] = temp')];
/** For code that calls Swap without showing it. */
const SWAP_NOTE = 'Swap(a, b) swaps the items at index a and b.';
const swapped = (xs: readonly number[], a: number, b: number) => { const ys = [...xs]; [ys[a], ys[b]] = [ys[b]!, ys[a]!]; return ys; };
const up = (xs: readonly number[]) => [...xs].sort((a, b) => a - b);
const down = (xs: readonly number[]) => [...xs].sort((a, b) => b - a);
const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Bubble sort as the practice exam writes it: the swaps it makes and the list after each pass. */
function bubble(xs: readonly number[]): { swaps: number; passes: number[][]; perPass: number[] } {
  const ys = [...xs];
  let swaps = 0;
  const passes: number[][] = [];
  const perPass: number[] = [];
  for (let i = 0; i < ys.length - 1; i++) {
    let now = 0;
    for (let j = 0; j < ys.length - i - 1; j++) {
      if (ys[j]! > ys[j + 1]!) { [ys[j], ys[j + 1]] = [ys[j + 1]!, ys[j]!]; swaps++; now++; }
    }
    passes.push([...ys]);
    perPass.push(now);
  }
  return { swaps, passes, perPass };
}

// M8A: is this a correct swap (quiz 3/4 Q5)
const SWAP_CHOICES = ['Yes', 'No, one of the values is lost', 'No, a function cannot change a list', 'No, it needs a return'];
const swapForm = (lines: string[], good: boolean, why: string) => ({
  prompt: 'Is this a correct swap function? It should swap the items at index a and b.', code: lines,
  correct: good ? SWAP_CHOICES[0]! : SWAP_CHOICES[1]!, wrong: SWAP_CHOICES.filter((c) => c !== (good ? SWAP_CHOICES[0] : SWAP_CHOICES[1])),
  explanation: [why],
});
const tM8A = factTemplate('M8A', 'Is this swap correct', [
  swapForm(SWAP_DEF, true, 'Yes. temp keeps the value of list1[a], so it is not lost when list1[a] gets the value of list1[b].'),
  swapForm(['def Swap(a, b):', ind(1, 'list1[a] = list1[b]'), ind(1, 'list1[b] = list1[a]')], false,
    'No. The first line puts list1[b] into list1[a], so the old value of list1[a] is lost. A temp variable is needed.'),
  swapForm(['def Swap(a, b):', ind(1, 'temp = list1[b]'), ind(1, 'list1[b] = list1[a]'), ind(1, 'list1[a] = temp')], true,
    'Yes. temp keeps the value of list1[b], so it is not lost when list1[b] gets the value of list1[a].'),
  swapForm(['def Swap(a, b):', ind(1, 'temp = list1[a]'), ind(1, 'list1[b] = list1[a]'), ind(1, 'list1[a] = temp')], false,
    'No. temp keeps list1[a], but the old value of list1[b] is never kept, so it is lost. Both items end up as the old list1[a].'),
]);

// M8B: the list after Swap(i, j)
const tM8B: TemplateDef = drawnTemplate('M8B', 'The list after a swap', 'single', (rng) => {
  const xs = distinct(rng, int(rng, 4, 5), 1, 19);
  const [a, b] = distinct(rng, 2, 0, xs.length - 1).sort((p, q) => p - q) as [number, number];
  return b - a >= 1 && b + 1 < xs.length + 1 && a >= 0 && !(a === 0 && b === 1) ? { values: { xs, a, b } } : null;
}, (v) => {
  const [xs, a, b] = [nums(v, 'xs'), n(v, 'a'), n(v, 'b')];
  const wrongs = [swapped(xs, a + 1, b + 1 < xs.length ? b + 1 : b - 1 === a + 1 ? b - 2 : b - 1), swapped(xs, a - 1 >= 0 ? a - 1 : a + 1, b), xs]
    .map(shownList);
  return {
    prompt: 'What does the actor say?', notes: ['Python lists count from 0.'],
    code: py([`list1 = ${pyList(xs)}`, ...SWAP_DEF, 'when started:', ind(1, `Swap(${a}, ${b})`), ind(1, 'say(list1)')]),
    ...single(shownList(swapped(xs, a, b)), wrongs, [shownList(swapped(xs, 0, xs.length - 1)), shownList([...xs].reverse())], true),
    explanation: [`Swap(${a}, ${b}) swaps list1[${a}] = ${xs[a]} and list1[${b}] = ${xs[b]}. The other items stay.`],
  };
});

// M8C: sorted from small to big
const tM8C: TemplateDef = drawnTemplate('M8C', 'A list sorted from small to big', 'single', (rng) => {
  const xs = distinct(rng, int(rng, 4, 5), 1, 19);
  return same(xs, up(xs)) || same(xs, down(xs)) ? null : { values: { xs } };
}, (v) => {
  const xs = nums(v, 'xs');
  const sorted = up(xs);
  return {
    prompt: 'What is this list after sorting it from small to big?', notes: [],
    code: py([`list1 = ${pyList(xs)}`]),
    ...single(shownList(sorted), [shownList(down(xs)), shownList(swapped(sorted, 1, 2)), shownList(xs)], [shownList(swapped(sorted, 0, 1)), shownList(swapped(sorted, 2, 3))], true),
    explanation: [`From small to big, the items are ${sorted.join(', ')}.`],
  };
});

const bubbleCode = (xs: readonly number[]) => [
  `list1 = ${pyList(xs)}`, ...SWAP_DEF, 'when started:', ind(1, 'swaps = 0'), ind(1, 'n = len(list1)'), ind(1, 'for i in range(n - 1):'),
  ind(2, 'for j in range(n - i - 1):'), ind(3, 'if list1[j] > list1[j + 1]:'), ind(4, 'Swap(j, j + 1)'), ind(4, 'swaps += 1'), ind(1, 'say(swaps)'),
];

// M8D: how many swaps (practice exam Q7)
const tM8D: TemplateDef = drawnTemplate('M8D', 'Count the swaps of bubble sort', 'text', (rng) => {
  const xs = distinct(rng, 4, 1, 20);
  const b = bubble(xs);
  return b.swaps >= 2 && b.swaps <= 5 ? { values: { xs } } : null;
}, (v) => {
  const xs = nums(v, 'xs');
  const b = bubble(xs);
  return {
    prompt: 'This is bubble sort. What does the actor say? Type a number.', notes: [],
    code: py(bubbleCode(xs)),
    ...typed(b.swaps),
    explanation: [
      'Each pass compares the items next to each other and swaps them when the left one is bigger.',
      row('Pass', 'swaps in this pass', 'list1 after'),
      ...b.passes.map((p, k) => row(k + 1, b.perPass[k]!, shownList(p))),
      `${b.perPass.join(' + ')} = ${b.swaps} swaps.`,
    ],
  };
});

// M8E: the exam's sort with two while loops (practice exam Q9)
const tM8E: TemplateDef = drawnTemplate('M8E', 'What the sort function does', 'single', (rng) => {
  const xs = distinct(rng, 3, 1, 20);
  return same(xs, up(xs)) ? null : { values: { xs } };
}, (v) => {
  const xs = nums(v, 'xs');
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py([`list1 = ${pyList(xs)}`, ...SWAP_DEF, 'def Sort():', ind(1, 'i = 0'), ind(1, 'while i < len(list1) - 1:'), ind(2, 'j = i + 1'),
      ind(2, 'while j < len(list1):'), ind(3, 'if list1[j] < list1[i]:'), ind(4, 'Swap(i, j)'), ind(3, 'j += 1'), ind(2, 'i += 1'),
      'when started:', ind(1, 'Sort()'), ind(1, 'say(list1)')]),
    ...single(shownList(up(xs)), [shownList(down(xs)), shownList(xs), shownList(swapped(up(xs), 0, 1))], [shownList(swapped(up(xs), 1, 2))], true),
    explanation: [
      'Sort() compares list1[i] with every item after it and swaps when the later one is smaller.',
      'So the smallest item comes first, then the next one: the list is sorted from small to big.',
      `The actor says ${shownList(up(xs))}.`,
    ],
  };
});

// M8F: the first pass of bubble sort
const tM8F: TemplateDef = drawnTemplate('M8F', 'The first pass of bubble sort', 'single', (rng) => {
  const xs = distinct(rng, 4, 1, 20);
  const first = bubble(xs).passes[0]!;
  return !same(first, up(xs)) && !same(first, xs) ? { values: { xs } } : null;
}, (v) => {
  const xs = nums(v, 'xs');
  const first = bubble(xs).passes[0]!;
  const steps: string[] = [row('j', 'compare', 'swap?', 'list1 after')];
  const ys = [...xs];
  for (let j = 0; j < ys.length - 1; j++) {
    const sw = ys[j]! > ys[j + 1]!;
    const pair = `${ys[j]} and ${ys[j + 1]}`;
    if (sw) [ys[j], ys[j + 1]] = [ys[j + 1]!, ys[j]!];
    steps.push(row(j, pair, sw ? 'yes' : 'no', shownList(ys)));
  }
  return {
    prompt: 'This is the first pass of bubble sort. What does the actor say?', notes: [],
    code: py([`list1 = ${pyList(xs)}`, ...SWAP_DEF, 'when started:', ind(1, 'for j in range(len(list1) - 1):'), ind(2, 'if list1[j] > list1[j + 1]:'),
      ind(3, 'Swap(j, j + 1)'), ind(1, 'say(list1)')]),
    ...single(shownList(first), [shownList(up(xs)), shownList(xs), shownList(down(xs))], [shownList([...xs].reverse()), shownList(swapped(first, 0, 1)), shownList(swapped(first, 1, 2))], true),
    explanation: ['One pass goes from left to right once. The biggest item moves to the end.', ...steps],
  };
});

// M8G: the sorting algorithm we learned (quiz 4/4)
const tM8G = factTemplate('M8G', 'The sorting algorithm we learned', [
  { prompt: 'What sorting algorithm did we learn about?', correct: 'Bubble sort', wrong: ['Quick sort', 'Merge sort', 'Heap sort'],
    explanation: ['We learned bubble sort: it compares items next to each other and swaps them when they are in the wrong order.'] },
  { prompt: 'Which algorithm compares the items next to each other and swaps them?', correct: 'Bubble sort', wrong: ['Linear search', 'Minimum selection', 'Sum'],
    explanation: ['Bubble sort compares items next to each other and swaps them. The others do not sort a list.'] },
]);

// M8H: from small-to-big to big-to-small
const reverseForm = (code: string[]) => ({
  prompt: 'This code sorts from small to big. What do we change so it sorts from big to small?', code,
  notes: [SWAP_NOTE],
  correct: 'Change > to < in the if line',
  wrong: ['Make the outer loop run one more time', 'Write Swap(j + 1, j) instead of Swap(j, j + 1)', 'Change j + 1 to j - 1'],
  explanation: ['The if decides when two items are in the wrong order. With list1[j] < list1[j + 1], the bigger items move to the front. Swap(j + 1, j) swaps the same two items, so it changes nothing.'],
});
const tM8H = factTemplate('M8H', 'Sort from big to small', [
  reverseForm(['for i in range(len(list1) - 1):', ind(1, 'for j in range(len(list1) - i - 1):'), ind(2, 'if list1[j] > list1[j + 1]:'), ind(3, 'Swap(j, j + 1)')]),
  reverseForm(['n = len(list1)', 'for i in range(n - 1):', ind(1, 'for j in range(n - i - 1):'), ind(2, 'if list1[j] > list1[j + 1]:'), ind(3, 'Swap(j, j + 1)')]),
]);

// M8I: comparisons in the first pass
const tM8I: TemplateDef = drawnTemplate('M8I', 'Comparisons in one pass', 'text', (rng) => (
  { values: { xs: distinct(rng, int(rng, 4, 6), 1, 30) } }
), (v) => {
  const xs = nums(v, 'xs');
  return {
    prompt: 'How many times does the if compare two items in this first pass of bubble sort? Type a number.', notes: [SWAP_NOTE],
    code: py([`list1 = ${pyList(xs)}`, 'when started:', ind(1, 'for j in range(len(list1) - 1):'), ind(2, 'if list1[j] > list1[j + 1]:'), ind(3, 'Swap(j, j + 1)')]),
    ...typed(xs.length - 1),
    explanation: [`The list has ${xs.length} items, so there are ${xs.length - 1} pairs next to each other: j goes from 0 to ${xs.length - 2}.`],
  };
});

// M8J: a swap without temp
const tM8J: TemplateDef = drawnTemplate('M8J', 'A swap without temp', 'single', (rng) => {
  const xs = distinct(rng, 4, 1, 30);
  const [a, b] = distinct(rng, 2, 0, 3).sort((p, q) => p - q) as [number, number];
  return { values: { xs, a, b } };
}, (v) => {
  const [xs, a, b] = [nums(v, 'xs'), n(v, 'a'), n(v, 'b')];
  const got = xs.map((x, k) => (k === a || k === b ? xs[b]! : x));
  const lost = xs.map((x, k) => (k === a || k === b ? xs[a]! : x));
  return {
    prompt: 'What does the actor say?', notes: ['Python lists count from 0.'],
    code: py(['when started:', ind(1, `list1 = ${pyList(xs)}`), ind(1, `list1[${a}] = list1[${b}]`), ind(1, `list1[${b}] = list1[${a}]`), ind(1, 'say(list1)')]),
    ...single(shownList(got), [shownList(swapped(xs, a, b)), shownList(lost), shownList(xs)], [], true),
    explanation: [
      `First list1[${a}] gets ${xs[b]}, so ${xs[a]} is lost. Then list1[${b}] gets list1[${a}], which is now ${xs[b]}.`,
      'Without a temp variable the two items are not swapped.',
    ],
  };
});

export const m8Templates: TemplateDef[] = [tM8A, tM8B, tM8C, tM8D, tM8E, tM8F, tM8G, tM8H, tM8I, tM8J];
