// The starter courses (221, 212, 312, ...) live in the code (src/quiz/courses.ts). This makes sure each one also
// exists in Firestore, so every teacher can pick it and save questions in it, without the owner opening a page
// or pressing a button first. It CREATES a missing course, and only ADDS a section that is new in the code to a
// saved one: the owner's own edits (name, section titles and order, own sections, turned off) always stay. Runs with the Admin SDK (rules do not apply), from the
// callable addStarterCourses (any approved teacher or the owner, on opening the teacher pages) and from the
// daily cleanup job.
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { STARTER_COURSES } from '../../src/quiz/courses';

/** gRPC ALREADY_EXISTS: another call created the course at the same time. */
const ALREADY_EXISTS = 6;

/** The most sections a course may have (firestore.rules validCourse). */
const MAX_SECTIONS = 20;

/**
 * The saved sections plus any section of the code's course that the saved course does not have yet (by ID), added
 * at the end. Null when nothing is missing. The owner's titles, order and own sections stay as they are.
 */
export function withNewSections(saved: unknown, code: readonly { id: string; title: string }[]): { id: string; title: string }[] | null {
  if (!Array.isArray(saved)) return null;
  const have = new Set(saved.map((x: { id?: unknown }) => String(x?.id)));
  const missing = code.filter((c) => !have.has(c.id));
  if (missing.length === 0 || saved.length + missing.length > MAX_SECTIONS) return null;
  return [...saved.map((x: { id: unknown; title: unknown }) => ({ id: String(x.id), title: String(x.title) })), ...missing.map((c) => ({ id: c.id, title: c.title }))];
}

/**
 * Creates the starter courses that are missing, and adds to a saved starter course any section that is new in the
 * code (so built-in questions in it can be used). Answers the IDs of the courses it created and of those it extended.
 */
export async function addMissingStarterCourses(db: Firestore): Promise<string[]>;
export async function addMissingStarterCourses(db: Firestore, o: { report: true }): Promise<{ added: string[]; extended: string[] }>;
export async function addMissingStarterCourses(db: Firestore, o?: { report: true }): Promise<string[] | { added: string[]; extended: string[] }> {
  const refs = STARTER_COURSES.map((c) => db.collection('courses').doc(c.id));
  const snaps = await db.getAll(...refs);
  const added: string[] = [];
  const extended: string[] = [];
  for (const [i, c] of STARTER_COURSES.entries()) {
    const ref = refs[i]!;
    if (snaps[i]!.exists) {
      if (!withNewSections(snaps[i]!.get('sections'), c.sections)) continue;
      // In a transaction, so an owner's edit at the same moment is read again, never overwritten.
      const changed = await db.runTransaction(async (tx) => {
        const now = await tx.get(ref);
        const sections = now.exists ? withNewSections(now.get('sections'), c.sections) : null;
        if (!sections) return false;
        tx.update(ref, { sections, updatedAt: FieldValue.serverTimestamp() });
        return true;
      });
      if (changed) extended.push(c.id);
      continue;
    }
    try {
      await ref.create({
        name: c.name, sections: c.sections.map((s) => ({ id: s.id, title: s.title })), active: c.active,
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      added.push(c.id);
    } catch (e) {
      if ((e as { code?: unknown })?.code !== ALREADY_EXISTS) throw e;
    }
  }
  return o?.report ? { added, extended } : added;
}

/** May this account ask for the starter courses: an approved teacher or the owner, not removed. */
export async function mayAddStarters(db: Firestore, uid: string): Promise<boolean> {
  const [teacher, owner, removed] = await db.getAll(
    db.collection('teachers').doc(uid), db.collection('owners').doc(uid), db.collection('removedTeachers').doc(uid));
  return (teacher!.exists || owner!.exists) && !removed!.exists;
}
