import type { ComponentChildren, RefObject } from 'preact';
import { Icon } from '../ui/icons';

export type Note = { text: ComponentChildren; error: boolean };

/**
 * Two fixed live regions: success in a status, problems in an alert. Each keeps its role, so screen readers
 * announce changes reliably. The wrapper can take focus after a change, when the button that made it is gone.
 */
export function LiveMessages({ note, focusRef }: { note: Note | null; focusRef?: RefObject<HTMLDivElement | null> }) {
  return (
    <div class="live-messages" tabIndex={-1} ref={focusRef}>
      <p role="status" class={note && !note.error ? 'message' : 'empty'}>{note && !note.error ? note.text : null}</p>
      <p role="alert" class={note?.error ? 'message error' : 'empty'}>
        {note?.error ? <><Icon name="alert" /><span>{note.text}</span></> : null}
      </p>
    </div>
  );
}
