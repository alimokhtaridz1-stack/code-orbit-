import type { CodeDisplay, CodeNode, RangeRule, Template } from '../quiz/types';

/** The related lessons for each catalogue group (the number of the type, like 3 for 3A-3C), from the question catalogue. */
const LESSONS: Record<string, string> = {
  1: '221 L1; 212 L1',
  2: '221 L1; 212 L1',
  3: '221 L16 (nested loops); 212 comes from the exam style',
  4: '221 L9; 212 L4',
  5: '221 L9-12; 212 L4-7',
  6: '221 L12; 212 L15-16',
  7: '221 L2-3; 212 L2-3 (signals only)',
  8: '221 L4-5; 212 L2-4 (clones only)',
  9: '221 L9 and L14-15; 212 L9-14',
  10: 'Exam concept: Start (no lesson link yet)',
  11: 'Exam concept: Signals and cloning (no lesson link yet)',
  12: 'Inspired by the 221 lesson quizzes (L4, L8, L12, L16) and 212 L4',
};

/** The group number of a type: 3 for 3A, 10 for 10A. */
const groupOf = (id: string): string => String(Number.parseInt(id, 10));

/** The sources of the Mix types of 312, by section (M1 ... M9), from the 312 question catalogue. */
const MIX_SOURCES: Record<string, string> = {
  1: 'Mix practice exam Q1; 312 quizzes; 311 quizzes 1/4-2/4',
  2: 'Mix practice exam Q2 and Q5; 312 quiz 1/4; 311 quizzes',
  3: 'Mix practice exam Q10; 312 quizzes 1/4-4/4; 312 L1 and L9',
  4: 'Mix practice exam Q8; 312 quizzes; 311 quiz 3/4',
  5: 'Mix practice exam Q3; 312 L3 and L6; 312 quizzes 1/4-2/4',
  6: 'Mix practice exam Q4; 312 L4-5; 312 quizzes 1/4-2/4',
  7: '312 L10 (linear search); 312 quizzes 3/4-4/4',
  8: 'Mix practice exam Q7 and Q9; 312 L12-14; 312 quizzes 3/4-4/4',
  9: '312 L2 (physics); 312 quizzes 1/4-4/4; 311 quizzes 3/4-4/4',
};

/** The sources of the Python types of 431, by section (P1 ... P8), from the 431 question catalogue. */
const PY_SOURCES: Record<string, string> = {
  1: '431 L1-L3, L10 and L14; 431 quiz 1/4',
  2: '431 L2-L4 and L15; 431 quizzes 1/4-2/4; Python practice exam Q8',
  3: '431 L3-L4 and L8; 431 quiz 2/4; Python practice exam Q7',
  4: '431 L5, L8 and L10; 431 quizzes 2/4-3/4',
  5: '431 L7 and L11; 431 quiz 3/4',
  6: '431 L6 and L12; 431 quizzes 3/4-4/4; Python practice exam Q1',
  7: '431 L6-L7, L10 and L12-L14; 431 quiz 4/4',
  8: '431 L8, L10, L11 and L14 (turtle and puzzles)',
};

export const lessonsFor = (t: Template): string => {
  if (t.id.startsWith('M')) return MIX_SOURCES[t.id[1]!] ?? 'None';
  if (/^P[1-8]/.test(t.id)) return PY_SOURCES[t.id[1]!] ?? 'None';
  return t.id === '9D' || t.id === '9H' ? '221 L9 joins text; 212 L14 builds text in a loop' : LESSONS[groupOf(t.id)] ?? 'None';
};

export function rangeText({ label, min, max, step }: RangeRule): string {
  return `${label}: ${min} to ${max}${step === 1 ? '' : `, in steps of ${step}`}`;
}

/** Wording that was not seen in official material. Broadcast, When I Receive, key pressed, add to list and increment X position were seen in the lesson quizzes. */
const UNSEEN_WORDING = [
  { pattern: /^if -?\d+ < value of \w+ then$/, shown: 'if 3 < value of number then' },
  { pattern: / mod /, shown: 'if 12 mod 3 = 0 then' },
  // The 312 quiz showed "define list variable with array of 4 6 min -2"; the list's own name in that slot is not seen.
  { pattern: /^define list (?!variable )\w+ with array of/, shown: 'define list list1 with array of 4 7 9' },
  { pattern: /^repeat until /, shown: 'repeat until counter < 2' },
];

const texts = (nodes: CodeNode[]): string[] =>
  nodes.flatMap((node) => (node.kind === 'block' ? [node.text] : [node.text, ...texts(node.body)]));

/** The unseen wordings that this code uses. */
export function wordingToCheck(code: CodeDisplay | undefined): string[] {
  const all = code ? code.scripts.flatMap(texts) : [];
  return UNSEEN_WORDING.filter((w) => all.some((text) => w.pattern.test(text))).map((w) => w.shown);
}
