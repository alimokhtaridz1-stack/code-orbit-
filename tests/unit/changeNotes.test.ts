import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/data/errors';
import { deleteStoppedNote, stoppedChange } from '../../src/teacher/changeNotes';

describe('deleteStoppedNote', () => {
  it('says the link is closed when it was closed before, or deleting had already started', () => {
    for (const kind of ['connection', 'denied', 'unknown'] as const) {
      const closed = deleteStoppedNote({ closed: true, kind }, 'Reason.');
      expect(closed).toContain('The link is closed');
      expect(closed).not.toContain('Nothing was deleted');
      expect(closed.endsWith(' Reason.')).toBe(true);
    }
  });

  it('a link that could not be closed is still open and nothing was deleted', () => {
    const notClosed = deleteStoppedNote({ closed: false, kind: 'denied' }, 'Reason.');
    expect(notClosed).not.toContain('The link is closed');
    expect(notClosed).toContain('still open');
    expect(notClosed).toContain('Nothing was deleted');
    expect(notClosed.endsWith(' Reason.')).toBe(true);
  });

  it('a connection error before the link was known to be closed says it may still be open', () => {
    const lost = deleteStoppedNote({ closed: false, kind: 'connection' }, 'Reason.');
    expect(lost).toBe('Deleting could not continue. The link may still be open. Reason.');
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
