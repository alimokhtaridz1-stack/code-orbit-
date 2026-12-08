import { TEMPLATE_CONCEPT } from '../concepts';
import { starterSectionOf } from '../courses';
import type { Parameters, Template } from '../types';
import { calculateTemplates } from './calculate';
import { extraTemplates } from './extra';
import { listTemplates } from './lists';
import { penTemplates } from './pen';
import { signalCloneTemplates } from './signalClones';
import { signalTemplates } from './signals';
import { startTemplates } from './start';
import { textTemplates } from './text';

/** The number, then the letter: 1A, 1B ... 9H, 10A ... 12J. */
const idOrder = (id: string): [number, string] => [Number.parseInt(id, 10), id.replace(/^\d+/, '')];
const byId = (a: { id: string }, b: { id: string }): number => {
  const [na, la] = idOrder(a.id);
  const [nb, lb] = idOrder(b.id);
  return na - nb || (la < lb ? -1 : la > lb ? 1 : 0);
};

/** All 74 built-in templates, in order from 1A to 12J. Each is in the starter section of its concept. */
export const TEMPLATES: readonly Template[] = [
  ...penTemplates,
  ...calculateTemplates,
  ...listTemplates,
  ...signalTemplates,
  ...textTemplates,
  ...startTemplates,
  ...signalCloneTemplates,
  ...extraTemplates,
].sort(byId)
  .map((t) => ({ ...t, sectionId: starterSectionOf(TEMPLATE_CONCEPT[t.id]) }));

export function getTemplate(id: string, version: number): Template | undefined {
  return TEMPLATES.find((t) => t.id === id && t.version === version);
}

/** The catalogue ranges. Words are left out, so the built-in list is used. */
export function defaultParameters(t: Template): Parameters {
  const ranges: Parameters['ranges'] = {};
  for (const [name, r] of Object.entries(t.ranges)) ranges[name] = { min: r.min, max: r.max };
  return { ranges };
}
