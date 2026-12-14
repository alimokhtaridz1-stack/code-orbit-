import type { BloxTemplateId, MixTemplateId, PyTemplateId, TemplateId } from './types';

/** The exam's concepts, in exam order. Students see these titles on the results screen. */
export const CONCEPTS = [
  { id: 'start', title: 'Start' },
  { id: 'coordinates', title: 'Coordinates' },
  { id: 'loops', title: 'Loops' },
  { id: 'nested-loops', title: 'Nested loops' },
  { id: 'signals', title: 'Signals' },
  { id: 'cloning', title: 'Cloning' },
  { id: 'signals-cloning', title: 'Signals and cloning' },
  { id: 'lists', title: 'Lists' },
  { id: 'mix', title: 'Mix' },
] as const satisfies readonly { id: string; title: string }[];

/**
 * The concepts of course 312 (Mix Advanced), in the order of its 9 sections (the owner approved them, 2026-12-08).
 * Their IDs start with "mix-", so they never clash with the Blox concepts above.
 */
export const MIX_CONCEPTS = [
  { id: 'mix-code', title: 'Blocks and code' },
  { id: 'mix-conditions-loops', title: 'Conditions and loops' },
  { id: 'mix-lists', title: 'Lists' },
  { id: 'mix-functions', title: 'Functions' },
  { id: 'mix-sum-count', title: 'Sum, count and conditional sum' },
  { id: 'mix-min-max-average', title: 'Minimum, maximum and average' },
  { id: 'mix-linear-search', title: 'Linear search' },
  { id: 'mix-sorting', title: 'Sorting and swap' },
  { id: 'mix-mix', title: 'Mix' },
] as const satisfies readonly { id: string; title: string }[];

/**
 * The concepts of course 431 (Python Basic), in the order of its 8 sections (the owner approved them, 2026-12-14).
 * Their IDs start with "py-", so they never clash with the Blox or Mix concepts.
 */
export const PY_CONCEPTS = [
  { id: 'py-text', title: 'Printing and text' },
  { id: 'py-variables', title: 'Variables and types' },
  { id: 'py-conditions', title: 'Conditions' },
  { id: 'py-while', title: 'While loops' },
  { id: 'py-for', title: 'For loops and range' },
  { id: 'py-lists', title: 'Lists' },
  { id: 'py-list-work', title: 'Working with lists' },
  { id: 'py-mix', title: 'Mix' },
] as const satisfies readonly { id: string; title: string }[];

export type BloxConceptId = (typeof CONCEPTS)[number]['id'];
export type MixConceptId = (typeof MIX_CONCEPTS)[number]['id'];
export type PyConceptId = (typeof PY_CONCEPTS)[number]['id'];
export type ConceptId = BloxConceptId | MixConceptId | PyConceptId;

/** Every concept: the Blox ones in exam order, then the Mix ones, then the Python ones. A try has only one course's. */
export const ALL_CONCEPTS: readonly { id: ConceptId; title: string }[] = [...CONCEPTS, ...MIX_CONCEPTS, ...PY_CONCEPTS];

/** Teacher-written questions have no concept; they are counted here, shown last. */
export const OTHER = { id: 'other', title: 'Other questions' } as const;
export type GroupId = ConceptId | typeof OTHER.id;

/** A concept below this percent is weak. */
export const WEAK_BELOW = 70;

/** The concept of each built-in question type. Change the mapping here only. */
export const TEMPLATE_CONCEPT: Record<BloxTemplateId, BloxConceptId> = {
  '1A': 'loops', '1B': 'loops', '1C': 'loops', '2A': 'loops', '2B': 'loops', '2C': 'loops',
  '3A': 'nested-loops', '3B': 'nested-loops', '3C': 'nested-loops',
  '4A': 'coordinates', '4B': 'coordinates', '4C': 'coordinates',
  '5A': 'lists', '5B': 'lists', '5C': 'lists', '6A': 'lists', '6B': 'lists', '6C': 'lists',
  '7A': 'signals', '7B': 'signals', '7C': 'signals',
  '8A': 'cloning', '8B': 'cloning', '8C': 'cloning',
  '9A': 'mix', '9B': 'mix', '9C': 'mix', '9D': 'mix',
  '1D': 'loops', '1E': 'loops', '1F': 'loops', '2D': 'loops', '2E': 'loops', '2F': 'loops',
  '3D': 'nested-loops', '3E': 'nested-loops', '3F': 'nested-loops',
  '4D': 'coordinates', '4E': 'coordinates', '4F': 'coordinates',
  '5D': 'lists', '5E': 'lists', '5F': 'lists', '6D': 'lists', '6E': 'lists', '6F': 'lists',
  '7D': 'signals', '7E': 'signals', '7F': 'signals',
  '8D': 'cloning', '8E': 'cloning', '8F': 'cloning',
  '9E': 'mix', '9F': 'mix', '9G': 'mix', '9H': 'mix',
  '10A': 'start', '10B': 'start', '10C': 'start', '10D': 'start',
  '11A': 'signals-cloning', '11B': 'signals-cloning', '11C': 'signals-cloning', '11D': 'signals-cloning',
  '12A': 'coordinates', '12B': 'coordinates', '12C': 'lists', '12D': 'lists', '12E': 'cloning',
  '12F': 'cloning', '12G': 'start', '12H': 'signals', '12I': 'mix', '12J': 'mix',
};

/** A Mix type's concept is its section: M3B is in section 3, Lists. */
export function mixConceptOf(id: MixTemplateId): MixConceptId {
  return MIX_CONCEPTS[Number(id[1]) - 1]!.id;
}

const isMixId = (id: string): id is MixTemplateId => /^M[1-9][A-R]$/.test(id);

/** A Python type's concept is its section: P6B is in section 6, Lists. */
export function pyConceptOf(id: PyTemplateId): PyConceptId {
  return PY_CONCEPTS[Number(id[1]) - 1]!.id;
}

const isPyId = (id: string): id is PyTemplateId => /^P[1-8][A-R]$/.test(id);

/** A question of a try as far as concepts go: built-in questions carry their template ID, which is not secret. */
export type ConceptQuestion = { questionId: string; templateId?: TemplateId };
export type ConceptGroup<Q extends ConceptQuestion = ConceptQuestion> = { id: GroupId; title: string; questions: Q[] };
export type ConceptScore = { id: GroupId; title: string; right: number; total: number; percent: number };

const ORDER: readonly { id: GroupId; title: string }[] = [...ALL_CONCEPTS, OTHER];

/** The concept of a question: its template's concept, or Other questions for teacher-written ones. */
export function conceptOf(templateId: TemplateId | undefined): GroupId {
  if (templateId === undefined) return OTHER.id;
  if (isMixId(templateId)) return mixConceptOf(templateId);
  if (isPyId(templateId)) return pyConceptOf(templateId);
  return (Object.hasOwn(TEMPLATE_CONCEPT, templateId) ? TEMPLATE_CONCEPT[templateId as BloxTemplateId] : undefined) ?? OTHER.id;
}

/**
 * The questions of a try grouped by concept: concepts in exam order, then Other questions.
 * Questions keep their try order inside a group. Groups with no questions are left out.
 */
export function conceptGroups<Q extends ConceptQuestion>(questions: readonly Q[]): ConceptGroup<Q>[] {
  return ORDER
    .map((c) => ({ id: c.id, title: c.title, questions: questions.filter((q) => conceptOf(q.templateId) === c.id) }))
    .filter((g) => g.questions.length > 0);
}

/** Right answers per concept for one try, in the order of conceptGroups. A question not in `right` counts as wrong. */
export function conceptScores(questions: readonly ConceptQuestion[], right: Record<string, boolean>): ConceptScore[] {
  return conceptGroups(questions).map((g) => {
    const n = g.questions.filter((q) => Object.hasOwn(right, q.questionId) && right[q.questionId] === true).length;
    const total = g.questions.length;
    return { id: g.id, title: g.title, right: n, total, percent: Math.round((n / total) * 100) };
  });
}

export const isWeak = (s: ConceptScore): boolean => s.percent < WEAK_BELOW;

/** The weak concepts (below 70%), in order. Empty when none is weak. */
export function weakConcepts(scores: readonly ConceptScore[]): ConceptScore[] {
  return scores.filter(isWeak);
}

/**
 * The questions with the weak concepts first: a stable partition, so the order inside each part is the
 * order given. Teacher-written questions count as Other questions. A new list; nothing is changed.
 */
export function orderWeakFirst<Q extends ConceptQuestion>(questions: readonly Q[], weakIds: readonly GroupId[]): Q[] {
  const weak = new Set(weakIds);
  const first = questions.filter((q) => weak.has(conceptOf(q.templateId)));
  const rest = questions.filter((q) => !weak.has(conceptOf(q.templateId)));
  return [...first, ...rest];
}

/** Only the questions that were not right, grouped as before. Groups left empty are dropped. */
export function filterWrong<Q extends ConceptQuestion>(groups: readonly ConceptGroup<Q>[], right: Record<string, boolean>): ConceptGroup<Q>[] {
  return groups
    .map((g) => ({ ...g, questions: g.questions.filter((q) => right[q.questionId] !== true) }))
    .filter((g) => g.questions.length > 0);
}
