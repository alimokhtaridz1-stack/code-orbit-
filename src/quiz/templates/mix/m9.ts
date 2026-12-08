import type { TemplateDef } from '../../types';
import { distinct, drawnTemplate, factTemplate, ind, int, n, nums, pick, py, pyList, s, shownList, single } from './kit';

// ---------- Section 9: Mix ----------

// M9A: isStatic (quiz 1/4)
const tM9A = factTemplate('M9A', 'Make an actor ignore physics', [
  { prompt: 'Which of these makes our actor ignore physics?', correct: 'isStatic', wrong: ['isCollides', 'collisionShape', 'damping'], mono: true,
    explanation: ['An actor with isStatic set does not move by physics: gravity and pushes do not affect it.'] },
  { prompt: 'A wall should never fall or be pushed. Which physics setting do we use?', correct: 'isStatic', wrong: ['isCollides', 'damping', 'collisionShape'], mono: true,
    explanation: ['isStatic makes the actor stay where it is: physics does not move it.'] },
]);

// M9B: collision shapes (quiz 2/4 Q9)
const tM9B = factTemplate('M9B', 'Collision shapes', [
  { prompt: 'Which shape can we NOT write in the quote marks?', code: ['physics.collisionShape = "..."'], correct: '"triangle"', wrong: ['"circle"', '"box"', '"polygon"'], mono: true,
    explanation: ['The collision shape can be "circle", "box" or "polygon". "triangle" is not one of them.'] },
  { prompt: 'Which line is NOT allowed?', correct: 'physics.collisionShape = "triangle"',
    wrong: ['physics.collisionShape = "circle"', 'physics.collisionShape = "box"', 'physics.collisionShape = "polygon"'], mono: true,
    explanation: ['"triangle" is not a collision shape. Circle, box and polygon are.'] },
]);

// M9C: camera (quiz 1/4)
const tM9C = factTemplate('M9C', 'What the camera blocks do', [
  { prompt: 'The camera blocks in Scoolcode can be used to ...', correct: 'zoom in and out on the player\'s screen',
    wrong: ['take a photo of the player', 'record a video of the game', 'change the actor\'s costume'],
    explanation: ['The camera decides what part of the game the player sees, so it can zoom in and out.'] },
  { prompt: 'We want the player to see the game bigger, closer to the actor. What do we use?', correct: 'The camera blocks',
    wrong: ['The pen blocks', 'The list blocks', 'The timer'],
    explanation: ['The camera blocks zoom in and out on the player\'s screen.'] },
]);

// M9D: getClone (quiz 4/4 Q7)
const tM9D: TemplateDef = drawnTemplate('M9D', 'Refer to a clone', 'single', (rng) => (
  { values: { A: pick(rng, ['Ball', 'Star', 'Coin', 'Bat']), N: int(rng, 2, 6) } }
), (v) => {
  const [A, N] = [s(v, 'A'), n(v, 'N')];
  return {
    prompt: `How do we refer to clone number ${N} of the "${A}" actor?`, notes: ['Clones count from 1.'],
    ...single(`${A}.getClone(${N})`, [`${A}(clone, ${N})`, `getClone(${A}, ${N})`, `${A}.Clone(${N})`], [], true),
    explanation: [`We write the actor's name, a dot and getClone with the clone's number: ${A}.getClone(${N}). Clones count from 1, not from 0 like lists.`],
  };
});

// M9E: Timer.reset() (quiz 3/4 Q7)
const tM9E = factTemplate('M9E', 'Reset the timer', [
  { prompt: 'Which command resets the timer?', correct: 'Timer.reset()', wrong: ['restartTimer()', 'Timer.read()', 'startTimer()'], mono: true,
    explanation: ['Timer.reset() sets the timer back to 0.'] },
  { prompt: 'A new round starts and the timer should start again from 0. Which command do we use?', correct: 'Timer.reset()', wrong: ['startTimer()', 'Timer.read()', 'restartTimer()'], mono: true,
    explanation: ['Timer.reset() sets the timer back to 0. Timer.read() only reads it.'] },
]);

// M9F: two equal lists, random items (quiz 3/4 Q4)
const tM9F: TemplateDef = drawnTemplate('M9F', 'Random items of two equal lists', 'single', (rng) => (
  { values: { xs: distinct(rng, 3, 1, 9) } }
), (v) => {
  const xs = nums(v, 'xs');
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py([`list1 = ${pyList(xs)}`, `list2 = ${pyList(xs)}`, 'when started:', ind(1, 'if list1[randrange(0, 3)] == list2[randrange(0, 3)]:'),
      ind(2, 'say("same")'), ind(1, 'else:'), ind(2, 'say("not same")')]),
    ...single('It can say either one', ['Always "same"', 'Always "not same"', 'Nothing, it is an error']),
    explanation: [
      'Each randrange picks a place on its own, so the two places can be equal or different.',
      'The lists are equal, but different places hold different numbers. So the actor can say "same" or "not same".',
    ],
  };
});

// M9G: a stack
const tM9G: TemplateDef = drawnTemplate('M9G', 'The top of a stack', 'single', (rng) => {
  const [a, b, c, d] = distinct(rng, 4, 1, 20) as [number, number, number, number];
  return { values: { a, b, c, d, order: pick(rng, [0, 1]) } };
}, (v) => {
  const [a, b, c, d, order] = ['a', 'b', 'c', 'd', 'order'].map((x) => n(v, x)) as [number, number, number, number, number];
  const ops = order === 0
    ? [`stack.append(${b})`, `stack.append(${c})`, 'stack.pop()', `stack.append(${d})`, 'stack.pop()']
    : [`stack.append(${b})`, 'stack.pop()', `stack.append(${c})`, `stack.append(${d})`, 'stack.pop()'];
  const items = order === 0 ? [a, b] : [a, c];
  const top = items[items.length - 1]!;
  return {
    prompt: 'What does the actor say?', notes: [],
    code: py(['when started:', ind(1, `stack = [${a}]`), ...ops.map((o) => ind(1, o)), ind(1, 'say(stack[len(stack) - 1])')]),
    ...single(String(top), [a, b, c, d].filter((x) => x !== top).map(String)),
    explanation: [
      'append puts an item on top. pop takes the top item away.',
      `At the end the stack is ${shownList(items)}, so the top item is ${top}.`,
    ],
  };
});

// M9H: costumeId with 2 costumes (quiz 4/4 Q8)
const tM9H: TemplateDef = drawnTemplate('M9H', 'A costume check that is never true', 'single', (rng) => {
  const C = int(rng, 2, 3);
  const [P, Q] = distinct(rng, 2, 0, 9) as [number, number];
  return { values: { C, T: C + int(rng, 0, 2), P, Q } };
}, (v) => {
  const [C, T, P, Q] = ['C', 'T', 'P', 'Q'].map((x) => n(v, x)) as [number, number, number, number];
  return {
    prompt: `Our actor has ${C} costumes. What does the function return?`, notes: [],
    code: py(['def return_value():', ind(1, `if (costumeId > ${T}):`), ind(2, `return ${P}`), ind(1, 'else:'), ind(2, `return ${Q}`)]),
    ...single(`Always ${Q}`, [`Always ${P}`, `${P} or ${Q}, it depends on the costume`, 'Nothing, it is an error']),
    explanation: [`With ${C} costumes, costumeId is never more than ${C}, so costumeId > ${T} is never True. The function always returns ${Q}.`],
  };
});

// M9I: isCollides, applyForce and setVelocity (311 quizzes 3/4, 4/4)
const tM9I = factTemplate('M9I', 'Physics commands', [
  { prompt: 'What does isCollides do?', correct: 'It sets if the actor can collide with other actors',
    wrong: ['It checks if the actor touches the edge', 'It makes the actor ignore physics', 'It counts the collisions'],
    explanation: ['isCollides sets whether the actor can collide with (bump into) other actors.'] },
  { prompt: 'What is the difference between applyForce() and setVelocity()?', correct: 'setVelocity() replaces the earlier forces with its value',
    wrong: ['applyForce() replaces the earlier forces with its value', 'There is no difference', 'setVelocity() works only on clones'],
    explanation: ['applyForce() adds a push to what the actor already has. setVelocity() overwrites the earlier forces with its own value.'] },
]);

export const m9Templates: TemplateDef[] = [tM9A, tM9B, tM9C, tM9D, tM9E, tM9F, tM9G, tM9H, tM9I];
