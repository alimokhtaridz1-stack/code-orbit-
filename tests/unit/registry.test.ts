import { describe, expect, it } from 'vitest';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { seeded } from '../../src/quiz/random';
import { defaultParameters, getTemplate, TEMPLATES } from '../../src/quiz/templates/registry';
import { hasTwoValueSets, pickValues } from '../../src/quiz/values';
import { WORDS } from '../../src/quiz/words';

const ORDER = [
  '1A', '1B', '1C', '2A', '2B', '2C', '3A', '3B', '3C', '4A', '4B', '4C', '5A', '5B', '5C',
  '6A', '6B', '6C', '7A', '7B', '7C', '8A', '8B', '8C', '9A', '9B', '9C', '9D',
];

describe('registry', () => {
  it('lists the 28 different templates in order from 1A to 9D', () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual(ORDER);
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(28);
    for (const t of TEMPLATES) expect(t.version).toBe(1);
  });

  it('gives courses 221 and 212 the same 28 questions: 3 in each of sections 1-8 and 4 in section 9', () => {
    for (const course of ['221', '212']) {
      const own = TEMPLATES.filter((t) => t.courseIds.includes(course));
      expect(own.map((t) => t.id)).toEqual(ORDER);
      for (let s = 1; s <= 8; s++) expect(own.filter((t) => t.sectionId === `s${s}`).length).toBe(3);
      expect(own.filter((t) => t.sectionId === 's9').map((t) => t.id)).toEqual(['9A', '9B', '9C', '9D']);
    }
    for (const t of TEMPLATES) {
      expect(t.courseIds).toEqual(['221', '212']);
      expect(t.sectionId).toBe(`s${t.id[0]}`);
    }
  });

  it('finds templates by id and version', () => {
    expect(getTemplate('6B', 1)?.id).toBe('6B');
    expect(getTemplate('9D', 1)?.id).toBe('9D');
    expect(getTemplate('6B', 2)).toBeUndefined();
    expect(getTemplate('6B', 0)).toBeUndefined();
    expect(getTemplate('10A', 1)).toBeUndefined();
    expect(getTemplate('', 1)).toBeUndefined();
  });

  it('gives default parameters from the catalogue ranges', () => {
    for (const t of TEMPLATES) {
      const p = defaultParameters(t);
      expect(Object.keys(p.ranges).sort()).toEqual(Object.keys(t.ranges).sort());
      for (const [name, r] of Object.entries(t.ranges)) expect(p.ranges[name]).toEqual({ min: r.min, max: r.max });
    }
    expect(defaultParameters(getTemplate('3A', 1)!).ranges.A).toEqual({ min: 2, max: 4 });
  });

  it('every template with its defaults has at least two valid value sets and builds with them', () => {
    for (const t of TEMPLATES) {
      const p = defaultParameters(t);
      expect(hasTwoValueSets(t, p), t.id).toBe(true);
      const rng = seeded(5);
      const v = pickValues(t, p, rng);
      expect(t.build(v, rng).explanation.length, t.id).toBeGreaterThan(0);
    }
  });

  it('has at least 40 common words with 4-8 different letters from a to z', () => {
    expect(WORDS.length).toBeGreaterThanOrEqual(40);
    expect(new Set(WORDS).size).toBe(WORDS.length);
    for (const w of WORDS) {
      expect(w).toMatch(/^[a-z]{4,8}$/);
      expect(new Set(w).size, w).toBe(w.length);
    }
  });
});

describe('starter courses', () => {
  it('has courses 221 and 212 with their own names and the same 9 sections', () => {
    expect(STARTER_COURSES.map((c) => c.id)).toEqual(['221', '212']);
    expect(STARTER_COURSES.map((c) => c.name)).toEqual(['221 - Blox Advanced fast', '212 - Blox Advanced normal 2']);
    for (const c of STARTER_COURSES) {
      expect(c.active).toBe(true);
      expect(c.sections.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']);
    }
    expect(STARTER_COURSES[0]!.sections).toEqual(STARTER_COURSES[1]!.sections);
    expect(STARTER_COURSES[0]!.sections.map((s) => s.title)).toEqual([
      'Pen: order the commands',
      'Pen: predict the drawing',
      'Variables and nested loops',
      'Clones and coordinates',
      'Lists and random numbers',
      'List items and conditions',
      'Signals and timing (LEGO-style)',
      'Loops and clones (Scratch-style)',
      'Text handling',
    ]);
  });
});
