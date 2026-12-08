// The teacher code (redeemTeacherCode) against the Functions, Firestore and Auth emulators, with
// `npm run test:functions`. Project demo-code-orbit only, made-up accounts. The code is a made-up test value
// that only the emulator knows: CI writes it to functions/.secret.local (git-ignored) before the tests, and these
// tests read it from there. It is never a real code.
//
// Calls go over HTTP exactly as the teacher page sends them (the callable protocol), with a real Auth emulator
// ID token and a made-up X-Forwarded-For address. The lock-expiry and "codes off" cases also run the same server
// code directly with a chosen time and code (redeemCode in functions/src/teacherCode.ts).
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch, type Firestore } from 'firebase/firestore';
import { testSignIn } from '../../src/data/auth';
import { createQuiz, newQuizId } from '../../src/data/teacher';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { builtInQuestions } from '../../src/quiz/content';
import { defaultSettings } from '../../src/quiz/settings';
import { codeMessage, type CodeReply } from '../../src/data/teacherCode';
import { CodeRefusal, redeemCode } from '../../functions/src/teacherCode';
import { MAX_TRIES, SITE_LIMIT } from '../../functions/src/codeLock';
import { clearFirestore } from './clear';

const PROJECT = 'demo-code-orbit';
const REGION = process.env.FUNCTIONS_REGION ?? 'europe-west1';
const FUNCTIONS = process.env.FUNCTIONS_EMULATOR_HOST ?? '127.0.0.1:5001';
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const HOUR = 3_600_000;

/** The made-up test code from functions/.secret.local (TEACHER_INVITE_CODE=...). */
function testCode(): string {
  const file = new URL('../../functions/.secret.local', import.meta.url);
  if (!existsSync(file)) throw new Error('Create functions/.secret.local with TEACHER_INVITE_CODE=<a made-up test value of 12+ characters> (see DEVELOPMENT.md).');
  const m = /^TEACHER_INVITE_CODE=(.*)$/m.exec(readFileSync(file, 'utf8'));
  const v = m?.[1]?.trim().replace(/^["']|["']$/g, '') ?? '';
  if (v.length < 12) throw new Error('functions/.secret.local needs TEACHER_INVITE_CODE with a made-up test value of 12+ characters.');
  return v;
}
const CODE = testCode();
const WRONG = `${CODE}-nope`;

let env: RulesTestEnvironment;
async function admin<T>(fn: (d: Firestore) => Promise<T>): Promise<T> {
  let out!: T;
  await env.withSecurityRulesDisabled(async (c) => { out = await fn(c.firestore() as unknown as Firestore); });
  return out;
}
const raw = (path: string) => admin(async (d) => (await getDoc(doc(d, path))).data());
const tries = () => admin(async (d) => (await getDocs(collection(d, 'codeTries'))).docs.map((s): Record<string, unknown> & { id: string } => ({ id: s.id, ...s.data() })));

// ---------- Accounts (Auth emulator REST API) ----------

type Account = { uid: string; email: string; token: string };
let n = 0;
const fresh = (who: string) => `${who}-${Date.now()}-${++n}@example.com`;

async function authCall(path: string, body: unknown): Promise<{ idToken: string; localId: string }> {
  const res = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/${path}?key=made-up-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const out = await res.json() as { idToken: string; localId: string; error?: unknown };
  if (!res.ok) throw new Error(`Auth emulator ${path}: ${JSON.stringify(out)}`);
  return out;
}

/** A Google account with a verified email (unless `verified` is false). */
async function google(who: string, o: { verified?: boolean; name?: string } = {}): Promise<Account> {
  const email = fresh(who);
  const idToken = JSON.stringify({ sub: email, email, email_verified: o.verified ?? true, name: o.name ?? `Name ${who}` });
  const r = await authCall('accounts:signInWithIdp', {
    postBody: `id_token=${encodeURIComponent(idToken)}&providerId=google.com`, requestUri: 'http://localhost', returnSecureToken: true,
  });
  return { uid: r.localId, email, token: r.idToken };
}
/** An email-and-password account whose email is not verified. */
async function unverifiedPassword(): Promise<Account> {
  const email = fresh('unverified');
  const r = await authCall('accounts:signUp', { email, password: 'made-up-password-1', returnSecureToken: true });
  return { uid: r.localId, email, token: r.idToken };
}
async function anonymous(): Promise<string> {
  return (await authCall('accounts:signUp', { returnSecureToken: true })).idToken;
}

// ---------- Calls ----------

type Called = { ok: true; data: CodeReply } | { ok: false; status: string; message: string };
let ipN = 0;
/** A made-up address from 198.18.0.0/15 (a benchmarking range the server treats as public), different each time. */
const newIp = () => { ipN++; return `198.18.${Math.floor(ipN / 250) % 250}.${(ipN % 250) + 1}`; };

async function call(token: string | undefined, data: unknown, forwardedFor?: string): Promise<Called> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (forwardedFor) headers['X-Forwarded-For'] = forwardedFor;
  const res = await fetch(`http://${FUNCTIONS}/${PROJECT}/${REGION}/redeemTeacherCode`, { method: 'POST', headers, body: JSON.stringify({ data }) });
  const body = await res.json() as { result?: CodeReply; error?: { status: string; message: string } };
  if (body.error) return { ok: false, status: body.error.status, message: body.error.message };
  return { ok: true, data: body.result as CodeReply };
}
const send = (a: Account, code: string, ip: string) => call(a.token, { code }, ip);
async function reply(a: Account, code: string, ip: string): Promise<CodeReply> {
  const r = await send(a, code, ip);
  if (!r.ok) throw new Error(`redeemTeacherCode refused: ${r.status} ${r.message}`);
  // Never more than the result, tries left and minutes: nothing about the code.
  expect(Object.keys(r.data).every((k) => ['result', 'triesLeft', 'minutes'].includes(k))).toBe(true);
  expect(JSON.stringify(r.data)).not.toContain(CODE);
  return r.data;
}
async function refused(r: Promise<Called>, status: string): Promise<string> {
  const x = await r;
  expect(x.ok, 'should be refused').toBe(false);
  if (x.ok) return '';
  expect(x.status).toBe(status);
  expect(x.message).toMatch(/^[A-Z].*[.!]$/);
  expect(x.message).not.toContain(CODE);
  return x.message;
}

/** Five wrong tries: 4, 3, 2, 1 tries left, then locked for an hour. */
async function lockOut(a: Account, ip: string): Promise<void> {
  for (let left = MAX_TRIES - 1; left >= 1; left--) expect(await reply(a, WRONG, ip)).toEqual({ result: 'wrong', triesLeft: left });
  expect(await reply(a, WRONG, ip)).toEqual({ result: 'locked', minutes: 60 });
}

const expectTeacher = async (a: Account, name: string) => {
  const t = await raw(`teachers/${a.uid}`);
  expect(t).toBeDefined();
  expect(Object.keys(t!).sort()).toEqual(['approvedAt', 'approvedBy', 'email', 'name']);
  expect(t).toMatchObject({ name, email: a.email, approvedBy: 'invite-code' });
  expect(t!.approvedAt).toBeInstanceOf(Timestamp);
  expect(Math.abs((t!.approvedAt as Timestamp).toMillis() - Date.now())).toBeLessThan(60_000);
};
const notTeacher = async (a: Account) => expect(await raw(`teachers/${a.uid}`)).toBeUndefined();

beforeAll(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST!;
  const at = host.lastIndexOf(':');
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { host: host.slice(0, at), port: Number(host.slice(at + 1)), rules: readFileSync('firestore.rules', 'utf8') },
  });
});
// Leave nothing locked or counted for the next test file (tries.test.ts runs next on the same emulator).
afterAll(async () => { if (env) await clearFirestore(env); await env?.cleanup(); });
beforeEach(async () => { await clearFirestore(env); });

describe('redeemTeacherCode: the right code', () => {
  it('approves at once: teachers/{uid} as the owner would write it (approvedBy invite-code), the request removed; then the teacher can make a link', async () => {
    const a = await google('rhea', { name: 'Rhea Token' });
    await admin((d) => setDoc(doc(d, 'teacherRequests', a.uid), { name: 'Rhea Request', email: a.email, createdAt: Timestamp.now() }));
    const ip = newIp();
    // A wrong try first: the right code later clears this account's counter.
    expect(await reply(a, WRONG, ip)).toEqual({ result: 'wrong', triesLeft: 4 });
    expect(await reply(a, `  ${CODE}\n`, ip)).toEqual({ result: 'ok' });
    await expectTeacher(a, 'Rhea Request');
    expect(await raw(`teacherRequests/${a.uid}`)).toBeUndefined();
    expect((await tries()).filter((t) => t.id === `a-${a.uid}`)).toEqual([]);

    // The rules now give teacher access: a quiz link can be made through the rules.
    const me = await testSignIn({ uid: a.email, email: a.email, name: 'Rhea Token' });
    expect(me.uid).toBe(a.uid);
    const course = STARTER_COURSES[0]!;
    const qs = builtInQuestions(course.id).slice(0, 2);
    const id = newQuizId('rhea-week1');
    await createQuiz(id, me.uid, 'Week 1', 'rhea-week1', course, qs, { ...defaultSettings(qs.length, Date.now()), timeLimitMinutes: 10 });
    expect((await raw(`quizzes/${id}`))?.teacherId).toBe(a.uid);

    // Using the code again is refused plainly and not counted.
    expect(await refused(send(a, CODE, ip), 'FAILED_PRECONDITION')).toBe('You already have teacher access.');
  });

  it('without a request it uses the Google name and the verified email', async () => {
    const a = await google('noreq', { name: '  Nia \u0007 No-Request  ' });
    expect(await reply(a, CODE, newIp())).toEqual({ result: 'ok' });
    await expectTeacher(a, 'Nia No-Request');
  });

  it('an account the owner removed cannot come back with the RIGHT code: refused, not compared, not counted', async () => {
    const a = await google('removed');
    const ip = newIp();
    expect(await reply(a, WRONG, ip)).toEqual({ result: 'wrong', triesLeft: 4 });
    const before = await tries();
    await admin((d) => setDoc(doc(d, 'removedTeachers', a.uid), { removedAt: Timestamp.now(), removedBy: 'owner-x' }));
    expect(await refused(send(a, CODE, ip), 'FAILED_PRECONDITION')).toBe('Ask the site owner for access.');
    // The same answer for a wrong code: nothing tells the two apart, and nothing is counted.
    expect(await refused(send(a, WRONG, ip), 'FAILED_PRECONDITION')).toBe('Ask the site owner for access.');
    expect(await tries()).toEqual(before);
    await notTeacher(a);
    // The owner approves again by hand (marker deleted): the account is a teacher once more.
    await admin((d) => deleteDoc(doc(d, 'removedTeachers', a.uid)));
    expect(await reply(a, CODE, ip)).toEqual({ result: 'ok' });
  });

  it('the owner needs no code: refused plainly, nothing counted', async () => {
    const o = await google('owner');
    await admin((d) => setDoc(doc(d, 'owners', o.uid), { createdAt: Timestamp.now() }));
    expect(await refused(send(o, WRONG, newIp()), 'FAILED_PRECONDITION')).toBe('You already have teacher access.');
    expect(await tries()).toEqual([]);
    await notTeacher(o);
  });
});

describe('redeemTeacherCode: who may try', () => {
  it('not signed in, or anonymous: refused, nothing counted', async () => {
    await refused(call(undefined, { code: CODE }, newIp()), 'UNAUTHENTICATED');
    await refused(call(await anonymous(), { code: CODE }, newIp()), 'UNAUTHENTICATED');
    await refused(call('not-a-token', { code: CODE }, newIp()), 'UNAUTHENTICATED');
    expect(await tries()).toEqual([]);
  });

  it('an unverified email (password or Google): refused even with the right code, nothing counted', async () => {
    const p = await unverifiedPassword();
    expect(await refused(send(p, CODE, newIp()), 'PERMISSION_DENIED')).toBe('Verify your email address first.');
    const g = await google('unverified-google', { verified: false });
    await refused(send(g, CODE, newIp()), 'PERMISSION_DENIED');
    expect(await tries()).toEqual([]);
    await notTeacher(p);
    await notTeacher(g);
  });

  it('a badly formed request is refused and is not a try; a wrong but well-formed code is', async () => {
    const a = await google('shape');
    const ip = newIp();
    for (const data of [{ code: 42 }, {}, { code: '' }, { code: '   ' }, { code: 'x'.repeat(201) }, { code: CODE, extra: 1 }, [CODE], CODE, null]) {
      await refused(call(a.token, data, ip), 'INVALID_ARGUMENT');
    }
    expect(await tries()).toEqual([]);
    expect(await reply(a, 'x'.repeat(200), ip)).toEqual({ result: 'wrong', triesLeft: 4 });
  });
});

describe('redeemTeacherCode: attacks on the lockout', () => {
  it('5 wrong tries lock the account: the 6th is refused as locked even with the RIGHT code', async () => {
    const a = await google('guesser');
    const ip = newIp();
    await lockOut(a, ip);
    expect(await reply(a, CODE, ip)).toEqual({ result: 'locked', minutes: 60 });
    // Also from another network: the lock is on the account.
    expect(await reply(a, CODE, newIp())).toEqual({ result: 'locked', minutes: 60 });
    await notTeacher(a);
    const acct = (await tries()).find((t) => t.id === `a-${a.uid}`)!;
    expect(acct).toMatchObject({ kind: 'account', fails: 0, locks: 1 });
    expect(acct.lockedUntil as number).toBeGreaterThan(Date.now() + HOUR - 60_000);
    // Kept for 24 hours after the last wrong try, then TTL deletes it.
    expect((acct.expireAt as Timestamp).toMillis()).toBeGreaterThan(Date.now() + 23 * HOUR);
    expect((acct.expireAt as Timestamp).toMillis()).toBeLessThanOrEqual(Date.now() + 24 * HOUR + 1000);
  });

  it('when the lock ends, the right code works (lock times moved back)', async () => {
    const a = await google('waiter');
    const ip = newIp();
    await lockOut(a, ip);
    await admin(async (d) => {
      for (const s of (await getDocs(collection(d, 'codeTries'))).docs) {
        if (s.get('kind') !== 'site') await updateDoc(s.ref, { lockedUntil: Date.now() - 1000 });
      }
    });
    expect(await reply(a, CODE, ip)).toEqual({ result: 'ok' });
    await expectTeacher(a, 'Name waiter');
  });

  it('bypass: a new account from the same network is locked too', async () => {
    const a = await google('first');
    const ip = newIp();
    await lockOut(a, ip);
    const b = await google('second');
    expect(await reply(b, CODE, ip)).toEqual({ result: 'locked', minutes: 60 });
    // A made-up address added in front of X-Forwarded-For does not help: the last (Google-added) one counts.
    expect(await reply(b, CODE, `203.0.113.99, ${ip}`)).toEqual({ result: 'locked', minutes: 60 });
    expect(await reply(b, CODE, `10.0.0.1, ${ip}, 10.9.9.9`)).toEqual({ result: 'locked', minutes: 60 });
    await notTeacher(b);
    // The network is stored only as a keyed hash.
    const net = (await tries()).filter((t) => t.kind === 'network');
    expect(net).toHaveLength(1);
    expect(net[0]!.id).toMatch(/^n-[0-9a-f]{64}$/);
    expect(JSON.stringify(net)).not.toContain(ip);
    // Another network is fine: the lock is on that network and that account only.
    expect(await reply(b, CODE, newIp())).toEqual({ result: 'ok' });
  });

  it('bypass: many accounts on many networks stop after 30 wrong tries in the hour, for everyone; the owner can still approve', { timeout: 180_000 }, async () => {
    // The whole-site count is per clock hour: start well inside one.
    const toNextHour = HOUR - (Date.now() % HOUR);
    if (toNextHour < 90_000) await new Promise((r) => setTimeout(r, toNextHour + 1000));
    const per = SITE_LIMIT / 6;
    expect(per).toBe(5);
    for (let i = 0; i < 6; i++) {
      const acct = await google(`swarm${i}`);
      const ip = newIp();
      for (let k = 0; k < per - 1; k++) await reply(acct, WRONG, ip);
      expect(await reply(acct, WRONG, ip)).toMatchObject({ result: 'locked' });
    }
    expect((await tries()).find((t) => t.id === 'site')).toMatchObject({ kind: 'site', fails: 30 });
    // A brand-new account on a brand-new network, with the RIGHT code: refused until the hour ends.
    const late = await google('late');
    expect(await reply(late, CODE, newIp())).toEqual({ result: 'locked' });
    expect(await reply(late, WRONG, newIp())).toEqual({ result: 'locked' });
    await notTeacher(late);
    expect((await tries()).find((t) => t.id === 'site')).toMatchObject({ fails: 30 });
    expect(codeMessage({ result: 'locked' })).toBe('Too many tries. Try later, or ask the site owner.');

    // The owner's approval is untouched.
    const owner = await google('owner-site');
    await admin(async (d) => {
      await setDoc(doc(d, 'owners', owner.uid), { createdAt: Timestamp.now() });
      await setDoc(doc(d, 'teacherRequests', late.uid), { name: 'Late', email: late.email, createdAt: Timestamp.now() });
    });
    const o = env.authenticatedContext(owner.uid, { firebase: { sign_in_provider: 'google.com' }, email: owner.email, email_verified: true }).firestore() as unknown as Firestore;
    const b = writeBatch(o);
    b.set(doc(o, 'teachers', late.uid), { name: 'Late', email: late.email, approvedAt: serverTimestamp(), approvedBy: owner.uid });
    b.delete(doc(o, 'teacherRequests', late.uid));
    await b.commit();
    expect((await raw(`teachers/${late.uid}`))?.approvedBy).toBe(owner.uid);
  });

  it('10 wrong tries at the same time: never more than 5 are compared and counted', async () => {
    const a = await google('racer');
    const ip = newIp();
    const all = await Promise.all(Array.from({ length: 10 }, () => send(a, WRONG, ip)));
    const done = all.filter((r): r is Extract<Called, { ok: true }> => r.ok).map((r) => r.data);
    // Each wrong try that was compared is counted once on the whole-site counter.
    const site = (await tries()).find((t) => t.id === 'site');
    expect(site?.fails as number).toBeLessThanOrEqual(MAX_TRIES);
    if (all.every((r) => r.ok)) expect(site?.fails).toBe(MAX_TRIES);
    expect(done.filter((r) => r.result === 'wrong').length).toBeLessThanOrEqual(MAX_TRIES - 1);
    expect((await tries()).find((t) => t.id === `a-${a.uid}`)).toMatchObject({ fails: 0, locks: 1 });
    // A refused call (if the database was too busy) counts nothing; all others are wrong or locked.
    for (const r of all) if (!r.ok) expect(r.status).toBe('INTERNAL');
    expect(await reply(a, CODE, ip)).toMatchObject({ result: 'locked' });
    await notTeacher(a);
  });

  it('a counter whose expireAt has passed counts as gone, even if TTL has not deleted it yet', async () => {
    const a = await google('stale');
    const ip = newIp();
    await lockOut(a, ip);
    await admin(async (d) => {
      for (const s of (await getDocs(collection(d, 'codeTries'))).docs) {
        if (s.get('kind') !== 'site') await updateDoc(s.ref, { expireAt: Timestamp.fromMillis(Date.now() - 1000) });
      }
    });
    expect(await reply(a, WRONG, ip)).toEqual({ result: 'wrong', triesLeft: 4 });
  });
});

describe('redeemCode (the same server code, run directly with a chosen time and code)', () => {
  // The same firebase-admin the server uses (functions/node_modules), with its own app for these tests.
  const requireFn = createRequire(new URL('../../functions/package.json', import.meta.url));
  type AdminDb = Parameters<typeof redeemCode>[0];
  let adminDb: AdminDb;
  beforeAll(() => {
    const { initializeApp } = requireFn('firebase-admin/app') as { initializeApp(o: { projectId: string }, name: string): unknown };
    const { getFirestore } = requireFn('firebase-admin/firestore') as { getFirestore(app: unknown): AdminDb };
    adminDb = getFirestore(initializeApp({ projectId: PROJECT }, 'teacher-code-test'));
  });
  const SECRET = 'direct-test-code-2027';
  const caller = (uid: string) => ({ uid, email: `${uid}@example.com`, name: uid, network: '198.51.100.7' });

  it('a lock lasts 1 hour, the next one 2 hours', async () => {
    const t0 = Date.parse('2027-03-01T10:00:00Z');
    const c = caller('clock');
    for (let i = 0; i < 4; i++) expect(await redeemCode(adminDb, c, 'wrong', SECRET, t0)).toMatchObject({ result: 'wrong' });
    expect(await redeemCode(adminDb, c, 'wrong', SECRET, t0)).toEqual({ result: 'locked', minutes: 60 });
    expect(await redeemCode(adminDb, c, SECRET, SECRET, t0 + HOUR - 1)).toEqual({ result: 'locked', minutes: 1 });
    // The lock is over: 5 new tries; the second lock is 2 hours.
    const t1 = t0 + HOUR;
    for (let i = 0; i < 4; i++) expect(await redeemCode(adminDb, c, 'wrong', SECRET, t1)).toMatchObject({ result: 'wrong' });
    expect(await redeemCode(adminDb, c, 'wrong', SECRET, t1)).toEqual({ result: 'locked', minutes: 120 });
    // 10 wrong tries in this hour so far, below the whole-site limit.
    expect(await redeemCode(adminDb, c, SECRET, SECRET, t1 + 2 * HOUR)).toEqual({ result: 'ok' });
    expect((await raw('teachers/clock'))?.approvedBy).toBe('invite-code');
  });

  it('codes off (no code, empty, "off", shorter than 12): refused as off, nothing counted, even with that value', async () => {
    for (const secret of [undefined, '', 'off', 'short-11-ch', '   off   ']) {
      const err = await redeemCode(adminDb, caller('offline'), secret ?? 'anything', secret, Date.now()).then(() => undefined, (e: unknown) => e);
      expect(err, String(secret)).toBeInstanceOf(CodeRefusal);
      expect((err as CodeRefusal).reason).toBe('off');
    }
    expect(await tries()).toEqual([]);
    expect(await raw('teachers/offline')).toBeUndefined();
  });

  it('a removed account is refused before any lock check or compare, even when locked, and nothing is counted', async () => {
    await admin((d) => setDoc(doc(d, 'removedTeachers', 'gone'), { removedAt: Timestamp.now(), removedBy: 'owner-x' }));
    for (const guess of [SECRET, 'wrong']) {
      const err = await redeemCode(adminDb, caller('gone'), guess, SECRET, Date.now()).then(() => undefined, (e: unknown) => e);
      expect((err as CodeRefusal).reason).toBe('removed');
      expect((err as CodeRefusal).message).toBe('Ask the site owner for access.');
    }
    expect(await tries()).toEqual([]);
    expect(await raw('teachers/gone')).toBeUndefined();
  });

  it('the teacher record cannot be overwritten: an existing teacher is refused before any compare', async () => {
    await admin((d) => setDoc(doc(d, 'teachers', 'kept'), { name: 'Kept', email: 'kept@example.com', approvedAt: Timestamp.now(), approvedBy: 'owner-x' }));
    const err = await redeemCode(adminDb, caller('kept'), SECRET, SECRET, Date.now()).then(() => undefined, (e: unknown) => e);
    expect((err as CodeRefusal).reason).toBe('already');
    expect((await raw('teachers/kept'))?.approvedBy).toBe('owner-x');
    expect(await tries()).toEqual([]);
  });
});
