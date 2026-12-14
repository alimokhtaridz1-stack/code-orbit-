import { conceptOf, TEMPLATE_CONCEPT, type ConceptId } from '../concepts';
import { starterSectionOf } from '../courses';
import type { BloxTemplateId, Parameters, Template } from '../types';

/** A Blox type of courses 221 and 212. */
export type BloxTemplate = Template & { id: BloxTemplateId };
import { calculateTemplates } from './calculate';
import { extraTemplates } from './extra';
import { listTemplates } from './lists';
import { penTemplates } from './pen';
import { signalCloneTemplates } from './signalClones';
import { signalTemplates } from './signals';
import { startTemplates } from './start';
import { textTemplates } from './text';
import { MIX_TEMPLATE_DEFS } from './mix';
import { PY_TEMPLATE_DEFS } from './python';

/** The number, then the letter: 1A, 1B ... 9H, 10A ... 12J. */
const idOrder = (id: string): [number, string] => [Number.parseInt(id, 10), id.replace(/^\d+/, '')];
const byId = (a: { id: string }, b: { id: string }): number => {
  const [na, la] = idOrder(a.id);
  const [nb, lb] = idOrder(b.id);
  return na - nb || (la < lb ? -1 : la > lb ? 1 : 0);
};

/** All 74 built-in templates, in order from 1A to 12J. Each is in the starter section of its concept. */
export const TEMPLATES: readonly BloxTemplate[] = [
  ...penTemplates,
  ...calculateTemplates,
  ...listTemplates,
  ...signalTemplates,
  ...textTemplates,
  ...startTemplates,
  ...signalCloneTemplates,
  ...extraTemplates,
].sort(byId)
  .map((t) => ({ ...t, id: t.id as BloxTemplateId, sectionId: starterSectionOf(TEMPLATE_CONCEPT[t.id as BloxTemplateId]) }));

/** The Mix (Python) types of course 312, in order from M1A to M9I. Each is in the 312 section of its concept. */
export const MIX_TEMPLATES: readonly Template[] = [...MIX_TEMPLATE_DEFS]
  .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  .map((t) => ({ ...t, sectionId: starterSectionOf(conceptOf(t.id) as ConceptId) }));

/** The Python types of course 431, in order from P1A to P8J. Each is in the 431 section of its concept. */
export const PY_TEMPLATES: readonly Template[] = [...PY_TEMPLATE_DEFS]
  .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  .map((t) => ({ ...t, sectionId: starterSectionOf(conceptOf(t.id) as ConceptId) }));

/** Every built-in type: Blox, then Mix, then Python. */
export const ALL_TEMPLATES: readonly Template[] = [...TEMPLATES, ...MIX_TEMPLATES, ...PY_TEMPLATES];

/** A built-in type by its ID, Blox or Mix (any version). */
export const findTemplate = (id: string): Template | undefined => ALL_TEMPLATES.find((t) => t.id === id);

export function getTemplate(id: string, version: number): Template | undefined {
  return ALL_TEMPLATES.find((t) => t.id === id && t.version === version);
}

/** The types a teacher can choose for a course: the Mix ones for 312, the Python ones for 431, the Blox ones for every other course. */
export const templatesForCourse = (courseId: string): readonly Template[] =>
  (courseId === '312' ? MIX_TEMPLATES : courseId === '431' ? PY_TEMPLATES : TEMPLATES);

/** The catalogue ranges. Words are left out, so the built-in list is used. */
export function defaultParameters(t: Template): Parameters {
  const ranges: Parameters['ranges'] = {};
  for (const [name, r] of Object.entries(t.ranges)) ranges[name] = { min: r.min, max: r.max };
  return { ranges };
}
