import type { ComponentChildren } from 'preact';

const RIGHT_TO_LEFT =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}]/u;
/** Words, numbers and symbols that are written from left to right, with the spaces between them. */
const LTR_RUN = /[\x21-\x7e]+(?: +[\x21-\x7e]+)*/g;
const PAIRS = ['()', '[]', '{}', '""', "''"];

/** Is the bracket or quote at this place missing its other half? */
function isAlone(part: string, at: number): boolean {
  const mark = part.charAt(at);
  const pair = PAIRS.find((p) => p.includes(mark));
  if (!pair) return false;
  const other = mark === pair[0] ? pair[1]! : pair[0]!;
  return !(part.slice(0, at) + part.slice(at + 1)).includes(other);
}

/** Where the code or number in a run starts and ends, without sentence marks or lone brackets. */
function trimRun(run: string): [number, number] {
  let start = 0;
  let end = run.length;
  while (start < end) {
    const part = run.slice(start, end);
    if (/[\s.,:;!?]$/.test(part) || isAlone(part, part.length - 1)) end--;
    else if (/^[\s,:;!?]/.test(part) || isAlone(part, 0)) start++;
    else break;
  }
  return [start, end];
}

/**
 * Text as plain text, for an element with dir="auto". In right-to-left text, code and numbers such
 * as -5 or x < 3 get their own left-to-right part. The text itself does not change.
 */
export function plainText(text: string): ComponentChildren {
  const firstLetter = text.match(/\p{L}/u)?.[0];
  if (!firstLetter || !RIGHT_TO_LEFT.test(firstLetter)) return text;
  const parts: ComponentChildren[] = [];
  let at = 0;
  for (const match of text.matchAll(LTR_RUN)) {
    const [start, end] = trimRun(match[0]);
    if (!/[A-Za-z0-9]/.test(match[0].slice(start, end))) continue;
    parts.push(text.slice(at, match.index + start));
    parts.push(<bdi key={match.index} dir="ltr">{match[0].slice(start, end)}</bdi>);
    at = match.index + end;
  }
  parts.push(text.slice(at));
  return parts;
}
