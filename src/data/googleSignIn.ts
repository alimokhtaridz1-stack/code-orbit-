// Google sign-in decisions that need no Firebase: when a failed pop-up should fall back to the full-page
// (redirect) sign-in, how long a pop-up may stay silent before it counts as failed, and the plain message for a
// redirect sign-in that did not finish. Unit tested in tests/unit/googleSignIn.test.ts.
import { AppError, toAppError } from './errors';

/** How long the Google pop-up may stay silent before it counts as failed. Generous: choosing an account takes time. */
export const POPUP_TIMEOUT_MS = 60_000;

/** The code of the error made here when the pop-up stays silent. */
export const POPUP_TIMEOUT_CODE = 'code-orbit/popup-timeout';

/** Pop-up failures the full-page sign-in can still fix: the window never opened, was closed, was cancelled, or stayed silent. */
const REDIRECT_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  POPUP_TIMEOUT_CODE,
]);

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

/**
 * True when a failed Google pop-up should fall back to the full-page sign-in instead of showing an error.
 * A blocked, closed, cancelled or silent pop-up says nothing about the account, so the full-page sign-in
 * (which needs no pop-up) is the safe next step. Network and account errors keep their own messages.
 */
export function shouldUseRedirect(e: unknown): boolean {
  return REDIRECT_CODES.has(codeOf(e));
}

/**
 * True when this error is a Google pop-up that was blocked, closed, cancelled or stayed silent — the
 * same failures shouldUseRedirect tries the full-page sign-in for, on purpose. When the full-page
 * sign-in fails too, sign-in rejects with REDIRECT_FAILED and the pop-up failure as its cause; this
 * still answers true for that error, so the page shows its one polite pop-up hint instead of a
 * second, generic error beside it.
 */
export function popupFailed(e: unknown): boolean {
  return REDIRECT_CODES.has(codeOf(e));
}

/** The pop-up timeout to use: a positive override (browser tests shorten it), else the usual minute. */
export function popupTimeoutMs(override: unknown): number {
  return typeof override === 'number' && Number.isFinite(override) && override > 0 ? override : POPUP_TIMEOUT_MS;
}

/**
 * The pop-up sign-in, with a limit on how long it may stay silent. Firebase's pop-up promise can wait for ever
 * when its helper window never answers (the page then sits on "Signing in..."); past the limit this rejects with
 * POPUP_TIMEOUT_CODE, which shouldUseRedirect turns into the full-page sign-in. A pop-up that answers first,
 * with a person or an error, wins as usual.
 */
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

export function racePopupTimeout<T>(popup: Promise<T>, ms: number): Promise<T> {
  return raceWithTimeout(popup, ms, POPUP_TIMEOUT_CODE, 'The Google sign-in window did not answer.');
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

/** True when the move to Google was stopped (raceRedirectNavigation gave up waiting for it). */
export function redirectNavigationStopped(e: unknown): boolean {
  return codeOf(e) === REDIRECT_NAVIGATION_CODE;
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
  if (REDIRECT_CODES.has(code)) return new AppError('unknown', REDIRECT_FAILED, { cause: e });
  const err = toAppError(e);
  return err.kind === 'unknown' ? new AppError('unknown', REDIRECT_FAILED, { cause: e }) : err;
}
