import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { Person } from '../data/auth';
import { toAppError, type AppError } from '../data/errors';

/** What every teacher page receives. */
export type TeacherPageProps = { person: Person; access: 'teacher' | 'owner' };

/** Checks the signed-in person's access again. App provides it. */
export const AccessCheck = createContext<() => void>(() => undefined);

/**
 * Turns an error into an AppError. After a `denied` error it also checks access again, so a removed
 * teacher sees why at once.
 */
export function useErrorCheck(): (e: unknown) => AppError {
  const recheck = useContext(AccessCheck);
  return (e) => {
    const err = toAppError(e);
    if (err.kind === 'denied') recheck();
    return err;
  };
}

/** A date and time in the teacher's local time. */
export const when = (d: Date | undefined): string =>
  d ? d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '-';

/** Like `when`, with seconds: for "Loaded ..." stamps, so a Refresh visibly moves the time. */
export const whenWithSeconds = (d: Date | undefined): string =>
  d ? d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' }) : '-';
