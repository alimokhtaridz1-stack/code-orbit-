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
};

/** The group number of a type: 3 for 3A, 10 for 10A. */
const groupOf = (id: string): string => String(Number.parseInt(id, 10));

export const lessonsFor = (t: Template): string =>
  t.id === '9D' || t.id === '9H' ? '221 L9 joins text; 212 L14 builds text in a loop' : LESSONS[groupOf(t.id)] ?? 'None';

export function rangeText({ label, min, max, step }: RangeRule): string {
  return `${label}: ${min} to ${max}${step === 1 ? '' : `, in steps of ${step}`}`;
}

/** Wording that was not seen in official material. See the block wording notes. */
const UNSEEN_WORDING = [
  { pattern: /^increment X position by:/, shown: 'increment X position by: ...' },
  { pattern: /^if -?\d+ < value of \w+ then$/, shown: 'if 3 < value of number then' },
  { pattern: /^When key \w+ pressed$/, shown: 'When key space pressed' },
  { pattern: /^send signal \w+$/, shown: 'send signal go' },
  { pattern: /^When I receive signal \w+$/, shown: 'When I receive signal go' },
  { pattern: /^add -?\d+ to myList as last$/, shown: 'add 5 to myList as last' },
];

const texts = (nodes: CodeNode[]): string[] =>
  nodes.flatMap((node) => (node.kind === 'block' ? [node.text] : [node.text, ...texts(node.body)]));

/** The unseen wordings that this code uses. */
export function wordingToCheck(code: CodeDisplay | undefined): string[] {
  const all = code ? code.scripts.flatMap(texts) : [];
  return UNSEEN_WORDING.filter((w) => all.some((text) => w.pattern.test(text))).map((w) => w.shown);
}
