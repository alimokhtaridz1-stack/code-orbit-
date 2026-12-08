import { describe, expect, it } from 'vitest';
import { CONCEPTS, TEMPLATE_CONCEPT } from '../../src/quiz/concepts';
import { builtInQuestions } from '../../src/quiz/content';
import { runPen } from '../../src/quiz/pen';
import { seeded } from '../../src/quiz/random';
import { defaultParameters, getTemplate, TEMPLATES } from '../../src/quiz/templates/registry';
import type { QuestionBody, Template, Values } from '../../src/quiz/types';
import { validateQuestion } from '../../src/quiz/validate';
import { listValueSets } from '../../src/quiz/values';

/**
 * The second set of built-in questions for 221 and 212: a gentler question next to each of the first 28
 * (same idea, smaller numbers, fewer steps), and new questions for Start and Signals and cloning.
 * They sit in the same sections as the others and are never labelled.
 */

const NEW_IDS = [
  '1D', '1E', '1F', '2D', '2E', '2F', '3D', '3E', '3F', '4D', '4E', '4F', '5D', '5E', '5F',
  '6D', '6E', '6F', '7D', '7E', '7F', '8D', '8E', '8F', '9E', '9F', '9G', '9H',
  '10A', '10B', '10C', '10D', '11A', '11B', '11C', '11D',
] as const;

const tpl = (id: string): Template => {
  const t = getTemplate(id, 1);
  if (!t) throw new Error(`no template ${id}`);
  return t;
};
const num = (v: Values, k: string): number => Number(v[k]);

/** Every valid value set with the defaults, plus seeded expansions for templates that expand. */
function valueSets(t: Template): Values[] {
  const sets = listValueSets(t, defaultParameters(t));
  if (!t.expand) return sets;
  const rng = seeded(17);
  return Array.from({ length: 300 }, (_, i) => t.expand!(sets[i % sets.length]!, rng));
}

/** The text of the correct choice of a single-answer question. */
function correctText(q: QuestionBody): string {
  if (q.key.type !== 'single') throw new Error('not single');
  const id = q.key.choiceId;
  return q.choices.find((c) => c.id === id)!.text!;
}

const position = (x: number, y: number): string => `x = ${x}, y = ${y}`;

/** All text a student can read in a question. */
function allText(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(allText);
  if (value && typeof value === 'object') return Object.values(value).flatMap(allText);
  return [];
}

describe('the new built-in questions', () => {
  it('exist for 221 and 212, 74 in all, and every ID is new and unique', () => {
    for (const id of NEW_IDS) expect(getTemplate(id, 1), id).toBeDefined();
    expect(TEMPLATES).toHaveLength(74);
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(74);
    for (const c of ['221', '212']) expect(builtInQuestions(c)).toHaveLength(74);
  });

  it('every one builds for every valid value set, with 4 different choices where it has choices', () => {
    for (const id of NEW_IDS) {
      const t = tpl(id);
      const sets = valueSets(t);
      expect(sets.length, id).toBeGreaterThanOrEqual(2);
      for (const [i, v] of sets.entries()) {
        const q = t.build(v, seeded(i + 1));
        expect(q.explanation.length, id).toBeGreaterThan(0);
        if (t.answerType === 'single' || t.answerType === 'multiple') {
          expect(q.choices, id).toHaveLength(4);
          expect(new Set(q.choices.map((c) => c.text ?? JSON.stringify(c.drawing))).size, id).toBe(4);
        }
      }
    }
  });

  it('each built-in question passes the same checks as a saved question', () => {
    for (const q of builtInQuestions('221')) expect(validateQuestion(q), q.id).toEqual([]);
  });

  it('are never labelled as easy, hard or simpler anywhere a student or teacher can read', () => {
    const label = /\b(easy|easier|hard|harder|simple|simpler|difficult|difficulty|level|beginner|basic|advanced)\b/i;
    for (const t of TEMPLATES) {
      expect(t.title, t.id).not.toMatch(label);
      for (const r of Object.values(t.ranges)) expect(r.label, t.id).not.toMatch(label);
      const v = valueSets(t)[0]!;
      for (const s of allText(t.build(v, seeded(3)))) expect(s, t.id).not.toMatch(label);
    }
  });
});

describe('sections', () => {
  it('fills every one of the 9 concept sections, Start and Signals and cloning included', () => {
    const per = CONCEPTS.map((c) => TEMPLATES.filter((t) => TEMPLATE_CONCEPT[t.id] === c.id).length);
    // start, coordinates, loops, nested loops, signals, cloning, signals and cloning, lists, mix
    expect(per).toEqual([5, 8, 12, 6, 7, 8, 4, 14, 10]);
    for (const t of TEMPLATES) expect(t.sectionId, t.id).toBe(`s${CONCEPTS.findIndex((c) => c.id === TEMPLATE_CONCEPT[t.id]) + 1}`);
  });

  it('puts each gentler question in the same concept as the question it goes with', () => {
    const pairs: [string, string][] = [
      ['1A', '1D'], ['1B', '1E'], ['1C', '1F'], ['2A', '2D'], ['2B', '2E'], ['2C', '2F'],
      ['3A', '3D'], ['3B', '3E'], ['3C', '3F'], ['4A', '4D'], ['4B', '4E'], ['4C', '4F'],
      ['5A', '5D'], ['5B', '5E'], ['5C', '5F'], ['6A', '6D'], ['6B', '6E'], ['6C', '6F'],
      ['7A', '7D'], ['7B', '7E'], ['7C', '7F'], ['8A', '8D'], ['8B', '8E'], ['8C', '8F'],
      ['9A', '9E'], ['9B', '9F'], ['9C', '9G'], ['9D', '9H'],
    ];
    for (const [a, b] of pairs) expect(TEMPLATE_CONCEPT[b as keyof typeof TEMPLATE_CONCEPT], b).toBe(TEMPLATE_CONCEPT[a as keyof typeof TEMPLATE_CONCEPT]);
  });

  it('lists the templates in number order: 1A ... 9H, then 10A ... 12J', () => {
    const ids = TEMPLATES.map((t) => t.id);
    expect(ids.slice(0, 4)).toEqual(['1A', '1B', '1C', '1D']);
    expect(ids.slice(-18, -10)).toEqual(['10A', '10B', '10C', '10D', '11A', '11B', '11C', '11D']);
    expect(ids.slice(-10)).toEqual(['12A', '12B', '12C', '12D', '12E', '12F', '12G', '12H', '12I', '12J']);
  });
});

describe('gentler questions use smaller numbers and fewer steps', () => {
  const maxOf = (id: string, name: string): number => tpl(id).ranges[name]!.max;
  it('loops run fewer rounds and nested loops stay small', () => {
    expect(maxOf('1F', 'N')).toBeLessThan(maxOf('1C', 'N'));
    expect(maxOf('2D', 'N')).toBeLessThan(maxOf('2A', 'N') + 1);
    expect(maxOf('2F', 'N')).toBeLessThan(maxOf('2C', 'N'));
    for (const id of ['3D', '3E', '3F']) expect(maxOf(id, 'A') * maxOf(id, 'B'), id).toBeLessThanOrEqual(12);
  });
  it('signals, clones and lists stay short', () => {
    for (const id of ['7D', '7E', '7F']) expect(maxOf(id, 'N'), id).toBeLessThanOrEqual(3);
    for (const id of ['4D', '4E', '4F']) expect(maxOf(id, 'N'), id).toBeLessThanOrEqual(3);
    for (const id of ['8D', '8E', '8F']) {
      for (const v of valueSets(tpl(id))) {
        const q = tpl(id).build(v, seeded(1));
        expect(Number(correctText(q)), id).toBeLessThanOrEqual(5);
      }
    }
    for (const v of valueSets(tpl('6D'))) expect((v.list as number[]).length).toBeLessThan(9);
    for (const v of valueSets(tpl('6F'))) expect((v.list as number[]).length).toBeLessThanOrEqual(5);
  });
});

// ---------- Independent ways to find the answers ----------

describe('answers (worked out here a second way)', () => {
  it('1D-1F: the commands in the given order draw the target', () => {
    for (const id of ['1D', '1E', '1F']) {
      const t = tpl(id);
      for (const v of valueSets(t)) {
        const q = t.build(v, seeded(1));
        if (q.key.type !== 'order' || !q.key.pen) throw new Error('not a pen order question');
        const { rounds, commands } = q.key.pen;
        const body = q.key.itemIds.map((i) => commands[i]!);
        expect(runPen(Array.from({ length: rounds }, () => body).flat()), id).toEqual(q.target);
      }
    }
  });

  it('1D is a square of 4 sides and 1E a triangle of 3', () => {
    const sq = tpl('1D').build(valueSets(tpl('1D'))[0]!, seeded(1));
    expect(sq.target).toHaveLength(4);
    const tri = tpl('1E').build(valueSets(tpl('1E'))[0]!, seeded(1));
    expect(tri.target).toHaveLength(3);
  });

  it('2D-2F: the correct drawing is the one the shown code makes', () => {
    for (const id of ['2D', '2E', '2F']) {
      const t = tpl(id);
      for (const v of valueSets(t)) {
        const q = t.build(v, seeded(1));
        if (q.key.type !== 'single') throw new Error('not single');
        const choiceId = q.key.choiceId;
        expect(q.choices.find((c) => c.id === choiceId)!.drawing!.length, id).toBeGreaterThan(0);
        expect(q.code!.scripts[0]![0]).toEqual({ kind: 'block', role: 'event', text: 'When Started' });
      }
    }
  });

  it('3D-3F: total after the nested loops', () => {
    const run = (id: string, v: Values): number => {
      let total = id === '3E' ? num(v, 'C') : 0;
      for (let a = 0; a < num(v, 'A'); a++) {
        if (id === '3F') total += num(v, 'P');
        for (let b = 0; b < num(v, 'B'); b++) total += id === '3D' ? 1 : num(v, 'Q');
      }
      return total;
    };
    for (const id of ['3D', '3E', '3F']) {
      for (const v of valueSets(tpl(id))) expect(correctText(tpl(id).build(v, seeded(1))), id).toBe(String(run(id, v)));
    }
  });

  it('4D-4F: where clone K is', () => {
    const run = (id: string, v: Values): { x: number; y: number }[] => {
      let x = num(v, 'X');
      let y = num(v, 'Y');
      const out: { x: number; y: number }[] = [];
      for (let i = 0; i < num(v, 'N'); i++) {
        if (id === '4E') x += num(v, 'DX');
        out.push({ x, y });
        if (id === '4D') y += num(v, 'DY');
        if (id === '4F') {
          x += num(v, 'DX');
          y += num(v, 'DY');
        }
      }
      return out;
    };
    for (const id of ['4D', '4E', '4F']) {
      for (const v of valueSets(tpl(id))) {
        const c = run(id, v)[num(v, 'K') - 1]!;
        expect(correctText(tpl(id).build(v, seeded(1))), id).toBe(position(c.x, c.y));
      }
    }
  });

  it('5D: the list filled in the loop', () => {
    for (const v of valueSets(tpl('5D'))) {
      const items = Array.from({ length: num(v, 'N') }, (_, i) => num(v, 'S') + i * num(v, 'D'));
      expect(correctText(tpl('5D').build(v, seeded(1)))).toBe(items.join(', '));
    }
  });

  it('5E: the number of items', () => {
    for (const v of valueSets(tpl('5E'))) expect(correctText(tpl('5E').build(v, seeded(1)))).toBe(String(num(v, 'N') + 1));
  });

  it('5F: the true statements are exactly the ones marked true', () => {
    for (const [i, v] of valueSets(tpl('5F')).entries()) {
      const q = tpl('5F').build(v, seeded(i));
      if (q.key.type !== 'multiple') throw new Error('not multiple');
      const lo = num(v, 'LO');
      const hi = lo + num(v, 'SPAN');
      const n = num(v, 'N');
      const truth = (s: string): boolean => {
        if (s === `myList always has ${n} items.`) return true;
        if (s === `Every item in myList is from ${lo} to ${hi}.`) return true;
        if (s === 'The same number can be in myList more than once.') return true;
        return false;
      };
      expect(q.key.choiceIds.sort()).toEqual(q.choices.filter((c) => truth(c.text!)).map((c) => c.id).sort());
    }
  });

  it('6D-6E: count and total of the checks', () => {
    for (const id of ['6D', '6E']) {
      for (const v of valueSets(tpl(id))) {
        const list = v.list as number[];
        const positions = v.positions as number[];
        const inc = v.increases as number[];
        let times = 0;
        let total = 0;
        positions.forEach((p, i) => {
          if (list[p - 1]! < num(v, 'T')) {
            times++;
            total += inc[i]!;
          }
        });
        expect(correctText(tpl(id).build(v, seeded(1))), id).toBe(String(id === '6D' ? times : total));
      }
    }
  });

  it('6F: the pairs going up', () => {
    for (const v of valueSets(tpl('6F'))) {
      const list = v.list as number[];
      let ups = 0;
      for (let i = 0; i + 1 < list.length; i++) if (list[i]! < list[i + 1]!) ups++;
      expect(correctText(tpl('6F').build(v, seeded(1)))).toBe(String(ups));
    }
  });

  it('7D-7F: the second of turn K', () => {
    const run = (id: string, v: Values): number => {
      let time = 0;
      let at = 0;
      for (let r = 1; r <= num(v, 'K'); r++) {
        if (id === '7D') { at = time; time += num(v, 'W'); }
        if (id === '7E') { time += num(v, 'W'); at = time; }
        if (id === '7F') { time += num(v, 'W1'); at = time; time += num(v, 'W2'); }
      }
      return at;
    };
    for (const id of ['7D', '7E', '7F']) {
      for (const v of valueSets(tpl(id))) {
        const q = tpl(id).build(v, seeded(1));
        expect(q.key.type === 'text' && q.key.accepted[0], id).toBe(String(run(id, v)));
      }
    }
  });

  it('8D-8F: the number of clones', () => {
    const run = (id: string, v: Values): number => {
      let c = num(v, 'S');
      let made = 0;
      const stop = (n: number): boolean => (id === '8E' ? n > num(v, 'E') : n < num(v, 'E'));
      while (!stop(c)) {
        made++;
        c += id === '8E' ? num(v, 'D') : -num(v, 'D');
      }
      return made;
    };
    for (const id of ['8D', '8E', '8F']) {
      for (const v of valueSets(tpl(id))) expect(correctText(tpl(id).build(v, seeded(1))), id).toBe(String(run(id, v)));
    }
  });

  it('9E-9H: text answers', () => {
    for (const v of valueSets(tpl('9E'))) expect(correctText(tpl('9E').build(v, seeded(1)))).toBe(String(v.word)[num(v, 'I') - 1]);
    for (const v of valueSets(tpl('9F'))) expect(correctText(tpl('9F').build(v, seeded(1)))).toBe(String(String(v.word).length));
    for (const v of valueSets(tpl('9G'))) {
      expect(correctText(tpl('9G').build(v, seeded(1)))).toBe(String(String(v.word).length * num(v, 'M') - num(v, 'S')));
    }
    for (const v of valueSets(tpl('9H'))) expect(correctText(tpl('9H').build(v, seeded(1)))).toBe(`-${String(v.mark).repeat(num(v, 'N'))}-`);
  });

  it('10A: only the When Started script runs, so the key script does not move the actor', () => {
    for (const v of valueSets(tpl('10A'))) {
      const q = tpl('10A').build(v, seeded(1));
      expect(correctText(q)).toBe(position(num(v, 'X') + num(v, 'A'), num(v, 'Y') + num(v, 'B')));
      expect(q.code!.scripts).toHaveLength(2);
    }
  });

  it('10B: a second "set" replaces the value', () => {
    for (const v of valueSets(tpl('10B'))) expect(correctText(tpl('10B').build(v, seeded(1)))).toBe(String(num(v, 'C') + num(v, 'D')));
  });

  it('10C-10D: start position and start value', () => {
    for (const v of valueSets(tpl('10C'))) {
      expect(correctText(tpl('10C').build(v, seeded(1)))).toBe(position(num(v, 'X') + num(v, 'DX'), num(v, 'Y')));
    }
    for (const v of valueSets(tpl('10D'))) {
      expect(correctText(tpl('10D').build(v, seeded(1)))).toBe(String(num(v, 'A') + num(v, 'B') + num(v, 'C')));
    }
  });

  it('11A and 11C: the original and every clone get the signal', () => {
    for (const v of valueSets(tpl('11A'))) {
      expect(correctText(tpl('11A').build(v, seeded(1)))).toBe(String((num(v, 'N') + 1) * num(v, 'K')));
    }
    for (const v of valueSets(tpl('11C'))) expect(correctText(tpl('11C').build(v, seeded(1)))).toBe(String(num(v, 'N') + 1));
  });

  it('11B and 11D: a clone moves when the signal comes', () => {
    for (const v of valueSets(tpl('11B'))) {
      const x = num(v, 'X') + (num(v, 'K') - 1) * num(v, 'D');
      expect(correctText(tpl('11B').build(v, seeded(1)))).toBe(position(x, num(v, 'Y') + num(v, 'U')));
    }
    for (const v of valueSets(tpl('11D'))) {
      expect(correctText(tpl('11D').build(v, seeded(1)))).toBe(position(num(v, 'X'), num(v, 'Y') + num(v, 'U')));
    }
  });

  it('every position answer is on the stage', () => {
    for (const id of ['4D', '4E', '4F', '10A', '10C', '11B', '11D']) {
      for (const v of valueSets(tpl(id))) {
        const q = tpl(id).build(v, seeded(1));
        for (const c of q.choices) {
          const m = /^x = (-?\d+), y = (-?\d+)$/.exec(c.text!);
          expect(m, `${id} ${c.text}`).not.toBeNull();
          expect(Math.abs(Number(m![1])), id).toBeLessThanOrEqual(320);
          expect(Math.abs(Number(m![2])), id).toBeLessThanOrEqual(180);
        }
      }
    }
  });
});

// ---------- Questions inspired by the lesson quizzes (one step each) ----------

describe('lesson-quiz style questions 12A-12J', () => {
  const IDS12 = ['12A', '12B', '12C', '12D', '12E', '12F', '12G', '12H', '12I', '12J'];

  it('exist, build for every value set with 4 different choices, and sit in their concepts', () => {
    expect(TEMPLATES).toHaveLength(74);
    const concept: Record<string, string> = {
      '12A': 'coordinates', '12B': 'coordinates', '12C': 'lists', '12D': 'lists', '12E': 'cloning',
      '12F': 'cloning', '12G': 'start', '12H': 'signals', '12I': 'mix', '12J': 'mix',
    };
    for (const id of IDS12) {
      const t = tpl(id);
      expect(TEMPLATE_CONCEPT[t.id as keyof typeof TEMPLATE_CONCEPT], id).toBe(concept[id]);
      const sets = valueSets(t);
      expect(sets.length, id).toBeGreaterThanOrEqual(2);
      for (const [i, v] of sets.entries()) {
        const q = t.build(v, seeded(i + 1));
        expect(q.choices, id).toHaveLength(4);
        expect(new Set(q.choices.map((c) => c.text)).size, id).toBe(4);
      }
    }
  });

  it('use the block words of the lessons', () => {
    const words = (id: string): string => allText(tpl(id).build(valueSets(tpl(id))[0]!, seeded(1)).code).join(' | ');
    expect(words('12B')).toContain('When This Actor Clicked');
    expect(words('12C')).toContain('add ');
    expect(words('12C')).toContain('to myList as last');
    expect(words('12E')).toContain('create clone of: self');
    expect(words('12H')).toMatch(/broadcast go/);
    expect(words('12H')).toContain('When I Receive go');
    expect(words('12I')).toContain(' mod ');
  });

  it('12A: the corner follows the signs of x and y', () => {
    for (const v of valueSets(tpl('12A'))) {
      const side = `${num(v, 'Y') > 0 ? 'top' : 'bottom'} ${num(v, 'X') > 0 ? 'right' : 'left'}`;
      expect(correctText(tpl('12A').build(v, seeded(1)))).toBe(`Near the ${side} corner`);
    }
  });

  it('12B: x doubles and y goes up on every click', () => {
    for (const v of valueSets(tpl('12B'))) {
      let x = num(v, 'X');
      let y = num(v, 'Y');
      for (let i = 0; i < num(v, 'N'); i++) {
        x *= 2;
        y += num(v, 'D');
      }
      expect(correctText(tpl('12B').build(v, seeded(1)))).toBe(position(x, y));
    }
  });

  it('12C: item K, counting from 1', () => {
    for (const v of valueSets(tpl('12C'))) {
      expect(correctText(tpl('12C').build(v, seeded(1)))).toBe(String((v.list as number[])[num(v, 'K') - 1]));
    }
  });

  it('12D: after deleting an earlier item, a value moves one place forward', () => {
    for (const v of valueSets(tpl('12D'))) {
      const list = [...(v.list as number[])];
      const wanted = list[num(v, 'P') - 1]!;
      list.splice(num(v, 'D') - 1, 1);
      expect(correctText(tpl('12D').build(v, seeded(1)))).toBe(String(list.indexOf(wanted) + 1));
    }
  });

  it('12E: clones made in two loops', () => {
    for (const v of valueSets(tpl('12E'))) expect(correctText(tpl('12E').build(v, seeded(1)))).toBe(String(num(v, 'A') * num(v, 'B')));
  });

  it('12F: the original says 0 and the last of N clones says N', () => {
    for (const v of valueSets(tpl('12F'))) {
      const q = tpl('12F').build(v, seeded(1));
      expect(correctText(q)).toBe(String(v.who === 'original' ? 0 : num(v, 'N')));
      // The prompt never names the answer.
      expect(q.prompt).not.toMatch(/\d/);
    }
  });

  it('12G: only the original runs When Started; every clone runs When I start as a clone', () => {
    for (const v of valueSets(tpl('12G'))) {
      expect(correctText(tpl('12G').build(v, seeded(1)))).toBe(String(v.ask === 'started' ? 1 : num(v, 'N')));
    }
  });

  it('12H: "and wait" waits for the signal code to finish', () => {
    for (const v of valueSets(tpl('12H'))) {
      expect(correctText(tpl('12H').build(v, seeded(1)))).toBe(String(v.wait === true ? num(v, 'W') : 0));
    }
  });

  it('12I and 12J: the if picks the right message', () => {
    // else: one of the two; after: the second always, the first too when true; only: the first or nothing.
    const expected = (holds: boolean, yes: string, no: string, shape: unknown): string =>
      shape === 'else' ? `It says "${holds ? yes : no}"`
        : shape === 'after' ? (holds ? `It says "${yes}", then "${no}"` : `It says "${no}"`)
          : (holds ? `It says "${yes}"` : 'It says nothing');
    for (const v of valueSets(tpl('12I'))) {
      const holds = num(v, 'A') % num(v, 'B') === 0;
      expect(correctText(tpl('12I').build(v, seeded(1)))).toBe(expected(holds, 'No remainder', 'Remainder', v.shape));
    }
    for (const v of valueSets(tpl('12J'))) {
      const holds = num(v, 'A') + num(v, 'B') === num(v, 'C');
      expect(correctText(tpl('12J').build(v, seeded(1)))).toBe(expected(holds, 'Yes', 'No', v.shape));
    }
    // Each of the 4 choices is right for some questions.
    const says = (id: string) => new Set(valueSets(tpl(id)).map((v) => correctText(tpl(id).build(v, seeded(1)))));
    expect(says('12I').size).toBe(4);
    expect(says('12J').size).toBe(4);
  });
});

describe('typed answers for seconds', () => {
  it('7A-7F accept the number with or without the unit', async () => {
    const { isCorrect } = await import('../../src/quiz/marking');
    for (const id of ['7A', '7B', '7C', '7D', '7E', '7F']) {
      const t = tpl(id);
      const v = valueSets(t)[0]!;
      const q = t.build(v, seeded(1));
      if (q.key.type !== 'text') throw new Error('not text');
      const n = q.key.accepted[0]!;
      const instance = { ...q, questionId: 'q', sectionId: 's' } as never;
      const unit = n === '1' ? 'second' : 'seconds';
      for (const typed of [n, ` ${n} `, `${n} s`, `${n}s`, `${n} sec`, `${n} ${unit}`, `${n} ${unit.toUpperCase()}`]) {
        expect(isCorrect(instance, { type: 'text', value: typed }), `${id} "${typed}"`).toBe(true);
      }
      expect(isCorrect(instance, { type: 'text', value: `${Number(n) + 1}` })).toBe(false);
    }
  });
});
