import type { Course } from './courses';
import { defaultParameters, TEMPLATES } from './templates/registry';
import {
  normalizeQuestion, LIMITS, utf8Bytes, validateContent,
  type FieldError, type QuestionDef, type QuizContent,
} from './validate';

export type { FieldError, FixedContent, QuestionDef, QuizContent } from './validate';

/** Thrown when a saved quiz copy is not valid. `errors` says what is wrong. */
export class InvalidContentError extends Error {
  readonly errors: FieldError[];
  constructor(errors: FieldError[]) {
    super(`The quiz copy is not valid. ${errors.slice(0, 3).map((e) => `${e.path || "quiz"}: ${e.message}`).join(" ")}`);
    this.name = 'InvalidContentError';
    this.errors = errors;
  }
}

/** For a quiz saved by a newer version of the site, with a question type or copy version this site does not have. */
export const UNSUPPORTED_MESSAGE = 'This quiz uses a question type that this site does not support. Ask your teacher for a new link.';

/** True when a copy is refused only because it was saved by a newer version (see UNSUPPORTED_MESSAGE). */
export const isVersionError = (e: InvalidContentError): boolean =>
  e.errors.some((x) => x.path === 'version' || x.path.endsWith('templateVersion') || x.path.endsWith('templateId'));

/** The 28 built-in questions. Courses 221 and 212 have them. Other courses have none. */
export function builtInQuestions(courseId: string): QuestionDef[] {
  if (courseId !== '221' && courseId !== '212') return [];
  return TEMPLATES.map((t) => ({
    kind: 'generated', id: `builtin-${t.id}-v1`, sectionId: t.sectionId, title: t.title,
    templateId: t.id, templateVersion: t.version, parameters: defaultParameters(t),
  }));
}

/**
 * Makes a fixed copy: a deep copy in course section order, without empty sections.
 * Each section keeps the order the teacher chose. Does not check limits: use validateContent for that.
 */
export function buildContent(course: Course, chosen: QuestionDef[]): QuizContent {
  const known = new Set(course.sections.map((s) => s.id));
  for (const q of chosen) {
    if (!known.has(q.sectionId)) {
      throw new Error(`The question "${q.title}" is in section "${q.sectionId}", which is not in this course. Choose another question.`);
    }
  }
  const sections = course.sections
    .map((s) => ({
      id: s.id,
      title: s.title.trim(),
      questions: chosen.filter((q) => q.sectionId === s.id).map(normalizeQuestion),
    }))
    .filter((s) => s.questions.length > 0);
  return { version: 1, courseId: course.id, courseName: course.name.trim(), sections };
}

/** Checks the copy, then turns it into text to save. Throws InvalidContentError if it is not valid. */
export function encodeContent(c: QuizContent): string {
  const errors = validateContent(c);
  if (errors.length > 0) throw new InvalidContentError(errors);
  const json = JSON.stringify({
    version: 1,
    courseId: c.courseId,
    courseName: c.courseName.trim(),
    sections: c.sections.map((s) => ({ id: s.id, title: s.title.trim(), questions: s.questions.map(normalizeQuestion) })),
  } satisfies QuizContent);
  if (utf8Bytes(json) >= LIMITS.maxBytes) {
    throw new InvalidContentError([{ path: 'sections', message: 'The quiz is too big to save. Choose fewer or shorter questions.' }]);
  }
  return json;
}

/** Reads a saved copy. Returns only valid content. Throws InvalidContentError otherwise. */
export function decodeContent(json: string): QuizContent {
  if (typeof json !== 'string') throw new InvalidContentError([{ path: '', message: 'The saved quiz is not text.' }]);
  if (utf8Bytes(json) >= LIMITS.maxBytes) {
    throw new InvalidContentError([{ path: '', message: 'The saved quiz is too big.' }]);
  }
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new InvalidContentError([{ path: '', message: 'The saved quiz is not readable.' }]);
  }
  const errors = validateContent(data);
  if (errors.length > 0) throw new InvalidContentError(errors);
  const c = data as QuizContent;
  return {
    version: 1,
    courseId: c.courseId,
    courseName: c.courseName.trim(),
    sections: c.sections.map((s) => ({ id: s.id, title: s.title.trim(), questions: s.questions.map(normalizeQuestion) })),
  };
}

export function contentSummary(c: QuizContent): { questionCount: number; sectionIds: string[]; sectionCounts: Record<string, number> } {
  const sectionCounts: Record<string, number> = {};
  let questionCount = 0;
  for (const s of c.sections) {
    sectionCounts[s.id] = s.questions.length;
    questionCount += s.questions.length;
  }
  return { questionCount, sectionIds: c.sections.map((s) => s.id), sectionCounts };
}
