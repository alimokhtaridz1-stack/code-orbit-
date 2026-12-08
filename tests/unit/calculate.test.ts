import { describe, expect, it } from 'vitest';
import { seeded } from '../../src/quiz/random';
import { calculateTemplates } from '../../src/quiz/templates/calculate';
import type { CodeNode, QuestionBody, TemplateDef, Values } from '../../src/quiz/types';
import { listValueSets } from '../../src/quiz/values';

const byId = (id: string): TemplateDef => calculateTemplates.find((t) => t.id === id)!;
const num = (v: Values, k: string): number => Number(v[k]);
const NO_LIMITS = { ranges: {} };
const rng = seeded(1);

function build(id: string, v: Values): QuestionBody {
  return byId(id).build(v, rng);
}

/** The text of the correct choice. */
function answer(id: string, v: Values): string {
  const q = build(id, v);
  if (q.key.type !== 'single') throw new Error('not a single answer');
  const { choiceId } = q.key;
  return q.choices.find((c) => c.id === choiceId)!.text!;
}

const blk = (role: 'event' | 'motion' | 'variable' | 'clone', text: string): CodeNode => ({ kind: 'block', role, text });
const loop = (text: string, body: CodeNode[]): CodeNode => ({ kind: 'loop', text, body });
const position = (x: number, y: number): string => `x = ${x}, y = ${y}`;

// ---------- Independent ways to find the answers ----------

/** Section 3: runs the steps. Returns the total after each outer round. */
function runNested(id: string, v: Values): number[] {
  const A = num(v, 'A');
  const B = num(v, 'B');
  let total = num(v, 'C');
  const afterRound: number[] = [];
  for (let a = 0; a < A; a++) {
    if (id === '3B') total += num(v, 'P');
    for (let b = 0; b < B; b++) total += id === '3A' ? B : num(v, 'Q');
    if (id === '3C') total -= num(v, 'P');
    afterRound.push(total);
  }
  return afterRound;
}

/** Section 4: runs the steps. Returns each clone's position in the order made. */
function runClones(id: string, v: Values): { x: number; y: number }[] {
  let x = num(v, 'X');
  let y = num(v, 'Y');
  const clones: { x: number; y: number }[] = [];
  for (let i = 0; i < num(v, 'N'); i++) {
    if (id === '4B') x += num(v, 'DX');
    clones.push({ x, y });
    if (id === '4A') y += num(v, 'DY');
    if (id === '4C') {
      x += num(v, 'DX');
      y += num(v, 'DY');
    }
  }
  return clones;
}

/** Section 8: formulas, not a loop. */
function cloneFormula(id: string, v: Values): number {
  const S = num(v, 'S');
  const E = num(v, 'E');
  const D = num(v, 'D');
  return id === '8C' ? Math.ceil((E - S + 1) / D) : Math.ceil((S - E + 1) / D);
}

// ---------- A small reader for the code that is shown ----------

const walk = (nodes: CodeNode[], visit: (text: string) => void): void => {
  for (const n of nodes) {
    if (n.kind === 'block') visit(n.text);
    else {
      const times = Number(/^repeat (\d+) times$/.exec(n.text)![1]);
      for (let i = 0; i < times; i++) walk(n.body, visit);
    }
  }
};

function readShownTotal(q: QuestionBody): number {
  let total = NaN;
  walk(q.code!.scripts[0]!.slice(1), (text) => {
    const set = /^set total to (-?\d+)$/.exec(text);
    const inc = /^increment total by: (\d+)$/.exec(text);
    const dec = /^decrement total by: (\d+)$/.exec(text);
    if (set) total = Number(set[1]);
    else if (inc) total += Number(inc[1]);
    else if (dec) total -= Number(dec[1]);
    else throw new Error(`unknown block: ${text}`);
  });
  return total;
}

function readShownClones(q: QuestionBody): { x: number; y: number }[] {
  let x = NaN;
  let y = NaN;
  const clones: { x: number; y: number }[] = [];
  walk(q.code!.scripts[0]!.slice(1), (text) => {
    const go = /^go to X: (-?\d+) Y: (-?\d+)$/.exec(text);
    const ix = /^increment X position by: (-?\d+)$/.exec(text);
    const iy = /^increment Y position by: (-?\d+)$/.exec(text);
    if (go) [x, y] = [Number(go[1]), Number(go[2])];
    else if (ix) x += Number(ix[1]);
    else if (iy) y += Number(iy[1]);
    else if (text === 'create clone of: self') clones.push({ x, y });
    else throw new Error(`unknown block: ${text}`);
  });
  return clones;
}

function readShownCounter(q: QuestionBody): { clones: number; start: number; limit: number; change: number } {
  const [script] = q.code!.scripts;
  const start = Number(/^set counter to (-?\d+)$/.exec((script![1] as { text: string }).text)![1]);
  const until = script![2] as { kind: string; text: string; body: CodeNode[] };
  const m = /^repeat until counter ([<>]) (-?\d+)$/.exec(until.text)!;
  const step = /^(increment|decrement) counter by: (\d+)$/.exec((until.body[1] as { text: string }).text)!;
  const change = step[1] === 'decrement' ? -Number(step[2]) : Number(step[2]);
  // Runs the shown loop with the shown numbers.
  let counter = start;
  let clones = 0;
  const done = (): boolean => (m[1] === '<' ? counter < Number(m[2]) : counter > Number(m[2]));
  while (!done()) {
    clones++;
    counter += change;
    if (clones > 1000) throw new Error('loop never stops');
  }
  return { clones, start, limit: Number(m[2]), change };
}

// ---------- Tests ----------

describe('calculateTemplates', () => {
  it('has the 18 templates, in order, for both courses', () => {
    expect(calculateTemplates.map((t) => t.id)).toEqual([
      '3A', '3B', '3C', '4A', '4B', '4C', '8A', '8B', '8C', '3D', '3E', '3F', '4D', '4E', '4F', '8D', '8E', '8F',
    ]);
    for (const t of calculateTemplates) {
      expect(t.version).toBe(1);
      expect(t.answerType).toBe('single');
      expect(t.courseIds).toEqual(['221', '212']);
      expect(t.usesWords).toBe(false);
      expect(t.expand).toBeUndefined();
    }
  });

  it('gives the examples from the brief', () => {
    expect(answer('3A', { A: 2, B: 3, C: 5 })).toBe('23');
    expect(answer('4A', { N: 3, K: 3, X: -100, Y: 0, DY: 50 })).toBe('x = -100, y = 100');
    expect(answer('8A', { S: 7, E: 1, D: 1 })).toBe('7');
  });

  it('uses the catalogue ranges and lets the teacher change them', () => {
    const rangeOf = (id: string, name: string) => {
      const r = byId(id).ranges[name]!;
      return [r.min, r.max, r.step];
    };
    expect(rangeOf('3A', 'A')).toEqual([2, 4, 1]);
    expect(rangeOf('3A', 'B')).toEqual([2, 4, 1]);
    expect(rangeOf('3A', 'C')).toEqual([0, 20, 1]);
    expect(rangeOf('3B', 'P')).toEqual([1, 5, 1]);
    expect(rangeOf('3B', 'Q')).toEqual([1, 5, 1]);
    expect(rangeOf('3C', 'P')).toEqual([1, 3, 1]);
    expect(rangeOf('3C', 'Q')).toEqual([2, 5, 1]);
    expect(rangeOf('4A', 'N')).toEqual([3, 5, 1]);
    expect(rangeOf('4A', 'X')).toEqual([-150, -50, 10]);
    expect(rangeOf('4A', 'Y')).toEqual([-60, 0, 10]);
    expect(rangeOf('4A', 'DY')).toEqual([20, 40, 10]);
    expect(rangeOf('4B', 'DX')).toEqual([20, 40, 10]);
    expect(rangeOf('8A', 'S')).toEqual([4, 10, 1]);
    expect(rangeOf('8A', 'E')).toEqual([1, 3, 1]);
    expect(rangeOf('8B', 'S')).toEqual([8, 20, 1]);
    expect(rangeOf('8B', 'D')).toEqual([2, 3, 1]);
    expect(rangeOf('8C', 'S')).toEqual([0, 3, 1]);
    expect(rangeOf('8C', 'E')).toEqual([6, 15, 1]);
    expect(rangeOf('8C', 'D')).toEqual([1, 3, 1]);

    expect(byId('3A').fields(NO_LIMITS).A).toEqual([2, 3, 4]);
    expect(byId('3A').fields({ ranges: { A: { min: 3, max: 3 } } }).A).toEqual([3]);
    expect(byId('4A').fields({ ranges: { X: { min: -100, max: -80 } } }).X).toEqual([-100, -90, -80]);
    expect(byId('8A').fields(NO_LIMITS).D).toEqual([1]);
    expect(Object.keys(byId('3A').fields(NO_LIMITS))).toEqual(['A', 'B', 'C']);
    expect(Object.keys(byId('3B').fields(NO_LIMITS)).sort()).toEqual(['A', 'B', 'C', 'P', 'Q']);
    expect(Object.keys(byId('4A').fields(NO_LIMITS)).sort()).toEqual(['DY', 'K', 'N', 'X', 'Y']);
    expect(Object.keys(byId('4B').fields(NO_LIMITS)).sort()).toEqual(['DX', 'K', 'N', 'X', 'Y']);
    expect(Object.keys(byId('4C').fields(NO_LIMITS)).sort()).toEqual(['DX', 'DY', 'K', 'N', 'X', 'Y']);
    expect(Object.keys(byId('8B').fields(NO_LIMITS)).sort()).toEqual(['D', 'E', 'S']);
  });

  it('checks the rules that connect values', () => {
    expect(byId('4A').isValid({ N: 3, K: 4, X: -100, Y: 0, DY: 20 })).toBe(false); // K more than N
    expect(byId('4A').isValid({ N: 3, K: 3, X: -100, Y: 0, DY: 20 })).toBe(true);
    expect(byId('4A').isValid({ N: 3, K: 1, X: -100, Y: 0, DY: 20 })).toBe(false); // K is from 2
    expect(byId('4A').isValid({ N: 5, K: 5, X: -100, Y: 170, DY: 40 })).toBe(false); // off the stage
    expect(byId('8A').isValid({ S: 4, E: 3, D: 1 })).toBe(true); // 2 clones
    expect(byId('8A').isValid({ S: 3, E: 3, D: 1 })).toBe(false); // 1 clone
    expect(byId('8A').isValid({ S: 14, E: 1, D: 1 })).toBe(false); // 14 clones
    expect(byId('8C').isValid({ S: 3, E: 6, D: 1 })).toBe(true); // 4 clones
    expect(byId('8C').isValid({ S: 0, E: 15, D: 1 })).toBe(false); // 16 clones
  });
});

describe('section 3: variables and nested loops', () => {
  for (const id of ['3A', '3B', '3C']) {
    const t = byId(id);
    const sets = listValueSets(t, NO_LIMITS);

    it(`${id}: lists values and every set is valid`, () => {
      const expected = id === '3A' ? 3 * 3 * 21 : 3 * 3 * 21 * (id === '3B' ? 25 : 12);
      expect(sets).toHaveLength(expected);
    });

    it(`${id}: answers match the steps, the shown code and the choices`, () => {
      for (const v of sets) {
        const rounds = runNested(id, v);
        const expected = String(rounds[rounds.length - 1]);
        const q = build(id, v);
        expect(answer(id, v)).toBe(expected);
        expect(readShownTotal(q)).toBe(Number(expected));
        expect(q.choices).toHaveLength(4);
        const texts = q.choices.map((c) => c.text!);
        expect(new Set(texts).size).toBe(4);
        for (const text of texts) expect(/^\d+$/.test(text)).toBe(true); // whole and never below 0
        expect(new Set(q.choices.map((c) => c.id)).size).toBe(4);
        expect(q.key.type).toBe('single');
        expect(q.explanation[q.explanation.length - 1]).toContain(expected);
        rounds.forEach((total, i) => {
          const line = q.explanation.find((l) => l.startsWith(`Outer round ${i + 1}:`));
          expect(line, `${id} round ${i + 1}`).toBeDefined();
          expect(line).toContain(`total is ${total}`);
        });
      }
    });
  }

  it('3A shows the program from the catalogue', () => {
    const q = build('3A', { A: 3, B: 4, C: 7 });
    expect(q.code).toEqual({
      style: 'blox',
      scripts: [[
        blk('event', 'When Started'),
        blk('variable', 'set total to 7'),
        loop('repeat 3 times', [loop('repeat 4 times', [blk('variable', 'increment total by: 4')])]),
      ]],
    });
    expect(q.prompt).toContain('total');
  });

  it('3B shows the program from the catalogue', () => {
    const q = build('3B', { A: 2, B: 3, C: 9, P: 5, Q: 2 });
    expect(q.code).toEqual({
      style: 'blox',
      scripts: [[
        blk('event', 'When Started'),
        blk('variable', 'set total to 9'),
        loop('repeat 2 times', [
          blk('variable', 'increment total by: 5'),
          loop('repeat 3 times', [blk('variable', 'increment total by: 2')]),
        ]),
      ]],
    });
  });

  it('3C shows the program from the catalogue, with a negative increase', () => {
    const q = build('3C', { A: 4, B: 2, C: 0, P: 3, Q: 5 });
    expect(q.code).toEqual({
      style: 'blox',
      scripts: [[
        blk('event', 'When Started'),
        blk('variable', 'set total to 0'),
        loop('repeat 4 times', [
          loop('repeat 2 times', [blk('variable', 'increment total by: 5')]),
          blk('variable', 'decrement total by: 3'),
        ]),
      ]],
    });
  });

  it('keeps the first mistake from the brief among the choices, with 4 different numbers', () => {
    const texts = (id: string, v: Values) => build(id, v).choices.map((c) => c.text);
    // 3A with A=2, B=3, C=5: answer 23, first mistake C+A*B = 11.
    expect(texts('3A', { A: 2, B: 3, C: 5 })).toEqual(expect.arrayContaining(['23', '11']));
    // 3B with A=2, B=3, C=5, P=1, Q=2: answer 19, first mistake 11.
    expect(texts('3B', { A: 2, B: 3, C: 5, P: 1, Q: 2 })).toEqual(expect.arrayContaining(['19', '11']));
    // 3C with A=2, B=3, C=5, P=1, Q=2: answer 15, first mistake 7.
    expect(texts('3C', { A: 2, B: 3, C: 5, P: 1, Q: 2 })).toEqual(expect.arrayContaining(['15', '7']));
    for (const [id, v] of [['3A', { A: 2, B: 3, C: 5 }], ['3B', { A: 2, B: 3, C: 5, P: 1, Q: 2 }]] as const) {
      expect(new Set(texts(id, v)).size).toBe(4);
    }
  });

  it('never offers a number below 0 in 3C', () => {
    // C+A*(Q-P) = 0+4*(2-3) = -4 must be skipped.
    const v = { A: 4, B: 2, C: 0, P: 3, Q: 2 };
    expect(answer('3C', v)).toBe('4');
    const texts = build('3C', v).choices.map((c) => Number(c.text));
    expect(texts.every((n) => n >= 0)).toBe(true);
    expect(new Set(texts).size).toBe(4);
  });
});

describe('section 4: clones and coordinates', () => {
  for (const id of ['4A', '4B', '4C']) {
    const t = byId(id);
    const sets = listValueSets(t, NO_LIMITS);

    it(`${id}: answers match the steps, the shown code and the choices`, () => {
      expect(sets.length).toBeGreaterThan(100);
      for (const v of sets) {
        const clones = runClones(id, v);
        const K = num(v, 'K');
        const expected = position(clones[K - 1]!.x, clones[K - 1]!.y);
        const q = build(id, v);
        expect(answer(id, v)).toBe(expected);
        expect(readShownClones(q)).toEqual(clones);
        expect(q.choices).toHaveLength(4);
        const texts = q.choices.map((c) => c.text!);
        expect(new Set(texts).size).toBe(4);
        for (const text of texts) {
          const m = /^x = (-?\d+), y = (-?\d+)$/.exec(text);
          expect(m, text).not.toBeNull();
          expect(Math.abs(Number(m![1]))).toBeLessThanOrEqual(320);
          expect(Math.abs(Number(m![2]))).toBeLessThanOrEqual(180);
        }
        expect(q.explanation[q.explanation.length - 1]).toContain(expected);
        for (let j = 1; j <= K; j++) {
          const c = clones[j - 1]!;
          const line = q.explanation.find((l) => l.startsWith(`Round ${j}:`));
          expect(line, `${id} round ${j}`).toBeDefined();
          expect(line).toContain(`clone ${j} is made at ${position(c.x, c.y)}`);
        }
      }
    });

    it(`${id}: every clone is on the stage`, () => {
      for (const v of sets) {
        for (const c of runClones(id, v)) {
          expect(Math.abs(c.x)).toBeLessThanOrEqual(320);
          expect(Math.abs(c.y)).toBeLessThanOrEqual(180);
        }
      }
    });
  }

  it('4A, 4B and 4C show the programs from the catalogue', () => {
    expect(build('4A', { N: 4, K: 3, X: -120, Y: -40, DY: 30 }).code).toEqual({
      style: 'blox',
      scripts: [[
        blk('event', 'When Started'),
        blk('motion', 'go to X: -120 Y: -40'),
        loop('repeat 4 times', [blk('clone', 'create clone of: self'), blk('motion', 'increment Y position by: 30')]),
      ]],
    });
    expect(build('4B', { N: 5, K: 2, X: -60, Y: 0, DX: 20 }).code).toEqual({
      style: 'blox',
      scripts: [[
        blk('event', 'When Started'),
        blk('motion', 'go to X: -60 Y: 0'),
        loop('repeat 5 times', [blk('motion', 'increment X position by: 20'), blk('clone', 'create clone of: self')]),
      ]],
    });
    expect(build('4C', { N: 3, K: 3, X: -150, Y: -60, DX: 40, DY: 20 }).code).toEqual({
      style: 'blox',
      scripts: [[
        blk('event', 'When Started'),
        blk('motion', 'go to X: -150 Y: -60'),
        loop('repeat 3 times', [
          blk('clone', 'create clone of: self'),
          blk('motion', 'increment X position by: 40'),
          blk('motion', 'increment Y position by: 20'),
        ]),
      ]],
    });
  });

  it('asks about clone K and says clones do not move', () => {
    const q = build('4C', { N: 4, K: 3, X: -100, Y: -20, DX: 20, DY: 30 });
    expect(q.prompt).toContain('clone 3');
    expect(q.notes.join(' ')).toMatch(/clones? (do|does) not (run|move)/i);
  });

  it('puts the mistakes from the brief among the choices', () => {
    // 4A, K=3, answer (-100, 100). K-1 gives y = 50, K+1 gives y = 150, swapped gives (100, -100).
    const v = { N: 3, K: 3, X: -100, Y: 0, DY: 50 };
    const texts = build('4A', v).choices.map((c) => c.text);
    expect(texts.sort()).toEqual(
      ['x = -100, y = 100', 'x = -100, y = 150', 'x = -100, y = 50', 'x = 100, y = -100'].sort(),
    );
  });

  it('4B uses the start position when K+1 would be off the stage, and keeps all choices on it', () => {
    // Answer x = 100 + 5*40 = 300. K+1 would be x = 340, off the stage. Swapped would be y = 300, off the stage.
    const v = { N: 5, K: 5, X: 100, Y: 0, DX: 40 };
    expect(answer('4B', v)).toBe('x = 300, y = 0');
    const texts = build('4B', v).choices.map((c) => c.text!);
    expect(texts).toContain('x = 260, y = 0'); // K-1
    expect(texts).toContain('x = 100, y = 0'); // the start position
    expect(texts).not.toContain('x = 340, y = 0');
    for (const text of texts) {
      const m = /^x = (-?\d+), y = (-?\d+)$/.exec(text)!;
      expect(Math.abs(Number(m[1]))).toBeLessThanOrEqual(320);
      expect(Math.abs(Number(m[2]))).toBeLessThanOrEqual(180);
    }
  });
});

describe('section 8: loops and clones', () => {
  const NOTE = 'Only the original actor runs this code. Repeat until checks first and runs while the condition is false.';
  for (const id of ['8A', '8B', '8C']) {
    const t = byId(id);
    const sets = listValueSets(t, NO_LIMITS);

    it(`${id}: answers match the formula, the shown code and the choices`, () => {
      expect(sets.length).toBeGreaterThan(5);
      for (const v of sets) {
        const n = cloneFormula(id, v);
        expect(n).toBeGreaterThanOrEqual(2);
        expect(n).toBeLessThanOrEqual(10);
        const q = build(id, v);
        expect(answer(id, v)).toBe(String(n));
        const shown = readShownCounter(q);
        expect(shown.clones).toBe(n);
        expect(shown.start).toBe(num(v, 'S'));
        expect(shown.limit).toBe(num(v, 'E'));
        expect(Math.abs(shown.change)).toBe(num(v, 'D'));
        expect(shown.change < 0).toBe(id !== '8C');
        expect(q.code!.style).toBe('blox');
        expect(q.notes).toEqual([NOTE]);
        const texts = q.choices.map((c) => c.text!);
        expect(new Set(texts).size).toBe(4);
        for (const text of texts) expect(Number(text)).toBeGreaterThan(0);
        expect(q.explanation[q.explanation.length - 1]).toContain(String(n));
        // one line for every round
        let counter = num(v, 'S');
        for (let r = 1; r <= n; r++) {
          const line = q.explanation.find((l) => l.startsWith(`Round ${r}:`));
          expect(line, `${id} round ${r}`).toBeDefined();
          expect(line).toContain(`counter is ${counter}`);
          counter += id === '8C' ? num(v, 'D') : -num(v, 'D');
        }
      }
    });
  }

  it('shows the programs in Blox wording', () => {
    expect(build('8A', { S: 7, E: 1, D: 1 }).code).toEqual({
      style: 'blox',
      scripts: [[
        blk('event', 'When Started'),
        blk('variable', 'set counter to 7'),
        loop('repeat until counter < 1', [
          blk('clone', 'create clone of: self'),
          blk('variable', 'decrement counter by: 1'),
        ]),
      ]],
    });
    expect(build('8C', { S: 2, E: 9, D: 3 }).code).toEqual({
      style: 'blox',
      scripts: [[
        blk('event', 'When Started'),
        blk('variable', 'set counter to 2'),
        loop('repeat until counter > 9', [
          blk('clone', 'create clone of: self'),
          blk('variable', 'increment counter by: 3'),
        ]),
      ]],
    });
  });

  it('keeps the first mistake from the brief among the choices', () => {
    const texts = (id: string, v: Values) => build(id, v).choices.map((c) => c.text);
    // 8A, 7 clones: the first mistake is one fewer, 6.
    expect(texts('8A', { S: 7, E: 1, D: 1 })).toEqual(expect.arrayContaining(['7', '6']));
    // 8C, S=0, E=6, D=2: 4 clones; the first mistake is one fewer, 3.
    expect(texts('8C', { S: 0, E: 6, D: 2 })).toEqual(expect.arrayContaining(['4', '3']));
  });

  it('only offers positive clone counts', () => {
    // 2 clones: one fewer is 1, nearby values 0 and negatives must not appear.
    const v = { S: 4, E: 3, D: 1 };
    expect(answer('8A', v)).toBe('2');
    for (const c of build('8A', v).choices) expect(Number(c.text)).toBeGreaterThan(0);
  });
});
