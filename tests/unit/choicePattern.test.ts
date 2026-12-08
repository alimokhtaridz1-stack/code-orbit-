import { describe, expect, it } from 'vitest';
import { seeded } from '../../src/quiz/random';
import { defaultParameters, TEMPLATES } from '../../src/quiz/templates/registry';
import type { QuestionBody, Template } from '../../src/quiz/types';
import { pickValues } from '../../src/quiz/values';

/** 400 questions of a type, from random value sets. */
function draws(t: Template): QuestionBody[] {
  const p = defaultParameters(t);
  return Array.from({ length: 400 }, (_, i) => t.build(pickValues(t, p, seeded(5000 + i)), seeded(i)));
}
const isNumber = (s: string | undefined): boolean => s !== undefined && s.trim() !== '' && Number.isFinite(Number(s));

describe('a student cannot find the answer from the choices alone', () => {
  const numeric = TEMPLATES.filter((t) => t.answerType === 'single' && draws(t).every((q) => q.choices.every((c) => isNumber(c.text))));

  it('covers the number questions', () => {
    expect(numeric.length).toBeGreaterThanOrEqual(25);
  });

  // A type with only a few different questions (for example 3 for "how many actors"), or answers near 0,
  // cannot spread the answer over 4 places; it is learned by heart anyway. The rule is for the others.
  const distinct = (t: Template): number => new Set(draws(t).map((q) => JSON.stringify([q.prompt, q.code]))).size;
  const many = numeric.filter((t) => distinct(t) >= 10);

  it('checks most number questions', () => {
    expect(many.length).toBeGreaterThanOrEqual(22);
  });

  for (const t of many) {
    it(`${t.id}: sorted from small to big, the answer is not mostly in one place`, () => {
      const places = [0, 0, 0, 0];
      const qs = draws(t);
      for (const q of qs) {
        const key = q.key.type === 'single' ? q.key.choiceId : '';
        const answer = Number(q.choices.find((c) => c.id === key)!.text);
        places[q.choices.map((c) => Number(c.text)).filter((n) => n < answer).length]!++;
      }
      // No place holds more than 60% of the answers.
      expect(Math.max(...places) / qs.length, `${t.id} places ${places.join('/')}`).toBeLessThanOrEqual(0.6);
    });
  }
});
