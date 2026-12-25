import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/data/errors';
import {
  ACCOUNT_EXISTS, raceRedirectNavigation,
  REDIRECT_FAILED, REDIRECT_NAVIGATION_CODE, REDIRECT_NAVIGATION_TIMEOUT_MS, redirectFailure,
} from '../../src/data/googleSignIn';

const fb = (code: string) => Object.assign(new Error(`Firebase: Error (${code}).`), { code });

describe('a full-page sign-in that came back unfinished', () => {
  it('says plainly to try again, and never shows the raw Firebase text or code', () => {
    for (const code of ['auth/internal-error', 'auth/something-new', 'auth/popup-blocked', REDIRECT_NAVIGATION_CODE]) {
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
    expect(redirectFailure(stopped).message).toBe(REDIRECT_FAILED);
  });

  it('a redirect that answers in time wins, with its result or its error', async () => {
    vi.useFakeTimers();
    await expect(raceRedirectNavigation(Promise.resolve('leaving'), 1000)).resolves.toBe('leaving');
    await expect(raceRedirectNavigation(Promise.reject(fb('auth/unauthorized-domain')), 1000)).rejects.toMatchObject({ code: 'auth/unauthorized-domain' });
  });
});
