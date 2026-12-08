// The shared question bank: every saved question and the built-in ones, grouped by course and section.
// No Firebase here, so the Questions page and the quiz link question picker (Task 14) can share it.
import { builtInQuestions, type QuestionDef } from '../quiz/content';
import { textLength, validateQuestion } from '../quiz/validate';
import type { Course } from '../quiz/courses';
import type { SavedQuestion } from './teacher';

/** Shown for a teacher whose account has no name. */
export const NO_NAME = 'A teacher';
/** The label of the built-in questions, in place of a teacher's name. */
export const BUILT_IN_LABEL = 'Built-in';
const NAME_MAX = 80;
/** The title of a section a question is in that its course does not have. Section IDs are never shown. */
export const UNKNOWN_SECTION = 'Section not in this course';

/**
 * A teacher's name as plain text: control characters made spaces, spaces joined, at most 80 UTF-16 code units (so
 * also at most 80 characters for the rules), never cut inside a character. Empty if nothing visible is left.
 */
export function cleanName(name: unknown): string {
  if (typeof name !== 'string') return '';
  const out: string[] = [];
  let size = 0;
  for (const ch of name.replace(/[\x00-\x1F\x7F]/g, ' ').replace(/\s+/g, ' ').trim()) {
    if (size + ch.length > NAME_MAX) break;
    out.push(ch);
    size += ch.length;
  }
  return out.join('').trim();
}

/** The name saved with a question: the teacher's name, cleaned (cleanName), or "A teacher" if it is empty. */
export function authorName(name: unknown): string {
  return cleanName(name) || NO_NAME;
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
 * Questions of a course or section that is not known come last: a course named by its ID, a section as
 * UNKNOWN_SECTION.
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
    if (!section) course.sections.push(section = { id: q.question.sectionId, title: UNKNOWN_SECTION, questions: [] });
    section.questions.push(q);
  }
  return out
    .map((c) => ({ ...c, sections: c.sections.filter((s) => s.questions.length > 0) }))
    .filter((c) => c.sections.length > 0);
}

/**
 * A saved question of a type or type version this version of the site does not have (saved by a newer site).
 * The link picker shows it with a warning and never puts it in a new link.
 */
export type UnsupportedQuestion = { id: string; teacherId: string; teacherName: string; courseId: string; sectionId: string; title: string };

/**
 * The title of a saved question that fails only because its type or type version is unknown here, or null for a
 * valid question or one that is broken in another way (those stay hidden, as before). Errors that follow from the
 * unknown type (its parameters or answer fields cannot be checked) do not count.
 */
export function unsupportedQuestion(raw: unknown): { title: string } | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const q = raw as { kind?: unknown; title?: unknown };
  if (typeof q.title !== 'string' || textLength(q.title) < 1 || textLength(q.title) > 80) return null;
  const errors = validateQuestion(raw).map((e) => e.path);
  const head = (path: string) => path === 'id' || path === 'sectionId' || path === 'title';
  if (errors.some(head)) return null;
  let unknown: (path: string) => boolean;
  let follows: (path: string) => boolean;
  if (q.kind === 'generated') {
    unknown = (path) => path === 'templateId' || path === 'templateVersion';
    follows = (path) => path.startsWith('parameters');
  } else if (q.kind === 'fixed') {
    unknown = (path) => path === 'fixed.answerType';
    follows = (path) => path.startsWith('fixed.') && !/^fixed\.(prompt|explanation|picture)/.test(path);
  } else {
    unknown = (path) => path === 'kind';
    follows = () => true;
  }
  if (!errors.some(unknown) || !errors.every((path) => unknown(path) || follows(path))) return null;
  return { title: q.title.trim() };
}
