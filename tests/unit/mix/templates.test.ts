import { describe, expect, it } from 'vitest';
import { conceptOf, MIX_CONCEPTS } from '../../../src/quiz/concepts';
import { levelIdOf } from '../../../src/quiz/levels';
import { seeded } from '../../../src/quiz/random';
import { defaultParameters, MIX_TEMPLATES } from '../../../src/quiz/templates/registry';
import type { QuestionBody, Template } from '../../../src/quiz/types';
import { hasTwoValueSets, pickValues, valueKey } from '../../../src/quiz/values';
import { pyRun } from './pyRun';

const TRIES = 120;

/** Many tries of one type, each with new values, as students would get them. */
function tries(t: Template, count = TRIES): QuestionBody[] {
  const out: QuestionBody[] = [];
  let previous: string | undefined;
  for (let i = 1; i <= count; i++) {
    const rng = seeded(i * 7919 + t.id.charCodeAt(1) * 31 + t.id.charCodeAt(2));
    const v = pickValues(t, defaultParameters(t), rng, previous);
    previous = valueKey(v);
    out.push(t.build(v, rng));
  }
  return out;
}

const codeText = (q: QuestionBody): string[] => (q.code?.style === 'python' ? q.code.scripts.flat().map((n) => n.text) : []);

/** The answer as text: the right choice, or the first accepted typed answer. */
function answerOf(q: QuestionBody): string {
  const k = q.key;
  if (k.type === 'single') return q.choices.find((c) => c.id === k.choiceId)!.text!;
  if (k.type === 'text') return k.accepted[0]!;
  throw new Error('no single answer');
}

/**
 * Types whose answer is what the code shown says (or shows with showVariable): the test interpreter runs the code
 * and must say the marked answer. Written apart from the templates, so a wrong answer key is caught.
 */
const SAYS_ANSWER = new Set(['M1L', 'M2C', 'M2D', 'M2E', 'M2F', 'M2I', 'M2K', 'M2N', 'M3A', 'M3B', 'M3D', 'M3E', 'M3F', 'M3G', 'M3L', 'M3N',
  'M4A', 'M4C', 'M4D', 'M4F', 'M4G', 'M4H', 'M5A', 'M5D', 'M5F', 'M5G', 'M5K', 'M6D', 'M6F', 'M6J', 'M6K', 'M6L',
  'M7C', 'M7D', 'M7E', 'M7F', 'M8B', 'M8D', 'M8E', 'M8F', 'M8J', 'M9G']);

describe('Mix (312) question types', () => {
  it('each type has an M ID, a level, a Mix concept and the 312 section of that concept', () => {
    expect(MIX_TEMPLATES.length).toBeGreaterThan(0);
    for (const t of MIX_TEMPLATES) {
      expect(t.id, t.id).toMatch(/^M[1-9][A-R]$/);
      expect(levelIdOf(t.id), t.id).toBeDefined();
      const concept = conceptOf(t.id);
      const index = MIX_CONCEPTS.findIndex((c) => c.id === concept);
      expect(index, t.id).toBe(Number(t.id[1]) - 1);
      expect(t.sectionId, t.id).toBe(`m${index + 1}`);
      expect(t.courseIds, t.id).toEqual(['312']);
      expect(hasTwoValueSets(t, defaultParameters(t)), t.id).toBe(true);
    }
  });

  for (const t of MIX_TEMPLATES) {
    it(`${t.id} builds sound questions on many tries`, () => {
      const seen = new Set<string>();
      for (const q of tries(t)) {
        expect(q.prompt.trim(), t.id).not.toBe('');
        expect(q.explanation.length, t.id).toBeGreaterThan(0);
        expect(`${q.prompt} ${q.notes.join(' ')}`, t.id).not.toMatch(/\b(easy|medium|hard)\b/i);
        for (const line of codeText(q)) {
          expect((line.length - line.trimStart().length) % 4, `${t.id}: ${line}`).toBe(0);
        }
        const k = q.key;
        expect(k.type, t.id).toBe(t.answerType);
        if (k.type === 'single' || k.type === 'multiple') {
          expect(q.choices, t.id).toHaveLength(4);
          expect(new Set(q.choices.map((c) => c.text?.trim().toLowerCase())).size, `${t.id}: ${q.choices.map((c) => c.text).join(' / ')}`).toBe(4);
          const ids = q.choices.map((c) => c.id);
          if (k.type === 'single') expect(ids, t.id).toContain(k.choiceId);
          else {
            expect(k.choiceIds.length, t.id).toBeGreaterThan(0);
            for (const id of k.choiceIds) expect(ids, t.id).toContain(id);
          }
        } else if (k.type === 'text') {
          expect(q.choices, t.id).toHaveLength(0);
          for (const a of k.accepted) expect(a, t.id).toMatch(/^-?\d+(\.0)?$/);
        }
        seen.add(JSON.stringify([q.prompt, q.code, q.choices]));
      }
      expect(seen.size, `${t.id} should change between tries`).toBeGreaterThan(1);
    });

    it(`${t.id}: each try looks different from the try before it on the results page`, () => {
      // The results page shows the prompt, the code, the correct answer and the explanation (not the other choices).
      const shown = (q: QuestionBody) => {
        const k = q.key;
        const answer = k.type === 'single' ? q.choices.find((c) => c.id === k.choiceId)!.text
          : k.type === 'multiple' ? q.choices.filter((c) => k.choiceIds.includes(c.id)).map((c) => c.text).join('|')
          : k.type === 'text' ? k.accepted[0] : JSON.stringify(k);
        return JSON.stringify([q.prompt, q.code, answer, q.explanation]);
      };
      const list = tries(t, 40).map(shown);
      for (let i = 1; i < list.length; i++) expect(list[i], `${t.id}, try ${i + 1}`).not.toBe(list[i - 1]);
    });
  }

  for (const t of MIX_TEMPLATES.filter((x) => SAYS_ANSWER.has(x.id))) {
    it(`${t.id}: the code shown says the marked answer`, () => {
      for (const q of tries(t, 80)) {
        const run = pyRun(codeText(q));
        expect(run.said.length, t.id).toBeGreaterThan(0);
        expect(run.said[run.said.length - 1], `${t.id}\n${codeText(q).join('\n')}`).toBe(answerOf(q));
      }
    });
  }
});
