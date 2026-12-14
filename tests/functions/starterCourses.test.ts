// addStarterCourses (and the daily backstop) against the Functions, Firestore and Auth emulators, with
// `npm run test:functions`. Project demo-code-orbit only, made-up accounts.
//
// The live case: courses 221, 212 and 312 are saved, and 431 was added to the code later. A second teacher
// (approved by the owner, or by the teacher code), not the owner, opens the teacher pages: 431 must be created
// by the server, then that teacher can save a 431 question and make a 431 link. Nobody presses anything.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, Timestamp, type Firestore } from 'firebase/firestore';
import { testSignIn } from '../../src/data/auth';
import { createQuiz, listCourses, newQuizId, saveQuestion } from '../../src/data/teacher';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { builtInQuestions } from '../../src/quiz/content';
import { defaultSettings } from '../../src/quiz/settings';
import { addMissingStarterCourses } from '../../functions/src/starterCourses';
import { clearFirestore } from './clear';

const PROJECT = 'demo-code-orbit';
const REGION = process.env.FUNCTIONS_REGION ?? 'europe-west1';
const FUNCTIONS = process.env.FUNCTIONS_EMULATOR_HOST ?? '127.0.0.1:5001';
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';

let env: RulesTestEnvironment;
async function admin<T>(fn: (d: Firestore) => Promise<T>): Promise<T> {
  let out!: T;
  await env.withSecurityRulesDisabled(async (c) => { out = await fn(c.firestore() as unknown as Firestore); });
  return out;
}
const raw = (path: string) => admin(async (d) => (await getDoc(doc(d, path))).data());
const C312 = STARTER_COURSES.find((c) => c.id === '312')!;
const C431 = STARTER_COURSES.find((c) => c.id === '431')!;

type Account = { uid: string; email: string; token: string };
let n = 0;
async function google(who: string, verified = true): Promise<Account> {
  const email = `${who}-${Date.now()}-${++n}@example.com`;
  const idToken = JSON.stringify({ sub: email, email, email_verified: verified, name: `Name ${who}` });
  const res = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=made-up-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ postBody: `id_token=${encodeURIComponent(idToken)}&providerId=google.com`, requestUri: 'http://localhost', returnSecureToken: true }),
  });
  const r = await res.json() as { idToken: string; localId: string };
  return { uid: r.localId, email, token: r.idToken };
}

type Called = { ok: true; added: string[] } | { ok: false; status: string };
async function call(token?: string): Promise<Called> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`http://${FUNCTIONS}/${PROJECT}/${REGION}/addStarterCourses`, { method: 'POST', headers, body: JSON.stringify({ data: {} }) });
  const body = await res.json() as { result?: { added: string[] }; error?: { status: string } };
  return body.error ? { ok: false, status: body.error.status } : { ok: true, added: body.result!.added };
}

const approve = (a: Account, by = 'owner-uid') =>
  admin((d) => setDoc(doc(d, 'teachers', a.uid), { name: 'Second Teacher', email: a.email, approvedAt: Timestamp.now(), approvedBy: by }));
/**
 * 221 and 212 as they could be live: saved long ago. The owner renamed 221, retitled its first section and added
 * an own section s10. 212 is turned off and was saved before a section (s9) was in the code. 312 is saved as the
 * code has it. 431 is missing.
 */
const OWNER_221 = [{ id: 's1', title: 'Owner title' }, ...STARTER_COURSES[0]!.sections.slice(1), { id: 's10', title: 'Owner extra' }];
const OLD_212 = STARTER_COURSES[1]!.sections.slice(0, 8);
async function liveCourses(): Promise<void> {
  await admin(async (d) => {
    await setDoc(doc(d, 'courses', '221'), {
      name: 'Owner renamed 221', sections: OWNER_221, active: true, createdAt: Timestamp.fromMillis(1_000), updatedAt: Timestamp.fromMillis(2_000),
    });
    await setDoc(doc(d, 'courses', '212'), {
      name: STARTER_COURSES[1]!.name, sections: OLD_212, active: false, createdAt: Timestamp.fromMillis(1_000), updatedAt: Timestamp.fromMillis(2_000),
    });
    await setDoc(doc(d, 'courses', '312'), {
      name: C312.name, sections: C312.sections, active: true, createdAt: Timestamp.fromMillis(3_000), updatedAt: Timestamp.fromMillis(3_000),
    });
  });
}

beforeAll(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST!;
  const at = host.lastIndexOf(':');
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { host: host.slice(0, at), port: Number(host.slice(at + 1)), rules: readFileSync('firestore.rules', 'utf8') },
  });
});
afterAll(async () => { if (env) await clearFirestore(env); await env?.cleanup(); });
beforeEach(async () => { await clearFirestore(env); await liveCourses(); });

describe('addStarterCourses', () => {
  it('a second, owner-approved teacher (not the owner) gets 431 created, then saves a 431 question and makes a 431 link', async () => {
    const a = await google('second');
    await approve(a);
    expect(await raw('courses/431')).toBeUndefined();
    expect(await call(a.token)).toEqual({ ok: true, added: ['431'] });

    const made = await raw('courses/431');
    expect(made).toMatchObject({ name: C431.name, active: true, sections: C431.sections });
    expect(Object.keys(made!).sort()).toEqual(['active', 'createdAt', 'name', 'sections', 'updatedAt']);
    // 221 is not touched: the owner's name, section title and own section stay.
    expect(await raw('courses/221')).toMatchObject({ name: 'Owner renamed 221', sections: OWNER_221 });
    expect(((await raw('courses/221'))!.updatedAt as Timestamp).toMillis()).toBe(2_000);
    // 212 gets only the section that is new in the code, at the end; it stays turned off.
    expect(await raw('courses/212')).toMatchObject({ active: false, sections: STARTER_COURSES[1]!.sections });
    expect(((await raw('courses/212'))!.createdAt as Timestamp).toMillis()).toBe(1_000);

    // Through the rules, as the teacher page does it.
    const me = await testSignIn({ uid: a.email, email: a.email, name: 'Second Teacher' });
    expect(me.uid).toBe(a.uid);
    expect((await listCourses()).map((c) => c.id)).toEqual(['212', '221', '312', '431']);
    // 312 stays as it was saved.
    expect(((await raw('courses/312'))!.updatedAt as Timestamp).toMillis()).toBe(3_000);
    expect((await listCourses()).find((c) => c.id === '221')!.name).toBe('Owner renamed 221');
    const q = builtInQuestions('431')[0]!;
    await saveQuestion({ id: 'mine-431', teacherId: me.uid, teacherName: 'Second Teacher', courseId: '431', question: { ...q, id: 'mine-431' } });
    expect((await raw('questions/mine-431'))?.courseId).toBe('431');
    const qs = builtInQuestions('431');
    const id = newQuizId('python-week1');
    await createQuiz(id, me.uid, 'Python week 1', 'python-week1', C431, qs, { ...defaultSettings(qs.length, Date.now()), timeLimitMinutes: 20 });
    expect(await raw(`quizzes/${id}`)).toMatchObject({ teacherId: a.uid, questionCount: qs.length });
  });

  it('a teacher approved by the teacher code gets it too; a second call adds nothing and changes nothing', async () => {
    const a = await google('coded');
    await approve(a, 'invite-code');
    expect(await call(a.token)).toEqual({ ok: true, added: ['431'] });
    const first = await raw('courses/431');
    expect(await call(a.token)).toEqual({ ok: true, added: [] });
    expect(await raw('courses/431')).toEqual(first);
  });

  it('the owner gets it; with nothing saved at all, all starter courses are made', async () => {
    await clearFirestore(env);
    const a = await google('owner');
    await admin((d) => setDoc(doc(d, 'owners', a.uid), { email: a.email, name: 'Owner' }));
    expect(await call(a.token)).toEqual({ ok: true, added: STARTER_COURSES.map((c) => c.id) });
  });

  it('refuses everyone else and creates nothing: signed out, not approved, email not verified, a removed teacher', async () => {
    expect(await call()).toEqual({ ok: false, status: 'UNAUTHENTICATED' });
    const stranger = await google('stranger');
    expect(await call(stranger.token)).toEqual({ ok: false, status: 'PERMISSION_DENIED' });
    const unverified = await google('unverified', false);
    await approve(unverified);
    expect(await call(unverified.token)).toEqual({ ok: false, status: 'PERMISSION_DENIED' });
    const removed = await google('removed');
    await admin((d) => setDoc(doc(d, 'removedTeachers', removed.uid), { email: removed.email, removedAt: Timestamp.now() }));
    expect(await call(removed.token)).toEqual({ ok: false, status: 'PERMISSION_DENIED' });
    expect(await raw('courses/431')).toBeUndefined();
  });

  it('the daily backstop (same server code) adds a missing course once and leaves saved ones alone', async () => {
    // The same firebase-admin the server uses (functions/node_modules), with its own app for this test.
    const requireFn = createRequire(new URL('../../functions/package.json', import.meta.url));
    type AdminDb = Parameters<typeof addMissingStarterCourses>[0];
    const { initializeApp } = requireFn('firebase-admin/app') as { initializeApp(o: { projectId: string }, name: string): unknown };
    const { getFirestore } = requireFn('firebase-admin/firestore') as { getFirestore(app: unknown): AdminDb };
    const db = getFirestore(initializeApp({ projectId: PROJECT }, 'starter-courses-test'));
    expect(await addMissingStarterCourses(db, { report: true })).toEqual({ added: ['431'], extended: ['212'] });
    expect(await addMissingStarterCourses(db, { report: true })).toEqual({ added: [], extended: [] });
    expect((await raw('courses/221'))?.name).toBe('Owner renamed 221');
  });

  it('saving a 431 question before 431 is saved: the page asks the server to add it and the save goes through', async () => {
    const a = await google('saver');
    await approve(a);
    const me = await testSignIn({ uid: a.email, email: a.email, name: 'Second Teacher' });
    const q = builtInQuestions('431')[1]!;
    await saveQuestion({ id: 'early-431', teacherId: me.uid, teacherName: 'Second Teacher', courseId: '431', question: { ...q, id: 'early-431' } });
    expect((await raw('questions/early-431'))?.courseId).toBe('431');
    expect((await raw('courses/431'))?.name).toBe(C431.name);
  });

  it('two different teachers opening the pages at the same time: 431 is made once and both calls succeed', async () => {
    const a = await google('first');
    const b = await google('other');
    await approve(a);
    await approve(b, 'invite-code');
    const [x, y] = await Promise.all([call(a.token), call(b.token)]);
    expect(x.ok && y.ok).toBe(true);
    expect([x, y].flatMap((r) => (r.ok ? r.added : []))).toEqual(['431']);
    expect(await raw('courses/212')).toMatchObject({ sections: STARTER_COURSES[1]!.sections });
  });
});
