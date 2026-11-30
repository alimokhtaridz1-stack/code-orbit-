import { describe, expect, it } from 'vitest';
import { seeded } from '../../src/quiz/random';
import { signalTemplates } from '../../src/quiz/templates/signals';
import type { CodeNode, QuestionBody, Template, Values } from '../../src/quiz/types';
import { listValueSets } from '../../src/quiz/values';

const byId = (id: string): Template => signalTemplates.find((t) => t.id === id)!;
const num = (v: Values, k: string): number => Number(v[k]);
const NO_LIMITS = { ranges: {} };

/** Reads the shown picture blocks and runs the timeline. Gives the time of each motor turn. */
function readTurns(q: QuestionBody): number[] {
  expect(q.code!.style).toBe('lego');
  const [first, second] = q.code!.scripts;
  expect(q.code!.scripts.length).toBe(2);
  expect(first![0]).toEqual({ kind: 'block', role: 'event', text: 'A' });
  expect(second).toEqual([
    { kind: 'block', role: 'event', text: 'sign' },
    { kind: 'block', role: 'motor', text: 'turn' },
  ]);
  const loop = first![1]!;
  if (loop.kind !== 'loop') throw new Error('no loop');
  const rounds = Number(/^(\d+) times$/.exec(loop.text)![1]);
  let time = 0;
  const turns: number[] = [];
  for (let i = 0; i < rounds; i++) {
    for (const n of loop.body as CodeNode[]) {
      if (n.kind !== 'block') throw new Error('unexpected nesting');
      const wait = /^(\d+) s$/.exec(n.text);
      if (n.role === 'signal') {
        expect(n.text).toBe('sign');
        turns.push(time); // the second script turns the motor, which takes no time
      } else if (n.role === 'wait' && wait) time += Number(wait[1]);
      else throw new Error(`unknown block ${n.role} ${n.text}`);
    }
  }
  return turns;
}

const accepted = (q: QuestionBody): string => {
  if (q.key.type !== 'text') throw new Error('not text');
  expect(q.key.accepted.length).toBe(1);
  return q.key.accepted[0]!;
};

const formula = (id: string, v: Values): number => {
  const K = num(v, 'K');
  if (id === '7A') return (K - 1) * num(v, 'W');
  if (id === '7B') return K * num(v, 'W');
  return K * num(v, 'W1') + (K - 1) * num(v, 'W2');
};

const expectedBody = (id: string, v: Values): CodeNode[] => {
  const sign: CodeNode = { kind: 'block', role: 'signal', text: 'sign' };
  const wait = (w: number): CodeNode => ({ kind: 'block', role: 'wait', text: `${w} s` });
  if (id === '7A') return [sign, wait(num(v, 'W'))];
  if (id === '7B') return [wait(num(v, 'W')), sign];
  return [wait(num(v, 'W1')), sign, wait(num(v, 'W2'))];
};

describe('section 7: signals and timing', () => {
  it('has the 3 templates for both courses with typed answers', () => {
    expect(signalTemplates.map((t) => t.id)).toEqual(['7A', '7B', '7C']);
    for (const t of signalTemplates) {
      expect(t.version).toBe(1);
      expect(t.answerType).toBe('text');
      expect(t.sectionId).toBe('s7');
      expect(t.courseIds).toEqual(['221', '212']);
      expect(t.usesWords).toBe(false);
      expect(t.expand).toBeUndefined();
    }
  });

  it('uses the catalogue ranges', () => {
    const r = (id: string, k: string) => [byId(id).ranges[k]!.min, byId(id).ranges[k]!.max, byId(id).ranges[k]!.step];
    for (const id of ['7A', '7B', '7C']) {
      expect(r(id, 'N')).toEqual([3, 6, 1]);
      expect(r(id, 'K')).toEqual([2, 6, 1]);
    }
    expect(r('7A', 'W')).toEqual([2, 10, 1]);
    expect(r('7B', 'W')).toEqual([2, 10, 1]);
    expect(r('7C', 'W1')).toEqual([2, 10, 1]);
    expect(r('7C', 'W2')).toEqual([2, 10, 1]);
    expect(Object.keys(byId('7C').fields(NO_LIMITS)).sort()).toEqual(['K', 'N', 'W1', 'W2']);
    expect(byId('7A').fields({ ranges: { W: { min: 5, max: 6 } } }).W).toEqual([5, 6]);
  });

  it('checks the connected rules', () => {
    expect(byId('7A').isValid({ N: 3, K: 3, W: 10 })).toBe(true);
    expect(byId('7A').isValid({ N: 3, K: 4, W: 10 })).toBe(false);
    expect(byId('7A').isValid({ N: 3, K: 1, W: 10 })).toBe(false);
    expect(byId('7C').isValid({ N: 4, K: 3, W1: 2, W2: 4 })).toBe(true);
    expect(byId('7C').isValid({ N: 4, K: 3, W1: 4, W2: 4 })).toBe(false);
  });

  it('gives the examples from the brief', () => {
    const a = byId('7A').build({ N: 4, K: 3, W: 10 }, seeded(1));
    expect(accepted(a)).toBe('20');
    const c = byId('7C').build({ N: 4, K: 3, W1: 2, W2: 4 }, seeded(1));
    expect(accepted(c)).toBe('14');
    expect(byId('7B').build({ N: 4, K: 3, W: 10 }, seeded(1)).key).toEqual({ type: 'text', accepted: ['30'] });
  });

  it('shows the exact code', () => {
    const q = byId('7C').build({ N: 4, K: 3, W1: 2, W2: 4 }, seeded(1));
    expect(q.code).toEqual({
      style: 'lego',
      scripts: [
        [
          { kind: 'block', role: 'event', text: 'A' },
          {
            kind: 'loop',
            text: '4 times',
            body: [
              { kind: 'block', role: 'wait', text: '2 s' },
              { kind: 'block', role: 'signal', text: 'sign' },
              { kind: 'block', role: 'wait', text: '4 s' },
            ],
          },
        ],
        [
          { kind: 'block', role: 'event', text: 'sign' },
          { kind: 'block', role: 'motor', text: 'turn' },
        ],
      ],
    });
  });

  for (const id of ['7A', '7B', '7C']) {
    it(`${id}: for every valid value set the answer matches the shown timeline and the formula`, () => {
      const sets = listValueSets(byId(id), NO_LIMITS);
      expect(sets.length).toBeGreaterThan(50);
      for (const v of sets) {
        const q = byId(id).build(v, seeded(1));
        const K = num(v, 'K');
        const turns = readTurns(q);
        expect(turns.length).toBe(num(v, 'N'));
        expect(accepted(q)).toBe(String(turns[K - 1]));
        expect(accepted(q)).toBe(String(formula(id, v)));
        expect(q.choices).toEqual([]);
        expect(q.code!.scripts[0]![1]).toEqual({ kind: 'loop', text: `${num(v, 'N')} times`, body: expectedBody(id, v) });
        expect(q.prompt).toContain(`turn ${K}`);
        expect(q.notes).toEqual(['Sending a signal and turning the motor take no time.']);
        // Every turn up to K is explained, and no later one.
        for (let i = 1; i <= K; i++) {
          expect(q.explanation.filter((l) => l.startsWith(`Turn ${i}:`)).length).toBe(1);
          expect(q.explanation.find((l) => l.startsWith(`Turn ${i}:`))).toContain(`${turns[i - 1]} seconds`);
        }
        expect(q.explanation.some((l) => l.startsWith(`Turn ${K + 1}:`))).toBe(false);
        expect(q.explanation.at(-1)).toBe(`So turn ${K} happens ${turns[K - 1]} seconds after A is pressed.`);
      }
    });
  }
});
