import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Choice } from '../quiz/types';
import { Icon } from './icons';
import { plainText } from './plainText';
import { useDragOrder } from './useDragOrder';

export type OrderInputProps = {
  items: Choice[]; // in the order they are shown
  answered: boolean;
  onOrder: (ids: string[]) => void; // always every id
  labelledBy: string;
};

/** Items to put in order, by dragging, with Move up and Move down, or with Use this order. */
export function OrderInput({ items, answered, onOrder, labelledBy }: OrderInputProps) {
  const [status, setStatus] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const focusNext = useRef<{ id: string; button: 'up' | 'down' } | undefined>(undefined);

  const move = (from: number, to: number) => {
    const ids = items.map((item) => item.id);
    const [id] = ids.splice(from, 1);
    ids.splice(to, 0, id!);
    focusNext.current = { id: id!, button: to < from ? 'up' : 'down' };
    setStatus(`${items[from]!.text ?? ''} is now ${to + 1} of ${items.length}. This order is your answer.`);
    onOrder(ids);
  };
  // At the ends the button stays reachable but does nothing, and says where the item is.
  const moveOrSay = (from: number, to: number) => {
    if (to < 0) {
      setStatus(`${items[from]!.text ?? ''} is already first, item 1 of ${items.length}.`);
      return;
    }
    if (to >= items.length) {
      setStatus(`${items[from]!.text ?? ''} is already last, item ${items.length} of ${items.length}.`);
      return;
    }
    move(from, to);
  };
  const { draggedIndex, rowProps, rowStyle } = useDragOrder(move);

  // Moving the row can lose focus, so focus goes back to the moved item (its other button at an end).
  useLayoutEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = undefined;
    const row = [...(list.current?.children ?? [])].find((r) => r.getAttribute('data-id') === next.id);
    const usable = (b: HTMLButtonElement | null | undefined) => (b && b.getAttribute('aria-disabled') !== 'true' ? b : undefined);
    const wanted = usable(row?.querySelector<HTMLButtonElement>(`button[data-move="${next.button}"]`));
    (wanted ?? usable(row?.querySelector<HTMLButtonElement>('button[data-move="up"]')) ?? usable(row?.querySelector<HTMLButtonElement>('button[data-move="down"]')))?.focus();
  });

  const useOrder = () => {
    setStatus('This order is your answer.');
    onOrder(items.map((item) => item.id));
  };

  return (
    <div class="order" role="group" aria-labelledby={labelledBy}>
      <ol class="order-list" ref={list}>
        {items.map((item, i) => (
          <li
            key={item.id}
            data-id={item.id}
            class={`order-item ${draggedIndex === i ? 'dragging' : ''}`}
            style={rowStyle(i)}
            {...rowProps(i)}
          >
            <span class="drag-handle" aria-hidden="true" title="Drag to move"><Icon name="grip" /><span class="drag-word">Drag</span></span>
            <span class="order-number" aria-hidden="true">{i + 1}</span>
            {item.mono
              ? <code class="order-text choice-code" dir="ltr">{item.text ?? ''}</code>
              : <span class="order-text" dir="auto">{plainText(item.text ?? '')}</span>}
            <span class="order-buttons">
              <button
                type="button" data-move="up" aria-label={`Move up: ${item.text ?? ''}`} title="Move up"
                aria-disabled={i === 0 ? 'true' : undefined} onClick={() => moveOrSay(i, i - 1)}
              >
                <Icon name="up" /><span class="move-word" aria-hidden="true">Up</span>
              </button>
              <button
                type="button" data-move="down" aria-label={`Move down: ${item.text ?? ''}`} title="Move down"
                aria-disabled={i === items.length - 1 ? 'true' : undefined} onClick={() => moveOrSay(i, i + 1)}
              >
                <Icon name="down" /><span class="move-word" aria-hidden="true">Down</span>
              </button>
            </span>
          </li>
        ))}
      </ol>
      <div class="row">
        <button type="button" class="btn alt" onClick={useOrder}>Use this order</button>
        {answered && <span class="order-saved"><Icon name="check" /> This order is your answer.</span>}
      </div>
      <p class="order-status visually-hidden" aria-live="polite">{status}</p>
    </div>
  );
}
