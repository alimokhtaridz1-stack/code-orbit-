import { describe, expect, it } from 'vitest';
import { seeded } from '../../src/quiz/random';
import { listTemplates } from '../../src/quiz/templates/lists';
import type { CodeNode, QuestionBody, Rng, TemplateDef, Values } from '../../src/quiz/types';
import { listValueSets, pickValues } from '../../src/quiz/values';

const byId = (id: string): TemplateDef => listTemplates.find((t) => t.id === id)!;
const num = (v: Values, k: string): number => Number(v[k]);
const NO_LIMITS = { ranges: {} };
const SEEDS = 1000;

const textOf = (n: CodeNode): string => n.text;
const correctTexts = (q: QuestionBody): string[] => {
  if (q.key.type !== 'multiple') throw new Error('not a multiple answer');
  const ids = q.key.choiceIds;
  return q.choices.filter((c) => ids.includes(c.id)).map((c) => c.text!);
};

// ---------- Section 5: every reachable final list ----------

type Program = { rounds: number; lo: number; hi: number; accepts: (n: number) => boolean };

/** Reads the shown code. Fails on any block it does not know. */
function readProgram(q: QuestionBody): Program {
  const [script] = q.code!.scripts;
  expect(q.code!.style).toBe('blox');
  expect(textOf(script![0]!)).toBe('When Started');
  expect(textOf(script![1]!)).toBe('set myList to array of');
  expect(script!.length).toBe(3);
  const loop = script![2]!;
  if (loop.kind !== 'loop') throw new Error('no loop');
  const rounds = Number(/^repeat (\d+) times$/.exec(loop.text)![1]);
  const pick = /^set number to pick random (\d+) to (\d+)$/.exec(textOf(loop.body[0]!))!;
  const add = 'add value of number to myList as last';
  const second = loop.body[1]!;
  expect(loop.body.length).toBe(2);
  let accepts = (_n: number): boolean => true;
  if (second.kind === 'if') {
    expect(second.body.map(textOf)).toEqual([add]);
    const eq = /^if value of number = (\d+) then$/.exec(second.text);
    const lt = /^if (\d+) < value of number then$/.exec(second.text);
    if (eq) accepts = (n) => n === Number(eq[1]);
    else if (lt) accepts = (n) => Number(lt[1]) < n;
    else throw new Error(`unknown if: ${second.text}`);
  } else {
    expect(textOf(second)).toBe(add);
  }
  return { rounds, lo: Number(pick[1]), hi: Number(pick[2]), accepts };
}

const stateCache = new Map<string, number[][]>();
/** Every list that can exist when the code has finished (as sorted lists, order does not matter for the statements). */
function finalStates(p: Program, cacheKey: string): number[][] {
  const hit = stateCache.get(cacheKey);
  if (hit) return hit;
  let states = new Map<string, number[]>([['', []]]);
  for (let round = 0; round < p.rounds; round++) {
    const next = new Map<string, number[]>();
    for (const s of states.values()) {
      for (let n = p.lo; n <= p.hi; n++) {
        const t = p.accepts(n) ? [...s, n].sort((a, b) => a - b) : s;
        next.set(t.join(','), t);
      }
    }
    states = next;
  }
  const out = [...states.values()];
  stateCache.set(cacheKey, out);
  return out;
}

const hasDuplicate = (s: number[]): boolean => new Set(s).size < s.length;
const predicates: [RegExp, (s: number[][], m: RegExpExecArray) => boolean][] = [
  [/^Every item in myList is (\d+)\.$/, (s, m) => s.every((l) => l.every((x) => x === Number(m[1])))],
  [/^myList can be empty\.$/, (s) => s.some((l) => l.length === 0)],
  [/^myList has at most (\d+) items\.$/, (s, m) => s.every((l) => l.length <= Number(m[1]))],
  [/^myList always has (\d+) items\.$/, (s, m) => s.every((l) => l.length === Number(m[1]))],
  [/^myList always contains (\d+)\.$/, (s, m) => s.every((l) => l.includes(Number(m[1])))],
  [/^myList can contain a number other than (\d+)\.$/, (s, m) => s.some((l) => l.some((x) => x !== Number(m[1])))],
  [
    /^Every item in myList is from (\d+) to (\d+)\.$/,
    (s, m) => s.every((l) => l.every((x) => x >= Number(m[1]) && x <= Number(m[2]))),
  ],
  [/^The same number can be in myList more than once\.$/, (s) => s.some(hasDuplicate)],
  [
    /^myList always contains every number from (\d+) to (\d+)\.$/,
    (s, m) => s.every((l) => {
      for (let n = Number(m[1]); n <= Number(m[2]); n++) if (!l.includes(n)) return false;
      return true;
    }),
  ],
  [/^No number can be in myList twice\.$/, (s) => s.every((l) => !hasDuplicate(l))],
  [/^Every item in myList is greater than (\d+)\.$/, (s, m) => s.every((l) => l.every((x) => x > Number(m[1])))],
  [/^myList can contain (\d+)\.$/, (s, m) => s.some((l) => l.includes(Number(m[1])))],
];

function isDefinitelyTrue(text: string, states: number[][]): boolean {
  for (const [re, check] of predicates) {
    const m = re.exec(text);
    if (m) return check(states, m);
  }
  throw new Error(`statement not understood: ${text}`);
}

function checkSection5(id: string, v: Values, rng: Rng): QuestionBody {
  const q = byId(id).build(v, rng);
  const program = readProgram(q);
  expect(program.rounds).toBe(num(v, 'N'));
  expect(program.lo).toBe(num(v, 'LO'));
  expect(program.hi).toBe(num(v, 'LO') + num(v, 'SPAN'));
  const states = finalStates(program, `${id}|${JSON.stringify(v)}`);
  expect(q.choices.length).toBe(4);
  expect(new Set(q.choices.map((c) => c.text)).size).toBe(4);
  const truth = q.choices.map((c) => isDefinitelyTrue(c.text!, states));
  const correct = truth.filter(Boolean).length;
  expect(correct).toBeGreaterThanOrEqual(1);
  expect(correct).toBeLessThanOrEqual(3);
  expect(q.key).toEqual({
    type: 'multiple',
    choiceIds: q.choices.filter((_, i) => truth[i]).map((c) => c.id),
  });
  expect(new Set(q.choices.map((c) => c.id)).size).toBe(4);
  for (const c of q.choices) expect(c.id).toMatch(/^c[1-4]$/);
  // The question says the list starts empty and explains both words.
  expect(q.prompt).toContain('starts empty');
  expect(q.notes).toEqual([
    '"Can" means it is possible when the program runs.',
    '"Every item" is also true for an empty list.',
  ]);
  // Every shown statement is explained, with the right verdict.
  q.choices.forEach((c, i) => {
    const lines = q.explanation.filter((l) => l.startsWith(`"${c.text}" is `));
    expect(lines.length).toBe(1);
    expect(lines[0]!.startsWith(`"${c.text}" is ${truth[i] ? 'true' : 'false'}.`)).toBe(true);
  });
  expect(q.explanation.at(-1)).toBe(`So ${correct} of the 4 statements ${correct === 1 ? 'is' : 'are'} definitely true.`);
  return q;
}

describe('section 5: lists and random numbers', () => {
  it('has three templates for both courses, answered by choosing all correct statements', () => {
    expect(listTemplates.map((t) => t.id)).toEqual(['5A', '5B', '5C', '6A', '6B', '6C', '5D', '5E', '5F', '6D', '6E', '6F']);
    for (const id of ['5A', '5B', '5C']) {
      const t = byId(id);
      expect(t.version).toBe(1);
      expect(t.answerType).toBe('multiple');
      expect(t.courseIds).toEqual(['221', '212']);
      expect(t.usesWords).toBe(false);
      expect(t.expand).toBeUndefined();
    }
  });

  it('uses the catalogue ranges, and 5B has no T', () => {
    const r = (id: string, k: string) => [byId(id).ranges[k]!.min, byId(id).ranges[k]!.max, byId(id).ranges[k]!.step];
    for (const id of ['5A', '5B', '5C']) {
      expect(r(id, 'N')).toEqual([5, 10, 1]);
      expect(r(id, 'LO')).toEqual([1, 3, 1]);
      expect(r(id, 'SPAN')).toEqual([2, 4, 1]);
    }
    expect(r('5A', 'T')).toEqual([1, 7, 1]);
    expect(r('5C', 'T')).toEqual([1, 7, 1]);
    expect(Object.keys(byId('5B').ranges).sort()).toEqual(['LO', 'N', 'SPAN']);
    expect(Object.keys(byId('5B').fields(NO_LIMITS)).sort()).toEqual(['LO', 'N', 'SPAN']);
    expect(Object.keys(byId('5A').fields(NO_LIMITS)).sort()).toEqual(['LO', 'N', 'SPAN', 'T']);
    expect(byId('5A').fields({ ranges: { N: { min: 6, max: 7 } } }).N).toEqual([6, 7]);
  });

  it('checks that T fits the rules', () => {
    expect(byId('5A').isValid({ N: 5, LO: 2, SPAN: 3, T: 2 })).toBe(true);
    expect(byId('5A').isValid({ N: 5, LO: 2, SPAN: 3, T: 5 })).toBe(true);
    expect(byId('5A').isValid({ N: 5, LO: 2, SPAN: 3, T: 1 })).toBe(false);
    expect(byId('5A').isValid({ N: 5, LO: 2, SPAN: 3, T: 6 })).toBe(false);
    expect(byId('5C').isValid({ N: 5, LO: 2, SPAN: 3, T: 4 })).toBe(true);
    expect(byId('5C').isValid({ N: 5, LO: 2, SPAN: 3, T: 5 })).toBe(false); // HI is not allowed
    expect(byId('5C').isValid({ N: 5, LO: 2, SPAN: 3, T: 1 })).toBe(false);
    expect(byId('5B').isValid({ N: 5, LO: 2, SPAN: 3 })).toBe(true);
    expect(byId('5B').isValid({ N: 1, LO: 2, SPAN: 3 })).toBe(false); // no repeat is possible
    expect(byId('5B').isValid({ N: 5, LO: 2, SPAN: 0 })).toBe(false);
    expect(listValueSets(byId('5A'), NO_LIMITS).length).toBeGreaterThan(100);
  });

  for (const id of ['5A', '5B', '5C']) {
    it(`${id}: over ${SEEDS} seeds every statement matches every reachable list`, () => {
      const t = byId(id);
      const truthAtPosition = [new Set<boolean>(), new Set<boolean>(), new Set<boolean>(), new Set<boolean>()];
      const counts = new Set<number>();
      let falseBeforeTrue = 0;
      for (let seed = 1; seed <= SEEDS; seed++) {
        const rng = seeded(seed);
        const v = pickValues(t, NO_LIMITS, rng);
        const q = checkSection5(id, v, rng);
        const ids = q.key.type === 'multiple' ? q.key.choiceIds : [];
        q.choices.forEach((c, i) => truthAtPosition[i]!.add(ids.includes(c.id)));
        counts.add(ids.length);
        const flags = q.choices.map((c) => ids.includes(c.id));
        if (flags.indexOf(true) > 0) falseBeforeTrue++;
      }
      expect([...counts].sort()).toEqual([1, 2, 3]);
      // The order and the ids do not show which statements are true.
      for (const seen of truthAtPosition) expect(seen.size).toBe(2);
      expect(falseBeforeTrue).toBeGreaterThan(SEEDS / 10);
    });

    it(`${id}: the same random numbers give the same question`, () => {
      const t = byId(id);
      for (let seed = 1; seed <= 20; seed++) {
        const v = pickValues(t, NO_LIMITS, seeded(seed));
        expect(t.build(v, seeded(seed + 500))).toEqual(t.build(v, seeded(seed + 500)));
      }
    });

    it(`${id}: every valid value set works`, () => {
      const t = byId(id);
      const sets = listValueSets(t, NO_LIMITS);
      expect(sets.length).toBeGreaterThan(20);
      sets.forEach((v, i) => checkSection5(id, v, seeded(i)));
    });
  }

  it('5B shows no T anywhere', () => {
    const v = { N: 6, LO: 1, SPAN: 3 };
    const q = byId('5B').build(v, seeded(3));
    expect(JSON.stringify(q)).not.toMatch(/\bT\b/);
    const loop = q.code!.scripts[0]![2]!;
    expect(loop.kind === 'loop' && loop.body.map(textOf)).toEqual([
      'set number to pick random 1 to 4',
      'add value of number to myList as last',
    ]);
  });

  it('shows the exact code for 5A and 5C', () => {
    const a = byId('5A').build({ N: 6, LO: 1, SPAN: 3, T: 2 }, seeded(1));
    expect(a.code).toEqual({
      style: 'blox',
      scripts: [[
        { kind: 'block', role: 'event', text: 'When Started' },
        { kind: 'block', role: 'list', text: 'set myList to array of' },
        {
          kind: 'loop',
          text: 'repeat 6 times',
          body: [
            { kind: 'block', role: 'variable', text: 'set number to pick random 1 to 4' },
            {
              kind: 'if',
              text: 'if value of number = 2 then',
              body: [{ kind: 'block', role: 'list', text: 'add value of number to myList as last' }],
            },
          ],
        },
      ]],
    });
    const c = byId('5C').build({ N: 6, LO: 1, SPAN: 3, T: 2 }, seeded(1));
    const loop = c.code!.scripts[0]![2]!;
    expect(loop.kind === 'loop' && loop.body[1]!.text).toBe('if 2 < value of number then');
  });

  it('gives a worked example: 5A with T = 2', () => {
    const q = byId('5A').build({ N: 5, LO: 1, SPAN: 2, T: 2 }, seeded(7));
    for (const t of correctTexts(q)) {
      expect(['Every item in myList is 2.', 'myList can be empty.', 'myList has at most 5 items.']).toContain(t);
    }
    for (const c of q.choices) {
      expect([
        'Every item in myList is 2.', 'myList can be empty.', 'myList has at most 5 items.',
        'myList always has 5 items.', 'myList always contains 2.', 'myList can contain a number other than 2.',
      ]).toContain(c.text);
    }
  });
});

// ---------- Section 6 ----------

const readNotesList = (q: QuestionBody, name: string): number[] => {
  const m = new RegExp(`^The list ${name} is: ([0-9, ]+)\\.`).exec(q.notes[0]!);
  return m![1]!.split(', ').map(Number);
};

/** Runs the shown 6A/6B code on the shown list. */
function runChecks(q: QuestionBody): { increases: number; total: number; lines: { pos: number; T: number; inc: number }[] } {
  const list = readNotesList(q, 'goals');
  const [script] = q.code!.scripts;
  expect(q.code!.style).toBe('blox');
  expect(textOf(script![0]!)).toBe('When Started');
  expect(textOf(script![1]!)).toBe('set total to 0');
  expect(script!.length).toBe(6);
  let total = 0;
  let increases = 0;
  const lines: { pos: number; T: number; inc: number }[] = [];
  for (const n of script!.slice(2)) {
    if (n.kind !== 'if') throw new Error('expected if');
    const m = /^if item (\d+) of goals variable < (\d+) then$/.exec(n.text)!;
    expect(n.body.length).toBe(1);
    const inc = Number(/^increment total by: (\d+)$/.exec(textOf(n.body[0]!))![1]);
    lines.push({ pos: Number(m[1]), T: Number(m[2]), inc });
    if (list[Number(m[1]) - 1]! < Number(m[2])) {
      total += inc;
      increases++;
    }
  }
  return { increases, total, lines };
}

function singleAnswer(q: QuestionBody): string {
  if (q.key.type !== 'single') throw new Error('not single');
  const id = q.key.choiceId;
  return q.choices.find((c) => c.id === id)!.text!;
}

function checkChoices(q: QuestionBody, mistakes: string[]): void {
  const answer = singleAnswer(q);
  expect(q.choices.length).toBe(4);
  const texts = q.choices.map((c) => c.text!);
  expect(new Set(texts).size).toBe(4);
  for (const t of texts) expect(t).toMatch(/^\d+$/);
  // The first mistake is always a choice. The others are picked so the answer's place among the sorted numbers
  // changes from question to question (see numberChoices).
  const first = mistakes.find((m) => m !== answer && Number(m) >= 0);
  if (first !== undefined) expect(texts).toContain(first);
}

function checkSection6AB(id: '6A' | '6B', v: Values, rng: Rng): void {
  const q = byId(id).build(v, rng);
  const list = readNotesList(q, 'goals');
  const positions = v.positions as number[];
  const increases = v.increases as number[];
  expect(list).toEqual(v.list);
  expect(list.length).toBe(9);
  for (const n of list) {
    expect(Number.isInteger(n) && n >= 1 && n <= 99).toBe(true);
  }
  expect(positions.length).toBe(4);
  expect(positions.every((p, i) => p >= 1 && p <= 9 && (i === 0 || p > positions[i - 1]!))).toBe(true);
  expect(new Set(increases).size).toBe(4);
  expect(increases.every((n) => Number.isInteger(n) && n >= 1 && n <= 9)).toBe(true);
  const T = num(v, 'T');
  expect(T).toBeGreaterThanOrEqual(2);
  expect(T).toBeLessThanOrEqual(99);
  const trueIdx = positions.map((p, i) => (list[p - 1]! < T ? i : -1)).filter((i) => i >= 0);
  expect(trueIdx.length).toBeGreaterThanOrEqual(1);
  expect(trueIdx.length).toBeLessThanOrEqual(3);

  const run = runChecks(q);
  expect(run.lines).toEqual(positions.map((pos, i) => ({ pos, T, inc: increases[i]! })));
  expect(run.increases).toBe(trueIdx.length);
  const sum = trueIdx.reduce((s, i) => s + increases[i]!, 0);
  expect(run.total).toBe(sum);
  expect(q.code!.scripts.length).toBe(1);

  const sumAll = increases.reduce((s, n) => s + n, 0);
  const lastTrue = increases[trueIdx.at(-1)!]!;
  if (id === '6A') {
    expect(q.prompt).toContain('how many times');
    expect(singleAnswer(q)).toBe(String(run.increases));
    expect(q.choices.map((c) => c.text).sort()).toEqual(['1', '2', '3', '4']);
  } else {
    expect(q.prompt).toContain('final value');
    expect(singleAnswer(q)).toBe(String(run.total));
    checkChoices(q, [String(run.increases), String(sumAll), String(sum - lastTrue)]);
  }
  // Each check is explained.
  positions.forEach((pos, i) => {
    const lines = q.explanation.filter((l) => l.startsWith(`Check ${i + 1}:`));
    expect(lines.length).toBe(1);
    const value = list[pos - 1]!;
    const yes = value < T;
    expect(lines[0]).toContain(`item ${pos} is ${value}`);
    expect(lines[0]).toContain(`${value} < ${T} is ${yes}`);
  });
  expect(q.explanation.filter((l) => l.startsWith('Check ')).length).toBe(4);
  expect(q.explanation.at(-1)).toBe(
    id === '6A'
      ? `So total increases ${run.increases} ${run.increases === 1 ? 'time' : 'times'}.`
      : `So the final value of total is ${run.total}.`,
  );
}

function checkSection6C(v: Values, rng: Rng): void {
  const q = byId('6C').build(v, rng);
  const list = readNotesList(q, 'numbers');
  expect(list).toEqual(v.list);
  expect(list.length).toBe(num(v, 'L'));
  expect(new Set(list).size).toBe(list.length);
  expect(list.every((n) => Number.isInteger(n) && n >= 1 && n <= 99)).toBe(true);
  const ups = list.slice(1).filter((n, i) => list[i]! < n).length;
  const downs = list.length - 1 - ups;
  expect(ups).toBeGreaterThanOrEqual(1);
  expect(downs).toBeGreaterThanOrEqual(1);

  // Read and run the shown steps.
  expect(q.code!.style).toBe('steps');
  const [script] = q.code!.scripts;
  expect(script!.map(textOf)).toEqual([
    'Set score to 0',
    'Set index to 1',
    `Repeat while index is less than ${list.length}`,
  ]);
  const loop = script![2]!;
  if (loop.kind !== 'loop') throw new Error('no loop');
  expect(loop.body.map(textOf)).toEqual(['If item index of numbers is smaller than the next item', 'Add 1 to index']);
  const ifNode = loop.body[0]!;
  if (ifNode.kind !== 'if') throw new Error('no if');
  expect(ifNode.body.map(textOf)).toEqual(['Add 1 to score']);
  let score = 0;
  for (let index = 1; index < list.length; index++) if (list[index - 1]! < list[index]!) score++;
  expect(score).toBe(ups);

  expect(singleAnswer(q)).toBe(String(ups));
  checkChoices(q, [String(downs), String(list.length - 1), String(list.length)]);
  const pairLines = q.explanation.filter((l) => l.startsWith('Pair '));
  expect(pairLines.length).toBe(list.length - 1);
  pairLines.forEach((l, i) => {
    expect(l).toContain(`${list[i]} < ${list[i + 1]} is ${list[i]! < list[i + 1]!}`);
  });
  expect(q.explanation.at(-1)).toBe(`So the final score is ${ups}.`);
}

describe('section 6: list items and conditions', () => {
  it('uses the catalogue ranges and has expand for all three', () => {
    for (const id of ['6A', '6B', '6C']) {
      const t = byId(id);
      expect(t.answerType).toBe('single');
      expect(t.courseIds).toEqual(['221', '212']);
      expect(t.expand).toBeDefined();
    }
    expect(byId('6A').ranges.T).toMatchObject({ min: 30, max: 70, step: 1 });
    expect(byId('6B').ranges.T).toMatchObject({ min: 30, max: 70, step: 1 });
    expect(byId('6C').ranges.L).toMatchObject({ min: 5, max: 7, step: 1 });
    expect(byId('6A').fields(NO_LIMITS).T!.length).toBe(41);
    expect(byId('6C').fields(NO_LIMITS).L).toEqual([5, 6, 7]);
  });

  for (const id of ['6A', '6B'] as const) {
    it(`${id}: over ${SEEDS} seeds the data follow the rules and the answers match the shown code`, () => {
      const trueCounts = new Set<number>();
      const keys = new Set<string>();
      for (let seed = 1; seed <= SEEDS; seed++) {
        const rng = seeded(seed);
        const v = pickValues(byId(id), NO_LIMITS, rng);
        expect(byId(id).isValid(v)).toBe(true);
        expect(num(v, 'T')).toBeGreaterThanOrEqual(30);
        expect(num(v, 'T')).toBeLessThanOrEqual(70);
        checkSection6AB(id, v, rng);
        const T = num(v, 'T');
        const list = v.list as number[];
        trueCounts.add((v.positions as number[]).filter((p) => list[p - 1]! < T).length);
        keys.add(JSON.stringify(v.list));
      }
      expect([...trueCounts].sort()).toEqual([1, 2, 3]);
      expect(keys.size).toBeGreaterThan(900);
    });

    it(`${id}: works for the narrowest and the widest T, and for odd random numbers`, () => {
      for (const T of [2, 30, 99]) {
        const p = { ranges: { T: { min: T, max: T } } };
        expect(listValueSets(byId(id), p).length).toBe(1);
        for (let seed = 1; seed <= 300; seed++) {
          const rng = seeded(seed);
          checkSection6AB(id, pickValues(byId(id), p, rng), rng);
        }
      }
      for (const odd of [() => 0, () => 0.9999999999]) {
        const v = byId(id).expand!({ T: 50 }, odd);
        expect(byId(id).isValid(v)).toBe(true);
        checkSection6AB(id, v, odd);
      }
    });

    it(`${id}: expand is repeatable and isValid checks the data`, () => {
      const t = byId(id);
      expect(t.expand!({ T: 50 }, seeded(4))).toEqual(t.expand!({ T: 50 }, seeded(4)));
      const v = t.expand!({ T: 50 }, seeded(9));
      expect(t.isValid({ T: 50 })).toBe(true);
      expect(t.isValid({ T: 1 })).toBe(false);
      expect(t.isValid({ T: 100 })).toBe(false);
      expect(t.isValid(v)).toBe(true);
      const list = v.list as number[];
      const positions = v.positions as number[];
      expect(t.isValid({ ...v, list: list.slice(1) })).toBe(false);
      expect(t.isValid({ ...v, list: [...list.slice(0, 8), 100] })).toBe(false);
      expect(t.isValid({ ...v, list: [...list.slice(0, 8), 0] })).toBe(false);
      expect(t.isValid({ ...v, positions: [...positions].reverse() })).toBe(false);
      expect(t.isValid({ ...v, positions: [positions[0]!, positions[0]!, positions[2]!, positions[3]!] })).toBe(false);
      expect(t.isValid({ ...v, positions: [0, 2, 3, 4] })).toBe(false);
      expect(t.isValid({ ...v, positions: [1, 2, 3, 10] })).toBe(false);
      expect(t.isValid({ ...v, increases: [1, 1, 2, 3] })).toBe(false);
      expect(t.isValid({ ...v, increases: [1, 2, 3, 10] })).toBe(false);
      expect(t.isValid({ ...v, increases: [1, 2, 3] })).toBe(false);
      // All checks true, and all false.
      expect(t.isValid({ ...v, list: list.map(() => 1) })).toBe(false);
      expect(t.isValid({ ...v, list: list.map(() => 99) })).toBe(false);
      // Four true: lower every checked item.
      const four = list.map((n, i) => (positions.includes(i + 1) ? 1 : n));
      expect(t.isValid({ ...v, list: four })).toBe(false);
    });
  }

  it('6A and 6B give the same code for the same data, and explain their answers', () => {
    const v = { T: 50, list: [10, 60, 20, 70, 30, 80, 40, 90, 55], positions: [1, 3, 4, 8], increases: [4, 7, 2, 9] };
    const a = byId('6A').build(v, seeded(1));
    const b = byId('6B').build(v, seeded(1));
    expect(a.code).toEqual(b.code);
    expect(a.notes).toEqual(['The list goals is: 10, 60, 20, 70, 30, 80, 40, 90, 55. Item 1 is the first item.']);
    expect(singleAnswer(a)).toBe('2'); // items 1 and 3 are below 50; items 4 and 8 are not
    expect(singleAnswer(b)).toBe('11'); // 4 + 7
    expect(a.explanation.at(-1)).toBe('So total increases 2 times.');
    expect(b.explanation.at(-1)).toBe('So the final value of total is 11.');
    expect(a.code!.scripts[0]!.map(textOf)).toEqual([
      'When Started',
      'set total to 0',
      'if item 1 of goals variable < 50 then',
      'if item 3 of goals variable < 50 then',
      'if item 4 of goals variable < 50 then',
      'if item 8 of goals variable < 50 then',
    ]);
  });

  it('6C: over 1000 seeds the list follows the rules and the answer matches the shown steps', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = seeded(seed);
      const v = pickValues(byId('6C'), NO_LIMITS, rng);
      expect(byId('6C').isValid(v)).toBe(true);
      expect(num(v, 'L')).toBeGreaterThanOrEqual(5);
      expect(num(v, 'L')).toBeLessThanOrEqual(7);
      checkSection6C(v, rng);
    }
  });

  it('6C: works for any single list length and for odd random numbers', () => {
    for (const L of [3, 5, 7]) {
      const p = { ranges: { L: { min: L, max: L } } };
      for (let seed = 1; seed <= 200; seed++) {
        const rng = seeded(seed);
        checkSection6C(pickValues(byId('6C'), p, rng), rng);
      }
    }
    for (const odd of [() => 0, () => 0.9999999999]) {
      for (const L of [3, 5, 7]) {
        const v = byId('6C').expand!({ L }, odd);
        expect(byId('6C').isValid(v)).toBe(true);
        checkSection6C(v, odd);
      }
    }
  });

  it('6C: isValid checks the base value and the list', () => {
    const t = byId('6C');
    expect(t.isValid({ L: 5 })).toBe(true);
    expect(t.isValid({ L: 2 })).toBe(false);
    const v = t.expand!({ L: 6 }, seeded(2));
    expect(t.isValid(v)).toBe(true);
    const list = v.list as number[];
    expect(t.isValid({ ...v, list: list.slice(1) })).toBe(false);
    expect(t.isValid({ ...v, list: [1, 2, 3, 4, 5, 6] })).toBe(false); // no false check
    expect(t.isValid({ ...v, list: [6, 5, 4, 3, 2, 1] })).toBe(false); // no true check
    expect(t.isValid({ ...v, list: [1, 3, 3, 2, 5, 4] })).toBe(false); // repeated number
    expect(t.isValid({ ...v, list: [1, 3, 2, 5, 4, 100] })).toBe(false);
    expect(t.isValid({ ...v, list: [1, 3, 2, 5, 4, 6] })).toBe(true);
  });

  it('6C: a worked example', () => {
    const v = { L: 5, list: [4, 9, 2, 7, 8] };
    const q = byId('6C').build(v, seeded(1));
    expect(singleAnswer(q)).toBe('3'); // 4<9, 2<7, 7<8
    expect(q.notes[0]).toBe('The list numbers is: 4, 9, 2, 7, 8. Item 1 is the first item.');
    expect(q.explanation.filter((l) => l.startsWith('Pair ')).length).toBe(4);
  });
});
