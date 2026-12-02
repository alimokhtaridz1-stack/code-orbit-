import { describe, expect, it } from 'vitest';
import { AppError, toAppError } from '../../src/data/errors';
import {
  BAD_EMAIL, emailAuthError, NAME_NEEDED, NOT_VERIFIED_YET, PASSWORD_HINT, PASSWORD_MIN, passwordProblem, popupFailed, RESEND_SECONDS,
  RESET_SENT, ROBOT_CHECK, SHORT_PASSWORD, SIGN_UP_FAILED, signUpName, WRONG_LOGIN,
} from '../../src/data/emailAuth';

const fb = (code: string) => Object.assign(new Error(`Firebase: Error (${code}).`), { code });
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

describe('password rules', () => {
  it('needs at least 10 characters, counted as characters, not UTF-16 units', () => {
    expect(PASSWORD_MIN).toBe(10);
    expect(passwordProblem('')).toBe(SHORT_PASSWORD);
    expect(passwordProblem('123456789')).toBe(SHORT_PASSWORD);
    expect(passwordProblem('😀😀😀😀😀')).toBe(SHORT_PASSWORD); // 10 UTF-16 units, 5 characters
    expect(passwordProblem('1234567890')).toBe('');
    expect(passwordProblem('correct horse battery')).toBe('');
  });

  it('does not count only spaces as a password', () => {
    expect(passwordProblem('          ')).toBe(SHORT_PASSWORD);
    expect(passwordProblem('   abc    ')).toBe(SHORT_PASSWORD);
  });

  it('the hint names the rule and warns against the Logiscool password', () => {
    expect(PASSWORD_HINT).toContain('at least 10 characters');
    expect(PASSWORD_HINT).toContain('Logiscool');
    expect(SHORT_PASSWORD).toContain('at least 10 characters');
  });
});

describe('the name at sign-up', () => {
  it('is cleaned like the question author name: plain text, spaces joined, at most 80 characters', () => {
    expect(signUpName('  Sara   Teacher ')).toBe('Sara Teacher');
    expect(signUpName('Sara\nTeacher\u0000')).toBe('Sara Teacher');
    expect(signUpName('<b>Sara</b>')).toBe('<b>Sara</b>'); // kept as plain text, shown with dir="auto"
    expect(signUpName('x'.repeat(100))).toBe('x'.repeat(80));
    expect(signUpName(' علي حسن ')).toBe('علي حسن');
  });

  it('is empty when nothing visible is left, so the form asks for one', () => {
    expect(signUpName('')).toBe('');
    expect(signUpName('   \n\t ')).toBe('');
    expect(NAME_NEEDED).toMatch(/name/i);
  });
});

describe('email sign-in errors never say whether an email has an account', () => {
  it('every sign-in refusal gives the same message', () => {
    for (const code of [
      'auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/wrong-password', 'auth/user-not-found',
      'auth/invalid-email', 'auth/missing-password', 'auth/missing-email', 'auth/user-disabled', 'auth/user-mismatch',
    ]) {
      const e = emailAuthError('signIn', fb(code));
      expect(e, code).toBeInstanceOf(AppError);
      expect(e!.message, code).toBe(WRONG_LOGIN);
    }
    expect(WRONG_LOGIN).toBe('Email or password is not right.');
  });

  it('a reset is "sent" whether or not the email has an account', () => {
    for (const code of ['auth/user-not-found', 'auth/invalid-credential', 'auth/user-disabled']) {
      expect(emailAuthError('reset', fb(code)), code).toBeNull();
    }
    expect(RESET_SENT).toBe('If this email has an account, we sent a reset link.');
    // A badly typed address says so: that says nothing about accounts.
    expect(emailAuthError('reset', fb('auth/invalid-email'))!.message).toBe(BAD_EMAIL);
    expect(emailAuthError('reset', fb('auth/missing-email'))!.message).toBe(BAD_EMAIL);
  });

  it('sign-up never says whether an email has an account', () => {
    expect(SIGN_UP_FAILED).toBe("We couldn't create this account. If you already have one, sign in or reset your password.");
    expect(emailAuthError('signUp', fb('auth/email-already-in-use'))!.message).toBe(SIGN_UP_FAILED);
    // Every failure that is not a password rule or a network problem gives the same text, so a used email looks
    // like any other failure.
    for (const code of [
      'auth/email-already-in-use', 'auth/credential-already-in-use', 'auth/account-exists-with-different-credential',
      'auth/invalid-email', 'auth/missing-email', 'auth/user-disabled', 'auth/internal-error', 'auth/too-many-requests',
      'auth/quota-exceeded', 'auth/operation-not-allowed', 'auth/admin-restricted-operation', 'auth/captcha-check-failed',
      'auth/invalid-recaptcha-token', 'auth/something-new', '',
    ]) {
      expect(emailAuthError('signUp', fb(code))!.message, code).toBe(SIGN_UP_FAILED);
    }
    expect(emailAuthError('signUp', new Error('boom'))!.message).toBe(SIGN_UP_FAILED);
    expect(emailAuthError('signUp', undefined)!.message).toBe(SIGN_UP_FAILED);
    // Password rules and network problems keep their own text: they are the same for every email.
    expect(emailAuthError('signUp', fb('auth/weak-password'))!.message).toBe(SHORT_PASSWORD);
    expect(emailAuthError('signUp', fb('auth/password-does-not-meet-requirements'))!.message).toMatch(/password/i);
    expect(emailAuthError('signUp', fb('auth/network-request-failed'))!.kind).toBe('connection');
  });

  it('no code path gives text that differs between a used and a new email', () => {
    // A new email either succeeds (no message) or fails like any other address; a used one must look the same.
    const used = emailAuthError('signUp', fb('auth/email-already-in-use'))!.message;
    expect(used).toBe(emailAuthError('signUp', fb('auth/internal-error'))!.message);
    for (const action of ['signIn', 'reset', 'verify'] as const) {
      const m = emailAuthError(action, fb('auth/email-already-in-use'))?.message ?? '';
      expect(m, action).not.toMatch(/already|exists|has an account/i);
    }
    // Sign-in: wrong password and no account give the same text. Reset: both look sent.
    expect(emailAuthError('signIn', fb('auth/user-not-found'))!.message).toBe(emailAuthError('signIn', fb('auth/wrong-password'))!.message);
    expect(emailAuthError('reset', fb('auth/user-not-found'))).toBeNull();
  });

  it('a failed robot check, a busy server and no internet give their own messages (sign-up: see above)', () => {
    for (const action of ['signIn', 'reset', 'verify'] as const) {
      for (const code of ['auth/missing-recaptcha-token', 'auth/invalid-recaptcha-token', 'auth/captcha-check-failed', 'auth/recaptcha-not-enabled', 'auth/invalid-recaptcha-action', 'auth/missing-recaptcha-version', 'auth/invalid-req-type']) {
        expect(emailAuthError(action, fb(code))!.message, `${action} ${code}`).toBe(ROBOT_CHECK);
      }
      expect(emailAuthError(action, fb('auth/too-many-requests'))!.kind).toBe('limit');
      expect(emailAuthError(action, fb('auth/network-request-failed'))!.kind).toBe('connection');
      expect(emailAuthError(action, fb('auth/operation-not-allowed'))!.message).toMatch(/site owner/);
      expect(emailAuthError(action, fb('auth/something-new'))!.kind).toBe('unknown');
      expect(emailAuthError(action, new Error('boom'))!.message).toBe('Something went wrong. Try again.');
    }
  });

  it('never shows the raw Firebase text or code', () => {
    for (const action of ['signIn', 'signUp', 'reset', 'verify'] as const) {
      for (const code of ['auth/user-not-found', 'auth/email-already-in-use', 'auth/internal-error', 'auth/quota-exceeded']) {
        const e = emailAuthError(action, fb(code));
        if (e) expect(e.message).not.toMatch(/Firebase|auth\//);
      }
    }
  });
});

describe('copy', () => {
  it('every message is plain, short and ends with a full stop', () => {
    for (const m of [WRONG_LOGIN, RESET_SENT, SIGN_UP_FAILED, BAD_EMAIL, ROBOT_CHECK, SHORT_PASSWORD, PASSWORD_HINT, NAME_NEEDED, NOT_VERIFIED_YET]) {
      expect(words(m), m).toBeLessThanOrEqual(25);
      expect(m, m).toMatch(/[.]$/);
    }
    expect(RESEND_SECONDS).toBeGreaterThanOrEqual(30);
  });
});

describe('popupFailed', () => {
  const authError = (code: string) => Object.assign(new Error(code), { code });
  it('is true when the Google sign-in window was blocked or closed, also after toAppError', () => {
    for (const code of ['auth/popup-blocked', 'auth/popup-closed-by-user']) {
      expect(popupFailed(authError(code)), code).toBe(true);
      expect(popupFailed(toAppError(authError(code))), code).toBe(true);
    }
  });

  it('is false for other errors', () => {
    expect(popupFailed(toAppError(authError('auth/network-request-failed')))).toBe(false);
    expect(popupFailed(toAppError(authError('auth/cancelled-popup-request')))).toBe(false); // a second click, not a blocked window
    expect(popupFailed(new AppError('unknown'))).toBe(false);
    expect(popupFailed(undefined)).toBe(false);
  });
});
