// The optional class name / student ID a student may add when starting a try. Only the quiz's
// teacher ever sees it: the quiz server stores it in `attemptIdentities`, which students cannot
// read (firestore.rules). This file is the one place that checks it: the start page, the device
// store and the quiz server (functions/src/payload.ts) all use it, so they agree exactly.

/** Longest class name / student ID, in characters (code points) after trimming. */
export const STUDENT_ID_MAX = 40;

/** Shown when the ID is too long. A plain sentence the start page can show as it is. */
export const STUDENT_ID_TOO_LONG = `Your class name / student ID is too long. Use ${STUDENT_ID_MAX} characters or fewer.`;
/** Shown when the ID has a character that cannot be used (or is not text at all). */
export const STUDENT_ID_BAD_CHARS = 'Your class name / student ID has a character that cannot be used. Type it again, or leave it empty.';

export type StudentIdResult = { ok: true; studentId?: string } | { ok: false; message: string };

// Control characters (C0 and C1, including tab and newline inside the text) and lone surrogates,
// which cannot be stored or shown safely. Ordinary spaces inside the text are fine.
const isControl = (cp: number): boolean => cp < 0x20 || (cp >= 0x7f && cp <= 0x9f) || (cp >= 0xd800 && cp <= 0xdfff);

// Hidden and direction-changing characters: zero-width and bidi controls (Unicode Cf), the byte
// order mark, and line/paragraph separators (Zl/Zp). They draw as nothing or reorder the text
// around them, so one student's ID could be made to look like another's. Letters, marks, numbers,
// spaces and hyphens in any script stay allowed.
const HIDDEN_RANGES: readonly (readonly [number, number])[] = [
  [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x2064], [0x2066, 0x2069], [0xfeff, 0xfeff],
];
const badChar = (cp: number): boolean =>
  isControl(cp) || HIDDEN_RANGES.some(([lo, hi]) => cp >= lo && cp <= hi);

/**
 * Checks an optional class name / student ID from the page or a request. Missing, empty and
 * spaces-only all mean "not provided". Anything else is trimmed, then must be 1-40 characters
 * with no control or hidden characters. An invalid ID is refused, never silently dropped, so the student
 * can fix it and no ID is lost without them knowing.
 */
export function cleanStudentId(raw: unknown): StudentIdResult {
  if (raw === undefined) return { ok: true };
  if (typeof raw !== 'string') return { ok: false, message: STUDENT_ID_BAD_CHARS };
  const studentId = raw.trim();
  if (studentId === '') return { ok: true };
  if ([...studentId].length > STUDENT_ID_MAX) return { ok: false, message: STUDENT_ID_TOO_LONG };
  for (const ch of studentId) if (badChar(ch.codePointAt(0)!)) return { ok: false, message: STUDENT_ID_BAD_CHARS };
  return { ok: true, studentId };
}

/** A student ID as stored (on the device or in the database): already trimmed and valid. */
export function isStoredStudentId(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const r = cleanStudentId(v);
  return r.ok && r.studentId === v;
}
