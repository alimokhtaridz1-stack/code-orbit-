import type { QuestionDef, QuizContent } from './content';
import type { Rng } from './types';

/**
 * The questions per try saved on a quiz. A quiz saved without the field, or with a value that is not a whole
 * number from 1 to its question count, uses every question.
 */
export function questionsPerTryOf(q: { questionCount: number; questionsPerTry?: unknown }): number {
  const n = q.questionsPerTry;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= q.questionCount ? n : q.questionCount;
}

/**
 * The family of a question: questions of one family share their wording and only change the numbers (for example
 * the clone-position types 4A to 4F all ask "where is clone N?"). Built-in Blox types 1A-11F are grouped by their
 * number; the mixed 12A-12J types and every other question (Mix types, fixed questions) are a family of their own.
 */
export function familyOf(q: QuestionDef): string {
  if (q.kind !== 'generated') return `q:${q.id}`;
  const m = /^(\d+)[A-Z]$/.exec(q.templateId);
  return m && m[1] !== '12' ? `t:${m[1]}` : `t:${q.templateId}`;
}

/**
 * Takes up to `wanted` items, visiting the groups in order, round-robin: one random item from each group that still
 * has some. Within a group, an item whose family that group has not given yet comes first, so a try does not ask
 * the same kind of question twice in a row when the section has another kind.
 */
function roundRobin(groups: number[][], wanted: number, rng: Rng, into: number[], family: readonly string[], used: Set<string>[]): void {
  const left = groups.map((g) => [...g]);
  while (into.length < wanted && left.some((g) => g.length > 0)) {
    for (const [gi, g] of left.entries()) {
      if (into.length >= wanted) return;
      if (g.length === 0) continue;
      const fresh = g.filter((i) => !used[gi]!.has(family[i]!));
      const from = fresh.length > 0 ? fresh : g;
      const pick = from[Math.floor(rng() * from.length)]!;
      g.splice(g.indexOf(pick), 1);
      used[gi]!.add(family[pick]!);
      into.push(pick);
    }
  }
}

/**
 * Chooses the questions of one try. Returns 0-based indexes into the content order (sections in order, then
 * questions), unique and ascending.
 * - `perTry` at or above the question count: every question.
 * - Otherwise the sections are visited in course order, round-robin, taking one random question not taken yet
 *   from each section that still has some, a question of a family (familyOf) the section has not given yet first. Questions not in `seen` (the previous try's question IDs) are taken
 *   first; only when too few are left are seen ones added, the same way.
 * Uses only the given rng.
 */
export function drawQuestions(c: QuizContent, perTry: number, rng: Rng, seen: ReadonlySet<string> = new Set()): number[] {
  const unseen: number[][] = [];
  const again: number[][] = [];
  const family: string[] = [];
  let index = 0;
  for (const s of c.sections) {
    const u: number[] = [];
    const a: number[] = [];
    for (const q of s.questions) {
      family.push(familyOf(q));
      (seen.has(q.id) ? a : u).push(index++);
    }
    unseen.push(u);
    again.push(a);
  }
  if (perTry >= index) return Array.from({ length: index }, (_, i) => i);
  const chosen: number[] = [];
  const used = c.sections.map(() => new Set<string>());
  roundRobin(unseen, perTry, rng, chosen, family, used);
  roundRobin(again, perTry, rng, chosen, family, used);
  return chosen.sort((x, y) => x - y);
}

/** The content with only the questions at these indexes (content order), without empty sections. Indexes outside the pool are ignored. */
export function drawnContent(c: QuizContent, indexes: readonly number[]): QuizContent {
  const keep = new Set(indexes);
  let index = 0;
  const sections = c.sections
    .map((s) => ({ ...s, questions: s.questions.filter(() => keep.has(index++)) }))
    .filter((s) => s.questions.length > 0);
  return { ...c, sections };
}

/** The drawn question count and the drawn count of each section that has at least one drawn question. */
export function drawnCounts(c: QuizContent, indexes: readonly number[]): { questionCount: number; sectionCounts: Record<string, number> } {
  const sectionCounts: Record<string, number> = {};
  let questionCount = 0;
  for (const s of drawnContent(c, indexes).sections) {
    sectionCounts[s.id] = s.questions.length;
    questionCount += s.questions.length;
  }
  return { questionCount, sectionCounts };
}
