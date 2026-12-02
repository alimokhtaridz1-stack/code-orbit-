// Email-and-password sign-in for teachers: the password rule, the sign-up name and the messages for Firebase Auth
// errors. No Firebase here, so it is unit tested (tests/unit/emailAuth.test.ts).
// The messages never say whether an email has an account: not at sign-in, reset or sign-up.
import { cleanName } from './bank';
import { AppError, toAppError } from './errors';

export const PASSWORD_MIN = 10;
export const PASSWORD_HINT = 'Use at least 10 characters. Never use your Logiscool password.';
export const SHORT_PASSWORD = 'Your password is too short. Use at least 10 characters.';
const POLICY = 'This password does not meet the site rules. Use a longer password with letters and numbers.';
export const NAME_NEEDED = 'Enter your name. Other teachers see it next to questions you add.';
export const WRONG_LOGIN = 'Email or password is not right.';
export const RESET_SENT = 'If this email has an account, we sent a reset link.';
/** Every sign-up failure that is not a password rule or a network problem, so a used email looks like any other. */
export const SIGN_UP_FAILED = "We couldn't create this account. If you already have one, sign in or reset your password.";
export const BAD_EMAIL = 'Enter a full email address, like name@example.com.';
export const ROBOT_CHECK = 'The robot check did not work. Reload the page and try again.';
export const NOT_VERIFIED_YET = 'Your email is not verified yet. Open the link in the email, then press the button again.';
const NOT_TURNED_ON = 'Email sign-in is not turned on for this site. Ask the site owner.';
const POPUP_FAILED = new Set(['auth/popup-blocked', 'auth/popup-closed-by-user']);

/** The Google sign-in window (not email, but the same sign-in page) was blocked or closed (the error itself, or the AppError made from it). */
export function popupFailed(e: unknown): boolean {
  const codeOf = (x: unknown) => (typeof x === 'object' && x !== null && 'code' in x ? String((x as { code: unknown }).code) : '');
  return POPUP_FAILED.has(codeOf(e)) || (e instanceof AppError && POPUP_FAILED.has(codeOf(e.cause)));
}

/** Seconds before the verification email can be sent again. */
export const RESEND_SECONDS = 60;

/** The problem with this password, or '' if it is fine. Spaces at the ends do not count. */
export function passwordProblem(password: string): string {
  return [...password.trim()].length >= PASSWORD_MIN ? '' : SHORT_PASSWORD;
}

/** The name a new account is saved with: plain text, cleaned like the question author name. Empty means ask again. */
export const signUpName = (name: string): string => cleanName(name);

export type EmailAction = 'signIn' | 'signUp' | 'reset' | 'verify';

const ROBOT = new Set([
  'auth/missing-recaptcha-token', 'auth/invalid-recaptcha-token', 'auth/captcha-check-failed', 'auth/recaptcha-not-enabled',
  'auth/invalid-recaptcha-action', 'auth/missing-recaptcha-version', 'auth/invalid-recaptcha-version', 'auth/invalid-req-type',
  'auth/missing-client-type', 'auth/invalid-recaptcha-score',
]);
/** Every way a sign-in can be refused. They all give WRONG_LOGIN, so nobody learns whether an email has an account. */
const REFUSED = new Set([
  'auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email',
  'auth/missing-password', 'auth/missing-email', 'auth/user-disabled', 'auth/user-mismatch', 'auth/user-token-expired',
]);
/** A reset for these is reported as sent. */
const RESET_QUIET = new Set(['auth/user-not-found', 'auth/invalid-credential', 'auth/user-disabled']);

/**
 * The error to show for a failed email sign-in step, or null when the page should act as if it worked (a reset for
 * an email without an account). Network problems and rate limits keep their usual messages, except at sign-up:
 * there every failure but a password rule or a network problem gives SIGN_UP_FAILED.
 */
export function emailAuthError(action: EmailAction, e: unknown): AppError | null {
  const code = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : '';
  const say = (message: string) => new AppError('invalid', message, { cause: e });
  if (action === 'signUp') {
    if (code === 'auth/weak-password') return say(SHORT_PASSWORD);
    if (code === 'auth/password-does-not-meet-requirements') return say(POLICY);
    if (code === 'auth/network-request-failed') return toAppError(e);
    return say(SIGN_UP_FAILED);
  }
  if (ROBOT.has(code)) return say(ROBOT_CHECK);
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') return say(NOT_TURNED_ON);
  if (action === 'signIn' && REFUSED.has(code)) return say(WRONG_LOGIN);
  if (action === 'reset' && RESET_QUIET.has(code)) return null;
  if (code === 'auth/invalid-email' || code === 'auth/missing-email') return say(BAD_EMAIL);
  return toAppError(e);
}
