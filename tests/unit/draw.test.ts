import { describe, expect, it } from 'vitest';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, builtInQuestions, type QuestionDef, type QuizContent } from '../../src/quiz/content';
import { drawnContent, drawnCounts, drawQuestions, familyOf, questionsPerTryOf } from '../../src/quiz/draw';
import { seeded } from '../../src/quiz/random';

const q = (id: string, sectionId: string): QuestionDef => ({
  kind: 'fixed', id, sectionId, title: id,
  fixed: { answerType: 'single', prompt: 'P', explanation: 'E', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], correctIds: ['a'], accepted: [] },
});
/** Sections s1, s2, ... with the given number of questions each. Question IDs are s1q1, s1q2, ... */
function pool(...counts: number[]): QuizContent {
  return {
    version: 1, courseId: 'c', courseName: 'C',
    sections: counts.map((n, i) => ({
      id: `s${i + 1}`, title: `S${i + 1}`,
      questions: Array.from({ length: n }, (_, j) => q(`s${i + 1}q${j + 1}`, `s${i + 1}`)),
    })),
  };
}
const flat = (c: QuizContent) => c.sections.flatMap((s) => s.questions.map((x) => ({ id: x.id, sectionId: s.id })));
const sectionsOf = (c: QuizContent, idx: number[]) => {
  const all = flat(c);
  const out: Record<string, number> = {};
  for (const i of idx) out[all[i]!.sectionId] = (out[all[i]!.sectionId] ?? 0) + 1;
  return out;
};

describe('drawQuestions', () => {
  it('spreads the questions round-robin across sections in course order', () => {
    const c = pool(5, 1, 4);
    for (let seed = 1; seed <= 50; seed++) {
      // Round 1: s1, s2, s3. Round 2: s1, s3 (s2 is empty).
      expect(sectionsOf(c, drawQuestions(c, 5, seeded(seed)))).toEqual({ s1: 2, s2: 1, s3: 2 });
      // Round 1 is cut short: the earlier sections get the extra question.
      expect(sectionsOf(c, drawQuestions(c, 2, seeded(seed)))).toEqual({ s1: 1, s2: 1 });
      expect(sectionsOf(c, drawQuestions(c, 8, seeded(seed)))).toEqual({ s1: 4, s2: 1, s3: 3 });
    }
  });

  it('returns unique indexes in content order (ascending), each inside the pool', () => {
    const c = pool(6, 3, 7, 2);
    for (let seed = 1; seed <= 50; seed++) {
      const idx = drawQuestions(c, 9, seeded(seed));
      expect(idx).toHaveLength(9);
      expect(new Set(idx).size).toBe(9);
      expect(idx).toEqual([...idx].sort((a, b) => a - b));
      expect(idx.every((i) => Number.isInteger(i) && i >= 0 && i < 18)).toBe(true);
    }
  });

  it('uses every question when questionsPerTry is the pool size or more', () => {
    const c = pool(3, 2);
    expect(drawQuestions(c, 5, seeded(1))).toEqual([0, 1, 2, 3, 4]);
    expect(drawQuestions(c, 60, seeded(2))).toEqual([0, 1, 2, 3, 4]);
  });

  it('is the same for the same seed, and changes with the seed', () => {
    const c = pool(10, 10, 8);
    expect(drawQuestions(c, 12, seeded(42))).toEqual(drawQuestions(c, 12, seeded(42)));
    const sets = new Set(Array.from({ length: 20 }, (_, s) => drawQuestions(c, 12, seeded(s)).join(',')));
    expect(sets.size).toBeGreaterThan(1);
  });

  it('prefers questions that were not in the previous try, then fills from the seen ones', () => {
    const c = pool(4, 4);
    const all = flat(c);
    for (let seed = 1; seed <= 50; seed++) {
      const first = drawQuestions(c, 4, seeded(seed));
      const seen = new Set(first.map((i) => all[i]!.id));
      const second = drawQuestions(c, 4, seeded(seed + 1000), seen);
      // Exactly 4 unseen questions are left, so the second try uses only those.
      expect(second.some((i) => seen.has(all[i]!.id))).toBe(false);
      // 6 asked, only 4 unseen: all 4 unseen plus 2 seen ones.
      const third = drawQuestions(c, 6, seeded(seed + 2000), seen);
      expect(third.filter((i) => !seen.has(all[i]!.id))).toHaveLength(4);
      expect(new Set(third).size).toBe(6);
    }
  });

  it('spreads the unseen questions across sections too', () => {
    const c = pool(3, 3, 3);
    const all = flat(c);
    // Seen: the first question of each section.
    const seen = new Set(['s1q1', 's2q1', 's3q1']);
    for (let seed = 1; seed <= 30; seed++) {
      const idx = drawQuestions(c, 3, seeded(seed), seen);
      expect(sectionsOf(c, idx)).toEqual({ s1: 1, s2: 1, s3: 1 });
      expect(idx.every((i) => !seen.has(all[i]!.id))).toBe(true);
    }
  });

  it('draws every one of the 74 built-in questions, and the questions of one section about equally often', () => {
    const c = buildContent(STARTER_COURSES[0]!, builtInQuestions(STARTER_COURSES[0]!.id));
    const counts = new Array<number>(74).fill(0);
    const rng = seeded(9);
    for (let n = 0; n < 1000; n++) for (const i of drawQuestions(c, 20, rng)) counts[i]!++;
    // 20 questions spread over 9 sections: about 2 from each section per try, so even the biggest section
    // (14 questions) shows each of its questions in about 1 try in 7.
    for (const n of counts) expect(n).toBeGreaterThan(100);
    // Questions of one family in one section come up about equally often.
    let at = 0;
    for (const s of c.sections) {
      const byFamily = new Map<string, number[]>();
      for (const [j, x] of s.questions.entries()) byFamily.set(familyOf(x), [...(byFamily.get(familyOf(x)) ?? []), counts[at + j]!]);
      at += s.questions.length;
      for (const [f, mine] of byFamily) expect(Math.max(...mine) / Math.min(...mine), `${s.id} ${f}`).toBeLessThan(1.6);
    }
  });

  it('does not repeat a question family in a section while the section has another family left', () => {
    for (const course of STARTER_COURSES) {
      const c = buildContent(course, builtInQuestions(course.id));
      const all = c.sections.flatMap((s) => s.questions.map((x) => ({ sectionId: s.id, family: familyOf(x) })));
      const rng = seeded(4);
      for (let n = 0; n < 300; n++) {
        const drawn = drawQuestions(c, 20, rng).map((i) => all[i]!);
        for (const s of c.sections) {
          const families = new Set(s.questions.map(familyOf));
          const mine = drawn.filter((d) => d.sectionId === s.id).map((d) => d.family);
          expect(new Set(mine).size, `${course.id} ${s.id}`).toBe(Math.min(mine.length, families.size));
        }
      }
    }
  });

  it('groups the clone-position types into one family, and keeps 12A-12J, Mix types and fixed questions apart', () => {
    const gen = (templateId: string) => ({ kind: 'generated', id: `x-${templateId}`, sectionId: 's1', title: 't', templateId, templateVersion: 1, parameters: { ranges: {} } }) as unknown as QuestionDef;
    expect(familyOf(gen('4A'))).toBe(familyOf(gen('4F')));
    expect(familyOf(gen('11A'))).toBe(familyOf(gen('11C')));
    expect(familyOf(gen('4A'))).not.toBe(familyOf(gen('3A')));
    expect(familyOf(gen('12A'))).not.toBe(familyOf(gen('12B')));
    expect(familyOf(gen('M1A'))).not.toBe(familyOf(gen('M1B')));
    expect(familyOf(q('a', 's1'))).not.toBe(familyOf(q('b', 's1')));
  });
});

describe('drawn content and counts', () => {
  it('keeps only the drawn questions, in content order, and leaves out empty sections', () => {
    const c = pool(2, 1, 2);
    const sub = drawnContent(c, [1, 3, 4]);
    expect(sub.sections.map((s) => [s.id, s.questions.map((x) => x.id)])).toEqual([['s1', ['s1q2']], ['s3', ['s3q1', 's3q2']]]);
    expect(sub.courseName).toBe('C');
    expect(drawnCounts(c, [1, 3, 4])).toEqual({ questionCount: 3, sectionCounts: { s1: 1, s3: 2 } });
  });

  it('ignores indexes outside the pool', () => {
    const c = pool(2);
    expect(drawnCounts(c, [0, 5, -1])).toEqual({ questionCount: 1, sectionCounts: { s1: 1 } });
  });

  it('questionsPerTry: a missing or bad value means every question', () => {
    expect(questionsPerTryOf({ questionCount: 28, questionsPerTry: 20 })).toBe(20);
    expect(questionsPerTryOf({ questionCount: 28 })).toBe(28);
    expect(questionsPerTryOf({ questionCount: 28, questionsPerTry: 0 })).toBe(28);
    expect(questionsPerTryOf({ questionCount: 28, questionsPerTry: 40 })).toBe(28);
    expect(questionsPerTryOf({ questionCount: 28, questionsPerTry: 2.5 })).toBe(28);
  });
});
