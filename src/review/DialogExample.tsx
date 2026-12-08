import { useState } from 'preact/hooks';
import { Dialog } from '../ui/Dialog';

/** A button that opens the shared dialog and shows what was chosen. */
export function DialogExample() {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState('');
  const close = (choice: string) => {
    setOpen(false);
    setChosen(choice);
  };
  return (
    <div class="row">
      <button type="button" class="btn alt" onClick={() => setOpen(true)}>Open example dialog</button>
      <span role="status">{chosen && `You chose: ${chosen}`}</span>
      {open && (
        <Dialog
          title="Finish the quiz?" confirmLabel="Finish"
          onConfirm={() => close('Finish')} onCancel={() => close('Cancel')}
        >
          <p>2 questions have no answer. You cannot change your answers after you finish.</p>
        </Dialog>
      )}
    </div>
  );
}
