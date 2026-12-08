import type { PenCommand, Segment } from './types';

const clean = (n: number, places: number): number => {
  const f = 10 ** places;
  const r = Math.round(n * f) / f;
  return r === 0 ? 0 : r; // turns -0 into 0
};

export type PenState = { segments: Segment[]; x: number; y: number; heading: number; down: boolean };

/** Runs the commands. Starts at (0, 0), facing up (0 degrees), pen up. */
export function runPenState(commands: readonly PenCommand[]): PenState {
  let x = 0;
  let y = 0;
  let heading = 0;
  let down = false;
  const segments: Segment[] = [];
  for (const c of commands) {
    if (!('amount' in c)) down = c.op === 'down';
    else if (c.op === 'right') heading += c.amount;
    else if (c.op === 'left') heading -= c.amount;
    else {
      const rad = (heading * Math.PI) / 180;
      const nx = clean(x + c.amount * Math.sin(rad), 9);
      const ny = clean(y + c.amount * Math.cos(rad), 9);
      if (down && (nx !== x || ny !== y)) segments.push({ x1: x, y1: y, x2: nx, y2: ny });
      x = nx;
      y = ny;
    }
  }
  return { segments, x, y, heading, down };
}

export function runPen(commands: readonly PenCommand[]): Segment[] {
  return runPenState(commands).segments;
}

type Pt = [number, number];
type Line = { a: Pt; b: Pt };

const EPS = 1e-5;
const cmpPt = (p: Pt, q: Pt): number => p[0] - q[0] || p[1] - q[1];

/**
 * A text form of a drawing. Line direction, order and splitting do not matter:
 * lines on the same straight line that touch or overlap are joined.
 */
export function normalDrawing(segments: readonly Segment[]): string {
  const lines: Line[] = [];
  for (const s of segments) {
    const p: Pt = [clean(s.x1, 6), clean(s.y1, 6)];
    const q: Pt = [clean(s.x2, 6), clean(s.y2, 6)];
    const c = cmpPt(p, q);
    if (c === 0) continue; // a dot is not a line
    lines.push(c < 0 ? { a: p, b: q } : { a: q, b: p });
  }
  lines.sort((m, n) => cmpPt(m.a, n.a) || cmpPt(m.b, n.b));

  type Group = { origin: Pt; d: Pt; items: Line[] };
  const groups: Group[] = [];
  for (const line of lines) {
    const dx = line.b[0] - line.a[0];
    const dy = line.b[1] - line.a[1];
    const len = Math.hypot(dx, dy);
    const d: Pt = [dx / len, dy / len];
    const group = groups.find(
      (g) =>
        Math.abs(g.d[0] * d[1] - g.d[1] * d[0]) < EPS &&
        Math.abs((line.a[0] - g.origin[0]) * g.d[1] - (line.a[1] - g.origin[1]) * g.d[0]) < EPS,
    );
    if (group) group.items.push(line);
    else groups.push({ origin: line.a, d, items: [line] });
  }

  const merged: Line[] = [];
  for (const g of groups) {
    const t = (p: Pt): number => (p[0] - g.origin[0]) * g.d[0] + (p[1] - g.origin[1]) * g.d[1];
    const sorted = g.items.map((l) => ({ ...l, ta: t(l.a), tb: t(l.b) })).sort((m, n) => m.ta - n.ta);
    let cur = sorted[0]!;
    for (const next of sorted.slice(1)) {
      if (next.ta <= cur.tb + EPS) {
        if (next.tb > cur.tb) cur = { ...cur, b: next.b, tb: next.tb };
      } else {
        merged.push({ a: cur.a, b: cur.b });
        cur = next;
      }
    }
    merged.push({ a: cur.a, b: cur.b });
  }
  merged.sort((m, n) => cmpPt(m.a, n.a) || cmpPt(m.b, n.b));
  return merged.map((l) => `${l.a[0]},${l.a[1]},${l.b[0]},${l.b[1]}`).join('|');
}

export function sameDrawing(a: readonly Segment[], b: readonly Segment[]): boolean {
  return normalDrawing(a) === normalDrawing(b);
}
