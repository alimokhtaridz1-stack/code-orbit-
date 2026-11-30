import type { ErrorKind } from '../data/errors';

/**
 * - saving: the first save is still waiting for Firebase.
 * - failed: not saved yet. Either the first save is still waiting while offline (it saves by itself after
 *   reconnecting), or it was rejected for a connection problem or the daily limit (then Try again sends it again).
 * - unconfirmed: Firebase refused the finish. Students cannot read saved tries, so a refusal can mean an earlier
 *   copy of this same save already arrived (its reply was lost). It never says the result was not saved.
 * - refused: refused for certain without anything being saved (the result did not fit the quiz, or the try
 *   no longer exists). Nothing can save it later.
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
 * What a rejected finish means. Only `connection` and `limit` may be sent again. `denied` may be a repeat of a
 * save that already arrived (its reply was lost), so it is never shown as not saved (Review Focus 2); a deleted
 * quiz is refused the same way. `invalid` (checked before sending, or refused as not fitting) and `unavailable`
 * (the try no longer exists) are certainly not saved.
 */
export function rejectedSave(kind: ErrorKind): Save {
  if (kind === 'connection' || kind === 'limit') return { state: 'failed', again: true };
  if (kind === 'invalid' || kind === 'unavailable') return { state: 'refused', again: false };
  return { state: 'unconfirmed', again: false };
}
