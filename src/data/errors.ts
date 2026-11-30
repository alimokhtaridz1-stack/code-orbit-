/** What went wrong, in a form the pages can show. This file does not load Firebase. */
export type ErrorKind = 'unavailable' | 'connection' | 'limit' | 'denied' | 'invalid' | 'unknown';

const MESSAGES: Record<ErrorKind, string> = {
  unavailable: 'This quiz is not available. Check the link or ask your teacher.',
  connection: 'Could not reach the server. Check your internet connection and try again.',
  limit: 'The free daily limit has been reached. Try again tomorrow.',
  denied: 'You do not have access to do this.',
  invalid: 'The saved data is not valid.',
  unknown: 'Something went wrong. Try again.',
};

export class AppError extends Error {
  readonly kind: ErrorKind;
  constructor(kind: ErrorKind, message: string = MESSAGES[kind], options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AppError';
    this.kind = kind;
  }
}

/** The same error for a missing quiz, a closed quiz and a bad link, so they cannot be told apart. */
export const unavailable = (cause?: unknown): AppError => new AppError('unavailable', MESSAGES.unavailable, { cause });

const CODES: Record<string, ErrorKind> = {
  'permission-denied': 'denied',
  unauthenticated: 'denied',
  'not-found': 'unavailable',
  unavailable: 'connection',
  'deadline-exceeded': 'connection',
  'resource-exhausted': 'limit',
  'invalid-argument': 'invalid',
  'auth/network-request-failed': 'connection',
  'auth/too-many-requests': 'limit',
  'auth/quota-exceeded': 'limit',
  'auth/user-disabled': 'denied',
  'auth/unauthorized-domain': 'denied',
};

const AUTH_MESSAGES: Record<string, string> = {
  'auth/popup-blocked': 'The sign-in window was blocked. Allow pop-ups for this site in your browser, then try again.',
  'auth/popup-closed-by-user': 'The sign-in window was closed before signing in finished.',
  'auth/cancelled-popup-request': 'The sign-in window was closed before signing in finished.',
};

/** Turns any Firebase or other error into an AppError. AppErrors pass through unchanged. */
export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  const code = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : '';
  const authMessage = AUTH_MESSAGES[code];
  if (authMessage) return new AppError('unknown', authMessage, { cause: e });
  const kind = CODES[code] ?? 'unknown';
  return new AppError(kind, MESSAGES[kind], { cause: e });
}

/** Runs a Firebase call and rethrows its error as an AppError. */
export async function guard<T>(p: Promise<T> | (() => Promise<T>)): Promise<T> {
  try {
    return await (typeof p === 'function' ? p() : p);
  } catch (e) {
    throw toAppError(e);
  }
}
