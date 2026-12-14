import type { Rng, TemplateDef } from '../../types';
import {
  boolSingle, code, distinct, drawn, err, ind, int, LISTS, n, NAMES, nums, OUT, outSingle, pick, py, s, show, typed,
} from './kit';

// ---------- Section 7: Working with lists ----------

const strs = (v: Record<string, unknown>, k: string) => (v[k] as string[]).map(String);
const someNames = (rng: Rng, k: number): string[] => distinct(rng, k, 0, NAMES.length - 1).map((i) => NAMES[i]!);
const listOf = (rng: Rng, lo = 4, hi = 6, min = 1, max = 19) => distinct(rng, int(rng, lo, hi), min, max);
const withRepeats = (rng: Rng, k: number, max = 6) => Array.from({ length: k }, () => int(rng, 1, max));

// P7A: add up a list
const tP7A: TemplateDef = drawn('P7A', 'Adding up a list', 'text', (rng) => ({ values: { L: pick(rng, LISTS), xs: listOf(rng, 3, 5, 1, 12), form: rng() < 0.6 ? 0 : 1 } }), (v) => {
  const [L, xs, form] = [s(v, 'L'), nums(v, 'xs'), n(v, 'form')];
  const total = xs.reduce((a, b) => a + b, 0);
  return {
    prompt: OUT, notes: [],
    code: py(form === 0 ? [`${L} = ${code(xs)}`, 'total = 0', `for x in ${L}:`, ind(1, 'total += x'), 'print(total)'] : [`${L} = ${code(xs)}`, `print(sum(${L}))`]),
    ...typed(total), explanation: [`${xs.join(' + ')} = ${total}.`],
  };
});

// P7B: count the items bigger than k
const tP7B: TemplateDef = drawn('P7B', 'Counting the items bigger than a number', 'text', (rng) => ({ values: { L: pick(rng, LISTS), xs: listOf(rng, 5, 7), k: int(rng, 6, 14) } }), (v) => {
  const [L, xs, k] = [s(v, 'L'), nums(v, 'xs'), n(v, 'k')];
  const big = xs.filter((x) => x > k);
  return {
    prompt: OUT, notes: [],
    code: py([`${L} = ${code(xs)}`, 'count = 0', `for x in ${L}:`, ind(1, `if x > ${k}:`), ind(2, 'count += 1'), 'print(count)']),
    ...typed(big.length), explanation: [big.length ? `The items bigger than ${k} are ${big.join(', ')}: ${big.length}.` : `No item is bigger than ${k}, so count stays 0.`],
  };
});

// P7C: max, min and index
const tP7C: TemplateDef = drawn('P7C', 'max, min and index', 'text', (rng) => ({ values: { L: pick(rng, LISTS), xs: listOf(rng, 4, 6), form: int(rng, 0, 2) } }), (v) => {
  const [L, xs, form] = [s(v, 'L'), nums(v, 'xs'), n(v, 'form')];
  const mx = Math.max(...xs);
  const r = form === 0 ? mx : form === 1 ? Math.min(...xs) : xs.indexOf(mx);
  const expr = form === 0 ? `max(${L})` : form === 1 ? `min(${L})` : `${L}.index(max(${L}))`;
  return {
    prompt: OUT, notes: [], code: py([`${L} = ${code(xs)}`, `print(${expr})`]), ...typed(r),
    explanation: [form === 0 ? `max gives the biggest item: ${mx}.` : form === 1 ? `min gives the smallest item: ${r}.` : `The biggest item is ${mx}. index gives its place, counting from 0: ${r}.`],
  };
});

// P7D: search with found (lesson 7)
const tP7D: TemplateDef = drawn('P7D', 'Searching with a found variable', 'single', (rng) => {
  const xs = someNames(rng, 4);
  const form = int(rng, 0, 2); // 0 there, 1 there in small letters, 2 not there
  const other = NAMES.find((x) => !xs.includes(x))!;
  return { values: { xs, target: form === 0 ? pick(rng, xs) : form === 1 ? pick(rng, xs).toLowerCase() : other } };
}, (v) => {
  const [xs, target] = [strs(v, 'xs'), s(v, 'target')];
  const value = xs.includes(target);
  const near = !value && xs.some((x) => x.toLowerCase() === target);
  return {
    prompt: OUT, notes: [],
    code: py([`names = ${code(xs)}`, 'found = False', 'for name in names:', ind(1, `if name == "${target}":`), ind(2, 'found = True'), 'print(found)']),
    ...boolSingle(value),
    explanation: [value ? `"${target}" is in the list, so found becomes True.` : near ? `Capital and small letters are different: "${target}" is not the same as "${target.charAt(0).toUpperCase()}${target.slice(1)}", so found stays False.` : `"${target}" is not in the list, so found stays False.`],
  };
});

// P7E: in (quiz 4/4)
const tP7E: TemplateDef = drawn('P7E', 'in: is an item in the list?', 'single', (rng) => {
  const xs = listOf(rng, 4, 5);
  return { values: { L: pick(rng, LISTS), xs, x: rng() < 0.5 ? pick(rng, xs) : [1, 2, 3, 4, 5, 6, 7, 8, 9].find((k) => !xs.includes(k))! } };
}, (v) => {
  const [L, xs, x] = [s(v, 'L'), nums(v, 'xs'), n(v, 'x')];
  const value = xs.includes(x);
  return {
    prompt: OUT, notes: [], code: py([`${L} = ${code(xs)}`, `print(${x} in ${L})`]), ...boolSingle(value),
    explanation: [`in checks if ${x} is one of the items. It ${value ? 'is' : 'is not'}, so ${value ? 'True' : 'False'}.`],
  };
});

// P7F: the even numbers in a new list
const tP7F: TemplateDef = drawn('P7F', 'A new list of even numbers', 'single', (rng) => {
  const xs = listOf(rng, 5, 6);
  const evens = xs.filter((x) => x % 2 === 0);
  return evens.length >= 1 && evens.length < xs.length ? { values: { xs } } : null;
}, (v) => {
  const xs = nums(v, 'xs');
  const evens = xs.filter((x) => x % 2 === 0);
  const odds = xs.filter((x) => x % 2 === 1);
  return {
    prompt: OUT, notes: [],
    code: py([`numbers = ${code(xs)}`, 'evens = []', 'for x in numbers:', ind(1, 'if x % 2 == 0:'), ind(2, 'evens.append(x)'), 'print(evens)']),
    ...outSingle(show(evens), [show(odds), show(xs), show(evens.slice(0, -1)), '[]']),
    explanation: ['x % 2 == 0 is True for even numbers, so only they are added.', `evens is ${show(evens)}.`],
  };
});

// P7G: remove the negatives, from a copy or from the same list (quiz 4/4)
const removeWhileLooping = (xs: readonly number[]): number[] => {
  const list = [...xs];
  for (let i = 0; i < list.length; i++) {
    const x = list[i]!;
    if (x < 0) list.splice(list.indexOf(x), 1);
  }
  return list;
};
const tP7G: TemplateDef = drawn('P7G', 'Removing items in a loop', 'single', (rng) => {
  const xs = distinct(rng, int(rng, 5, 6), 1, 9).map((x) => (rng() < 0.45 ? -x : x));
  const negs = xs.filter((x) => x < 0).length;
  // Two negatives side by side, so removing from the list being looped over skips one.
  const pair = xs.some((x, i) => x < 0 && (xs[i + 1] ?? 1) < 0);
  return negs >= 2 && negs < xs.length && pair ? { values: { xs, form: rng() < 0.5 ? 0 : 1 } } : null;
}, (v) => {
  const [xs, form] = [nums(v, 'xs'), n(v, 'form')];
  const clean = xs.filter((x) => x >= 0);
  const skipped = removeWhileLooping(xs);
  const out = form === 0 ? clean : skipped;
  return {
    prompt: OUT, notes: [],
    code: py(form === 0
      ? [`numbers = ${code(xs)}`, 'numbers2 = numbers[:]', 'for x in numbers:', ind(1, 'if x < 0:'), ind(2, 'numbers2.remove(x)'), 'print(numbers2)']
      : [`numbers = ${code(xs)}`, 'for x in numbers:', ind(1, 'if x < 0:'), ind(2, 'numbers.remove(x)'), 'print(numbers)']),
    ...outSingle(show(out), [show(form === 0 ? skipped : clean), show(xs), show(xs.filter((x) => x < 0))]),
    explanation: form === 0
      ? ['numbers2 is a copy, so the loop goes over numbers, which never changes. Every negative number is removed from numbers2.', `numbers2 is ${show(clean)}.`]
      : ['The loop goes over the same list that remove changes. When an item is removed, the next one moves into its place and the loop skips it.', `So a negative number right after another one stays: ${show(skipped)}.`],
  };
});

// P7H: sum with a text item (quiz 4/4)
const tP7H: TemplateDef = drawn('P7H', 'sum with a text item', 'single', (rng) => ({ values: { xs: listOf(rng, 3, 4, 1, 9), at: int(rng, 0, 2), form: rng() < 0.6 ? 0 : 1 } }), (v) => {
  const [xs, at, form] = [nums(v, 'xs'), n(v, 'at'), n(v, 'form')];
  const shown = xs.map((x, i) => (form === 0 && i === at ? `"${x}"` : String(x)));
  const total = xs.reduce((a, b) => a + b, 0);
  const out = form === 0 ? err('TypeError') : String(total);
  return {
    prompt: OUT, notes: [], code: py([`list1 = [${shown.join(', ')}]`, 'print(sum(list1))']),
    ...outSingle(out, [String(total), err('TypeError'), xs.join(''), String(total - xs[at]!)].filter((x) => x !== out)),
    explanation: [form === 0 ? `"${xs[at]}" is text, and sum cannot add text to numbers, so Python stops with a TypeError.` : `All items are numbers: ${xs.join(' + ')} = ${total}.`],
  };
});

// P7I: append or extend (lesson 12)
const tP7I: TemplateDef = drawn('P7I', 'append or extend', 'single', (rng) => {
  const all = listOf(rng, 4, 5);
  return { values: { xs: all.slice(0, -2), add: all.slice(-2), form: rng() < 0.5 ? 0 : 1 } };
}, (v) => {
  const [xs, add, form] = [nums(v, 'xs'), nums(v, 'add'), n(v, 'form')];
  const flat = show([...xs, ...add]);
  const nested = show([...xs, add]);
  return {
    prompt: OUT, notes: [], code: py([`list1 = ${code(xs)}`, `list1.${form === 0 ? 'append' : 'extend'}(${code(add)})`, 'print(list1)']),
    ...outSingle(form === 0 ? nested : flat, [form === 0 ? flat : nested, show([add, ...xs]), show(xs)]),
    explanation: [form === 0 ? 'append adds one item: the whole list goes in as one item.' : 'extend adds every item of the other list, one by one.'],
  };
});

// P7J: print(list1.sort()) (lesson 12)
const tP7J: TemplateDef = drawn('P7J', 'sort gives nothing back', 'single', (rng) => {
  const xs = listOf(rng, 4, 5);
  const up = [...xs].sort((a, b) => a - b).join();
  // Never already sorted, either way round, so the choices differ.
  return xs.join() === up || [...xs].reverse().join() === up ? null : { values: { xs, form: rng() < 0.5 ? 0 : int(rng, 1, 2) } };
}, (v) => {
  const [xs, form] = [nums(v, 'xs'), n(v, 'form')];
  const sorted = [...xs].sort((a, b) => a - b);
  const lines = form === 0 ? ['print(list1.sort())'] : form === 1 ? ['list1.sort()', 'print(list1)'] : ['print(sorted(list1))'];
  const out = form === 0 ? 'None' : show(sorted);
  return {
    prompt: OUT, notes: [], code: py([`list1 = ${code(xs)}`, ...lines]),
    ...outSingle(out, ['None', show(sorted), show(xs), show([...sorted].reverse())].filter((x) => x !== out)),
    explanation: [
      form === 0 ? 'sort() sorts the list itself and gives back nothing, so print shows None.'
        : form === 1 ? `sort() sorts list1 itself: ${show(sorted)}.` : `sorted() gives back a new sorted list: ${show(sorted)}.`,
    ],
  };
});

// P7K: remove repeats with a helper list (lesson 12)
const tP7K: TemplateDef = drawn('P7K', 'Removing repeats', 'single', (rng) => {
  const xs = withRepeats(rng, int(rng, 5, 7));
  return new Set(xs).size < xs.length && new Set(xs).size >= 3 ? { values: { xs } } : null;
}, (v) => {
  const xs = nums(v, 'xs');
  const unique = xs.filter((x, i) => xs.indexOf(x) === i);
  const once = xs.filter((x) => xs.indexOf(x) === xs.lastIndexOf(x));
  return {
    prompt: OUT, notes: [],
    code: py([`numbers = ${code(xs)}`, 'unique = []', 'for x in numbers:', ind(1, 'if x not in unique:'), ind(2, 'unique.append(x)'), 'print(unique)']),
    ...outSingle(show(unique), [show(once), show([...unique].sort((a, b) => a - b)), show(xs), show(unique.slice(0, -1))]),
    explanation: ['A number is added only when it is not in unique yet, so each number is kept once, in the order it first comes.', `unique is ${show(unique)}.`],
  };
});

// P7L: two lists, the best score (lessons 10, 14)
const tP7L: TemplateDef = drawn('P7L', 'Names and scores in two lists', 'single', (rng) => {
  const k = int(rng, 3, 4);
  return { values: { names: someNames(rng, k), scores: distinct(rng, k, 3, 20) } };
}, (v) => {
  const [names, scores] = [strs(v, 'names'), nums(v, 'scores')];
  const best = scores.indexOf(Math.max(...scores));
  const low = scores.indexOf(Math.min(...scores));
  return {
    prompt: OUT, notes: [],
    code: py([
      `names = ${code(names)}`, `scores = ${code(scores)}`, 'best = 0', 'for i in range(len(scores)):', ind(1, 'if scores[i] > scores[best]:'), ind(2, 'best = i'),
      'print(names[best])',
    ]),
    ...outSingle(names[best]!, [names[low]!, String(Math.max(...scores)), String(best), ...names]),
    explanation: [`The best score is ${scores[best]}, at index ${best}. names[${best}] is ${names[best]}.`],
  };
});

// P7M: count
const tP7M: TemplateDef = drawn('P7M', 'count in a list', 'text', (rng) => {
  const xs = withRepeats(rng, int(rng, 5, 7), 5);
  return { values: { xs, x: rng() < 0.85 ? pick(rng, xs) : 9 } };
}, (v) => {
  const [xs, x] = [nums(v, 'xs'), n(v, 'x')];
  const k = xs.filter((y) => y === x).length;
  return {
    prompt: OUT, notes: [], code: py([`numbers = ${code(xs)}`, `print(numbers.count(${x}))`]), ...typed(k),
    explanation: [`count gives how many times ${x} is in the list: ${k}.`],
  };
});

export const p7Templates: TemplateDef[] = [tP7A, tP7B, tP7C, tP7D, tP7E, tP7F, tP7G, tP7H, tP7I, tP7J, tP7K, tP7L, tP7M];
