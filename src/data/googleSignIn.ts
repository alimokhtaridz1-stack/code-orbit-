import { AppError, toAppError } from './errors';

export const REDIRECT_FAILED = 'Google sign-in did not finish. Try again.';

/**
 * How long the page may still be here after the full-page sign-in starts before it counts as stopped
 * (the move to Google was prevented, for example by the browser). The page normally leaves at once;
 * past this wait the sign-in button comes back with REDIRECT_FAILED instead of staying disabled.
 */
export const REDIRECT_NAVIGATION_TIMEOUT_MS = 10_000;

/** The code of the error made here when the move to Google does not happen. */
export const REDIRECT_NAVIGATION_CODE = 'code-orbit/redirect-navigation-stopped';
export const ACCOUNT_EXISTS = 'This email already has an account with a different sign-in method. Sign in with email below, or use a different Google account.';

/** The Firebase error code of an error, following AppError causes. '' when there is none. */
function codeOf(e: unknown): string {
  let current: unknown = e;
  for (let depth = 0; depth < 4 && typeof current === 'object' && current !== null; depth++) {
    if ('code' in current) return String((current as { code: unknown }).code);
    current = current instanceof AppError ? current.cause : undefined;
  }
  return '';
}

function raceWithTimeout<T>(promise: Promise<T>, ms: number, code: string, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(Object.assign(new Error(message), { code }));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/**
 * The full-page sign-in, with a limit on how long the page may still be here. Firebase's redirect
 * promise settles only when the move to Google fails before it starts; once the move starts it
 * never settles, because the page is expected to leave. Past the limit this rejects with
 * REDIRECT_NAVIGATION_CODE, so a stopped move becomes a plain message instead of a stuck button.
 * A redirect that answers first, with a person or an error, wins as usual.
 */
export function raceRedirectNavigation<T>(redirect: Promise<T>, ms: number): Promise<T> {
  return raceWithTimeout(redirect, ms, REDIRECT_NAVIGATION_CODE, 'The move to Google did not happen.');
}

/**
 * The plain message for a full-page sign-in that came back unfinished. It never shows the raw Firebase text,
 * and it never says whether an email has an account beyond the one case Google itself reports (the same email
 * signed in another way), which tells the teacher how to get in.
 */
export function redirectFailure(e: unknown): AppError {
  const code = codeOf(e);
  if (code === 'auth/account-exists-with-different-credential' || code === 'auth/credential-already-in-use') {
    return new AppError('invalid', ACCOUNT_EXISTS, { cause: e });
  }
  if (code === REDIRECT_NAVIGATION_CODE || code.startsWith('auth/popup-') || code === 'auth/cancelled-popup-request') return new AppError('unknown', REDIRECT_FAILED, { cause: e });
  const err = toAppError(e);
  return err.kind === 'unknown' ? new AppError('unknown', REDIRECT_FAILED, { cause: e }) : err;
}
