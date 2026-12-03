import type { ComponentChildren, TargetedKeyboardEvent } from 'preact';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';

export type DialogProps = {
  title: string;
  confirmLabel: string;
  cancelLabel?: string; // default "Cancel"
  confirmVariant?: 'primary' | 'danger'; // danger is for choices that cannot be undone
  initialFocus?: 'cancel' | 'confirm'; // default "cancel", the safe choice
  onConfirm: () => void;
  onCancel: () => void; // Cancel button or Escape
  children?: ComponentChildren;
};

const FOCUSABLE = 'a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, [tabindex="0"]';

/** True when children hold something to describe the dialog with. */
function hasContent(children: ComponentChildren): boolean {
  if (children === undefined || children === null || children === false) return false;
  if (Array.isArray(children)) return children.some(hasContent);
  return true;
}

/**
 * Open while it is rendered: the parent removes it after onConfirm or onCancel.
 * showModal() makes the rest of the page inert, so it cannot be used.
 */
export function Dialog({
  title, confirmLabel, cancelLabel = 'Cancel', confirmVariant = 'primary', initialFocus = 'cancel',
  onConfirm, onCancel, children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const removed = useRef(false);
  const focusFirst = useRef(initialFocus); // read once, when the dialog opens
  const id = useId();
  const described = hasContent(children);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    const before = document.activeElement;
    removed.current = false;
    dialog.showModal();
    (focusFirst.current === 'confirm' ? confirmRef.current : cancelRef.current)?.focus();
    return () => {
      removed.current = true;
      dialog.close();
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);

  const keepFocusInside = (e: TargetedKeyboardEvent<HTMLDialogElement>) => {
    if (e.key !== 'Tab') return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === e.currentTarget)) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first?.focus();
    }
  };

  return (
    <dialog
      ref={ref}
      class="dialog panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      aria-describedby={described ? `${id}-body` : undefined}
      onKeyDown={keepFocusInside}
      onCancel={(e) => {
        e.preventDefault(); // the parent decides when to remove the dialog
        onCancel();
      }}
      onClose={() => {
        // A browser can close the dialog without a cancel event, for example after Escape twice.
        if (!removed.current) onCancel();
      }}
    >
      <div class="stack">
        <h2 id={`${id}-title`} dir="auto">{title}</h2>
        {described && <div id={`${id}-body`} class="stack">{children}</div>}
        <div class="row">
          <button type="button" class="btn alt" ref={cancelRef} onClick={onCancel}>{cancelLabel}</button>
          <button type="button" class={confirmVariant === 'danger' ? 'btn danger' : 'btn'} ref={confirmRef} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </dialog>
  );
}
