// The teacher code: a new teacher account is approved at once with the secret code (Secret Manager,
// TEACHER_INVITE_CODE), or by the site owner as before. index.ts checks who is calling and what they sent; this
// file decides, in one transaction, with the database passed in so the tests can run it with a chosen time.
//
// Three locks, all in codeTries (rules: no client access), all checked BEFORE the code is compared:
// - the account (a-{uid}): 5 wrong tries lock it for 1 hour, then 2, 4, ... up to 24 hours;
// - the network (n-{keyed hash of the address}): the same, so new accounts from the same place are locked too;
// - the whole site ("site"): at most 30 wrong tries per clock hour, then every code try waits for the next hour.
// The decision and the counters are written in the same transaction, so tries sent at the same time cannot
// get more than 5 compares. The code and the guesses are never stored, logged or sent back.
import { Timestamp, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';
import {
  afterSiteWrong, afterWrong, codeIsOn, codeMatches, KEEP_MS, lockLeft, networkKey, readCounter, readSite, siteFull, SITE_WINDOW_MS,
  triesLeft, type Counter,
} from './codeLock';

export const CODE_TRIES = 'codeTries';
/** approvedBy on a teacher record made with the code (the owner's approval writes the owner's user ID). */
export const BY_CODE = 'invite-code';

export type CodeReply = { result: 'ok' } | { result: 'wrong'; triesLeft: number } | { result: 'locked'; minutes?: number };
/** The verified account that sends the code, and its network (see networkOf in codeLock.ts). */
export type Caller = { uid: string; email: string; name: string; network: string };

const REFUSALS = {
  off: 'Codes are not turned on.',
  already: 'You already have teacher access.',
  // The owner removed this account (removedTeachers/{uid}). The same answer for any guess: no compare, no count.
  removed: 'Ask the site owner for access.',
} as const;

/** Codes are off, the account already has teacher access, or the owner removed it. Nothing is counted. */
export class CodeRefusal extends Error {
  constructor(readonly reason: keyof typeof REFUSALS) {
    super(REFUSALS[reason]);
    this.name = 'CodeRefusal';
  }
}

const millis = (v: unknown): number | undefined =>
  v && typeof (v as Timestamp).toMillis === 'function' ? (v as Timestamp).toMillis() : undefined;

function counterOf(s: DocumentSnapshot, now: number): Counter {
  const d = s.data();
  return readCounter(d && { ...d, expireAt: millis(d.expireAt) }, now);
}

const counterDoc = (kind: 'account' | 'network', c: Counter, now: number) => ({
  kind, fails: c.fails, locks: c.locks, lockedUntil: c.lockedUntil, expireAt: Timestamp.fromMillis(now + KEEP_MS),
});

/** A name for the teacher record: no control characters or extra spaces, 1-100 characters. */
export function teacherName(name: unknown, email: string): string {
  const clean = (s: string) => [...s.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, 100).join('').trim();
  return clean(typeof name === 'string' ? name : '') || clean(email.split('@')[0] ?? '') || 'Teacher';
}

const minutes = (ms: number): number => Math.max(1, Math.ceil(ms / 60_000));

/**
 * Checks one guess for `caller`. `secret` is the code (undefined or shorter than 12 characters: codes are off).
 * Throws CodeRefusal when codes are off or the account already has access; otherwise answers ok, wrong (with the
 * tries left) or locked (with the minutes left, or none for the whole-site limit).
 */
export async function redeemCode(db: Firestore, caller: Caller, guess: string, secret: string | undefined, now: number): Promise<CodeReply> {
  if (!codeIsOn(secret)) throw new CodeRefusal('off');
  const tries = db.collection(CODE_TRIES);
  const accountRef = tries.doc(`a-${caller.uid}`);
  const networkRef = tries.doc(`n-${networkKey(caller.network, secret)}`);
  const siteRef = tries.doc('site');
  const teacherRef = db.collection('teachers').doc(caller.uid);
  const ownerRef = db.collection('owners').doc(caller.uid);
  const requestRef = db.collection('teacherRequests').doc(caller.uid);
  const removedRef = db.collection('removedTeachers').doc(caller.uid);

  return db.runTransaction(async (tx): Promise<CodeReply> => {
    const [account, network, site, teacher, owner, request, removed] = await tx.getAll(
      accountRef, networkRef, siteRef, teacherRef, ownerRef, requestRef, removedRef);
    if (teacher!.exists || owner!.exists) throw new CodeRefusal('already');
    // Removed by the owner: only the owner can approve this account again.
    if (removed!.exists) throw new CodeRefusal('removed');

    // Locked? Checked before the compare, so a locked account or network learns nothing, even with the right code.
    const a = counterOf(account!, now);
    const n = counterOf(network!, now);
    const s = readSite(site!.data(), now);
    const wait = Math.max(lockLeft(a, now), lockLeft(n, now));
    if (wait > 0) return { result: 'locked', minutes: minutes(wait) };
    if (siteFull(s)) return { result: 'locked' };

    if (codeMatches(guess, secret)) {
      // The same fields the owner's approval writes (src/data/owner.ts), from the request if there is one.
      const r = request!.data();
      const email = typeof r?.email === 'string' && r.email ? r.email : caller.email;
      tx.create(teacherRef, { name: teacherName(r?.name ?? caller.name, email), email, approvedAt: Timestamp.fromMillis(now), approvedBy: BY_CODE });
      if (request!.exists) tx.delete(requestRef);
      tx.delete(accountRef);
      return { result: 'ok' };
    }

    const a2 = afterWrong(a, now);
    const n2 = afterWrong(n, now);
    const s2 = afterSiteWrong(s);
    tx.set(accountRef, counterDoc('account', a2, now));
    tx.set(networkRef, counterDoc('network', n2, now));
    tx.set(siteRef, { kind: 'site', windowStart: s2.windowStart, fails: s2.fails, expireAt: Timestamp.fromMillis(s2.windowStart + SITE_WINDOW_MS + KEEP_MS) });
    const locked = Math.max(lockLeft(a2, now), lockLeft(n2, now));
    if (locked > 0) return { result: 'locked', minutes: minutes(locked) };
    return { result: 'wrong', triesLeft: Math.min(triesLeft(a2), triesLeft(n2)) };
  }, { maxAttempts: 10 });
}
