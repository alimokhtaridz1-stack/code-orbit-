// The shared question bank: every saved question and the built-in ones, grouped by course and section.
// No Firebase here, so the Questions page and the quiz link question picker (Task 14) can share it.
import { builtInQuestions, type QuestionDef } from '../quiz/content';
import type { Course } from '../quiz/courses';
import type { SavedQuestion } from './teacher';

/** Shown for a teacher whose Google account has no name. */
export const NO_NAME = 'A teacher';
/** The label of the built-in questions, in place of a teacher's name. */
export const BUILT_IN_LABEL = 'Built-in';
const NAME_MAX = 80;

/**
 * The name saved with a question: the teacher's Google name, plain text, control characters made spaces, spaces joined, at most 80 UTF-16
 * code units (so also at most 80 characters for the rules), never cut inside a character.
 */
export function authorName(name: unknown): string {
  if (typeof name !== 'string') return NO_NAME;
  const out: string[] = [];
  let size = 0;
  for (const ch of name.replace(/[\x00-\x1F\x7F]/g, ' ').replace(/\s+/g, ' ').trim()) {
    if (size + ch.length > NAME_MAX) break;
    out.push(ch);
    size += ch.length;
  }
  return out.join('').trim() || NO_NAME;
}

/** One question of the bank. Built-in questions have no teacher and are listed in each course that has them. */
export type BankQuestion = {
  id: string;
  teacherId: string | null;
  teacherName: string;
  courseId: string;
  question: QuestionDef;
  builtIn: boolean;
};
export type BankSection = { id: string; title: string; questions: BankQuestion[] };
export type BankCourse = { id: string; name: string; sections: BankSection[] };
/** `teacherId` keeps one teacher's questions (no built-in ones). */
export type BankFilter = { courseId?: string; sectionId?: string; teacherId?: string };

/** Who added a question, for the "Added by" label. */
export type Author = { kind: 'you' } | { kind: 'builtIn' } | { kind: 'teacher'; name: string };
export function bankAuthor(q: BankQuestion, uid: string): Author {
  if (q.builtIn) return { kind: 'builtIn' };
  return q.teacherId === uid ? { kind: 'you' } : { kind: 'teacher', name: q.teacherName };
}

/**
 * The bank grouped by course (in the order of `courses`), then by section (in course order), without empty
 * groups. In each section the saved questions come first, in the order given, then the built-in ones.
 * Questions of a course or section that is not known come last, named by their ID.
 */
export function groupBank(courses: readonly Course[], saved: readonly SavedQuestion[], filter: BankFilter = {}): BankCourse[] {
  const all: BankQuestion[] = saved.map((s) => ({ ...s, builtIn: false }));
  if (filter.teacherId === undefined) {
    for (const c of courses) {
      for (const q of builtInQuestions(c.id)) all.push({ id: q.id, teacherId: null, teacherName: BUILT_IN_LABEL, courseId: c.id, question: q, builtIn: true });
    }
  }
  const shown = all.filter((q) => (filter.courseId === undefined || q.courseId === filter.courseId)
    && (filter.sectionId === undefined || q.question.sectionId === filter.sectionId)
    && (filter.teacherId === undefined || q.teacherId === filter.teacherId));

  const out: BankCourse[] = courses.map((c) => ({ id: c.id, name: c.name, sections: c.sections.map((s) => ({ id: s.id, title: s.title, questions: [] })) }));
  for (const q of shown) {
    let course = out.find((c) => c.id === q.courseId);
    if (!course) out.push(course = { id: q.courseId, name: q.courseId, sections: [] });
    let section = course.sections.find((s) => s.id === q.question.sectionId);
    if (!section) course.sections.push(section = { id: q.question.sectionId, title: q.question.sectionId, questions: [] });
    section.questions.push(q);
  }
  return out
    .map((c) => ({ ...c, sections: c.sections.filter((s) => s.questions.length > 0) }))
    .filter((c) => c.sections.length > 0);
}
