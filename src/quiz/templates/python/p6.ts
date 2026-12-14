import type { Rng, TemplateDef } from '../../types';
import {
  code, distinct, drawn, err, fact, int, LISTS, n, NAMES, nums, OUT, outSingle, pick, py, s, show, typed,
} from './kit';

// ---------- Section 6: Lists ----------

const strs = (v: Record<string, unknown>, k: string) => (v[k] as string[]).map(String);
const someNames = (rng: Rng, k: number): string[] => distinct(rng, k, 0, NAMES.length - 1).map((i) => NAMES[i]!);
const listOf = (rng: Rng, lo = 4, hi = 6) => distinct(rng, int(rng, lo, hi), 1, 19);

// P6A: an empty list
const emptyForm = (L: string) => ({
  prompt: 'Which line makes an empty list?', correct: `${L} = []`, wrong: [`${L} = ()`, `${L} = {}`, `${L} = list[]`], mono: true,
  explanation: [`Square brackets with nothing inside make an empty list: ${L} = [].`],
});
const tP6A = fact('P6A', 'An empty list', [emptyForm('list1'), emptyForm('scores'), emptyForm('names')]);

// P6B: an item by its index
const tP6B: TemplateDef = drawn('P6B', 'An item by its index', 'single', (rng) => {
  const xs = someNames(rng, int(rng, 4, 5));
  return { values: { xs, i: int(rng, 1, xs.length - 2) } };
}, (v) => {
  const [xs, i] = [strs(v, 'xs'), n(v, 'i')];
  return {
    prompt: OUT, notes: [], code: py([`names = ${code(xs)}`, `print(names[${i}])`]),
    ...outSingle(xs[i]!, [xs[i - 1]!, xs[i + 1]!, `'${xs[i]}'`]),
    explanation: [`Lists count from 0: names[0] is ${xs[0]}. So names[${i}] is item number ${i + 1}: ${xs[i]}.`],
  };
});

// P6C: negative indexes
const tP6C: TemplateDef = drawn('P6C', 'Negative indexes', 'single', (rng) => ({ values: { L: pick(rng, LISTS), xs: listOf(rng), k: int(rng, 1, 3) } }), (v) => {
  const [L, xs, k] = [s(v, 'L'), nums(v, 'xs'), n(v, 'k')];
  const at = xs.length - k;
  return {
    prompt: OUT, notes: [], code: py([`${L} = ${code(xs)}`, `print(${L}[-${k}])`]),
    ...outSingle(String(xs[at]), [String(xs[k]), String(xs[k - 1]), String(xs[at - 1]), String(xs[(at + 1) % xs.length]), ...xs.map(String)]),
    explanation: [`-1 is the last item, -2 the one before it. So ${L}[-${k}] is ${xs[at]}.`],
  };
});

// P6D: the last item, choose one or more
const lastForm = (L: string) => ({
  prompt: `Which lines print the last item of ${L}? Choose one or more.`,
  right: [`print(${L}[-1])`, `print(${L}[len(${L}) - 1])`], wrong: [`print(${L}[len(${L})])`, `print(${L}[last])`], mono: true,
  explanation: [`${L}[-1] is the last item. Indexes go from 0 to len(${L}) - 1, so ${L}[len(${L})] is past the end.`],
});
const tP6D = fact('P6D', 'The last item of a list', [lastForm('list1'), lastForm('scores'), lastForm('names')]);

// P6E: len
const tP6E: TemplateDef = drawn('P6E', 'The length of a list', 'text', (rng) => ({ values: { L: pick(rng, LISTS), xs: listOf(rng, 3, 6) } }), (v) => {
  const [L, xs] = [s(v, 'L'), nums(v, 'xs')];
  return {
    prompt: OUT, notes: [], code: py([`${L} = ${code(xs)}`, `print(len(${L}))`]), ...typed(xs.length),
    explanation: [`len gives the number of items: ${xs.length}.`],
  };
});

// P6F: slices (quiz 4/4)
const tP6F: TemplateDef = drawn('P6F', 'Slices', 'single', (rng) => {
  const xs = listOf(rng, 5, 6);
  const a = int(rng, 1, 2);
  return { values: { L: pick(rng, LISTS), xs, a, b: int(rng, a + 2, xs.length - 1), form: int(rng, 0, 2) } };
}, (v) => {
  const [L, xs, a, b, form] = [s(v, 'L'), nums(v, 'xs'), n(v, 'a'), n(v, 'b'), n(v, 'form')];
  const [expr, out, wrong] = form === 0 ? [`${L}[${a}:${b}]`, xs.slice(a, b), [xs.slice(a, b + 1), xs.slice(a + 1, b + 1), xs.slice(a - 1, b)]]
    : form === 1 ? [`${L}[:${b}]`, xs.slice(0, b), [xs.slice(0, b + 1), xs.slice(b), xs.slice(1, b + 1)]]
      : [`${L}[${a}:]`, xs.slice(a), [xs.slice(a + 1), xs.slice(0, a), xs.slice(a - 1)]];
  return {
    prompt: OUT, notes: [], code: py([`${L} = ${code(xs)}`, `print(${expr})`]),
    ...outSingle(show(out), wrong.map(show)),
    explanation: ['A slice [a:b] starts at index a and stops before index b. With no a it starts at 0; with no b it goes to the end.', `So ${expr} is ${show(out)}.`],
  };
});

// P6G: how many names a slice removes (quiz 4/4)
const tP6G: TemplateDef = drawn('P6G', 'Items removed by a slice', 'text', (rng) => {
  const xs = someNames(rng, int(rng, 4, 6));
  return { values: { xs, k: int(rng, 1, xs.length - 2) } };
}, (v) => {
  const [xs, k] = [strs(v, 'xs'), n(v, 'k')];
  return {
    prompt: 'How many names are removed from the list?', notes: [], code: py([`names = ${code(xs)}`, `names = names[:${k}]`]),
    ...typed(xs.length - k),
    explanation: [`names[:${k}] keeps the first ${k} names. The list had ${xs.length}, so ${xs.length - k} are removed.`],
  };
});

// P6H: list + list (quiz 4/4)
const tP6H: TemplateDef = drawn('P6H', 'Joining lists with +', 'single', (rng) => {
  const all = distinct(rng, 6, 1, 9);
  return { values: { a: all.slice(0, 3), b: all.slice(3) } };
}, (v) => {
  const [a, b] = [nums(v, 'a'), nums(v, 'b')];
  return {
    prompt: OUT, notes: [], code: py([`list1 = ${code(a)}`, `list2 = ${code(b)}`, 'print(list1 + list2)']),
    ...outSingle(show([...a, ...b]), [show(a.map((x, i) => x + b[i]!)), `[${show(a)}, ${show(b)}]`, err('TypeError')]),
    explanation: [`+ joins two lists into one longer list: ${show([...a, ...b])}.`],
  };
});

// P6I: two names for one list (quiz 4/4)
const tP6I: TemplateDef = drawn('P6I', 'Two names for one list', 'single', (rng) => ({ values: { xs: listOf(rng, 3, 4), form: rng() < 0.65 ? 0 : 1 } }), (v) => {
  const [xs, form] = [nums(v, 'xs'), n(v, 'form')];
  const changed = [0, ...xs.slice(1)];
  const out = form === 0 ? changed : xs;
  return {
    prompt: OUT, notes: [], code: py([`list1 = ${code(xs)}`, form === 0 ? 'list2 = list1' : 'list2 = list1[:]', 'list2[0] = 0', 'print(list1)']),
    ...outSingle(show(out), [show(form === 0 ? xs : changed), show([0, ...xs]), show(xs.slice(1))]),
    explanation: form === 0
      ? ['list2 = list1 does not copy the list: both names point to the same list.', `Changing list2 also changes list1: ${show(changed)}.`]
      : ['list1[:] makes a copy, so list2 is a new list.', `Changing list2 does not change list1: ${show(xs)}.`],
  };
});

// P6J: append twice
const tP6J: TemplateDef = drawn('P6J', 'append twice', 'single', (rng) => {
  const all = listOf(rng, 5, 6);
  return { values: { L: pick(rng, LISTS), xs: all.slice(0, -2), a: all[all.length - 2]!, b: all[all.length - 1]! } };
}, (v) => {
  const [L, xs, a, b] = [s(v, 'L'), nums(v, 'xs'), n(v, 'a'), n(v, 'b')];
  return {
    prompt: OUT, notes: [], code: py([`${L} = ${code(xs)}`, `${L}.append(${a})`, `${L}.append(${b})`, `print(${L})`]),
    ...outSingle(show([...xs, a, b]), [show([...xs, b, a]), show([a, b, ...xs]), show([...xs, b])]),
    explanation: [`append adds to the end, one after the other: first ${a}, then ${b}.`],
  };
});

// P6K: insert, also past the end (exam Q1)
const tP6K: TemplateDef = drawn('P6K', 'insert', 'single', (rng) => {
  const xs = listOf(rng, 3, 5);
  const x = int(rng, 20, 30);
  return { values: { L: pick(rng, LISTS), xs, x, i: rng() < 0.3 ? xs.length + int(rng, 1, 3) : int(rng, 0, xs.length - 1) } };
}, (v) => {
  const [L, xs, x, i] = [s(v, 'L'), nums(v, 'xs'), n(v, 'x'), n(v, 'i')];
  const out = [...xs.slice(0, i), x, ...xs.slice(i)];
  const past = i >= xs.length;
  return {
    prompt: OUT, notes: [], code: py([`${L} = ${code(xs)}`, `${L}.insert(${i}, ${x})`, `print(${L})`]),
    ...outSingle(show(out), [
      past ? err('IndexError') : show([...xs.slice(0, i + 1), x, ...xs.slice(i + 1)]),
      show(xs.map((y, k) => (k === Math.min(i, xs.length - 1) ? x : y))),
      show([x, ...xs]), err('IndexError'),
    ]),
    explanation: past
      ? [`The list has only ${xs.length} items. insert at a place past the end puts the item at the end, with no error.`]
      : [`insert(${i}, ${x}) puts ${x} at index ${i} and moves the rest one place on.`],
  };
});

// P6L: remove, pop and pop(i) (quiz 3/4)
const tP6L: TemplateDef = drawn('P6L', 'remove and pop', 'single', (rng) => {
  const xs = distinct(rng, int(rng, 4, 5), 0, 9);
  const i = int(rng, 0, xs.length - 2);
  const missing = [10, 11, 12].find((m) => !xs.includes(m))!;
  return { values: { L: pick(rng, LISTS), xs, i, form: int(rng, 0, 3), missing } };
}, (v) => {
  const [L, xs, i, form, missing] = [s(v, 'L'), nums(v, 'xs'), n(v, 'i'), n(v, 'form'), n(v, 'missing')];
  const without = (k: number) => xs.filter((_, j) => j !== k);
  const value = xs[i]!;
  const lines = [`${L} = ${code(xs)}`];
  let out: string;
  let wrong: string[];
  let why: string;
  if (form === 0) {
    lines.push(`${L}.remove(${value})`);
    out = show(without(i));
    // A student who reads remove(x) as "remove index x" gets without(value).
    wrong = [value < xs.length && value !== i ? show(without(value)) : show(without(i + 1)), show(xs), show(without(0)), show(without(xs.length - 1))];
    why = `remove(${value}) takes away the item whose value is ${value}.`;
  } else if (form === 1) {
    lines.push(`${L}.pop()`);
    out = show(without(xs.length - 1));
    wrong = [show(without(0)), show(xs), show(without(xs.length - 2))];
    why = 'pop() with nothing inside takes away the last item.';
  } else if (form === 2) {
    lines.push(`${L}.pop(${i})`);
    out = show(without(i));
    const byValue = xs.indexOf(i);
    wrong = [byValue >= 0 && byValue !== i ? show(without(byValue)) : show(without(i + 1)), show(without(xs.length - 1)), show(xs), show(without(i + 1))];
    why = `pop(${i}) takes away the item at index ${i}, which is ${value}.`;
  } else {
    lines.push(`${L}.remove(${missing})`);
    out = err('ValueError');
    wrong = [show(xs), show(without(xs.length - 1)), err('IndexError')];
    why = `${missing} is not in the list, so remove stops the program with a ValueError.`;
  }
  lines.push(`print(${L})`);
  const more = xs.map((_, j) => show(without(j)));
  return { prompt: OUT, notes: [], code: py(lines), ...outSingle(out, [...wrong, ...more]), explanation: [why] };
});

// P6M: the length of one name (quiz 4/4)
const tP6M: TemplateDef = drawn('P6M', 'The length of one item', 'text', (rng) => {
  const xs = someNames(rng, int(rng, 3, 5));
  return { values: { xs, k: int(rng, 0, xs.length - 1) } };
}, (v) => {
  const [xs, k] = [strs(v, 'xs'), n(v, 'k')];
  return {
    prompt: OUT, notes: [], code: py([`names = ${code(xs)}`, `print(len(names[${k}]))`]), ...typed(xs[k]!.length),
    explanation: [`names[${k}] is "${xs[k]}", and len gives its number of letters: ${xs[k]!.length}.`],
  };
});

// P6N: list1[len(list1)]
const tP6N: TemplateDef = drawn('P6N', 'An index past the end', 'single', (rng) => ({ values: { L: pick(rng, LISTS), xs: listOf(rng, 3, 5), form: rng() < 0.5 ? 0 : int(rng, 1, 2) } }), (v) => {
  const [L, xs, form] = [s(v, 'L'), nums(v, 'xs'), n(v, 'form')];
  const expr = form === 0 ? `${L}[len(${L})]` : form === 1 ? `${L}[len(${L}) - 1]` : `${L}[-len(${L})]`;
  const out = form === 0 ? err('IndexError') : String(form === 1 ? xs[xs.length - 1] : xs[0]);
  return {
    prompt: OUT, notes: [], code: py([`${L} = ${code(xs)}`, `print(${expr})`]),
    ...outSingle(out, [err('IndexError'), String(xs[xs.length - 1]), String(xs[0]), String(xs.length), String(xs[1])].filter((x) => x !== out)),
    explanation: [
      form === 0 ? `The indexes go from 0 to ${xs.length - 1}. len(${L}) is ${xs.length}, past the end, so Python stops with an IndexError.`
        : form === 1 ? `len(${L}) - 1 is ${xs.length - 1}, the index of the last item: ${xs[xs.length - 1]}.` : `-len(${L}) is -${xs.length}, which counts back to the first item: ${xs[0]}.`,
    ],
  };
});

// P6O: list facts (quiz 3/4)
const tP6O = fact('P6O', 'True sentences about lists', [
  {
    prompt: 'Which sentences about Python lists are true? Choose one or more.',
    right: ['A list has no fixed size.', 'An item can be in a list more than once.'],
    wrong: ['All items must be of the same type.', 'A list cannot hold another list.'],
    explanation: ['A list grows and shrinks, can repeat items, can mix numbers and text, and can hold other lists.'],
  },
  {
    prompt: 'Which sentences about Python lists are true? Choose one or more.',
    right: ['A list can hold numbers and text together.', 'The first item has index 0.'],
    wrong: ['The last item has index len(list).', 'A list cannot change after it is made.'],
    explanation: ['Lists count from 0, so the last index is len(list) - 1. append, insert, remove and pop change a list.'],
  },
  {
    prompt: 'Which sentences about Python lists are true? Choose one or more.',
    right: ['list1[-1] is the last item.', 'A list can be empty.'],
    wrong: ['list1[1] is the first item.', 'remove(x) takes away the item at index x.'],
    explanation: ['list1[0] is the first item. remove(x) takes away the item whose value is x; pop(x) uses the index.'],
  },
]);

// P6P: slice assignment (quiz 3/4)
const tP6P: TemplateDef = drawn('P6P', 'Changing a slice', 'single', (rng) => {
  const xs = listOf(rng, 5, 6);
  const a = int(rng, 1, 2);
  return { values: { xs, a, b: a + int(rng, 1, 2), new: distinct(rng, 2, 20, 29) } };
}, (v) => {
  const [xs, a, b, nw] = [nums(v, 'xs'), n(v, 'a'), n(v, 'b'), nums(v, 'new')];
  const out = [...xs.slice(0, a), ...nw, ...xs.slice(b)];
  return {
    prompt: OUT, notes: [], code: py([`list1 = ${code(xs)}`, `list1[${a}:${b}] = ${code(nw)}`, 'print(list1)']),
    ...outSingle(show(out), [
      show([...xs.slice(0, a), ...nw, ...xs.slice(a)]), show([...xs.slice(0, a), ...nw, ...xs.slice(b + 1)]),
      show([...xs.slice(0, a), nw, ...xs.slice(b)]), show([...xs.slice(0, a), ...nw, ...xs.slice(a + 2)]),
    ]),
    explanation: [`list1[${a}:${b}] is the items at index ${a} to ${b - 1}: ${show(xs.slice(a, b))}. They are swapped for ${show(nw)}.`, `So list1 is ${show(out)}.`],
  };
});

export const p6Templates: TemplateDef[] = [tP6A, tP6B, tP6C, tP6D, tP6E, tP6F, tP6G, tP6H, tP6I, tP6J, tP6K, tP6L, tP6M, tP6N, tP6O, tP6P];
