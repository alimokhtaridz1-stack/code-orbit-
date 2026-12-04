import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError, toAppError } from '../../src/data/errors';
import {
  ACCOUNT_EXISTS, POPUP_TIMEOUT_CODE, POPUP_TIMEOUT_MS, popupFailed, popupTimeoutMs, racePopupTimeout, raceRedirectNavigation,
  REDIRECT_FAILED, REDIRECT_NAVIGATION_CODE, REDIRECT_NAVIGATION_TIMEOUT_MS, redirectFailure, redirectNavigationStopped,
  shouldUseRedirect,
} from '../../src/data/googleSignIn';

const fb = (code: string) => Object.assign(new Error(`Firebase: Error (${code}).`), { code });

describe('when a failed Google pop-up falls back to the full-page sign-in', () => {
  it('a blocked, closed, cancelled or silent pop-up uses the full-page sign-in', () => {
    for (const code of ['auth/popup-blocked', 'auth/popup-closed-by-user', 'auth/cancelled-popup-request', POPUP_TIMEOUT_CODE]) {
      expect(shouldUseRedirect(fb(code)), code).toBe(true);
      expect(shouldUseRedirect(toAppError(fb(code))), code).toBe(true);
    }
  });

  it('network and account errors keep their own messages instead', () => {
    for (const code of ['auth/network-request-failed', 'auth/too-many-requests', 'auth/user-disabled', 'auth/unauthorized-domain', 'auth/internal-error']) {
      expect(shouldUseRedirect(fb(code)), code).toBe(false);
    }
    expect(shouldUseRedirect(new Error('boom'))).toBe(false);
    expect(shouldUseRedirect(undefined)).toBe(false);
    expect(shouldUseRedirect(null)).toBe(false);
  });

  it('the move to Google gets about ten seconds before the button comes back', () => {
    expect(REDIRECT_NAVIGATION_TIMEOUT_MS).toBe(10_000);
  });

  it('the pop-up timeout is a generous minute unless a test shortens it', () => {
    expect(POPUP_TIMEOUT_MS).toBe(60_000);
    expect(popupTimeoutMs(undefined)).toBe(POPUP_TIMEOUT_MS);
    expect(popupTimeoutMs(1500)).toBe(1500);
    for (const bad of [0, -5, Number.NaN, '1500', null]) expect(popupTimeoutMs(bad), String(bad)).toBe(POPUP_TIMEOUT_MS);
  });
});

describe('a pop-up that stays silent', () => {
  afterEach(() => vi.useRealTimers());

  it('counts as failed after the timeout, so the page never sits on "Signing in..."', async () => {
    vi.useFakeTimers();
    const silent = new Promise<string>(() => undefined);
    const raced = racePopupTimeout(silent, 1500);
    const check = expect(raced).rejects.toMatchObject({ code: POPUP_TIMEOUT_CODE });
    await vi.advanceTimersByTimeAsync(1500);
    await check;
    expect(shouldUseRedirect(await raced.catch((e: unknown) => e))).toBe(true);
  });

  it('a pop-up that answers in time wins, with its person or its error', async () => {
    vi.useFakeTimers();
    await expect(racePopupTimeout(Promise.resolve('person'), 1500)).resolves.toBe('person');
    await expect(racePopupTimeout(Promise.reject(fb('auth/popup-blocked')), 1500)).rejects.toMatchObject({ code: 'auth/popup-blocked' });
  });

  it('a late pop-up answer after the timeout changes nothing and is not left unhandled', async () => {
    vi.useFakeTimers();
    let answer!: (v: string) => void;
    const slow = new Promise<string>((r) => { answer = r; });
    const raced = racePopupTimeout(slow, 1000);
    const check = expect(raced).rejects.toMatchObject({ code: POPUP_TIMEOUT_CODE });
    await vi.advanceTimersByTimeAsync(1000);
    await check;
    answer('too late');
    await vi.advanceTimersByTimeAsync(0);
    await expect(raced).rejects.toMatchObject({ code: POPUP_TIMEOUT_CODE });
  });
});

describe('a full-page sign-in that came back unfinished', () => {
  it('says plainly to try again, and never shows the raw Firebase text or code', () => {
    for (const code of ['auth/internal-error', 'auth/something-new', 'auth/popup-blocked', POPUP_TIMEOUT_CODE]) {
      const e = redirectFailure(fb(code));
      expect(e, code).toBeInstanceOf(AppError);
      expect(e.message, code).toBe(REDIRECT_FAILED);
      expect(e.message, code).not.toMatch(/Firebase|auth\//);
    }
    expect(redirectFailure(new Error('boom')).message).toBe(REDIRECT_FAILED);
    expect(redirectFailure(undefined).message).toBe(REDIRECT_FAILED);
  });

  it('keeps the connection and busy messages, which say what to do next', () => {
    expect(redirectFailure(fb('auth/network-request-failed')).kind).toBe('connection');
    expect(redirectFailure(fb('auth/too-many-requests')).kind).toBe('limit');
  });

  it('the same email signed in another way is told how to get in', () => {
    for (const code of ['auth/account-exists-with-different-credential', 'auth/credential-already-in-use']) {
      const e = redirectFailure(fb(code));
      expect(e.message, code).toBe(ACCOUNT_EXISTS);
      expect(e.message, code).toMatch(/email below/);
    }
  });
});

describe('the pop-up hint', () => {
  it('is shown for every pop-up failure the full-page sign-in is tried for, also after toAppError', () => {
    for (const code of ['auth/popup-blocked', 'auth/popup-closed-by-user', 'auth/cancelled-popup-request', POPUP_TIMEOUT_CODE]) {
      expect(popupFailed(fb(code)), code).toBe(true);
      expect(popupFailed(toAppError(fb(code))), code).toBe(true);
      // The hint and the fallback cover the same failures, so no pop-up failure ends with a generic error.
      expect(popupFailed(fb(code)), code).toBe(shouldUseRedirect(fb(code)));
    }
  });

  it('is not shown for network and account errors, which keep their own messages', () => {
    for (const code of ['auth/network-request-failed', 'auth/too-many-requests', 'auth/user-disabled', 'auth/internal-error']) {
      expect(popupFailed(fb(code)), code).toBe(false);
      expect(popupFailed(toAppError(fb(code))), code).toBe(false);
    }
    expect(popupFailed(new AppError('unknown'))).toBe(false);
    expect(popupFailed(new Error('boom'))).toBe(false);
    expect(popupFailed(undefined)).toBe(false);
    expect(popupFailed(null)).toBe(false);
  });
});

describe('a move to Google that does not happen', () => {
  afterEach(() => vi.useRealTimers());

  it('counts as stopped after the wait, so the button comes back instead of staying disabled', async () => {
    vi.useFakeTimers();
    const neverSettles = new Promise<string>(() => undefined); // Firebase's redirect promise once the move starts
    const raced = raceRedirectNavigation(neverSettles, REDIRECT_NAVIGATION_TIMEOUT_MS);
    const check = expect(raced).rejects.toMatchObject({ code: REDIRECT_NAVIGATION_CODE });
    await vi.advanceTimersByTimeAsync(REDIRECT_NAVIGATION_TIMEOUT_MS);
    await check;
    const stopped = await raced.catch((e: unknown) => e);
    expect(redirectNavigationStopped(stopped)).toBe(true);
    // A stopped move is not a pop-up failure: the page shows the plain did-not-finish message.
    expect(popupFailed(stopped)).toBe(false);
    expect(popupFailed(new AppError('unknown', REDIRECT_FAILED))).toBe(false);
  });

  it('a redirect that answers in time wins, with its result or its error', async () => {
    vi.useFakeTimers();
    await expect(raceRedirectNavigation(Promise.resolve('leaving'), 1000)).resolves.toBe('leaving');
    await expect(raceRedirectNavigation(Promise.reject(fb('auth/unauthorized-domain')), 1000)).rejects.toMatchObject({ code: 'auth/unauthorized-domain' });
    expect(redirectNavigationStopped(fb('auth/unauthorized-domain'))).toBe(false);
  });
});

describe('when both the pop-up and the full-page sign-in fail', () => {
  it('the sign-in error still counts as a pop-up failure, so the page shows its one polite hint', () => {
    for (const code of ['auth/popup-blocked', 'auth/popup-closed-by-user', 'auth/cancelled-popup-request', POPUP_TIMEOUT_CODE]) {
      // The error signIn() rejects with when the full-page sign-in fails too: a plain message, with
      // the pop-up failure kept as its cause (src/data/auth.ts).
      const e = new AppError('unknown', REDIRECT_FAILED, { cause: fb(code) });
      expect(popupFailed(e), code).toBe(true);
      expect(e.message, code).toBe(REDIRECT_FAILED);
      expect(e.message, code).not.toMatch(/Firebase|auth\//);
    }
  });
});
