import { describe, expect, it } from 'vitest';
import type { ErrorKind } from '../../src/data/errors';
import { rejectedSave, SAVE_TEXT } from '../../src/student/saveState';

describe('rejectedSave', () => {
  const table: [ErrorKind, ReturnType<typeof rejectedSave>][] = [
    ['connection', { state: 'failed', again: true }],
    ['limit', { state: 'failed', again: true }],
    // Review Focus 2: a refusal may repeat a save that already arrived, so it is never shown as not saved.
    ['denied', { state: 'unconfirmed', again: false }],
    ['unknown', { state: 'unconfirmed', again: false }],
    ['invalid', { state: 'refused', again: false }],
    ['unavailable', { state: 'refused', again: false }],
  ];
  it.each(table)('%s', (kind, want) => {
    expect(rejectedSave(kind)).toEqual(want);
  });
  it('denied says saving could not be confirmed, never that it was not saved', () => {
    const text = SAVE_TEXT[rejectedSave('denied').state];
    expect(text).toBe('Saving could not be confirmed. Ask your teacher to check.');
    expect(text).not.toMatch(/not saved/i);
  });
  it('the save messages are exact', () => {
    expect(SAVE_TEXT).toEqual({
      saving: 'Saving...',
      saved: 'Saved',
      failed: 'Not saved. Keep this page open.',
      unconfirmed: 'Saving could not be confirmed. Ask your teacher to check.',
      refused: 'Not saved.',
    });
  });
});
