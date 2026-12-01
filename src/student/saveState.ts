import type { ErrorKind } from '../data/errors';

/**
 * - saving: the finish is still waiting for the quiz server.
 * - failed: not saved yet. Either the finish is still waiting (slow or offline), or it was rejected for a
 *   connection problem or the daily limit (then Try again, or coming back online, sends the same finish again;
 *   if the first one arrived and only its reply was lost, the server gives the stored result).
 * - unconfirmed: the quiz server failed in a way that does not say whether the finish was saved. It never says
 *   the result was not saved (Review Focus 2).
 * - refused: refused for certain without anything being saved (the request did not fit, or the try no longer
 *   exists). Nothing can save it later.
 */
export type SaveState = 'saving' | 'saved' | 'failed' | 'unconfirmed' | 'refused';
/** `again`: the last send was rejected for a connection problem or the limit, so it may be sent again. */
export type Save = { state: SaveState; again: boolean };

export const SAVE_TEXT: Record<SaveState, string> = {
  saving: 'Saving...',
  saved: 'Saved',
  failed: 'Not saved. Keep this page open.',
  unconfirmed: 'Saving could not be confirmed. Ask your teacher to check.',
  refused: 'Not saved.',
};

/**
 * What a rejected finish means. Only `connection` and `limit` may be sent again. `invalid` (refused as not
 * fitting, before anything is saved) and `unavailable` (the try or its quiz no longer exists) are certainly not
 * saved. Anything else (a server error) may have saved it, so it is never shown as not saved (Review Focus 2).
 */
export function rejectedSave(kind: ErrorKind): Save {
  if (kind === 'connection' || kind === 'limit') return { state: 'failed', again: true };
  if (kind === 'invalid' || kind === 'unavailable') return { state: 'refused', again: false };
  return { state: 'unconfirmed', again: false };
}
