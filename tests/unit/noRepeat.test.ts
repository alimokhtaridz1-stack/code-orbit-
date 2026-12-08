import { describe, expect, it } from 'vitest';
import { createAttempt } from '../../src/quiz/attempt';
import { buildContent, builtInQuestions } from '../../src/quiz/content';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { seeded } from '../../src/quiz/random';

const COURSE = STARTER_COURSES[0]!;
/** What a student sees of a question, whatever the order of its choices. */
const looks = (q: { prompt: string; code?: unknown; target?: unknown; choices: { text?: string }[] }): string =>
  JSON.stringify([q.prompt, q.code ?? null, q.target ?? null, q.choices.map((c) => JSON.stringify((c as { drawing?: unknown }).drawing ?? c.text ?? '')).sort()]);

describe('one try never shows the same question twice', () => {
  // Pairs where the simpler type can make exactly the same question as the harder one.
  const PAIRS = [['4A', '4D'], ['4B', '4E'], ['7A', '7D'], ['8A', '8D'], ['2C', '2F'], ['3B', '3F'], ['9A', '9E'], ['8B', '8F'], ['2B', '2E']];

  for (const [a, b] of PAIRS) {
    it(`${a} and ${b} in one try`, () => {
      const defs = builtInQuestions(COURSE.id).filter((q) => q.id === `builtin-${a}-v1` || q.id === `builtin-${b}-v1`);
      expect(defs).toHaveLength(2);
      const content = buildContent(COURSE, defs);
      for (let seed = 1; seed <= 400; seed++) {
        const [x, y] = createAttempt(content, seeded(seed)).questions;
        expect(looks(x!), `seed ${seed}`).not.toBe(looks(y!));
      }
    });
  }

  it('all 74 built-in questions in one try are all different', () => {
    const content = buildContent(COURSE, builtInQuestions(COURSE.id));
    for (let seed = 1; seed <= 30; seed++) {
      const qs = createAttempt(content, seeded(seed)).questions;
      expect(new Set(qs.map(looks)).size).toBe(qs.length);
    }
  });
});
