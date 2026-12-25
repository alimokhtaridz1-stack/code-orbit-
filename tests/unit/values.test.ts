import { describe, expect, it } from 'vitest';
import { cryptoRng, seeded, shuffle } from '../../src/quiz/random';
import { hasTwoValueSets, listValueSets, pickValues, steps, valueKey } from '../../src/quiz/values';
import type { Parameters, Template, Values } from '../../src/quiz/types';

const params: Parameters = { ranges: {} };

function makeTemplate(over: Partial<Template> & { a: number[] }): Template {
  const { a, ...rest } = over;
  return {
    id: '1A', version: 1, title: 'test', answerType: 'single', sectionId: 's', courseIds: [],
    ranges: {}, usesWords: false,
    fields: () => ({ a }),
    isValid: () => true,
    build: () => { throw new Error('not used'); },
    ...rest,
  };
}

const two = makeTemplate({ a: [1, 2] });
const onlyOne = makeTemplate({ a: [1, 2], isValid: (v) => v.a === 1 });

describe('steps', () => {
  it('lists values with decimals exactly', () => {
    expect(steps({ min: 1.5, max: 2.5 }, 0.5)).toEqual([1.5, 2, 2.5]);
    expect(steps({ min: 0, max: 1 }, 0.1)).toHaveLength(11);
    expect(steps({ min: 0, max: 1 }, 0.1)[3]).toBe(0.3);
  });
  it('handles a single value', () => {
    expect(steps({ min: 4, max: 4 }, 1)).toEqual([4]);
  });
});

describe('valueKey', () => {
  it('ignores field order', () => {
    expect(valueKey({ a: 1, b: 2 })).toBe(valueKey({ b: 2, a: 1 }));
  });
  it('tells different values apart', () => {
    expect(valueKey({ a: 1 })).not.toBe(valueKey({ a: '1' }));
    expect(valueKey({ a: [1, 2] })).not.toBe(valueKey({ a: [2, 1] }));
  });
});

describe('listValueSets', () => {
  it('tries every combination and keeps valid ones', () => {
    expect(listValueSets(two, params)).toEqual([{ a: 1 }, { a: 2 }]);
    expect(listValueSets(onlyOne, params)).toEqual([{ a: 1 }]);
    const grid = makeTemplate({ a: [1], fields: () => ({ a: [1, 2], b: ['x', 'y'] }) });
    expect(listValueSets(grid, params)).toHaveLength(4);
  });
});

describe('hasTwoValueSets', () => {
  it('needs two valid sets', () => {
    expect(hasTwoValueSets(two, params)).toBe(true);
    expect(hasTwoValueSets(onlyOne, params)).toBe(false);
  });
  it('needs one valid base set when expand exists', () => {
    const expandable = { ...onlyOne, expand: (v: Values) => v };
    expect(hasTwoValueSets(expandable, params)).toBe(true);
    const none = makeTemplate({ a: [1], isValid: () => false, expand: (v: Values) => v });
    expect(hasTwoValueSets(none, params)).toBe(false);
  });
});

describe('pickValues', () => {
  it('keeps the same seeded choices on a first try as when no key matches', () => {
    for (let s = 0; s < 100; s++) {
      expect(pickValues(two, params, seeded(s))).toEqual(pickValues(two, params, seeded(s), 'absent'));
    }
  });
  it('never repeats the previous key', () => {
    for (let s = 0; s < 100; s++) {
      expect(pickValues(two, params, seeded(s), valueKey({ a: 1 }))).toEqual({ a: 2 });
    }
  });
  it('throws instead of repeating when nothing else exists', () => {
    expect(() => pickValues(onlyOne, params, seeded(1), valueKey({ a: 1 }))).toThrow();
  });
  it('throws when there are no valid sets', () => {
    const none = makeTemplate({ a: [1], isValid: () => false });
    expect(() => pickValues(none, params, seeded(1))).toThrow();
  });
  it('uses expand and avoids the previous key', () => {
    const t = makeTemplate({ a: [1], expand: (v, rng) => ({ ...v, list: [Math.floor(rng() * 2)] }) });
    for (let s = 0; s < 50; s++) {
      const v = pickValues(t, params, seeded(s), valueKey({ a: 1, list: [0] }));
      expect(v).toEqual({ a: 1, list: [1] });
    }
  });
  it('throws after 1000 tries when expand cannot differ', () => {
    let calls = 0;
    const t = makeTemplate({ a: [1], expand: (v) => { calls++; return v; } });
    expect(() => pickValues(t, params, seeded(1), valueKey({ a: 1 }))).toThrow();
    expect(calls).toBe(1000);
  });
});

describe('random', () => {
  it('seeded repeats and stays in range', () => {
    const a = seeded(5), b = seeded(5);
    for (let i = 0; i < 100; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    expect(seeded(1)()).not.toBe(seeded(2)());
  });
  it('shuffle copies and keeps the items', () => {
    const x = [1, 2, 3];
    const y = shuffle(x, seeded(1));
    expect(x).toEqual([1, 2, 3]);
    expect([...y].sort()).toEqual([1, 2, 3]);
    expect(y).not.toBe(x);
  });
  it('cryptoRng returns values from 0 up to but not including 1', () => {
    for (let i = 0; i < 100; i++) {
      const x = cryptoRng();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});
