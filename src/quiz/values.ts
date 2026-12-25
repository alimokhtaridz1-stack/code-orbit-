import type { Parameters, Range, Rng, Scalar, TemplateDef, Values } from './types';

const MAX_EXPAND_TRIES = 1000;

/** All numbers from min to max in the given step, without rounding drift. */
export function steps(range: Range, step: number): number[] {
  const count = Math.floor((range.max - range.min) / step + 1e-9);
  const out: number[] = [];
  for (let i = 0; i <= count; i++) out.push(Number((range.min + i * step).toFixed(10)));
  return out;
}

/** A text key for a set of values. Field order does not matter. */
export function valueKey(v: Values): string {
  return JSON.stringify(Object.keys(v).sort().map((k) => [k, v[k]]));
}

/** Every valid combination of the template's fields. */
export function listValueSets(t: TemplateDef, p: Parameters): Values[] {
  const fields = t.fields(p);
  let sets: Values[] = [{}];
  for (const name of Object.keys(fields)) {
    const options: readonly Scalar[] = fields[name]!;
    sets = sets.flatMap((set) => options.map((option) => ({ ...set, [name]: option })));
  }
  return sets.filter((v) => t.isValid(v));
}

/** Templates with expand need one valid base set. Others need two. */
export function hasTwoValueSets(t: TemplateDef, p: Parameters): boolean {
  return listValueSets(t, p).length >= (t.expand ? 1 : 2);
}

/** Picks values that differ from the previous try. Throws if it cannot. */
export function pickValues(t: TemplateDef, p: Parameters, rng: Rng, previousKey?: string): Values {
  const sets = listValueSets(t, p);
  if (sets.length === 0) throw new Error(`Template ${t.id} has no valid values`);
  const pick = (list: Values[]): Values => list[Math.floor(rng() * list.length)]!;
  const expand = t.expand;
  if (expand) {
    for (let i = 0; i < MAX_EXPAND_TRIES; i++) {
      const v = expand(pick(sets), rng);
      if (valueKey(v) !== previousKey) return v;
    }
    throw new Error(`Template ${t.id} could not make new values in ${MAX_EXPAND_TRIES} tries`);
  }
  // On a first try every set is eligible. Avoid serializing every combination.
  if (previousKey === undefined) return pick(sets);
  const fresh = sets.filter((v) => valueKey(v) !== previousKey);
  if (fresh.length === 0) throw new Error(`Template ${t.id} has no other values`);
  return pick(fresh);
}
