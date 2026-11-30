// Teacher and owner sign-in. Only teacher pages load this file (and with it Firebase Auth).
import {
  browserPopupRedirectResolver, browserSessionPersistence, connectAuthEmulator, GoogleAuthProvider, initializeAuth, inMemoryPersistence,
  onAuthStateChanged, signInWithCredential, signInWithPopup, signOut as firebaseSignOut, type Auth, type User,
} from 'firebase/auth';
import { deleteDoc, doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { emulatorHosts, usesEmulators } from '../config';
import { guard } from './errors';
import { firebaseApp, firestore } from './firebase';
import type { TeacherRequestDoc } from './schema';

export type Person = { uid: string; name: string; email: string };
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
  if (usesEmulators()) connectAuthEmulator(a, `http://${emulatorHosts().auth}`, { disableWarnings: true });
  firestore(); // Start Firestore on the same app so requests carry the sign-in.
  auth = a;
  return a;
}

const toPerson = (u: User): Person => ({ uid: u.uid, name: u.displayName ?? '', email: u.email ?? '' });

/** Google pop-up sign-in. If pop-ups are blocked, the error says how to allow them. */
export async function signIn(): Promise<Person> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await guard(signInWithPopup(getAuthOnce(), provider, browserPopupRedirectResolver));
  return toPerson(cred.user);
}

export function signOut(): Promise<void> {
  return guard(firebaseSignOut(getAuthOnce()));
}

/** Calls `fn` with the signed-in person, or null, now and after each change. Returns a function that stops it. */
export function watchUser(fn: (p: Person | null) => void): () => void {
  return onAuthStateChanged(getAuthOnce(), (u) => fn(u ? toPerson(u) : null));
}

const exists = async (path: string): Promise<boolean> => (await getDocFromServer(doc(firestore(), path))).exists();

/** What this person can do, read from the server each time. */
export async function getAccess(p: Person | null): Promise<Access> {
  if (!p) return 'signed-out';
  return guard(async () => {
    if (await exists(`owners/${p.uid}`)) return 'owner';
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
 * Production builds replace usesEmulators() with false, so this does nothing there and is removed.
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
