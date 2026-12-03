import type { Segment } from '../quiz/types';
import { GRID, type ViewBox } from './drawings';

export type DrawingProps = {
  segments: Segment[]; // y goes up, as in the quiz
  viewBox: ViewBox; // the same for every drawing in a question
  label: string; // the text version
};

/** Grid lines through (0, 0) and every 10 steps from it. Every fifth line is stronger. */
function gridPaths({ x, y, width, height }: ViewBox): { minor: string; major: string } {
  let minor = '';
  let major = '';
  for (let gx = Math.ceil(x / GRID) * GRID; gx <= x + width; gx += GRID) {
    if (gx % (GRID * 5) === 0) major += `M${gx} ${y}v${height}`;
    else minor += `M${gx} ${y}v${height}`;
  }
  for (let gy = Math.ceil(y / GRID) * GRID; gy <= y + height; gy += GRID) {
    if (gy % (GRID * 5) === 0) major += `M${x} ${gy}h${width}`;
    else minor += `M${x} ${gy}h${width}`;
  }
  return { minor, major };
}

/** A pen drawing. y goes down in SVG, so every y changes sign. The dot marks the start at (0, 0). */
export function Drawing({ segments, viewBox, label }: DrawingProps) {
  const { x, y, width, height } = viewBox;
  const grid = gridPaths(viewBox);
  return (
    <svg class="drawing" viewBox={`${x} ${y} ${width} ${height}`} role="img" aria-label={label}>
      <path class="grid-lines" d={grid.minor} />
      <path class="grid-lines-major" d={grid.major} />
      {segments.map((s, i) => (
        <line key={i} class="pen-line" x1={s.x1} y1={0 - s.y1} x2={s.x2} y2={0 - s.y2} />
      ))}
      <circle class="start-dot" cx="0" cy="0" r={width * 0.028} />
    </svg>
  );
}
