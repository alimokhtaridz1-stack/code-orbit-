// Teacher and owner sign-in. Only teacher pages load this file (and with it Firebase Auth).
import {
  browserPopupRedirectResolver, browserSessionPersistence, connectAuthEmulator, createUserWithEmailAndPassword, GoogleAuthProvider,
  initializeAuth, initializeRecaptchaConfig, inMemoryPersistence, onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail,
  signInWithCredential, signInWithEmailAndPassword, signInWithPopup, signOut as firebaseSignOut, updateProfile, type ActionCodeSettings,
  type Auth, type User,
} from 'firebase/auth';
import { deleteDoc, doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { emulatorHosts } from '../config';
import { emailAuthError, NAME_NEEDED, passwordProblem, signUpName, type EmailAction } from './emailAuth';
import { AppError, guard } from './errors';
import { EMULATORS, firebaseApp, firestore } from './firebase';
import type { TeacherRequestDoc } from './schema';

/** `verified`: the email is verified. Teacher data needs it (the rules check it too). */
export type Person = { uid: string; name: string; email: string; verified: boolean };
export type Access = 'signed-out' | 'none' | 'requested' | 'teacher' | 'owner';

let auth: Auth | undefined;

/** Signed in only for this browser session (closing the browser signs out). */
function getAuthOnce(): Auth {
  if (auth) return auth;
  // Tests run in Node, which has no browser session storage or pop-ups.
  const inBrowser = typeof window !== 'undefined';
  const a = initializeAuth(firebaseApp(), inBrowser
    ? { persistence: browserSessionPersistence, popupRedirectResolver: browserPopupRedirectResolver }
    : { persistence: inMemoryPersistence });
  if (EMULATORS) connectAuthEmulator(a, `http://${emulatorHosts().auth}`, { disableWarnings: true });
  firestore(); // Start Firestore on the same app so requests carry the sign-in.
  auth = a;
  return a;
}

const toPerson = (u: User): Person => ({ uid: u.uid, name: u.displayName ?? '', email: u.email ?? '', verified: u.emailVerified });

/** Google pop-up sign-in. If pop-ups are blocked, the error says how to allow them. */
export async function signIn(): Promise<Person> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await guard(signInWithPopup(getAuthOnce(), provider, browserPopupRedirectResolver));
  return toPerson(cred.user);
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

/** Runs an email sign-in step, with its errors turned into plain messages (emailAuth.ts). */
async function emailStep<T>(action: EmailAction, fn: (a: Auth) => Promise<T>): Promise<T> {
  const a = getAuthOnce();
  try {
    if (action !== 'verify') await recaptchaReady(a);
    return await fn(a);
  } catch (e) {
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

const exists = async (path: string): Promise<boolean> => (await getDocFromServer(doc(firestore(), path))).exists();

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
export function requestAccess(p: Person): Promise<void> {
  const name = [...(p.name.trim() || p.email.split('@')[0] || 'Teacher')].slice(0, 100).join('');
  const data: TeacherRequestDoc<ReturnType<typeof serverTimestamp>> = { name, email: p.email, createdAt: serverTimestamp() };
  return guard(setDoc(doc(firestore(), 'teacherRequests', p.uid), data));
}

export function cancelRequest(uid: string): Promise<void> {
  return guard(deleteDoc(doc(firestore(), 'teacherRequests', uid)));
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
