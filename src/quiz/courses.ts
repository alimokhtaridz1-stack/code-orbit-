import { CONCEPTS, MIX_CONCEPTS, PY_CONCEPTS, type ConceptId } from './concepts';

export type Course = { id: string; name: string; active: boolean; sections: { id: string; title: string }[] };

/**
 * The 9 starter sections: the exam concepts in exam order (CONCEPTS gives the titles). The IDs stay s1 to s9,
 * because saved courses, questions and quiz links already use them; s1 is the first concept, s9 the last.
 */
export const STARTER_SECTIONS: readonly { id: string; title: string }[] = CONCEPTS.map((c, i) => ({ id: `s${i + 1}`, title: c.title }));

/** The 9 sections of the Mix course 312, in its concept order. IDs m1 to m9, so they never clash with s1 to s9. */
export const MIX_SECTIONS: readonly { id: string; title: string }[] = MIX_CONCEPTS.map((c, i) => ({ id: `m${i + 1}`, title: c.title }));

/** The 8 sections of the Python course 431, in its concept order. IDs p1 to p8, so they never clash with s1-s9 or m1-m9. */
export const PY_SECTIONS: readonly { id: string; title: string }[] = PY_CONCEPTS.map((c, i) => ({ id: `p${i + 1}`, title: c.title }));

/** The starter section of a concept. Built-in questions go to the section of their concept (TEMPLATE_CONCEPT). */
export function starterSectionOf(concept: ConceptId): string {
  const mix = MIX_CONCEPTS.findIndex((c) => c.id === concept);
  if (mix >= 0) return `m${mix + 1}`;
  const py = PY_CONCEPTS.findIndex((c) => c.id === concept);
  if (py >= 0) return `p${py + 1}`;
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

/**
 * The sections of a starter course saved before the sections followed the concepts, brought up to date: s1-s9 get
 * the concept titles, in concept order, and the owner's own sections stay after them in their order. The list
 * never gets shorter, so the rules allow the change in place. Null when nothing is to change: no section s1-s9
 * still has its old title (the course is up to date, or the owner renamed the sections).
 */
export function updatedStarterSections(saved: readonly { id: string; title: string }[]): Course['sections'] | null {
  const old = saved.some((s) => /^s[1-9]$/.test(s.id) && LEGACY_STARTER_TITLES[Number(s.id.slice(1)) - 1] === s.title);
  if (!old) return null;
  const starter = new Set(STARTER_SECTIONS.map((s) => s.id));
  return [...STARTER_SECTIONS.map((s) => ({ ...s })), ...saved.filter((s) => !starter.has(s.id)).map((s) => ({ id: s.id, title: s.title }))];
}

/** What "Add starter courses" did: the courses whose sections were updated, and the teacher questions in them. */
export type StarterReport = { updated: string[]; questionsToCheck: number };

/** The note shown after "Add starter courses". */
export function starterNote(r: StarterReport): string {
  const out = ['The starter courses are ready.'];
  if (r.updated.length > 0) out.push('Their sections now follow the exam concepts.');
  if (r.questionsToCheck === 1) out.push('1 teacher question was in the old sections. Ask its author to check its section.');
  else if (r.questionsToCheck > 1) {
    out.push(`${r.questionsToCheck} teacher questions were in the old sections. Ask their authors to check their sections.`);
  }
  return out.join(' ');
}

const sections = (): Course['sections'] => STARTER_SECTIONS.map((s) => ({ ...s }));

/**
 * 221 and 212 have the same 9 sections and the same Blox questions. 312 has its own 9 sections and Mix questions.
 * 431 has its own 8 sections and Python questions.
 */
export const STARTER_COURSES: readonly Course[] = [
  { id: '221', name: '221 - Blox Advanced fast', active: true, sections: sections() },
  { id: '212', name: '212 - Blox Advanced normal 2', active: true, sections: sections() },
  { id: '312', name: '312 - Mix Advanced', active: true, sections: MIX_SECTIONS.map((s) => ({ ...s })) },
  { id: '431', name: '431 - Python Basic', active: true, sections: PY_SECTIONS.map((s) => ({ ...s })) },
];
