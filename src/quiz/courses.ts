import { CONCEPTS, type ConceptId } from './concepts';

export type Course = { id: string; name: string; active: boolean; sections: { id: string; title: string }[] };

/**
 * The 9 starter sections: the exam concepts in exam order (CONCEPTS gives the titles). The IDs stay s1 to s9,
 * because saved courses, questions and quiz links already use them; s1 is the first concept, s9 the last.
 */
export const STARTER_SECTIONS: readonly { id: string; title: string }[] = CONCEPTS.map((c, i) => ({ id: `s${i + 1}`, title: c.title }));

/** The starter section of a concept. Built-in questions go to the section of their concept (TEMPLATE_CONCEPT). */
export function starterSectionOf(concept: ConceptId): string {
  return `s${CONCEPTS.findIndex((c) => c.id === concept) + 1}`;
}

/** The titles of s1 to s9 before the sections followed the exam concepts. Used to update a course saved then. */
export const LEGACY_STARTER_TITLES: readonly string[] = [
  'Pen: order the commands',
  'Pen: predict the drawing',
  'Variables and nested loops',
  'Clones and coordinates',
  'Lists and random numbers',
  'List items and conditions',
  'Signals and timing (LEGO-style)',
  'Loops and clones (Scratch-style)',
  'Text handling',
];

const sections = (): Course['sections'] => STARTER_SECTIONS.map((s) => ({ ...s }));

/** Both courses have the same 9 sections and the same questions. */
export const STARTER_COURSES: readonly Course[] = [
  { id: '221', name: '221 - Blox Advanced fast', active: true, sections: sections() },
  { id: '212', name: '212 - Blox Advanced normal 2', active: true, sections: sections() },
];
