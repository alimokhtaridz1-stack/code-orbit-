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
  const { draggedIndex, rowProps, rowStyle } = useDragOrder(move);

  // Moving the row can lose focus, so focus goes back to the moved item.
  useLayoutEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = undefined;
    const row = [...(list.current?.children ?? [])].find((r) => r.getAttribute('data-id') === next.id);
    const wanted = row?.querySelector<HTMLButtonElement>(`button[data-move="${next.button}"]:enabled`);
    (wanted ?? row?.querySelector<HTMLButtonElement>('button:enabled'))?.focus();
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
            <span class="drag-handle" aria-hidden="true"><Icon name="grip" /></span>
            <span class="order-number" aria-hidden="true">{i + 1}</span>
            <span class="order-text" dir="auto">{plainText(item.text ?? '')}</span>
            <span class="order-buttons">
              <button
                type="button" data-move="up" aria-label={`Move up: ${item.text ?? ''}`} title="Move up"
                disabled={i === 0} onClick={() => move(i, i - 1)}
              >
                <Icon name="up" />
              </button>
              <button
                type="button" data-move="down" aria-label={`Move down: ${item.text ?? ''}`} title="Move down"
                disabled={i === items.length - 1} onClick={() => move(i, i + 1)}
              >
                <Icon name="down" />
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
