import type { CSSProperties, TargetedPointerEvent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

type Drag = {
  pointerId: number;
  from: number;
  to: number;
  startY: number; // page position, so scrolling during a drag does not matter
  moved: number;
  tops: number[];
  heights: number[];
};

const EDGE = 48; // this close to the top or bottom of the screen, the page scrolls while dragging
const EDGE_SPEED = 12; // pixels per frame at the very edge

/** Where the dragged item would land after moving this far. It passes another one when its front edge crosses that one's middle. */
function targetFor(d: Drag, moved: number): number {
  const top = d.tops[d.from]! + moved;
  const bottom = top + d.heights[d.from]!;
  const middles = d.tops.map((t, i) => t + d.heights[i]! / 2);
  let to = d.from;
  if (moved > 0) while (to + 1 < middles.length && bottom > middles[to + 1]!) to++;
  else while (to > 0 && top < middles[to - 1]!) to--;
  return to;
}

/**
 * Dragging with pointer events, so mouse, pen and touch work the same way. A mouse can drag the
 * whole row. Touch uses only the handle, so the rest of the row still scrolls the page.
 * Near the top or bottom of the screen the page scrolls on its own, so long lists can be crossed.
 * Calls onMove once, when the item is dropped in a new place.
 */
export function useDragOrder(onMove: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<Drag>();
  const current = useRef<Drag | undefined>(undefined);
  const pointerY = useRef(0); // where the pointer is on the screen, for edge scrolling
  const frame = useRef<number | undefined>(undefined);

  const update = (next: Drag | undefined) => {
    current.current = next;
    setDrag(next);
  };

  const stopEdgeScroll = () => {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined;
  };

  // One frame of edge scrolling: move the page, then work out where the item now sits.
  // The pointer has not moved on the screen, but the page under it has, so its page position changes.
  const edgeStep = () => {
    frame.current = undefined;
    const d = current.current;
    if (!d) return;
    const y = pointerY.current;
    const fromTop = y;
    const fromBottom = window.innerHeight - y;
    let step = 0;
    if (fromTop < EDGE) step = -Math.ceil(((EDGE - fromTop) / EDGE) * EDGE_SPEED);
    else if (fromBottom < EDGE) step = Math.ceil(((EDGE - fromBottom) / EDGE) * EDGE_SPEED);
    if (step === 0) return;
    const before = window.scrollY;
    window.scrollBy(0, step);
    if (window.scrollY === before) return; // the page can go no further
    const moved = y + window.scrollY - d.startY;
    update({ ...d, moved, to: targetFor(d, moved) });
    frame.current = requestAnimationFrame(edgeStep);
  };

  const startEdgeScroll = () => {
    if (frame.current === undefined) frame.current = requestAnimationFrame(edgeStep);
  };

  useEffect(() => stopEdgeScroll, []);

  const rowProps = (index: number) => ({
    onPointerDown: (e: TargetedPointerEvent<HTMLLIElement>) => {
      const target = e.target as Element;
      const onHandle = target.closest('.drag-handle') !== null;
      if (current.current || e.button !== 0 || target.closest('button')) return;
      if (e.pointerType === 'touch' && !onHandle) return;
      const rows = [...e.currentTarget.parentElement!.children].map((row) => row.getBoundingClientRect());
      e.currentTarget.setPointerCapture(e.pointerId);
      pointerY.current = e.clientY;
      update({
        pointerId: e.pointerId, from: index, to: index, startY: e.pageY, moved: 0,
        tops: rows.map((r) => r.top), heights: rows.map((r) => r.height),
      });
      startEdgeScroll();
    },
    onPointerMove: (e: TargetedPointerEvent<HTMLLIElement>) => {
      const d = current.current;
      if (!d || d.pointerId !== e.pointerId) return;
      pointerY.current = e.clientY;
      const moved = e.pageY - d.startY;
      update({ ...d, moved, to: targetFor(d, moved) });
      startEdgeScroll();
    },
    onPointerUp: (e: TargetedPointerEvent<HTMLLIElement>) => {
      const d = current.current;
      if (!d || d.pointerId !== e.pointerId) return;
      stopEdgeScroll();
      update(undefined);
      if (d.to !== d.from) onMove(d.from, d.to);
    },
    onPointerCancel: () => {
      stopEdgeScroll();
      update(undefined);
    },
  });

  /** How far a row moves on the screen during a drag. */
  const rowStyle = (index: number): CSSProperties | undefined => {
    if (!drag) return undefined;
    const { from, to, moved, tops, heights } = drag;
    if (index === from) return { transform: `translateY(${moved}px)` };
    const gap = tops.length > 1 ? tops[1]! - tops[0]! - heights[0]! : 0;
    const space = heights[from]! + gap;
    if (index > from && index <= to) return { transform: `translateY(${-space}px)` };
    if (index < from && index >= to) return { transform: `translateY(${space}px)` };
    return undefined;
  };

  return { draggedIndex: drag?.from, rowProps, rowStyle };
}
