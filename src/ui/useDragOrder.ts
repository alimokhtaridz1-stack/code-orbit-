import type { CSSProperties, TargetedPointerEvent } from 'preact';
import { useRef, useState } from 'preact/hooks';

type Drag = {
  pointerId: number;
  from: number;
  to: number;
  startY: number; // page position, so scrolling during a drag does not matter
  moved: number;
  tops: number[];
  heights: number[];
};

/**
 * Dragging with pointer events, so mouse, pen and touch work the same way. A mouse can drag the
 * whole row. Touch uses only the handle, so the rest of the row still scrolls the page.
 * Calls onMove once, when the item is dropped in a new place.
 */
export function useDragOrder(onMove: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<Drag>();
  const current = useRef<Drag | undefined>(undefined);
  const update = (next: Drag | undefined) => {
    current.current = next;
    setDrag(next);
  };

  const rowProps = (index: number) => ({
    onPointerDown: (e: TargetedPointerEvent<HTMLLIElement>) => {
      const target = e.target as Element;
      const onHandle = target.closest('.drag-handle') !== null;
      if (current.current || e.button !== 0 || target.closest('button')) return;
      if (e.pointerType === 'touch' && !onHandle) return;
      const rows = [...e.currentTarget.parentElement!.children].map((row) => row.getBoundingClientRect());
      e.currentTarget.setPointerCapture(e.pointerId);
      update({
        pointerId: e.pointerId, from: index, to: index, startY: e.pageY, moved: 0,
        tops: rows.map((r) => r.top), heights: rows.map((r) => r.height),
      });
    },
    onPointerMove: (e: TargetedPointerEvent<HTMLLIElement>) => {
      const d = current.current;
      if (!d || d.pointerId !== e.pointerId) return;
      const moved = e.pageY - d.startY;
      const top = d.tops[d.from]! + moved;
      const bottom = top + d.heights[d.from]!;
      // The item passes another one when its front edge crosses that one's middle.
      const middles = d.tops.map((t, i) => t + d.heights[i]! / 2);
      let to = d.from;
      if (moved > 0) while (to + 1 < middles.length && bottom > middles[to + 1]!) to++;
      else while (to > 0 && top < middles[to - 1]!) to--;
      update({ ...d, moved, to });
    },
    onPointerUp: (e: TargetedPointerEvent<HTMLLIElement>) => {
      const d = current.current;
      if (!d || d.pointerId !== e.pointerId) return;
      update(undefined);
      if (d.to !== d.from) onMove(d.from, d.to);
    },
    onPointerCancel: () => update(undefined),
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
