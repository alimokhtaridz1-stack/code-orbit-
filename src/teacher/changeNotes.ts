// Messages for teacher changes that stopped partway, chosen without a page or Firebase.
// Tested in tests/unit/changeNotes.test.ts.
import type { AppError, ErrorKind } from '../data/errors';

/**
 * What to say when deleting a quiz stopped. `closed`: the link was closed before this delete started (a closed
 * link, or Continue deleting) or closing worked; then results may already be deleted. Otherwise a connection
 * error leaves the link's state unknown, and any other error means closing was refused, so nothing was deleted.
 */
export function deleteStoppedNote(at: { closed: boolean; kind: ErrorKind }, reason: string): string {
  if (at.closed) return `Deleting stopped partway. The link is closed, but some results are not deleted yet. ${reason}`;
  if (at.kind === 'connection') return `Deleting could not continue. The link may still be open. ${reason}`;
  return `Deleting did not start. The link is still open. Nothing was deleted. ${reason}`;
}

/**
 * What to say when merging or deleting a nickname's tries stopped, and whether to offer to continue.
 * A check that fails before any change (an `invalid` error) is a plain error: continuing would fail the same way.
 */
export function stoppedChange(kind: 'merge' | 'deleteNickname', err: Pick<AppError, 'kind' | 'message'>): { resume: boolean; text: string } {
  if (err.kind === 'invalid') return { resume: false, text: err.message };
  const start = kind === 'merge'
    ? 'Merging stopped partway. Some tries were not moved yet.'
    : 'Deleting stopped partway. Some tries are not deleted yet.';
  return { resume: true, text: `${start} The results were loaded again. ${err.message}` };
}
