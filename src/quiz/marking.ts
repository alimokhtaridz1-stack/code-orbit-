import { runPen, sameDrawing } from './pen';
import { compareKey } from './validate';
import type { Answer, Attempt, QuestionInstance, Score } from '../data/schema';
import type { PenCommand } from './types';

export type { Answer, Score } from '../data/schema';

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** Are these exactly the same ids as the key, with none missing, repeated or unknown? */
function samePermutation(given: readonly string[], expected: readonly string[]): boolean {
  if (given.length !== expected.length || new Set(given).size !== given.length) return false;
  const want = new Set(expected);
  return given.every((id) => want.has(id));
}

function drawOrder(ids: readonly string[], rounds: number, commands: Record<string, PenCommand>): ReturnType<typeof runPen> | undefined {
  const list: PenCommand[] = [];
  for (const id of ids) {
    const c = Object.hasOwn(commands, id) ? commands[id] : undefined;
    if (!c) return undefined;
    list.push(c);
  }
  return runPen(Array.from({ length: rounds }, () => list).flat());
}

/** Does this order of items count as correct? Pen questions accept any order that draws the same picture. */
export function isCorrectOrder(key: Extract<QuestionInstance['key'], { type: 'order' }>, given: readonly string[]): boolean {
  if (!samePermutation(given, key.itemIds)) return false;
  if (!key.pen) return given.every((id, i) => id === key.itemIds[i]);
  const want = drawOrder(key.itemIds, key.pen.rounds, key.pen.commands);
  const got = drawOrder(given, key.pen.rounds, key.pen.commands);
  return !!want && !!got && sameDrawing(got, want);
}

/** A whole number followed by a unit of seconds. */
const SECONDS = /^(-?\d+)\s*(?:s|sec|secs|second|seconds)\.?$/;

/** A wrong type, a blank answer or a damaged answer is simply wrong. Never throws. */
export function isCorrect(q: QuestionInstance, a?: Answer): boolean {
  try {
    if (!a || typeof a !== 'object' || a.type !== q.key.type) return false;
    const key = q.key;
    if (key.type === 'single') return a.type === 'single' && typeof a.choiceId === 'string' && a.choiceId === key.choiceId;
    if (key.type === 'multiple') {
      return a.type === 'multiple' && isStrings(a.choiceIds) && samePermutation(a.choiceIds, key.choiceIds);
    }
    if (key.type === 'text') {
      if (a.type !== 'text' || typeof a.value !== 'string') return false;
      const given = compareKey(a.value);
      if (given === '') return false;
      if (key.accepted.some((x) => compareKey(x) === given)) return true;
      // When the answer is a whole number, the number with a unit of seconds is right too: "6 s", "6 seconds".
      const withUnit = SECONDS.exec(given);
      return withUnit !== null && key.accepted.some((x) => /^-?\d+$/.test(compareKey(x)) && compareKey(x) === withUnit[1]);
    }
    return a.type === 'order' && isStrings(a.itemIds) && isCorrectOrder(key, a.itemIds);
  } catch {
    return false;
  }
}

/** One point for each correct question. Every section in the attempt has an entry. */
export function scoreAttempt(a: Attempt, answers: Record<string, Answer>): Score {
  const score: Score = { total: 0, bySection: {}, correct: {} };
  for (const q of a.questions) {
    if (!Object.hasOwn(score.bySection, q.sectionId)) score.bySection[q.sectionId] = 0;
    const given = Object.hasOwn(answers, q.questionId) ? answers[q.questionId] : undefined;
    const ok = isCorrect(q, given);
    score.correct[q.questionId] = ok;
    if (ok) {
      score.total++;
      score.bySection[q.sectionId]!++;
    }
  }
  return score;
}
