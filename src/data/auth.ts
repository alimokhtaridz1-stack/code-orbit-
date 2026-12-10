// Teacher and owner sign-in. Only teacher pages load this file (and with it Firebase Auth).
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence, browserPopupRedirectResolver, indexedDBLocalPersistence, connectAuthEmulator, createUserWithEmailAndPassword, getRedirectResult, GoogleAuthProvider,
  initializeAuth, initializeRecaptchaConfig, inMemoryPersistence, onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail,
  signInWithCredential, signInWithEmailAndPassword, signInWithPopup, signInWithRedirect, signOut as firebaseSignOut, updateProfile, type ActionCodeSettings,
  type Auth, type User,
} from 'firebase/auth';
import { emulatorHosts, emulatorSettings, releaseSettings } from '../config';
import type { EmailAction } from './emailAuth';
import { AppError, guard, toAppError } from './errors';
import {
  popupTimeoutMs, racePopupTimeout, raceRedirectNavigation, REDIRECT_FAILED, REDIRECT_NAVIGATION_TIMEOUT_MS,
  redirectFailure, redirectNavigationStopped, shouldUseRedirect,
} from './googleSignIn';

/**
 * True in emulator builds, written as a direct check of the build value so a production build replaces it
 * with false (the same pattern as src/data/firebase.ts). This file starts Firebase itself instead of loading
 * firebase.ts, so the sign-in page does not download Firestore before anyone has signed in: Firestore and the
 * email sign-in messages load on first use, below.
 */
const EMULATORS = import.meta.env.VITE_USE_EMULATORS === 'true';

/** The one Firebase app of the page (the same singleton firebase.ts returns). */
function firebaseApp(): FirebaseApp {
  return getApps().length > 0 ? getApp() : initializeApp(EMULATORS ? emulatorSettings() : releaseSettings(import.meta.env));
}

/** `verified`: the email is verified. Teacher data needs it (the rules check it too). */
export type Person = { uid: string; name: string; email: string; verified: boolean };
export type Access = 'signed-out' | 'none' | 'requested' | 'teacher' | 'owner';

let auth: Auth | undefined;

/** Stays signed in on this browser, in every tab and after closing it, until Sign out (which signs out every tab). */
function getAuthOnce(): Auth {
  if (auth) return auth;
  // Tests run in Node, which has no browser session storage or pop-ups.
  const inBrowser = typeof window !== 'undefined';
  const a = initializeAuth(firebaseApp(), inBrowser
    ? { persistence: [indexedDBLocalPersistence, browserLocalPersistence], popupRedirectResolver: browserPopupRedirectResolver }
    : { persistence: inMemoryPersistence });
  if (EMULATORS) connectAuthEmulator(a, `http://${emulatorHosts().auth}`, { disableWarnings: true });
  auth = a;
  return a;
}

const toPerson = (u: User): Person => ({ uid: u.uid, name: u.displayName ?? '', email: u.email ?? '', verified: u.emailVerified });

const googleProvider = (): GoogleAuthProvider => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
};

/** Emulator builds only: lets a browser test shorten the pop-up timeout, so a silent pop-up fails fast. */
function popupTimeout(): number {
  if (import.meta.env.VITE_USE_EMULATORS === 'true' && typeof window !== 'undefined') {
    return popupTimeoutMs((window as { __codeOrbitPopupTimeoutMs?: unknown }).__codeOrbitPopupTimeoutMs);
  }
  return popupTimeoutMs(undefined);
}

/**
 * Google sign-in. The pop-up is tried first. When the pop-up is blocked, closed, cancelled or stays silent
 * (in a fresh tab its helper window can fail without any error, which used to leave the page on "Signing in…"),
 * this falls back to the full-page sign-in: the page leaves for Google and comes back to this page, where
 * finishRedirectSignIn completes the sign-in. Resolves with the person, or null when the page is leaving for
 * Google. When both ways fail — or the move to Google is stopped and the page stays — it rejects with a plain
 * message, so the button always becomes usable again.
 */
export async function signIn(): Promise<Person | null> {
  const a = getAuthOnce();
  const provider = googleProvider();
  try {
    const cred = await racePopupTimeout(signInWithPopup(a, provider, browserPopupRedirectResolver), popupTimeout());
    return toPerson(cred.user);
  } catch (e) {
    if (!shouldUseRedirect(e)) throw toAppError(e);
    try {
      // Firebase's redirect promise never settles once the move to Google starts (the page is
      // expected to leave), so it is raced: if the page is still here after a short wait, the
      // move was stopped and sign-in ends with a plain message instead of a stuck button.
      await raceRedirectNavigation(signInWithRedirect(a, provider, browserPopupRedirectResolver), REDIRECT_NAVIGATION_TIMEOUT_MS);
      return null; // the page is leaving for Google
    } catch (redirectError) {
      if (redirectNavigationStopped(redirectError)) throw new AppError('unknown', REDIRECT_FAILED);
      // The pop-up failure stays the cause, so the page can show its pop-up hint.
      throw new AppError('unknown', REDIRECT_FAILED, { cause: e });
    }
  }
}

/**
 * Completes a full-page Google sign-in when the teacher page opens again after Google. The signed-in person,
 * or null when no full-page sign-in was waiting. Rejects with a plain message when Google sent the teacher
 * back unfinished, so the sign-in page can say what to do next.
 */
export async function finishRedirectSignIn(): Promise<Person | null> {
  try {
    const cred = await getRedirectResult(getAuthOnce(), browserPopupRedirectResolver);
    return cred ? toPerson(cred.user) : null;
  } catch (e) {
    throw redirectFailure(e);
  }
}

let recaptcha: Promise<void> | undefined;

/**
 * Prepares Firebase's reCAPTCHA protection for email sign-in, once, just before the first email step (so the
 * sign-in page loads nothing from reCAPTCHA until it is used). The emulators have no reCAPTCHA, so emulator builds
 * skip it. If it fails, Firebase tries again by itself when the server asks for a reCAPTCHA token.
 */
function recaptchaReady(a: Auth): Promise<void> {
  if (EMULATORS) return Promise.resolve();
  recaptcha ??= initializeRecaptchaConfig(a).catch(() => {
    recaptcha = undefined;
  });
  return recaptcha;
}

/** Runs an email sign-in step, with its errors turned into plain messages (emailAuth.ts, loaded on first use). */
async function emailStep<T>(action: EmailAction, fn: (a: Auth) => Promise<T>): Promise<T> {
  const a = getAuthOnce();
  try {
    if (action !== 'verify') await recaptchaReady(a);
    return await fn(a);
  } catch (e) {
    const { emailAuthError } = await import('./emailAuth');
    throw emailAuthError(action, e) ?? e;
  }
}

/** The verification and reset emails link back to this teacher page. */
function returnHere(): ActionCodeSettings | undefined {
  if (typeof window === 'undefined') return undefined;
  return { url: `${window.location.origin}${window.location.pathname}` };
}

/**
 * Makes an email-and-password account with this name (cleaned like the question author name), and sends the email
 * that verifies the address. The account is signed in, but has no teacher access until the email is verified.
 */
export async function emailSignUp(name: string, email: string, password: string): Promise<Person> {
  const { NAME_NEEDED, passwordProblem, signUpName } = await import('./emailAuth');
  const clean = signUpName(name);
  if (!clean) throw new AppError('invalid', NAME_NEEDED);
  const problem = passwordProblem(password);
  if (problem) throw new AppError('invalid', problem);
  const user = await emailStep('signUp', async (a) => (await createUserWithEmailAndPassword(a, email.trim(), password)).user);
  await emailStep('verify', async () => {
    await updateProfile(user, { displayName: clean });
    await sendEmailVerification(user, returnHere());
  });
  return toPerson(user);
}

export async function emailSignIn(email: string, password: string): Promise<Person> {
  const cred = await emailStep('signIn', (a) => signInWithEmailAndPassword(a, email.trim(), password));
  return toPerson(cred.user);
}

/** Sends a password reset link if this email has an account. It reports the same either way. */
export async function sendReset(email: string): Promise<void> {
  try {
    await emailStep('reset', (a) => sendPasswordResetEmail(a, email.trim(), returnHere()));
  } catch (e) {
    if (e instanceof AppError) throw e; // emailAuthError gave null: act as if it was sent
  }
}

/** Sends the verification email again to the signed-in account. */
export function resendVerification(): Promise<void> {
  return emailStep('verify', async (a) => {
    if (!a.currentUser) throw new AppError('denied', 'You are signed out. Sign in again.');
    await sendEmailVerification(a.currentUser, returnHere());
  });
}

/**
 * Reads the signed-in account again from Firebase (for example after the email was verified), with a new sign-in
 * token so the database sees the change. Null if signed out.
 */
export function refreshUser(): Promise<Person | null> {
  return emailStep('verify', async (a) => {
    const u = a.currentUser;
    if (!u) return null;
    await u.reload();
    await u.getIdToken(true);
    return toPerson(u);
  });
}

/** A fresh sign-in token for the teacher code call, so the server sees a just-verified email. */
export async function idToken(): Promise<string> {
  const u = getAuthOnce().currentUser;
  if (!u) throw new AppError('denied', 'You are signed out. Sign in again.');
  return guard(u.getIdToken(true));
}

export function signOut(): Promise<void> {
  return guard(firebaseSignOut(getAuthOnce()));
}

/** Calls `fn` with the signed-in person, or null, now and after each change. Returns a function that stops it. */
export function watchUser(fn: (p: Person | null) => void): () => void {
  return onAuthStateChanged(getAuthOnce(), (u) => fn(u ? toPerson(u) : null));
}

const exists = async (path: string): Promise<boolean> => {
  const { recordExists } = await import('./access');
  return recordExists(path);
};

/** True when the signed-in account (this person) signed in with Google, as the rules require of the owner. */
async function signedInWithGoogle(p: Person): Promise<boolean> {
  const u = getAuthOnce().currentUser;
  if (!u || u.uid !== p.uid) return false;
  return (await u.getIdTokenResult()).signInProvider === 'google.com';
}

/**
 * What this person can do, read from the server each time. An owner record counts only with Google sign-in, as in
 * the rules: an owner signed in another way gets no Settings (the rules would refuse every owner action).
 */
export async function getAccess(p: Person | null): Promise<Access> {
  if (!p) return 'signed-out';
  return guard(async () => {
    if (await exists(`owners/${p.uid}`) && await signedInWithGoogle(p)) return 'owner';
    if (await exists(`teachers/${p.uid}`)) return 'teacher';
    if (await exists(`teacherRequests/${p.uid}`)) return 'requested';
    return 'none';
  });
}

/** Sends an access request with the Google name (1-100 characters) and email. */
export async function requestAccess(p: Person): Promise<void> {
  const name = [...(p.name.trim() || p.email.split('@')[0] || 'Teacher')].slice(0, 100).join('');
  const { sendAccessRequest } = await import('./access');
  return guard(sendAccessRequest(p.uid, name, p.email));
}

export async function cancelRequest(uid: string): Promise<void> {
  const { deleteAccessRequest } = await import('./access');
  return guard(deleteAccessRequest(uid));
}

/**
 * Emulator builds and tests only: signs in a made-up Google account with a verified email.
 * The Auth emulator chooses the user ID; the same email always gets the same one.
 * Production builds replace the emulator check with false, so this does nothing there and is removed.
 */
export async function testSignIn(person: Partial<Person> & { email: string }): Promise<Person> {
  if (import.meta.env.VITE_USE_EMULATORS !== 'true') throw new Error('Test sign-in works only with the emulators.');
  const token = JSON.stringify({ sub: person.uid ?? person.email, email: person.email, email_verified: true, name: person.name ?? '' });
  const cred = await guard(signInWithCredential(getAuthOnce(), GoogleAuthProvider.credential(token)));
  return toPerson(cred.user);
}

declare global {
  interface Window { __testSignIn?: typeof testSignIn }
}
if (import.meta.env.VITE_USE_EMULATORS === 'true' && typeof window !== 'undefined') {
  window.__testSignIn = testSignIn;
}
