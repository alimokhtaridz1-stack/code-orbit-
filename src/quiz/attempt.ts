import { isCorrectOrder } from './marking';
import { shuffle } from './random';
import { getTemplate } from './templates/registry';
import { pickValues, valueKey } from './values';
import type { Attempt, QuestionInstance } from '../data/schema';
import type { QuestionDef, QuizContent } from './content';
import type { AnswerKey, Choice, PenCommand, QuestionBody, Rng } from './types';

export type { Attempt, QuestionInstance } from '../data/schema';

type OrderKey = Extract<AnswerKey, { type: 'order' }>;

/** A teacher-written question as a question body. Order options are saved in the correct order. */
function fixedBody(f: Extract<QuestionDef, { kind: 'fixed' }>['fixed']): QuestionBody {
  const choices: Choice[] = f.answerType === 'text' ? [] : f.options.map((o) => ({ id: o.id, text: o.text }));
  const key: AnswerKey =
    f.answerType === 'single' ? { type: 'single', choiceId: f.correctIds[0] ?? '' }
    : f.answerType === 'multiple' ? { type: 'multiple', choiceIds: [...f.correctIds] }
    : f.answerType === 'text' ? { type: 'text', accepted: [...f.accepted] }
    : { type: 'order', itemIds: f.options.map((o) => o.id) };
  return {
    prompt: f.prompt, notes: [], choices, key,
    ...(f.picture ? { picture: { ...f.picture } } : {}),
    explanation: f.explanation ? [f.explanation] : [],
  };
}

/** Every order of the indexes 0..n-1, starting with the first one in order. */
function* permutations(n: number): Generator<number[]> {
  const used = new Array<boolean>(n).fill(false);
  const current: number[] = [];
  function* walk(): Generator<number[]> {
    if (current.length === n) { yield [...current]; return; }
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      used[i] = true; current.push(i);
      yield* walk();
      current.pop(); used[i] = false;
    }
  }
  yield* walk();
}

/** Shuffles tried before the first wrong order is taken (pen questions can have many orders that are right). */
const RESHUFFLES = 20;

/**
 * Makes sure ordering items never start in a correct order. A shuffled list that lands on a correct order is
 * shuffled again, so the shown order says nothing about the answer; a 2-item list is turned around. Without
 * shuffling (and when every reshuffle is correct), the first wrong order is used.
 */
function wrongOrder(key: OrderKey, saved: Choice[], shown: Choice[], rng: Rng, shuffled: boolean): Choice[] {
  const isRight = (list: Choice[]) => isCorrectOrder(key, list.map((c) => c.id));
  if (!isRight(shown)) return shown;
  if (shuffled && shown.length === 2) {
    const turned = [shown[1]!, shown[0]!];
    if (!isRight(turned)) return turned;
  }
  if (shuffled && shown.length > 2) {
    for (let i = 0; i < RESHUFFLES; i++) {
      const again = shuffle(saved, rng);
      if (!isRight(again)) return again;
    }
  }
  for (const p of permutations(saved.length)) {
    const candidate = p.map((i) => saved[i]!);
    if (!isRight(candidate)) return candidate;
  }
  throw new Error('This ordering question has no wrong order. Add another item or change the items.');
}

/** Shuffles the choices, then gives each one a new id that only says where it is shown. */
function arrangeChoices(body: QuestionBody, rng: Rng, doShuffle: boolean): QuestionBody {
  const key = body.key;
  if (key.type === 'text') return body;
  let choices = doShuffle ? shuffle(body.choices, rng) : body.choices;
  if (key.type === 'order') choices = wrongOrder(key, body.choices, choices, rng, doShuffle);
  const newId = new Map(choices.map((c, i) => [c.id, `c${i + 1}`]));
  const rename = (id: string): string => {
    const n = newId.get(id);
    if (n === undefined) throw new Error(`The answer refers to "${id}", which is not one of the choices.`);
    return n;
  };
  let nextKey: AnswerKey;
  if (key.type === 'single') nextKey = { type: 'single', choiceId: rename(key.choiceId) };
  else if (key.type === 'multiple') {
    nextKey = { type: 'multiple', choiceIds: key.choiceIds.map(rename).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))) };
  } else {
    const k: OrderKey = { type: 'order', itemIds: key.itemIds.map(rename) };
    if (key.pen) {
      const commands: Record<string, PenCommand> = {};
      for (const [id, command] of Object.entries(key.pen.commands)) commands[rename(id)] = command;
      k.pen = { rounds: key.pen.rounds, commands };
    }
    nextKey = k;
  }
  return { ...body, choices: choices.map((c) => ({ ...c, id: newId.get(c.id)! })), key: nextKey };
}

/** What a student sees of a question, before its choices are shuffled: two equal ones are the same question. */
const seenAs = (body: QuestionBody): string =>
  JSON.stringify([body.prompt, body.code ?? null, body.target ?? null, body.choices.map((c) => JSON.stringify(c.text ?? c.drawing ?? null)).sort()]);

/** Tries to give a changing-value question other values when a question of this try already looks the same. */
const SAME_QUESTION_TRIES = 20;

function makeInstance(
  def: QuestionDef, rng: Rng, previous: QuestionInstance | undefined, doShuffle: boolean, shuffleOrder: boolean, seen: Set<string>,
): QuestionInstance {
  let body: QuestionBody;
  let key: string | undefined;
  if (def.kind === 'fixed') {
    body = fixedBody(def.fixed);
  } else {
    const template = getTemplate(def.templateId, def.templateVersion);
    if (!template) throw new Error(`Question type ${def.templateId} version ${def.templateVersion} is not available, so the quiz cannot start.`);
    // A simpler type can make the very same question as a harder one (their ranges overlap). One try never
    // shows it twice: pick other values while it looks like a question already in this try.
    // An unused random operand can change the value key without changing the question.
    const previousKey = previous?.valueKey;
    const priorView = previous && seenAs(previous);
    let values = pickValues(template, def.parameters, rng, previousKey);
    body = template.build(values, rng);
    for (let i = 0; i < SAME_QUESTION_TRIES && (seen.has(seenAs(body)) || seenAs(body) === priorView); i++) {
      values = pickValues(template, def.parameters, rng, previousKey);
      body = template.build(values, rng);
    }
    key = valueKey(values);
  }
  seen.add(seenAs(body));
  const arranged = arrangeChoices(structuredClone(body), rng, doShuffle || (shuffleOrder && body.key.type === 'order'));
  return { ...arranged, questionId: def.id, sectionId: def.sectionId, ...(key !== undefined ? { valueKey: key } : {}) };
}

/**
 * Makes a new try from the fixed quiz copy. Sections stay in course order. Questions are shuffled
 * inside their section, and a section with 2 or more questions never repeats the previous order.
 * With shuffle off, questions and choices keep the saved order (ordering questions still start incorrect).
 * Changing-value questions get new values, and no two questions of one try look the same. Uses only the given rng. Changes neither input.
 * `shuffleOrderItems` (the quiz server sets it) shuffles ordering items even with shuffle off: their first
 * wrong order would otherwise tell the student the answer.
 */
export function createAttempt(c: QuizContent, rng: Rng, previous?: Attempt, options?: { shuffle?: boolean; shuffleOrderItems?: boolean }): Attempt {
  const doShuffle = options?.shuffle ?? true;
  const shuffleOrder = options?.shuffleOrderItems ?? false;
  const questions: QuestionInstance[] = [];
  const seen = new Set<string>();
  for (const section of c.sections) {
    const instances = section.questions.map((def) =>
      makeInstance(def, rng, previous?.questions.find((q) => q.questionId === def.id), doShuffle, shuffleOrder, seen));
    if (!doShuffle) { questions.push(...instances); continue; }
    let ordered = shuffle(instances, rng);
    if (ordered.length >= 2 && previous) {
      const before = previous.questions.filter((q) => q.sectionId === section.id).map((q) => q.questionId);
      if (before.length === ordered.length && before.every((id, i) => id === ordered[i]!.questionId)) {
        ordered = [...ordered.slice(1), ordered[0]!];
      }
    }
    questions.push(...ordered);
  }
  return { questions };
}
