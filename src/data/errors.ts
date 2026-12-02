/** What went wrong, in a form the pages can show. This file does not load Firebase. */
export type ErrorKind = 'unavailable' | 'connection' | 'limit' | 'denied' | 'invalid' | 'unknown';

const MESSAGES: Record<ErrorKind, string> = {
  unavailable: 'This quiz is not available. Check the link or ask your teacher.',
  connection: 'Could not connect. Check your internet and try again.',
  limit: 'The quiz server is busy right now. Try again in a few minutes.',
  denied: 'You are not allowed to do this. Ask the site owner if you need access.',
  invalid: 'Some saved information is broken. Ask the site owner for help.',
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

/** Student pages never mention the site owner: their default denied and invalid messages ask the teacher. */
const STUDENT_MESSAGES: Partial<Record<ErrorKind, string>> = {
  denied: 'You are not allowed to do this. Ask your teacher for help.',
  invalid: 'Some saved information is broken. Ask your teacher for help.',
};

/** The message a student page shows for any error. A specific message (such as the server's sentence) is kept. */
export function studentMessage(e: unknown): string {
  const err = toAppError(e);
  return err.message === MESSAGES[err.kind] ? STUDENT_MESSAGES[err.kind] ?? err.message : err.message;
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

/** The quiz server (Cloud Functions) could not be reached: offline, timed out, or not running. */
export const SERVER_UNREACHABLE = 'Could not reach the quiz server. Check your internet and try again.';
const SERVER_ERROR = 'Something went wrong on the quiz server. Try again.';

const FUNCTION_CODES: Record<string, ErrorKind> = {
  'not-found': 'unavailable',
  'invalid-argument': 'invalid',
  'failed-precondition': 'invalid',
  'permission-denied': 'denied',
  unauthenticated: 'denied',
  'resource-exhausted': 'limit',
};

/**
 * A quiz server error. Its message is a plain sentence the page can show, so it is kept, without the HTTP status
 * the Firebase client adds. A failed request (status 0), an unavailable server or a timeout is a connection
 * problem. A server error never shows its raw text.
 */
function functionsError(code: string, message: string, e: unknown): AppError {
  const text = message.replace(/\s*\[\d+\]$/, '');
  if (code === 'unavailable' || code === 'deadline-exceeded' || (code === 'internal' && text === 'internal')) {
    return new AppError('connection', SERVER_UNREACHABLE, { cause: e });
  }
  const kind = FUNCTION_CODES[code];
  if (!kind) return new AppError('unknown', SERVER_ERROR, { cause: e });
  if (kind === 'limit' || kind === 'denied') return new AppError(kind, MESSAGES[kind], { cause: e });
  const plain = /^[A-Z][^\n]*[.!]$/.test(text) && !text.startsWith('Backend error status');
  return new AppError(kind, plain ? text : MESSAGES[kind], { cause: e });
}

/** Turns any Firebase or other error into an AppError. AppErrors pass through unchanged. */
export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  const code = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : '';
  if (code.startsWith('functions/')) return functionsError(code.slice('functions/'.length), e instanceof Error ? e.message : '', e);
  const authMessage = AUTH_MESSAGES[code];
  if (authMessage) return new AppError('unknown', authMessage, { cause: e });
  const kind = CODES[code] ?? 'unknown';
  return new AppError(kind, MESSAGES[kind], { cause: e });
}

const POPUP_FAILED = new Set(['auth/popup-blocked', 'auth/popup-closed-by-user']);

/** The Google sign-in window was blocked or closed (the error itself, or the AppError made from it). */
export function popupFailed(e: unknown): boolean {
  const codeOf = (x: unknown) => (typeof x === 'object' && x !== null && 'code' in x ? String((x as { code: unknown }).code) : '');
  return POPUP_FAILED.has(codeOf(e)) || (e instanceof AppError && POPUP_FAILED.has(codeOf(e.cause)));
}

/** Runs a Firebase call and rethrows its error as an AppError. */
export async function guard<T>(p: Promise<T> | (() => Promise<T>)): Promise<T> {
  try {
    return await (typeof p === 'function' ? p() : p);
  } catch (e) {
    throw toAppError(e);
  }
}
