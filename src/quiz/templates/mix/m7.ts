import type { TemplateDef } from '../../types';
import { distinct, drawnTemplate, factTemplate, ind, int, n, nums, pick, py, pyList, row, single, typed } from './kit';

// ---------- Section 7: Linear search ----------

// M7A: what for (quiz 3/4)
const tM7A = factTemplate('M7A', 'What linear search is for', [
  { prompt: 'What do we use the linear search for?', correct: 'To find a specific item in a list', wrong: ['To sort a list', 'To add up the items of a list', 'To make a list longer'],
    explanation: ['Linear search looks for one item in a list, to find out if it is there and where.'] },
  { prompt: 'We want to know if the number 7 is in our list. Which programming theorem do we use?', correct: 'Linear search', wrong: ['Sum', 'Bubble sort', 'Average'],
    explanation: ['Linear search checks the items to find out if 7 is in the list.'] },
]);

// M7B: how (quizzes 3/4, 4/4)
const tM7B = factTemplate('M7B', 'How linear search works', [
  { prompt: 'How does the linear search find the right item?', correct: 'It starts at the beginning and checks each item, one by one',
    wrong: ['It checks the items in a random order', 'It checks only the middle item', 'It sorts the list first'],
    explanation: ['Linear search starts with the first item and checks one item after the other until it finds the one it looks for.'] },
  { prompt: 'Which item does the linear search check first?', correct: 'The first item of the list',
    wrong: ['The last item of the list', 'The middle item', 'A random item'],
    explanation: ['Linear search starts at the beginning, list1[0], and goes on one by one.'] },
]);

/** A list of different numbers and one of them to look for, not the first. */
const searchList = (rng: () => number) => {
  const xs = distinct(rng, int(rng, 4, 7), 1, 30);
  return { values: { xs, at: int(rng, 1, xs.length - 1) } };
};

// M7C: the index where X is found
const tM7C: TemplateDef = drawnTemplate('M7C', 'Where the search finds the item', 'text', searchList, (v) => {
  const [xs, at] = [nums(v, 'xs'), n(v, 'at')];
  const X = xs[at]!;
  return {
    prompt: 'What does the actor say? Type a number.', notes: ['Python lists count from 0. "!=" means "is not equal to".'],
    code: py(['when started:', ind(1, `list1 = ${pyList(xs)}`), ind(1, 'i = 0'), ind(1, `while list1[i] != ${X}:`), ind(2, 'i += 1'), ind(1, 'say(i)')]),
    ...typed(at),
    explanation: [`i goes up until list1[i] is ${X}. ${X} is item number ${at + 1}, which is index ${at}.`],
  };
});

// M7D: how many items are checked
const tM7D: TemplateDef = drawnTemplate('M7D', 'How many items the search checks', 'text', searchList, (v) => {
  const [xs, at] = [nums(v, 'xs'), n(v, 'at')];
  const X = xs[at]!;
  return {
    prompt: 'What does the actor say? Type a number.', notes: ['"!=" means "is not equal to".'],
    code: py(['when started:', ind(1, `list1 = ${pyList(xs)}`), ind(1, 'i = 0'), ind(1, 'checked = 1'), ind(1, `while list1[i] != ${X}:`),
      ind(2, 'i += 1'), ind(2, 'checked += 1'), ind(1, 'say(checked)')]),
    ...typed(at + 1),
    explanation: [
      row('i', 'list1[i]', `is it ${X}?`, 'checked'),
      ...xs.slice(0, at + 1).map((x, k) => row(k, x, x === X ? 'yes' : 'no', k + 1)),
      `The search checks ${at + 1} items: ${X} is item number ${at + 1}.`,
    ],
  };
});

// M7E: found or not found
const tM7E: TemplateDef = drawnTemplate('M7E', 'Found or not found', 'single', (rng) => {
  const xs = distinct(rng, int(rng, 4, 6), 1, 20);
  const inside = rng() < 0.5;
  const X = inside ? pick(rng, xs) : int(rng, 21, 30);
  return { values: { xs, X } };
}, (v) => {
  const [xs, X] = [nums(v, 'xs'), n(v, 'X')];
  const found = xs.includes(X);
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py(['when started:', ind(1, `list1 = ${pyList(xs)}`), ind(1, 'found = False'), ind(1, 'for i in range(len(list1)):'),
      ind(2, `if list1[i] == ${X}:`), ind(3, 'found = True'), ind(1, 'if found:'), ind(2, 'say("Found")'), ind(1, 'else:'), ind(2, 'say("Not found")')]),
    ...single(found ? 'Found' : 'Not found', [found ? 'Not found' : 'Found', 'Nothing', 'Found Not found']),
    explanation: [found
      ? `${X} is in the list, so found becomes True and the actor says Found.`
      : `${X} is not in the list, so found stays False and the actor says Not found.`],
  };
});

// M7F: a search function that returns an index
const tM7F: TemplateDef = drawnTemplate('M7F', 'A search function returns a place', 'text', (rng) => {
  const xs = distinct(rng, int(rng, 4, 6), 1, 20);
  const X = rng() < 0.75 ? pick(rng, xs) : int(rng, 21, 30);
  return { values: { xs, X } };
}, (v) => {
  const [xs, X] = [nums(v, 'xs'), n(v, 'X')];
  const at = xs.indexOf(X);
  return {
    prompt: 'What does the actor say? Type a number.', notes: ['Python lists count from 0.'],
    code: py([`list1 = ${pyList(xs)}`, 'def search(x):', ind(1, 'for i in range(len(list1)):'), ind(2, 'if list1[i] == x:'), ind(3, 'return i'),
      ind(1, 'return -1'), 'when started:', ind(1, `say(search(${X}))`)]),
    ...typed(at),
    explanation: at >= 0
      ? [`The loop checks the items from index 0. ${X} is at index ${at}, so the function returns ${at} there and stops.`]
      : [`${X} is not in the list, so the loop ends without a return. Then "return -1" runs: -1 means "not found".`],
  };
});

// M7G: found and the index, like lesson 10
const tM7G: TemplateDef = drawnTemplate('M7G', 'The found flag and the index', 'single', (rng) => {
  const xs = distinct(rng, int(rng, 4, 5), 1, 20);
  const X = rng() < 0.7 ? pick(rng, xs.slice(1)) : int(rng, 21, 30);
  return { values: { xs, X } };
}, (v) => {
  const [xs, X] = [nums(v, 'xs'), n(v, 'X')];
  const at = xs.indexOf(X);
  const answer = (f: boolean, i: number) => `found is ${f ? 'True' : 'False'}, i is ${i}`;
  const right = at >= 0 ? answer(true, at) : answer(false, xs.length);
  const wrong = at >= 0
    ? [answer(true, at + 1), answer(false, xs.length), answer(true, at - 1)]
    : [answer(true, xs.length), answer(false, xs.length - 1), answer(false, 0)];
  return {
    prompt: 'What are found and i when the loop has finished?', notes: [],
    code: py(['when started:', ind(1, `list1 = ${pyList(xs)}`), ind(1, 'found = False'), ind(1, 'i = 0'), ind(1, 'while i < len(list1) and not found:'),
      ind(2, `if list1[i] == ${X}:`), ind(3, 'found = True'), ind(2, 'else:'), ind(3, 'i += 1')]),
    ...single(right, wrong),
    explanation: at >= 0
      ? [`${X} is at index ${at}. There found becomes True and i does not grow any more, so the loop stops with i = ${at}.`]
      : [`${X} is not in the list. i grows to ${xs.length}, the length of the list, and found stays False.`],
  };
});

// M7H: is X in the list
const tM7H: TemplateDef = drawnTemplate('M7H', 'Is the number in the list', 'single', (rng) => {
  const xs = distinct(rng, int(rng, 4, 6), 1, 20);
  const X = rng() < 0.5 ? pick(rng, xs) : pick(rng, Array.from({ length: 20 }, (_, i) => i + 1).filter((x) => !xs.includes(x)));
  return { values: { xs, X } };
}, (v) => {
  const [xs, X] = [nums(v, 'xs'), n(v, 'X')];
  const yes = xs.includes(X);
  return {
    prompt: `A linear search looks for ${X} in this list. Does it find it?`, notes: [],
    code: py([`list1 = ${pyList(xs)}`]),
    ...single(yes ? 'Yes' : 'No', [yes ? 'No' : 'Yes', 'Only if the list is sorted', 'We cannot know before the program runs']),
    explanation: [yes ? `Checking the items one by one, the search reaches ${X} at index ${xs.indexOf(X)}.` : `The search checks every item and none is ${X}.`],
  };
});

export const m7Templates: TemplateDef[] = [tM7A, tM7B, tM7C, tM7D, tM7E, tM7F, tM7G, tM7H];
