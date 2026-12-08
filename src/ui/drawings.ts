import { normalDrawing } from '../quiz/pen';
import type { Segment } from '../quiz/types';

/** SVG units: 1 unit is 1 step, and y goes down. */
export type ViewBox = { x: number; y: number; width: number; height: number };

/** Each small square of the background grid is this many steps wide. */
export const GRID = 10;

/** One square view box that fits every drawing and the start point, with a margin. */
export function sharedViewBox(drawings: readonly (readonly Segment[])[]): ViewBox {
  const xs = [0];
  const ys = [0];
  for (const s of drawings.flat()) {
    xs.push(s.x1, s.x2);
    ys.push(-s.y1, -s.y2);
  }
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  const longest = Math.max(right - left, bottom - top, 4 * GRID);
  const size = Math.ceil(longest * 1.2);
  return { x: (left + right - size) / 2, y: (top + bottom - size) / 2, width: size, height: size };
}

const round = (n: string): string => String(Math.round(Number(n) * 10) / 10 + 0);

/** Says where each line is. It uses only the shape, so it never shows which choice is right. */
export function describeDrawing(segments: readonly Segment[]): string {
  const lines = normalDrawing(segments).split('|').filter((line) => line !== '');
  if (lines.length === 0) return 'No lines.';
  const each = lines.map((line, i) => {
    const [x1, y1, x2, y2] = line.split(',').map(round);
    return `Line ${i + 1} joins (${x1}, ${y1}) and (${x2}, ${y2}).`;
  });
  return `${lines.length} ${lines.length === 1 ? 'line' : 'lines'}. ${each.join(' ')}`;
}
