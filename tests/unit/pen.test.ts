import { describe, expect, it } from 'vitest';
import { makeChoices } from '../../src/quiz/choices';
import { normalDrawing, runPen, sameDrawing } from '../../src/quiz/pen';
import { seeded } from '../../src/quiz/random';
import { penTemplates } from '../../src/quiz/templates/pen';
import type { PenCommand, Segment, Template, Values } from '../../src/quiz/types';
import { listValueSets, pickValues, steps } from '../../src/quiz/values';

const seg = (x1: number, y1: number, x2: number, y2: number): Segment => ({ x1, y1, x2, y2 });
const byId = (id: string): Template => penTemplates.find((t) => t.id === id)!;
const num = (v: Values, k: string): number => Number(v[k]);
const SEEDS = 1000;
// Headings in whole quarter turns: 0 up, 1 right, 2 down, 3 left.
const DIRS: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/** Makes values for a seed with the real picker. */
function valuesFor(t: Template, seed: number): Values {
  return pickValues(t, { ranges: {} }, seeded(seed));
}

describe('runPen', () => {
  it('draws a square only while the pen is down', () => {
    const square = Array(4).fill([{ op: 'down' }, { op: 'move', amount: 30 }, { op: 'right', amount: 90 }]).flat();
    expect(runPen(square)).toHaveLength(4);
    expect(runPen([{ op: 'move', amount: 30 }])).toEqual([]);
  });
  it('starts at 0,0 facing up and turns right with right', () => {
    const cmds: PenCommand[] = [{ op: 'down' }, { op: 'move', amount: 10 }, { op: 'right', amount: 90 }, { op: 'move', amount: 5 }];
    expect(runPen(cmds)).toEqual([seg(0, 0, 0, 10), seg(0, 10, 5, 10)]);
  });
  it('turns left with left', () => {
    const cmds: PenCommand[] = [{ op: 'left', amount: 90 }, { op: 'down' }, { op: 'move', amount: 5 }];
    expect(runPen(cmds)).toEqual([seg(0, 0, -5, 0)]);
  });
});

describe('normalDrawing and sameDrawing', () => {
  it('joins lines that touch on the same line', () => {
    expect(sameDrawing([seg(0, 0, 0, 20)], [seg(0, 20, 0, 10), seg(0, 10, 0, 0)])).toBe(true);
  });
  it('joins overlapping lines', () => {
    expect(sameDrawing([seg(0, 0, 0, 20)], [seg(0, 0, 0, 15), seg(0, 10, 0, 20)])).toBe(true);
  });
  it('does not join lines with a gap', () => {
    expect(sameDrawing([seg(0, 0, 0, 20)], [seg(0, 0, 0, 10), seg(0, 12, 0, 20)])).toBe(false);
  });
  it('tells a shorter line from a longer one', () => {
    expect(sameDrawing([seg(0, 0, 0, 20)], [seg(0, 0, 0, 10)])).toBe(false);
  });
  it('ignores line direction and order', () => {
    expect(sameDrawing([seg(0, 0, 5, 0), seg(5, 0, 5, 5)], [seg(5, 5, 5, 0), seg(5, 0, 0, 0)])).toBe(true);
  });
  it('treats -0 and 0 as equal', () => {
    expect(normalDrawing([seg(-0, 0, 10, -0)])).toBe(normalDrawing([seg(0, 0, 10, 0)]));
  });
  it('is not changed by rounding errors', () => {
    const noisy = [seg(0.1 + 0.2 - 0.3, 0, 30.000000000000004, 1e-15)];
    expect(sameDrawing(noisy, [seg(0, 0, 30, 0)])).toBe(true);
    const turned = runPen([
      { op: 'down' }, { op: 'right', amount: 120 }, { op: 'move', amount: 30 },
      { op: 'right', amount: 120 }, { op: 'move', amount: 30 },
    ]);
    const exact = [seg(0, 0, 25.980762, -15), seg(25.980762, -15, 0, -30)];
    expect(sameDrawing(turned, exact)).toBe(true);
  });
  it('joins touching slanted lines', () => {
    const half = runPen([{ op: 'down' }, { op: 'right', amount: 120 }, { op: 'move', amount: 10 }, { op: 'move', amount: 10 }]);
    const whole = runPen([{ op: 'down' }, { op: 'right', amount: 120 }, { op: 'move', amount: 20 }]);
    expect(sameDrawing(half, whole)).toBe(true);
  });
  it('ignores zero-length lines', () => {
    expect(sameDrawing([seg(1, 1, 1, 1)], [])).toBe(true);
  });
});

describe('makeChoices', () => {
  it('throws when there are not enough different values', () => {
    expect(() => makeChoices('5', ['5'], ['5'])).toThrow();
    expect(() => makeChoices('5', ['6', '7'], ['5', '6'])).toThrow();
  });
  it('makes 4 different choices, using mistakes before nearby values', () => {
    const { choices, correctId } = makeChoices('5', ['6', '6', '5', '7'], ['8', '9']);
    expect(choices.map((c) => c.text).sort()).toEqual(['5', '6', '7', '8']);
    expect(choices.find((c) => c.id === correctId)!.text).toBe('5');
    expect(new Set(choices.map((c) => c.id)).size).toBe(4);
  });
  it('uses nearby values when mistakes are not enough', () => {
    const { choices } = makeChoices('5', ['6'], ['5', '4', '7', '9']);
    expect(choices.map((c) => c.text).sort()).toEqual(['4', '5', '6', '7']);
  });
  it('does not show the answer in the ids', () => {
    const { choices, correctId } = makeChoices('5', ['6', '7', '8'], []);
    expect(choices.every((c) => !/correct|answer|right/i.test(c.id))).toBe(true);
    expect(correctId).toMatch(/^c\d$/);
  });
});

describe('pen templates: common rules', () => {
  it('has the 6 templates for both courses', () => {
    expect(penTemplates.map((t) => t.id)).toEqual(['1A', '1B', '1C', '2A', '2B', '2C']);
    for (const t of penTemplates) {
      expect(t.courseIds).toEqual(['221', '212']);
      expect(t.sectionId).toBe(t.id.startsWith('1') ? 's1' : 's2');
      expect(t.answerType).toBe(t.id.startsWith('1') ? 'order' : 'single');
      expect(t.version).toBe(1);
      expect(t.usesWords).toBe(false);
    }
  });
  it('uses the teacher range when given and the default when missing', () => {
    const t = byId('2C');
    expect(t.fields({ ranges: {} })['N']).toEqual([2, 3, 4, 5]);
    expect(t.fields({ ranges: { N: { min: 3, max: 4 } } })['N']).toEqual([3, 4]);
    expect(t.fields({ ranges: { S: { min: 30, max: 50 } } })['S']).toEqual([30, 40, 50]);
  });
  it('does not change code or answer when only rng changes', () => {
    for (const t of penTemplates) {
      for (let seed = 1; seed <= 50; seed++) {
        const v = valuesFor(t, seed);
        expect(JSON.stringify(t.build(v, seeded(1)))).toBe(JSON.stringify(t.build(v, seeded(999))));
      }
    }
  });
  it('has at least two value sets', () => {
    for (const t of penTemplates) expect(listValueSets(t, { ranges: {} }).length).toBeGreaterThan(1);
  });
});

function checkRange(v: Values, name: string, min: number, max: number, step: number): void {
  const n = num(v, name);
  expect(n).toBeGreaterThanOrEqual(min);
  expect(n).toBeLessThanOrEqual(max);
  expect(steps({ min, max }, step)).toContain(n);
}

describe('section 1', () => {
  const ranges: Record<string, Record<string, [number, number, number]>> = {
    '1A': { L: [30, 60, 10], G: [10, 20, 10] },
    '1B': { L: [30, 60, 10], G: [10, 20, 10] },
    '1C': { N: [3, 5, 1], A: [20, 50, 10], B: [20, 50, 10] },
  };
  for (const id of ['1A', '1B', '1C']) {
    it(`${id}: ranges, rules and key for ${SEEDS} seeds`, () => {
      const t = byId(id);
      for (let seed = 1; seed <= SEEDS; seed++) {
        const v = valuesFor(t, seed);
        for (const [name, [min, max, step]] of Object.entries(ranges[id]!)) checkRange(v, name, min, max, step);
        if (id === '1C') expect(v['A']).not.toBe(v['B']);
        if (id === '1B') expect(['left', 'right']).toContain(v['turn']);
        const q = t.build(v, seeded(seed));
        expect(q.code).toBeUndefined();
        expect(q.prompt).toMatch(/facing up/);
        expect(q.prompt).toMatch(/pen up/);
        expect(q.prompt).toMatch(/inside the loop/);
        if (q.key.type !== 'order') throw new Error('order key expected');
        const { itemIds, pen } = q.key;
        if (!pen) throw new Error('pen key expected');
        const rounds = pen.rounds;
        expect(q.prompt).toContain(`${rounds} times`);
        expect(rounds).toBe(id === '1A' ? 4 : id === '1B' ? 3 : num(v, 'N'));
        expect(q.choices).toHaveLength(5);
        expect(q.choices.every((c) => typeof c.text === 'string' && c.drawing === undefined)).toBe(true);
        expect([...itemIds].sort()).toEqual(q.choices.map((c) => c.id).sort());
        expect(Object.keys(pen.commands).sort()).toEqual([...itemIds].sort());
        expect(new Set(q.choices.map((c) => c.text)).size).toBe(5);
        const run = Array.from({ length: rounds }, () => itemIds.map((i) => pen.commands[i]!)).flat();
        expect(sameDrawing(runPen(run), q.target!)).toBe(true);
        // a wrong order (pen up before the first move) draws something else
        const bad = [...itemIds];
        const i = bad.indexOf('up');
        if (i >= 0) {
          [bad[0], bad[i]] = [bad[i]!, bad[0]!];
          const wrong = Array.from({ length: rounds }, () => bad.map((x) => pen.commands[x]!)).flat();
          expect(sameDrawing(runPen(wrong), q.target!)).toBe(false);
        }
      }
    });
  }

  it('1A: target matches a separate calculation', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const v = valuesFor(byId('1A'), seed);
      const L = num(v, 'L');
      const G = num(v, 'G');
      const expected: Segment[] = [];
      let x = 0;
      let y = 0;
      for (let k = 0; k < 4; k++) {
        const [dx, dy] = DIRS[k]!;
        expected.push(seg(x, y, x + dx * L, y + dy * L));
        x += dx * (L + G);
        y += dy * (L + G);
      }
      expect(sameDrawing(byId('1A').build(v, seeded(1)).target!, expected)).toBe(true);
    }
  });

  it('1B: three lines and a 120 degree turn in the chosen direction', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const v = valuesFor(byId('1B'), seed);
      const q = byId('1B').build(v, seeded(1));
      expect(q.choices.some((c) => c.text === `turn ${String(v['turn'])} 120 degrees`)).toBe(true);
      expect(q.target).toHaveLength(3);
    }
  });
});

/** Expected drawings, from coordinates and quarter turns, not from runPen. */
function expected2A(N: number, S: number, first: 'left' | 'right'): Segment[] {
  const sign = first === 'left' ? -1 : 1;
  const out: Segment[] = [];
  for (let i = 0; i < N; i++) {
    const sx = sign * S * i;
    const sy = S * i;
    out.push(seg(sx, sy, sx + sign * S, sy), seg(sx + sign * S, sy, sx + sign * S, sy + S));
  }
  return out;
}
function expected2B(N: number, S: number, t: 'left' | 'right'): Segment[] {
  const out: Segment[] = [];
  let x = 0;
  let y = 0;
  let h = 0;
  for (let i = 0; i < N; i++) {
    const [dx, dy] = DIRS[h]!;
    out.push(seg(x, y, x + dx * S, y + dy * S));
    x += dx * S;
    y += dy * S;
    h = (h + (t === 'right' ? 1 : 3)) % 4;
  }
  return out;
}
function expected2C(N: number, S: number, G: number): Segment[] {
  return Array.from({ length: N }, (_, i) => seg(0, i * (S + G), 0, i * (S + G) + S));
}

const pb = (role: 'pen' | 'motion', text: string) => ({ kind: 'block' as const, role, text });
const start = { kind: 'block' as const, role: 'event' as const, text: 'When Started' };

describe('exact block wording', () => {
  const texts = (id: string, v: Values) => byId(id).build(v, seeded(1)).choices.map((c) => c.text);
  it('section 1 items', () => {
    expect(texts('1A', { L: 30, G: 10 })).toEqual([
      'pen down', 'move 30 steps', 'pen up', 'move 10 steps', 'turn right 90 degrees',
    ]);
    expect(texts('1B', { L: 40, G: 20, turn: 'left' })).toEqual([
      'pen down', 'move 40 steps', 'pen up', 'move 20 steps', 'turn left 120 degrees',
    ]);
    expect(texts('1C', { N: 3, A: 20, B: 30 })).toEqual([
      'pen down', 'move 20 steps', 'turn right 90 degrees', 'move 30 steps', 'turn left 90 degrees',
    ]);
  });
  it('2A code', () => {
    expect(byId('2A').build({ N: 2, S: 30, first: 'right' }, seeded(1)).code).toEqual({
      style: 'blox',
      scripts: [[start, pb('pen', 'pen down'), {
        kind: 'loop', text: 'repeat 2 times',
        body: [
          pb('motion', 'turn right 90 degrees'), pb('motion', 'move 30 steps'),
          pb('motion', 'turn left 90 degrees'), pb('motion', 'move 30 steps'),
        ],
      }]],
    });
  });
  it('2B code', () => {
    expect(byId('2B').build({ N: 3, S: 50, turn: 'left' }, seeded(1)).code).toEqual({
      style: 'blox',
      scripts: [[start, pb('pen', 'pen down'), {
        kind: 'loop', text: 'repeat 3 times',
        body: [pb('motion', 'move 50 steps'), pb('motion', 'turn left 90 degrees')],
      }]],
    });
  });
  it('2C code', () => {
    expect(byId('2C').build({ N: 4, S: 20, G: 10 }, seeded(1)).code).toEqual({
      style: 'blox',
      scripts: [[start, {
        kind: 'loop', text: 'repeat 4 times',
        body: [pb('pen', 'pen down'), pb('motion', 'move 20 steps'), pb('pen', 'pen up'), pb('motion', 'move 10 steps')],
      }]],
    });
  });
});

describe('section 2', () => {
  const ranges: Record<string, Record<string, [number, number, number]>> = {
    '2A': { N: [2, 4, 1], S: [20, 40, 10] },
    '2B': { N: [2, 4, 1], S: [30, 70, 10] },
    '2C': { N: [2, 5, 1], S: [20, 40, 10], G: [10, 20, 10] },
  };
  for (const id of ['2A', '2B', '2C']) {
    it(`${id}: ranges, answer and 4 different drawings for ${SEEDS} seeds`, () => {
      const t = byId(id);
      for (let seed = 1; seed <= SEEDS; seed++) {
        const v = valuesFor(t, seed);
        for (const [name, [min, max, step]] of Object.entries(ranges[id]!)) checkRange(v, name, min, max, step);
        const q = t.build(v, seeded(seed));
        expect(q.prompt).toMatch(/\(0, 0\), facing up, with the pen up/);
        expect(q.code?.style).toBe('blox');
        expect(q.choices).toHaveLength(4);
        expect(q.choices.every((c) => c.drawing !== undefined && c.text === undefined)).toBe(true);
        expect(new Set(q.choices.map((c) => normalDrawing(c.drawing!))).size).toBe(4);
        expect(q.choices.every((c) => !/correct|answer|right/i.test(c.id))).toBe(true);
        if (q.key.type !== 'single') throw new Error('single key expected');
        const choiceId = q.key.choiceId;
        const answer = q.choices.find((c) => c.id === choiceId)!;
        const want =
          id === '2A' ? expected2A(num(v, 'N'), num(v, 'S'), v['first'] as 'left' | 'right')
          : id === '2B' ? expected2B(num(v, 'N'), num(v, 'S'), v['turn'] as 'left' | 'right')
          : expected2C(num(v, 'N'), num(v, 'S'), num(v, 'G'));
        expect(sameDrawing(answer.drawing!, want)).toBe(true);
        expect(q.choices.filter((c) => sameDrawing(c.drawing!, want))).toHaveLength(1);
        expect(q.explanation.length).toBeGreaterThan(1);
      }
    });
  }

  it('2C: S equal to G still gives 4 different drawings', () => {
    const q = byId('2C').build({ N: 3, S: 20, G: 20 }, seeded(1));
    expect(new Set(q.choices.map((c) => normalDrawing(c.drawing!))).size).toBe(4);
  });

  it('2A and 2B: both turn directions are used', () => {
    for (const id of ['2A', '2B']) {
      const name = id === '2A' ? 'first' : 'turn';
      const seen = new Set<unknown>();
      for (let seed = 1; seed <= 100; seed++) seen.add(valuesFor(byId(id), seed)[name]);
      expect([...seen].sort()).toEqual(['left', 'right']);
    }
  });
});

describe('choice ids do not show the answer', () => {
  const fractions = (counts: Record<string, number>, total: number): number[] =>
    ['c1', 'c2', 'c3', 'c4'].map((id) => (counts[id] ?? 0) / total);

  it('numeric options: each id is correct about 25% of the time', () => {
    const counts: Record<string, number> = {};
    const total = 4000;
    for (let n = 1; n <= total; n++) {
      const { correctId } = makeChoices(String(n * 3), [String(n * 3 - 1), String(n * 3 + 1)], [String(n * 3 + 10)]);
      counts[correctId] = (counts[correctId] ?? 0) + 1;
    }
    for (const f of fractions(counts, total)) expect(f).toBeGreaterThan(0.2), expect(f).toBeLessThan(0.3);
  });

  it('drawing-like options where mistakes are prefixes of the correct one', () => {
    const counts: Record<string, number> = {};
    const total = 4000;
    for (let n = 1; n <= total; n++) {
      const parts = [`0,0,0,${n}`, `0,${n},${n},${n}`, `${n},${n},${n},0`, `${n},0,0,0`];
      const text = (k: number): string => parts.slice(0, k).join('|');
      const { correctId } = makeChoices(text(4), [text(3), text(2), text(1)], []);
      counts[correctId] = (counts[correctId] ?? 0) + 1;
    }
    for (const f of fractions(counts, total)) expect(f).toBeGreaterThan(0.2), expect(f).toBeLessThan(0.3);
  });

  it('the same 4 options get the same ids whichever one is correct', () => {
    for (let n = 1; n <= 200; n++) {
      const options = [String(n), String(n + 1), `x${n}`, `${n}|${n}`];
      const maps = options.map((correct) => {
        const { choices } = makeChoices(correct, options.filter((o) => o !== correct), []);
        return JSON.stringify(choices.map((c) => [c.id, c.text]));
      });
      expect(new Set(maps).size).toBe(1);
    }
  });

  it('real section 2 templates: the correct id is spread over all value sets', () => {
    const total: Record<string, number> = {};
    let all = 0;
    for (const id of ['2A', '2B', '2C']) {
      const t = byId(id);
      const counts: Record<string, number> = {};
      const sets = listValueSets(t, { ranges: {} });
      for (const v of sets) {
        const q = t.build(v, seeded(1));
        if (q.key.type !== 'single') throw new Error('single key expected');
        counts[q.key.choiceId] = (counts[q.key.choiceId] ?? 0) + 1;
        total[q.key.choiceId] = (total[q.key.choiceId] ?? 0) + 1;
        all++;
      }
      // small domains: only guard against one id dominating
      for (const c of Object.values(counts)) expect(c / sets.length).toBeLessThan(0.6);
    }
    for (const f of fractions(total, all)) expect(f).toBeGreaterThan(0.12), expect(f).toBeLessThan(0.4);
  });
});
