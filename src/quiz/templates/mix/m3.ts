import type { TemplateDef } from '../../types';
import {
  distinct, drawnTemplate, factTemplate, ind, int, LIST_NAMES, n, nums, numberSingle, pick, py, pyList, s, shownList, single,
} from './kit';

// ---------- Section 3: Lists ----------

const listValues = (rng: () => number, min = 3, max = 6) => distinct(rng, int(rng, min, max), 1, 19);

// M3A: list1[0]
const tM3A: TemplateDef = drawnTemplate('M3A', 'The first item of a list', 'single', (rng) => (
  { values: { L: pick(rng, LIST_NAMES), xs: listValues(rng, 4, 6) } }
), (v) => {
  const [L, xs] = [s(v, 'L'), nums(v, 'xs')];
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py(['when started:', ind(1, `${L} = ${pyList(xs)}`), ind(1, `say(${L}[0])`)]),
    ...single(String(xs[0]), [String(xs[1]), String(xs[xs.length - 1]), String(xs[2])]),
    explanation: [`Python lists count from 0, so ${L}[0] is the first item: ${xs[0]}.`],
  };
});

// M3B: list1[i]
const tM3B: TemplateDef = drawnTemplate('M3B', 'An item by its index', 'single', (rng) => {
  const xs = listValues(rng, 4, 6);
  return { values: { L: pick(rng, LIST_NAMES), xs, i: int(rng, 1, xs.length - 2) } };
}, (v) => {
  const [L, xs, i] = [s(v, 'L'), nums(v, 'xs'), n(v, 'i')];
  const other = xs.find((x, k) => k !== i && k !== i - 1 && k !== i + 1)!;
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py(['when started:', ind(1, `${L} = ${pyList(xs)}`), ind(1, `say(${L}[${i}])`)]),
    ...single(String(xs[i]), [String(xs[i + 1]), String(xs[i - 1]), String(other)]),
    explanation: [`Lists count from 0: ${L}[0] is ${xs[0]} and ${L}[1] is ${xs[1]}. So ${L}[${i}] is ${xs[i]}, item number ${i + 1}.`],
  };
});

// M3C: the last item (quiz)
const lastForm = (L: string) => ({
  prompt: `How can we reach the last item of the list "${L}"?`,
  correct: `${L}[len(${L}) - 1]`, wrong: [`${L}[len(${L})]`, `${L}[last]`, `${L}(len(${L}) - 1)`], mono: true,
  explanation: [`A list with len(${L}) items has the indexes 0 to len(${L}) - 1, so the last one is ${L}[len(${L}) - 1].`],
});
const tM3C = factTemplate('M3C', 'The last item of a list', [lastForm('list'), lastForm('myList'), lastForm('scores')]);

// M3D: len
const tM3D: TemplateDef = drawnTemplate('M3D', 'The length of a list', 'single', (rng) => (
  { values: { L: pick(rng, LIST_NAMES), xs: listValues(rng, 3, 6) } }
), (v) => {
  const [L, xs] = [s(v, 'L'), nums(v, 'xs')];
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py(['when started:', ind(1, `${L} = ${pyList(xs)}`), ind(1, `say(len(${L}))`)]),
    ...numberSingle(xs.length, [xs.length - 1, xs[xs.length - 1]!, xs.length + 1], (m) => m >= 0),
    explanation: [`len gives the number of items. The list has ${xs.length} items.`],
  };
});

// M3E: append
const tM3E: TemplateDef = drawnTemplate('M3E', 'A list after append', 'single', (rng) => {
  const xs = listValues(rng, 3, 4);
  const x = int(rng, 1, 19);
  return xs.includes(x) ? null : { values: { L: pick(rng, LIST_NAMES), xs, x } };
}, (v) => {
  const [L, xs, x] = [s(v, 'L'), nums(v, 'xs'), n(v, 'x')];
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py(['when started:', ind(1, `${L} = ${pyList(xs)}`), ind(1, `${L}.append(${x})`), ind(1, `say(${L})`)]),
    ...single(shownList([...xs, x]), [shownList([x, ...xs]), shownList(xs), shownList([...xs.slice(0, -1), x])], [], true),
    explanation: [`append adds the item to the end of the list: ${shownList([...xs, x])}.`],
  };
});

// M3F: pop
const tM3F: TemplateDef = drawnTemplate('M3F', 'A list after pop', 'single', (rng) => (
  { values: { L: pick(rng, LIST_NAMES), xs: listValues(rng, 3, 5) } }
), (v) => {
  const [L, xs] = [s(v, 'L'), nums(v, 'xs')];
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py(['when started:', ind(1, `${L} = ${pyList(xs)}`), ind(1, `${L}.pop()`), ind(1, `say(${L})`)]),
    ...single(shownList(xs.slice(0, -1)), [shownList(xs.slice(1)), shownList(xs), shownList(xs.slice(-1))], [], true),
    explanation: [`pop() takes away the last item, ${xs[xs.length - 1]}. The list is ${shownList(xs.slice(0, -1))}.`],
  };
});

// M3G: append in a loop, then pop (practice exam Q10)
const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
const tM3G: TemplateDef = drawnTemplate('M3G', 'Append in a loop, then pop', 'single', (rng) => (
  { values: { L: pick(rng, ['myList', 'list1']), N: int(rng, 3, 6) } }
), (v) => {
  const [L, N] = [s(v, 'L'), n(v, 'N')];
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py(['when started:', ind(1, `${L} = []`), ind(1, `for i in range(${N}):`), ind(2, `${L}.append(i)`), ind(1, `${L}.pop()`), ind(1, `say(${L})`)]),
    ...single(shownList(range(0, N - 1)), [shownList(range(0, N)), shownList(range(1, N)), shownList(range(1, N - 1))], [], true),
    explanation: [
      `The loop adds ${range(0, N).join(', ')}: the list is ${shownList(range(0, N))}.`,
      `pop() takes away the last item, ${N - 1}. The list is ${shownList(range(0, N - 1))}.`,
    ],
  };
});

// M3H: empty list (quiz 1/4)
const emptyForm = (L: string) => ({
  prompt: `How do we create an empty list called ${L}?`,
  correct: `${L} = []`, wrong: [`create ${L} = []`, `${L} = 0`, `${L} == []`], mono: true,
  explanation: [`Square brackets with nothing inside make an empty list: ${L} = [].`],
});
const tM3H = factTemplate('M3H', 'Create an empty list', [emptyForm('list1'), emptyForm('myList'), emptyForm('scores')]);

// M3I: what can not be stored
const tM3I = factTemplate('M3I', 'What a list cannot store', [
  { prompt: 'What can we NOT store in a list?', correct: 'A command, like move(10)', wrong: ['A number', 'A letter', 'An actor'],
    explanation: ['A list can store numbers, letters and text, and even actors. A command is not something a list can store.'] },
  { prompt: 'Which of these can NOT be an item of a list?', correct: 'show()', wrong: ['5', '"Hello"', 'True'], mono: true,
    explanation: ['show() is a command, not a value. 5, "Hello" and True are values.'] },
]);

// M3J: stack
const tM3J = factTemplate('M3J', 'What a stack is', [
  { prompt: 'What is a stack?', correct: 'A list where we can only take away the last item',
    wrong: ['A list where we can only take away the first item', 'A list that is always sorted', 'A list that can never change'],
    explanation: ['In a stack, the last item put in is the first one taken out, like a pile of plates. append puts on top, pop takes from the top.'] },
  { prompt: 'In a stack, which item do we take away first?', correct: 'The last one we put in',
    wrong: ['The first one we put in', 'The smallest one', 'A random one'],
    explanation: ['A stack works like a pile of plates: we take from the top, which is the last one put in.'] },
]);

// M3K: remove (quiz 3/4 Q9)
const tM3K = factTemplate('M3K', 'Delete an item from a list', [
  { prompt: 'Which command can we use to delete an item from a list?', correct: 'Remove', wrong: ['Get', 'Add', 'Delete'],
    explanation: ['In Scoolcode, the list block that takes an item out is called Remove. Add puts an item in, and Get reads one.'] },
  { prompt: 'We want to take an item out of a list. Which command do we use?', correct: 'Remove', wrong: ['Add', 'Join', 'Length'],
    explanation: ['In Scoolcode, the list block that takes an item out is called Remove.'] },
]);

// M3L: list1[i] = v
const tM3L: TemplateDef = drawnTemplate('M3L', 'Change one item of a list', 'single', (rng) => {
  const xs = listValues(rng, 4, 5);
  const x = int(rng, 31, 50);
  return { values: { L: pick(rng, LIST_NAMES), xs, i: int(rng, 1, xs.length - 2), x } };
}, (v) => {
  const [L, xs, i, x] = [s(v, 'L'), nums(v, 'xs'), n(v, 'i'), n(v, 'x')];
  const at = (k: number) => xs.map((y, j) => (j === k ? x : y));
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py(['when started:', ind(1, `${L} = ${pyList(xs)}`), ind(1, `${L}[${i}] = ${x}`), ind(1, `say(${L})`)]),
    ...single(shownList(at(i)), [shownList(at(i - 1)), shownList(at(i + 1)), shownList([...xs.slice(0, i), x, ...xs.slice(i)])], [], true),
    explanation: [`${L}[${i}] is item number ${i + 1} (lists count from 0). It is replaced by ${x}, and the list keeps its length.`],
  };
});

// M3M: Blox item K is Python index K - 1
const tM3M: TemplateDef = drawnTemplate('M3M', 'Blox item number as a Python index', 'single', (rng) => (
  { values: { L: pick(rng, LIST_NAMES), K: int(rng, 1, 5) } }
), (v) => {
  const [L, K] = [s(v, 'L'), n(v, 'K')];
  return {
    prompt: `In Blox, list items count from 1. Which Python code gets item ${K} of ${L}?`, notes: [],
    ...single(`${L}[${K - 1}]`, [`${L}[${K}]`, `${L}[${K + 1}]`, `${L}(${K})`], [], true),
    explanation: [`Python lists count from 0, so item ${K} in Blox is ${L}[${K - 1}] in Python.`],
  };
});

// M3N: keep the items that pass a condition
const tM3N: TemplateDef = drawnTemplate('M3N', 'A new list from a condition', 'single', (rng) => {
  const xs = listValues(rng, 5, 6);
  const K = pick(rng, xs);
  const big = xs.filter((x) => x > K);
  return big.length >= 1 && big.length <= xs.length - 2 ? { values: { xs, K } } : null;
}, (v) => {
  const [xs, K] = [nums(v, 'xs'), n(v, 'K')];
  const keep = (f: (x: number) => boolean) => shownList(xs.filter(f));
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py(['when started:', ind(1, `list1 = ${pyList(xs)}`), ind(1, 'big = []'), ind(1, 'for i in range(len(list1)):'),
      ind(2, `if list1[i] > ${K}:`), ind(3, 'big.append(list1[i])'), ind(1, 'say(big)')]),
    ...single(keep((x) => x > K), [keep((x) => x >= K), keep((x) => x < K), shownList(xs)], [], true),
    explanation: [
      `The loop looks at each item and adds it to big only if it is greater than ${K}. ${K} itself is not greater than ${K}.`,
      `So big is ${keep((x) => x > K)}, in the same order as in list1.`,
    ],
  };
});

// M3O: the same value twice (311 quiz 2/4)
const tM3O = factTemplate('M3O', 'The same value twice in a list', [
  { prompt: 'Can we store the same value in a list more than once?', correct: 'Yes', wrong: ['No', 'Only text', 'Only numbers'],
    explanation: ['Yes. For example [3, 3, 5] is a list with 3 in it twice.'] },
  { prompt: 'Is [4, 4, 7] a correct list?', correct: 'Yes, a value can be in a list more than once',
    wrong: ['No, each value can be in a list only once', 'No, the numbers must be sorted', 'Only if it has 2 items'],
    explanation: ['A list can hold the same value more than once.'] },
]);

export const m3Templates: TemplateDef[] = [tM3A, tM3B, tM3C, tM3D, tM3E, tM3F, tM3G, tM3H, tM3I, tM3J, tM3K, tM3L, tM3M, tM3N, tM3O];
