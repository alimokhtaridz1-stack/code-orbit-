import type { Parameters, Template } from '../types';
import { calculateTemplates } from './calculate';
import { listTemplates } from './lists';
import { penTemplates } from './pen';
import { signalTemplates } from './signals';
import { textTemplates } from './text';

/** All 28 built-in templates, in order from 1A to 9D. */
export const TEMPLATES: readonly Template[] = [
  ...penTemplates,
  ...calculateTemplates,
  ...listTemplates,
  ...signalTemplates,
  ...textTemplates,
].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

export function getTemplate(id: string, version: number): Template | undefined {
  return TEMPLATES.find((t) => t.id === id && t.version === version);
}

/** The catalogue ranges. Words are left out, so the built-in list is used. */
export function defaultParameters(t: Template): Parameters {
  const ranges: Parameters['ranges'] = {};
  for (const [name, r] of Object.entries(t.ranges)) ranges[name] = { min: r.min, max: r.max };
  return { ranges };
}
