// Pure helpers for the question bank list: title search and showing a built-in question once
// when every course is shown. Tested in tests/unit/questionSearch.test.ts.
import type { BankCourse, BankQuestion } from '../data/bank';
import { titleMatches } from './linkForm';

/** Bank groups showing only the questions whose title matches, without empty sections or courses. */
export function filterBankByTitle(groups: readonly BankCourse[], query: string): BankCourse[] {
  if (query.trim() === '') return groups.map((c) => ({ ...c, sections: c.sections.map((s) => ({ ...s, questions: [...s.questions] })) }));
  return groups
    .map((c) => ({
      ...c,
      sections: c.sections
        .map((s) => ({ ...s, questions: s.questions.filter((q) => titleMatches(q.question.title, query)) }))
        .filter((s) => s.questions.length > 0),
    }))
    .filter((c) => c.sections.length > 0);
}

/** How many questions the groups show. */
export const bankCount = (groups: readonly BankCourse[]): number =>
  groups.reduce((n, c) => n + c.sections.reduce((m, s) => m + s.questions.length, 0), 0);

/**
 * With every course shown, a built-in question belongs to courses 221 and 212 and groupBank lists
 * it in each. This keeps it once, in the first course that has it, and says which courses have it
 * (`coursesById`, course IDs in group order) so the row can show chips such as "221 + 212".
 * Saved questions are never merged: two teachers' questions with one ID cannot exist, and a saved
 * question belongs to one course.
 */
export function dedupeBuiltIns(groups: readonly BankCourse[]): { groups: BankCourse[]; coursesById: Map<string, string[]> } {
  const coursesById = new Map<string, string[]>();
  for (const c of groups) {
    for (const s of c.sections) {
      for (const q of s.questions) {
        if (!q.builtIn) continue;
        const list = coursesById.get(q.id);
        if (list) {
          if (!list.includes(c.id)) list.push(c.id);
        } else coursesById.set(q.id, [c.id]);
      }
    }
  }
  const seen = new Set<string>();
  const keep = (q: BankQuestion): boolean => {
    if (!q.builtIn) return true;
    if (seen.has(q.id)) return false;
    seen.add(q.id);
    return true;
  };
  const out = groups
    .map((c) => ({
      ...c,
      sections: c.sections
        .map((s) => ({ ...s, questions: s.questions.filter(keep) }))
        .filter((s) => s.questions.length > 0),
    }))
    .filter((c) => c.sections.length > 0);
  return { groups: out, coursesById };
}
