import { describe, expect, it } from 'vitest';
import { seeded } from '../../src/quiz/random';
import { defaultParameters, TEMPLATES } from '../../src/quiz/templates/registry';
import { counted, timesText } from '../../src/quiz/templates/shared';
import type { QuestionBody, Values } from '../../src/quiz/types';
import { listValueSets } from '../../src/quiz/values';

/** Every piece of text in a question: prompt, notes, code, choices and explanation. */
function allText(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(allText);
  if (value && typeof value === 'object') return Object.values(value).flatMap(allText);
  return [];
}

/** Every valid value set, plus 200 seeded expansions for templates that expand their values. */
function valueSets(id: string): Values[] {
  const t = TEMPLATES.find((x) => x.id === id)!;
  const sets = listValueSets(t, defaultParameters(t));
  if (!t.expand) return sets;
  const rng = seeded(7);
  return Array.from({ length: 200 }, (_, i) => t.expand!(sets[i % sets.length]!, rng));
}

const PLURAL_AFTER_ONE = /\b1 (times|steps|rounds|items|seconds|clones|letters|numbers|points|hashes|loops)\b/i;
const SAME_RANGE = /\b(?:Rounds|Items|Steps|Seconds|from) (-?\d+) to \1\b/i;
const SINGLE_ROUND_RANGE = /\bRounds (-?\d+) to (-?\d+)\b/;

describe('shared wording helpers', () => {
  it('counts one thing in the singular and other amounts in the plural', () => {
    expect(timesText(1)).toBe('1 time');
    expect(timesText(2)).toBe('2 times');
    expect(timesText(0)).toBe('0 times');
    expect(counted(1, 'second')).toBe('1 second');
    expect(counted(3, 'second')).toBe('3 seconds');
    expect(counted(1, 'clone')).toBe('1 clone');
    expect(counted(4, 'clone')).toBe('4 clones');
  });
});

describe('question wording, over every value set of every template', () => {
  for (const t of TEMPLATES) {
    it(`${t.id} never says "1 times" or "Rounds N to N"`, () => {
      const sets = valueSets(t.id);
      expect(sets.length).toBeGreaterThan(0);
      for (const v of sets) {
        const body: QuestionBody = t.build(v, seeded(11));
        for (const text of allText(body)) {
          expect(text, `${t.id} ${JSON.stringify(v)}`).not.toMatch(PLURAL_AFTER_ONE);
          expect(text, `${t.id} ${JSON.stringify(v)}`).not.toMatch(SAME_RANGE);
          const m = SINGLE_ROUND_RANGE.exec(text);
          // "Rounds 3 to 4" is two rounds: say "Rounds 3 and 4" instead.
          if (m) expect(Number(m[2]) - Number(m[1]), `${t.id}: ${text}`).toBeGreaterThan(1);
        }
      }
    });
  }

  it('9C shows "Repeat 1 time" when the loop runs once', () => {
    const t = TEMPLATES.find((x) => x.id === '9C')!;
    const v = listValueSets(t, defaultParameters(t)).find((x) => Number(x.S) === 1)!;
    expect(allText(t.build(v, seeded(11)).code)).toContain('Repeat 1 time');
  });

  it('4A says "Round N makes another clone" when only the last round is after clone K', () => {
    const t = TEMPLATES.find((x) => x.id === '4A')!;
    const v = listValueSets(t, defaultParameters(t)).find((x) => Number(x.K) === Number(x.N) - 1)!;
    const N = Number(v.N);
    const K = Number(v.K);
    expect(t.build(v, seeded(11)).explanation).toContain(`Round ${N} makes another clone. It does not move clone ${K}.`);
  });
});

describe('students never see trainer notes or product names', () => {
  it('no generated question text names SchoolCode', () => {
    for (const t of TEMPLATES) {
      const rng = seeded(3);
      const sets = valueSets(t.id);
      for (let i = 0; i < 20; i++) {
        const v = sets[Math.floor(rng() * sets.length)]!;
        for (const text of allText(t.build(v, seeded(11)))) expect(text).not.toMatch(/SchoolCode|Please check/i);
      }
    }
  });
});
