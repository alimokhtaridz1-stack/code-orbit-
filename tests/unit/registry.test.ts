import { describe, expect, it } from 'vitest';
import { CONCEPTS, TEMPLATE_CONCEPT } from '../../src/quiz/concepts';
import {
  LEGACY_STARTER_TITLES, STARTER_COURSES, STARTER_SECTIONS, starterNote, starterSectionOf, updatedStarterSections,
} from '../../src/quiz/courses';
import { seeded } from '../../src/quiz/random';
import { defaultParameters, getTemplate, TEMPLATES } from '../../src/quiz/templates/registry';
import { hasTwoValueSets, pickValues } from '../../src/quiz/values';
import { WORDS } from '../../src/quiz/words';

const ORDER = [
  '1A', '1B', '1C', '1D', '1E', '1F', '2A', '2B', '2C', '2D', '2E', '2F', '3A', '3B', '3C', '3D', '3E', '3F',
  '4A', '4B', '4C', '4D', '4E', '4F', '5A', '5B', '5C', '5D', '5E', '5F', '6A', '6B', '6C', '6D', '6E', '6F',
  '7A', '7B', '7C', '7D', '7E', '7F', '8A', '8B', '8C', '8D', '8E', '8F', '9A', '9B', '9C', '9D', '9E', '9F', '9G', '9H',
  '10A', '10B', '10C', '10D', '11A', '11B', '11C', '11D',
  '12A', '12B', '12C', '12D', '12E', '12F', '12G', '12H', '12I', '12J',
];

describe('registry', () => {
  it('lists the 74 different templates in order from 1A to 12J', () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual(ORDER);
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(74);
    for (const t of TEMPLATES) expect(t.version).toBe(1);
  });

  it('gives courses 221 and 212 the same 74 questions, in the sections of their concepts', () => {
    for (const course of ['221', '212']) {
      const own = TEMPLATES.filter((t) => t.courseIds.includes(course));
      expect(own.map((t) => t.id)).toEqual(ORDER);
      const counts = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((s) => own.filter((t) => t.sectionId === `s${s}`).length);
      expect(counts).toEqual([5, 8, 12, 6, 7, 8, 4, 14, 10]);
      expect(own.filter((t) => t.sectionId === 's9').map((t) => t.id)).toEqual(['9A', '9B', '9C', '9D', '9E', '9F', '9G', '9H', '12I', '12J']);
    }
    for (const t of TEMPLATES) {
      expect(t.courseIds).toEqual(['221', '212']);
    }
  });

  it('finds templates by id and version', () => {
    expect(getTemplate('6B', 1)?.id).toBe('6B');
    expect(getTemplate('9D', 1)?.id).toBe('9D');
    expect(getTemplate('6B', 2)).toBeUndefined();
    expect(getTemplate('6B', 0)).toBeUndefined();
    expect(getTemplate('10A', 1)?.id).toBe('10A');
    expect(getTemplate('13A', 1)).toBeUndefined();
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
  it('has courses 221 and 212 with their own names and the same 9 sections, in exam concept order (312 and 431 have their own)', () => {
    expect(STARTER_COURSES.map((c) => c.id)).toEqual(['221', '212', '312', '431']);
    expect(STARTER_COURSES.map((c) => c.name)).toEqual(['221 - Blox Advanced fast', '212 - Blox Advanced normal 2', '312 - Mix Advanced', '431 - Python Basic']);
    for (const c of STARTER_COURSES.filter((x) => x.id === '221' || x.id === '212')) {
      expect(c.active).toBe(true);
      // The IDs stay s1-s9: saved courses, questions and quiz links already use them.
      expect(c.sections.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']);
      expect(c.sections).toEqual(STARTER_SECTIONS);
    }
    expect(STARTER_COURSES[0]!.sections).toEqual(STARTER_COURSES[1]!.sections);
    expect(STARTER_SECTIONS.map((s) => s.title)).toEqual([
      'Start', 'Coordinates', 'Loops', 'Nested loops', 'Signals', 'Cloning', 'Signals and cloning', 'Lists', 'Mix',
    ]);
    expect(STARTER_SECTIONS.map((s) => s.title)).toEqual(CONCEPTS.map((c) => c.title));
  });

  it('puts each built-in question in the section of its concept, so every section has questions', () => {
    for (const t of TEMPLATES) {
      expect(t.sectionId, t.id).toBe(starterSectionOf(TEMPLATE_CONCEPT[t.id]));
      expect(STARTER_SECTIONS.find((s) => s.id === t.sectionId)!.title, t.id).toBe(CONCEPTS.find((c) => c.id === TEMPLATE_CONCEPT[t.id])!.title);
    }
    const count = (title: string) => TEMPLATES.filter((t) => STARTER_SECTIONS.find((s) => s.id === t.sectionId)!.title === title).length;
    expect(count('Start')).toBe(5);
    expect(count('Signals and cloning')).toBe(4);
    expect(count('Loops')).toBe(12);
    expect(count('Lists')).toBe(14);
    expect(count('Mix')).toBe(10);
  });

  it('knows the old starter titles, to update a course saved before', () => {
    expect(LEGACY_STARTER_TITLES).toEqual([
      'Pen: order the commands', 'Pen: predict the drawing', 'Variables and nested loops', 'Clones and coordinates',
      'Lists and random numbers', 'List items and conditions', 'Signals and timing (LEGO-style)',
      'Loops and clones (Scratch-style)', 'Text handling',
    ]);
  });
});

describe('updating a starter course saved with the old sections', () => {
  const legacy = LEGACY_STARTER_TITLES.map((title, i) => ({ id: `s${i + 1}`, title }));

  it('gives s1-s9 the concept titles in order, and keeps the owner\'s own sections after them', () => {
    expect(updatedStarterSections(legacy)).toEqual(STARTER_SECTIONS);
    const extra = { id: 's10', title: 'Extra' };
    expect(updatedStarterSections([...legacy, extra])).toEqual([...STARTER_SECTIONS, extra]);
    // Reordered by the owner: still all of s1-s9 in concept order, then the rest in their order.
    const mixed = [legacy[8]!, extra, ...legacy.slice(0, 8), { id: 'own', title: 'Own' }];
    expect(updatedStarterSections(mixed)).toEqual([...STARTER_SECTIONS, extra, { id: 'own', title: 'Own' }]);
  });

  it('never makes the list shorter, so the rules allow it in place', () => {
    for (const saved of [legacy, [...legacy, { id: 'x', title: 'X' }], legacy.slice(0, 5)]) {
      expect(updatedStarterSections(saved)!.length).toBeGreaterThanOrEqual(saved.length);
    }
  });

  it('leaves an up-to-date course, or one the owner renamed, as it is', () => {
    expect(updatedStarterSections(STARTER_SECTIONS)).toBeNull();
    expect(updatedStarterSections([...STARTER_SECTIONS, { id: 's10', title: 'Extra' }])).toBeNull();
    expect(updatedStarterSections(legacy.map((s) => ({ ...s, title: `My ${s.title}` })))).toBeNull();
    // One section still has its old title: the course was saved before, so it is updated.
    expect(updatedStarterSections([...STARTER_SECTIONS.slice(0, 8), legacy[8]!])).toEqual(STARTER_SECTIONS);
  });

  it('the note says what changed in short sentences', () => {
    expect(starterNote({ updated: [], questionsToCheck: 0 })).toBe('The starter courses are ready.');
    expect(starterNote({ updated: ['221', '212'], questionsToCheck: 0 })).toBe(
      'The starter courses are ready. Their sections now follow the exam concepts.');
    expect(starterNote({ updated: ['221'], questionsToCheck: 1 })).toBe(
      'The starter courses are ready. Their sections now follow the exam concepts. '
      + '1 teacher question was in the old sections. Ask its author to check its section.');
    expect(starterNote({ updated: ['221'], questionsToCheck: 3 })).toContain('3 teacher questions were in the old sections. Ask their authors to check their sections.');
  });
});
