import type { Attempt } from '../data/schema';
import type { QuizContent } from '../quiz/content';

/** Identifies a quiz's question copy, so a try saved on the device for other content is never trusted. */
export function contentVersion(quiz: { id: string; content: QuizContent }): string {
  const text = JSON.stringify(quiz.content);
  let h = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${quiz.id}:${text.length}:${h.toString(16)}`;
}

/** True when a saved attempt has exactly the quiz's questions, each once and in its own section. */
export function fitsContent(attempt: Attempt, content: QuizContent): boolean {
  const sectionOf = new Map<string, string>();
  for (const s of content.sections) for (const q of s.questions) sectionOf.set(q.id, s.id);
  const ids = new Set(attempt.questions.map((q) => q.questionId));
  return ids.size === sectionOf.size && attempt.questions.length === sectionOf.size &&
    attempt.questions.every((q) => sectionOf.get(q.questionId) === q.sectionId);
}
