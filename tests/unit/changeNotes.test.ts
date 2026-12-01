import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/data/errors';
import { deleteStoppedNote, stoppedChange } from '../../src/teacher/changeNotes';

describe('deleteStoppedNote', () => {
  it('says the link is closed only when closing worked', () => {
    const closed = deleteStoppedNote(true, 'Reason.');
    expect(closed).toContain('The link is closed');
    expect(closed.endsWith(' Reason.')).toBe(true);
    const notClosed = deleteStoppedNote(false, 'Reason.');
    expect(notClosed).not.toContain('The link is closed');
    expect(notClosed).toContain('still open');
    expect(notClosed).toContain('Nothing was deleted');
    expect(notClosed.endsWith(' Reason.')).toBe(true);
  });
});

describe('stoppedChange', () => {
  it('offers to continue a merge or delete that stopped partway', () => {
    const err = new AppError('connection');
    for (const kind of ['merge', 'deleteNickname'] as const) {
      const out = stoppedChange(kind, err);
      expect(out.resume).toBe(true);
      expect(out.text).toContain(err.message);
      expect(out.text).toMatch(kind === 'merge' ? /^Merging stopped/ : /^Deleting stopped/);
    }
  });

  it('shows a check that failed before any change as a plain error, with nothing to continue', () => {
    const err = new AppError('invalid', 'Choose a different nickname to merge into.');
    for (const kind of ['merge', 'deleteNickname'] as const) {
      expect(stoppedChange(kind, err)).toEqual({ resume: false, text: 'Choose a different nickname to merge into.' });
    }
  });
});
