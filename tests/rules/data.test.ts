// Data access tests. They run against the Auth and Firestore emulators with `npm run test:data`.
// Project demo-code-orbit only, with made-up people and data. The data modules talk to the emulators
// exactly as the website does; the rules are on. Seeding and checking use a separate admin app with the
// rules turned off.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, doc, getCountFromServer, getDoc, getDocs, setDoc, Timestamp, updateDoc, writeBatch,
  type DocumentData, type Firestore,
} from 'firebase/firestore';
import { AppError } from '../../src/data/errors';
import { IdTakenError } from '../../src/data/teacher';
import { loadQuiz } from '../../src/data/student';
import {
  cancelRequest, emailSignIn, emailSignUp, getAccess, refreshUser, requestAccess, resendVerification, sendReset, signOut, testSignIn, watchUser,
} from '../../src/data/auth';
import { SIGN_UP_FAILED, WRONG_LOGIN } from '../../src/data/emailAuth';
import {
  createQuiz, deleteNickname, deleteQuestion, deleteQuiz, deleteTry, getPublicQuiz, getQuiz, listBank, loadBank, listCourses, listQuizzes,
  loadDashboard, loadStudentIds, loadTries, mergeNickname, newQuizId, renameQuiz, saveQuestion, setQuizStatus, updateQuizSettings,
} from '../../src/data/teacher';
import {
  addMissingStarterCourses, addStarterCourses, approveTeacher, closeQuiz, listAllQuizzes, listRequests, listTeachers, rejectRequest, removeTeacher, saveCourse,
} from '../../src/data/owner';
import type { Person } from '../../src/data/auth';
import type { Quiz } from '../../src/data/quizDoc';
import { LEGACY_STARTER_TITLES, STARTER_COURSES, STARTER_SECTIONS, type Course } from '../../src/quiz/courses';
import { buildContent, builtInQuestions, contentSummary, encodeContent, type QuestionDef } from '../../src/quiz/content';
import { defaultSettings, type QuizSettings } from '../../src/quiz/settings';
import type { AttemptRecord } from '../../src/data/schema';

const PROJECT = 'demo-code-orbit';
let env: RulesTestEnvironment;

/** Writes or reads with the rules turned off. */
async function admin<T>(fn: (d: Firestore) => Promise<T>): Promise<T> {
  let out!: T;
  await env.withSecurityRulesDisabled(async (c) => { out = await fn(c.firestore() as unknown as Firestore); });
  return out;
}

const COURSE: Course = STARTER_COURSES[0]!;
const BUILT_IN = builtInQuestions(COURSE.id);
// 1A-1C in s1 and 2A in s2, as before the starter sections followed the concepts (a question can be in any section).
const SMALL = [
  ...BUILT_IN.filter((q) => /^builtin-1[ABC]-/.test(q.id)).map((q) => ({ ...q, sectionId: 's1' })),
  { ...BUILT_IN.find((q) => q.id === 'builtin-2A-v1')!, sectionId: 's2' },
];
const settings = (o: Partial<QuizSettings> = {}): QuizSettings => ({ ...defaultSettings(SMALL.length, Date.now()), timeLimitMinutes: 10, ...o });

function fixedQuestion(id: string, sectionId = 's1', prompt = 'What is 2 + 2?'): QuestionDef {
  return {
    kind: 'fixed', id, sectionId, title: `Fixed ${id}`,
    fixed: {
      answerType: 'single', prompt, explanation: 'Add them.',
      options: [{ id: 'a', text: '4' }, { id: 'b', text: '5' }], correctIds: ['a'], accepted: [],
    },
  };
}

// People. The Auth emulator gives each one a user ID; owners/{uid} is made "in the console" (rules off).
let owner: Person;
let alice: Person;
let bob: Person;
const asOwner = async () => { owner = await testSignIn({ uid: 'owner', name: 'Olivia Owner', email: 'owner@example.com' }); return owner; };
const asAlice = async () => { alice = await testSignIn({ uid: 'alice', name: 'Alice', email: 'alice@example.com' }); return alice; };
const asBob = async () => { bob = await testSignIn({ uid: 'bob', name: 'Bob', email: 'bob@example.com' }); return bob; };
const asStudent = () => signOut();

async function expectKind(p: Promise<unknown>, kind: AppError['kind']): Promise<AppError> {
  const e = await p.then(() => undefined, (x: unknown) => x);
  expect(e, `expected an AppError of kind ${kind}`).toBeInstanceOf(AppError);
  expect((e as AppError).kind).toBe(kind);
  return e as AppError;
}

/**
 * Saves a quiz for a teacher with the rules off, from real content, as createQuiz does: the public part `o`
 * changes, its private question copy (`content` changes) and the summary.
 */
async function seedQuiz(id: string, teacherId: string, o: Record<string, unknown> = {}, contentDoc: Record<string, unknown> = {}): Promise<DocumentData> {
  const content = buildContent(COURSE, SMALL);
  const q = {
    teacherId, label: id.slice(0, -17), name: 'Seeded', status: 'open', createdAt: Timestamp.fromMillis(Date.now() - 86_400_000),
    contentVersion: 1, courseName: content.courseName, sectionTitles: content.sections.map((s) => s.title), ...contentSummary(content),
    questionsPerTry: 4, practiceMode: false, ranking: true, timeLimitMinutes: 10,
    opensAt: null, closesAt: null, tryLimit: 0, shuffle: true, showAnswers: true, ...o,
  };
  await admin(async (d) => {
    await setDoc(doc(d, 'quizzes', id), q);
    await setDoc(doc(d, 'quizzes', id, 'private', 'content'), { contentVersion: 1, contentJson: encodeContent(content), ...contentDoc });
    await setDoc(doc(d, 'quizSummaries', id), {
      teacherId, name: q.name, status: q.status, createdAt: q.createdAt, opensAt: q.opensAt, closesAt: q.closesAt,
    });
  });
  return q;
}

const hex = (n: number) => n.toString(16).padStart(32, '0');

/**
 * Many started or finished tries, written in batches with the rules off, as the quiz server saves them: each
 * with its `private/built` doc when `built` is true. `startedAt(i)` in ms.
 */
async function seedTries(quizId: string, count: number, o: (i: number) => Record<string, unknown> = () => ({}), first = 0, built = false): Promise<string[]> {
  const ids: string[] = [];
  const group = built ? 250 : 500;
  await admin(async (d) => {
    for (let at = 0; at < count; at += group) {
      const b = writeBatch(d);
      for (let i = at; i < Math.min(count, at + group); i++) {
        const id = hex(first + i);
        ids.push(id);
        b.set(doc(d, 'quizzes', quizId, 'attempts', id), {
          nickname: 'Star7', nicknameKey: 'star7', status: 'started',
          startedAt: Timestamp.fromMillis(Date.UTC(2026, 10, 1) + Math.floor(i / 10) * 1000),
          questionCount: 4, sectionCounts: { s1: 3, s2: 1 }, questionIndexes: [0, 1, 2, 3], ...o(i),
        });
        if (built) b.set(doc(d, 'quizzes', quizId, 'attempts', id, 'private', 'built'), { nicknameKey: 'star7', attemptJson: '{"questions":[]}' });
      }
      await b.commit();
    }
  });
  return ids;
}
/** How many `private/built` docs are left under a quiz's tries (with the rules off). */
const countBuilt = (quizId: string, ids: string[]) =>
  admin(async (d) => (await Promise.all(ids.map((id) => getDoc(doc(d, 'quizzes', quizId, 'attempts', id, 'private', 'built'))))).filter((x) => x.exists()).length);

const countTries = (quizId: string) =>
  admin(async (d) => (await getCountFromServer(collection(d, 'quizzes', quizId, 'attempts'))).data().count);
const rawDoc = (path: string) => admin(async (d) => { const s = await getDoc(doc(d, path)); return s.exists() ? s.data() : undefined; });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
  // Sign everybody in once so their user IDs are known, then make the owner record.
  await asAlice();
  await asBob();
  await asOwner();
}, 60_000);
afterAll(async () => { await signOut(); await env?.cleanup(); });

beforeEach(async () => {
  await signOut();
  await env.clearFirestore();
  const t = Timestamp.fromMillis(Date.now() - 86_400_000);
  await admin(async (d) => {
    await setDoc(doc(d, 'owners', owner.uid), { createdAt: t });
    await setDoc(doc(d, 'teachers', alice.uid), { name: 'Alice', email: 'alice@example.com', approvedAt: t, approvedBy: owner.uid });
    await setDoc(doc(d, 'teachers', bob.uid), { name: 'Bob', email: 'bob@example.com', approvedAt: t, approvedBy: owner.uid });
    await setDoc(doc(d, 'courses', COURSE.id), { name: COURSE.name, sections: COURSE.sections, active: true, createdAt: t, updatedAt: t });
  });
});

describe('full flow', () => {
  it('goes from owner approval to a saved result', async () => {
    const rita = await testSignIn({ uid: 'rita', name: 'Rita', email: 'rita@example.com' });
    expect(await getAccess(null)).toBe('signed-out');
    expect(await getAccess(rita)).toBe('none');
    await requestAccess(rita);
    expect(await getAccess(rita)).toBe('requested');

    await asOwner();
    expect(await getAccess(owner)).toBe('owner');
    const requests = await listRequests();
    expect(requests.map((r) => [r.uid, r.name, r.email])).toEqual([[rita.uid, 'Rita', 'rita@example.com']]);
    await approveTeacher(rita.uid, owner.uid);
    expect(await listRequests()).toEqual([]);
    expect((await listTeachers()).map((t) => t.uid).sort()).toEqual([alice.uid, bob.uid, rita.uid].sort());

    await testSignIn({ uid: 'rita', name: 'Rita', email: 'rita@example.com' });
    expect(await getAccess(rita)).toBe('teacher');
    const course = (await listCourses()).find((c) => c.id === COURSE.id);
    expect(course).toEqual(COURSE);
    const mine = fixedQuestion('rita-q1');
    await saveQuestion({ id: mine.id, teacherId: rita.uid, teacherName: rita.name, courseId: course!.id, question: mine });
    const saved = await listBank();
    expect(saved.map((q) => [q.teacherId, q.teacherName, q.question])).toEqual([[rita.uid, 'Rita', mine]]);

    const id = newQuizId('rita-221-week1');
    await createQuiz(id, rita.uid, 'Week 1', 'rita-221-week1', course!, [...SMALL, mine], settings());
    expect((await listQuizzes(rita.uid)).map((q) => [q.id, q.name, q.status])).toEqual([[id, 'Week 1', 'open']]);

    await asStudent();
    const quiz = await loadQuiz(id);
    expect(quiz.questionCount).toBe(5);
    expect('content' in quiz).toBe(false);
    // The quiz server saves tries (tests/functions); here it is seeded as the server saves it.
    const [tryId] = await seedTries(id, 1, () => ({
      questionCount: 5, sectionCounts: { s1: 4, s2: 1 }, questionIndexes: [0, 1, 2, 3, 4], status: 'finished', finishedAt: Timestamp.now(),
      totalScore: 0, sectionScores: { s1: 0, s2: 0 }, secondsUsed: 1, endedBy: 'student', questionResults: [0, 0, 0, 0, 0],
    }));

    await testSignIn({ uid: 'rita', name: 'Rita', email: 'rita@example.com' });
    const { records, next } = await loadTries(id);
    expect(next).toBeUndefined();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      id: tryId, nickname: 'Star7', nicknameKey: 'star7', status: 'finished', totalScore: 0, secondsUsed: 1,
      endedBy: 'student', questionResults: [0, 0, 0, 0, 0], questionIndexes: [0, 1, 2, 3, 4], questionCount: 5,
    });
    expect(records[0]!.startedAt).toBeInstanceOf(Date);
  });
});

describe('student', () => {
  const ID = 'alice-221-week3-abcdefghjkmnpqrs';

  it('a missing quiz and a closed quiz give the same unavailable error', async () => {
    await seedQuiz(ID, alice.uid, { status: 'closed' });
    const closed = await expectKind(loadQuiz(ID), 'unavailable');
    const missing = await expectKind(loadQuiz('alice-gone-abcdefghjkmnpqrs'), 'unavailable');
    const badId = await expectKind(loadQuiz('../owners/x'), 'unavailable');
    expect(closed.message).toBe(missing.message);
    expect(badId.message).toBe(missing.message);
  });

  it('loads the public part of an open quiz with its settings, but never its questions', async () => {
    const opensAt = Date.now() + 86_400_000;
    await seedQuiz(ID, alice.uid, { opensAt: Timestamp.fromMillis(opensAt), tryLimit: 3, shuffle: false, showAnswers: false, questionsPerTry: 2, practiceMode: true, ranking: false });
    const q = await loadQuiz(ID);
    expect(q).toMatchObject({
      id: ID, teacherId: alice.uid, label: 'alice-221-week3', name: 'Seeded', status: 'open', questionCount: 4,
      sectionIds: ['s1', 's2'], sectionCounts: { s1: 3, s2: 1 }, timeLimitMinutes: 10, tryLimit: 3, shuffle: false, showAnswers: false,
      closesAt: null, questionsPerTry: 2, practiceMode: true, ranking: false, courseName: COURSE.name,
      sectionTitles: COURSE.sections.slice(0, 2).map((s) => s.title),
    });
    expect(q.opensAt?.getTime()).toBe(opensAt);
    expect(JSON.stringify(q)).not.toContain('contentJson');
    expect('content' in q).toBe(false);
  });

  it('refuses public quiz data that is not valid', async () => {
    const bad: Record<string, unknown>[] = [
      { questionCount: 5 },
      { sectionCounts: { s1: 2, s2: 1 } },
      { sectionIds: ['s1', 's1'] },
      { sectionIds: ['s1', 's3'] },
      { sectionTitles: ['Only one'] },
      { questionsPerTry: 5 },
      { practiceMode: 'yes' },
      { ranking: 'yes' },
      { timeLimitMinutes: 7 },
      { timeLimitMinutes: 0 },
      { timeLimitMinutes: 125 },
      { contentVersion: 2 },
      { tryLimit: 4 },
    ];
    for (const o of bad) {
      await seedQuiz(ID, alice.uid, o);
      await expectKind(loadQuiz(ID), 'invalid');
    }
  });

  it('the student module does not load Firebase Auth', () => {
    // Follows every relative import from src/data/student.ts and checks the packages each file loads.
    const seen = new Set<string>();
    const packages = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g)) {
        const spec = m[1] ?? m[2] ?? m[3]!;
        if (!spec.startsWith('.')) { packages.add(spec); continue; }
        const base = resolve(dirname(file), spec);
        const candidates = [base, `${base}.ts`, `${base}.tsx`, resolve(base, 'index.ts')];
        const found = candidates.find((c) => { try { readFileSync(c); return true; } catch { return false; } });
        if (found) visit(found);
      }
    };
    visit(resolve('src/data/student.ts'));
    expect([...seen].some((f) => f.endsWith('src/data/auth.ts'))).toBe(false);
    expect([...packages].filter((p) => /auth/.test(p))).toEqual([]);
    expect(packages.has('firebase/firestore')).toBe(true);
    expect(packages.has('firebase/functions')).toBe(true);
  });
});

describe('access', () => {
  it('watches the user and can cancel a request', async () => {
    const seen: (Person | null)[] = [];
    const stop = watchUser((p) => seen.push(p));
    const rex = await testSignIn({ uid: 'rex', name: 'Rex', email: 'rex@example.com' });
    await requestAccess(rex);
    expect(await getAccess(rex)).toBe('requested');
    await cancelRequest(rex.uid);
    expect(await getAccess(rex)).toBe('none');
    await signOut();
    stop();
    expect(seen.at(0)).toBeNull();
    expect(seen).toContainEqual(rex);
    expect(seen.at(-1)).toBeNull();
  });

  it('an owner can reject a request and remove a teacher', async () => {
    const rex = await testSignIn({ uid: 'rex', name: 'Rex', email: 'rex@example.com' });
    await requestAccess(rex);
    await asOwner();
    await rejectRequest(rex.uid);
    expect(await listRequests()).toEqual([]);
    await removeTeacher(bob.uid, owner.uid);
    expect((await listTeachers()).map((t) => t.uid)).not.toContain(bob.uid);
    // The marker stops the teacher code from adding Bob back; approving him by hand removes it.
    expect(await rawDoc(`removedTeachers/${bob.uid}`)).toMatchObject({ removedBy: owner.uid });
    await admin((d) => setDoc(doc(d, 'teacherRequests', bob.uid), { name: 'Bob', email: 'bob@example.com', createdAt: Timestamp.now() }));
    await approveTeacher(bob.uid, owner.uid);
    expect(await rawDoc(`removedTeachers/${bob.uid}`)).toBeUndefined();
    await removeTeacher(bob.uid, owner.uid);
    await asBob();
    expect(await getAccess(bob)).toBe('none');
    await expectKind(listCourses(), 'denied');
  });

  it('removing a teacher closes all their open links (quiz and summary) and nothing else; approving them again lets them reopen one', async () => {
    await asBob();
    const open1 = newQuizId('bob-open1');
    const open2 = newQuizId('bob-open2');
    const shut = newQuizId('bob-shut');
    for (const id of [open1, open2, shut]) await createQuiz(id, bob.uid, id, id.slice(0, id.lastIndexOf('-')), COURSE, SMALL, settings());
    await setQuizStatus(shut, 'closed');
    await asAlice();
    const hers = newQuizId('alice-open');
    await createQuiz(hers, alice.uid, 'Hers', 'alice-open', COURSE, SMALL, settings());

    await asOwner();
    expect(await removeTeacher(bob.uid, owner.uid)).toBe(2);
    for (const id of [open1, open2, shut]) {
      expect((await rawDoc(`quizzes/${id}`))?.status).toBe('closed');
      expect((await rawDoc(`quizSummaries/${id}`))?.status).toBe('closed');
    }
    expect((await rawDoc(`quizzes/${hers}`))?.status).toBe('open');
    expect((await rawDoc(`quizSummaries/${hers}`))?.status).toBe('open');
    expect(await rawDoc(`teachers/${bob.uid}`)).toBeUndefined();
    // Questions, quizzes and results are kept: the quiz documents are still there.
    expect(await rawDoc(`quizzes/${open1}`)).toBeDefined();

    // Approved again, Bob can reopen his own link.
    await admin((d) => setDoc(doc(d, 'teacherRequests', bob.uid), { name: 'Bob', email: 'bob@example.com', createdAt: Timestamp.now() }));
    await approveTeacher(bob.uid, owner.uid);
    await asBob();
    await setQuizStatus(open1, 'open');
    expect((await rawDoc(`quizzes/${open1}`))?.status).toBe('open');
  });

  it('removing a teacher with 12 open links closes them all (several small batches)', async () => {
    await asBob();
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) {
      const id = newQuizId(`bob-many${i}`);
      await createQuiz(id, bob.uid, `Many ${i}`, `bob-many${i}`, COURSE, SMALL, settings());
      ids.push(id);
    }
    await asOwner();
    expect(await removeTeacher(bob.uid, owner.uid)).toBe(12);
    for (const id of ids) expect((await rawDoc(`quizSummaries/${id}`))?.status).toBe('closed');
    for (const id of ids) expect((await rawDoc(`quizzes/${id}`))?.status).toBe('closed');
  });

  it('a teacher cannot use owner functions', async () => {
    await asAlice();
    await expectKind(listRequests(), 'denied');
    await expectKind(listAllQuizzes(), 'denied');
    await expectKind(addStarterCourses(), 'denied');
  });
});

// The Auth emulator keeps the emails it would send. Each has a code and a link, as in the real email.
type OobCode = { email: string; oobCode: string; oobLink: string; requestType: string };
async function emails(email: string, type: 'VERIFY_EMAIL' | 'PASSWORD_RESET'): Promise<OobCode[]> {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const r = await fetch(`http://${host}/emulator/v1/projects/${PROJECT}/oobCodes`);
  const all = ((await r.json()) as { oobCodes?: OobCode[] }).oobCodes ?? [];
  return all.filter((c) => c.email === email && c.requestType === type);
}
/** Opens the newest verification link sent to this email, as the teacher would. */
async function clickVerifyLink(email: string): Promise<void> {
  const link = (await emails(email, 'VERIFY_EMAIL')).at(-1);
  if (!link) throw new Error(`No verification email for ${email}`);
  const r = await fetch(link.oobLink);
  expect(r.ok).toBe(true);
}
let runs = 0;
const newEmail = (who: string) => `${who}-${Date.now()}-${runs++}@example.com`;
const PASSWORD = 'long-enough-1';

describe('email and password accounts', () => {
  it('a new account verifies its email, asks for access, waits, and works once the owner approves', async () => {
    const email = newEmail('pia');
    const p = await emailSignUp('  Pia \n  Password ', email, PASSWORD);
    expect(p).toMatchObject({ name: 'Pia Password', email, verified: false });
    expect(await emails(email, 'VERIFY_EMAIL')).toHaveLength(1);

    // Not verified: nothing teacher-side, not even asking for access or checking it.
    await expectKind(requestAccess(p), 'denied');
    await expectKind(getAccess(p), 'denied');
    await expectKind(listCourses(), 'denied');
    expect(await rawDoc(`teacherRequests/${p.uid}`)).toBeUndefined();
    // Pressing "I've verified" too early changes nothing.
    expect((await refreshUser())?.verified).toBe(false);

    await clickVerifyLink(email);
    const v = await refreshUser();
    expect(v).toMatchObject({ uid: p.uid, name: 'Pia Password', email, verified: true });
    // Verified but not approved: exactly like a new Google account.
    expect(await getAccess(v!)).toBe('none');
    await requestAccess(v!);
    expect(await getAccess(v!)).toBe('requested');
    expect(await rawDoc(`teacherRequests/${p.uid}`)).toMatchObject({ name: 'Pia Password', email });
    await expectKind(listCourses(), 'denied');

    await asOwner();
    await approveTeacher(p.uid, owner.uid);
    await signOut();
    const back = await emailSignIn(email, PASSWORD);
    expect(back).toMatchObject({ uid: p.uid, verified: true });
    expect(await getAccess(back)).toBe('teacher');
    const course = (await listCourses()).find((c) => c.id === COURSE.id);
    const id = newQuizId('pia-221-week1');
    await createQuiz(id, back.uid, 'Week 1', 'pia-221-week1', course!, SMALL, settings());
    expect((await listQuizzes(back.uid)).map((q) => q.id)).toEqual([id]);
  });

  it('sends the verification email again', async () => {
    const email = newEmail('rae');
    await emailSignUp('Rae', email, PASSWORD);
    await resendVerification();
    expect(await emails(email, 'VERIFY_EMAIL')).toHaveLength(2);
  });

  it('a wrong password and an unknown email give the same message', async () => {
    const email = newEmail('sol');
    await emailSignUp('Sol', email, PASSWORD);
    await signOut();
    const wrong = await expectKind(emailSignIn(email, 'not-the-password'), 'invalid');
    const unknown = await expectKind(emailSignIn(newEmail('nobody'), PASSWORD), 'invalid');
    expect(wrong.message).toBe(WRONG_LOGIN);
    expect(unknown.message).toBe(WRONG_LOGIN);
  });

  it('a reset sends a link only to an existing account, and says the same either way', async () => {
    const email = newEmail('tia');
    await emailSignUp('Tia', email, PASSWORD);
    await signOut();
    await sendReset(email);
    await sendReset(newEmail('nobody')); // no error
    expect(await emails(email, 'PASSWORD_RESET')).toHaveLength(1);
  });

  it('an email already used cannot make a second account', async () => {
    const email = newEmail('uri');
    await emailSignUp('Uri', email, PASSWORD);
    await signOut();
    expect((await expectKind(emailSignUp('Uri Again', email, PASSWORD), 'invalid')).message).toBe(SIGN_UP_FAILED);
  });

  it('an owner record gives owner access only with Google sign-in, as in the rules', async () => {
    const email = newEmail('ola');
    const p = await emailSignUp('Ola', email, PASSWORD);
    await clickVerifyLink(email);
    const v = (await refreshUser())!;
    await admin((d) => setDoc(doc(d, 'owners', p.uid), { createdAt: Timestamp.now() }));
    // Signed in with email and password: no Settings, and no owner powers in the rules either.
    expect(await getAccess(v)).toBe('none');
    await expectKind(listRequests(), 'denied');
    // With a teacher record too, the account is a teacher, never the owner.
    await admin((d) => setDoc(doc(d, 'teachers', p.uid), { name: 'Ola', email, approvedAt: Timestamp.now(), approvedBy: owner.uid }));
    expect(await getAccess(v)).toBe('teacher');
    await expectKind(listTeachers(), 'denied');
    // The Google owner still gets owner access.
    expect(await getAccess(await asOwner())).toBe('owner');
  });

  it('refuses a short password or an empty name before contacting Firebase', async () => {
    const email = newEmail('vic');
    await expectKind(emailSignUp('Vic', email, 'short'), 'invalid');
    await expectKind(emailSignUp('   ', email, PASSWORD), 'invalid');
    await expectKind(emailSignIn(email, PASSWORD), 'invalid'); // so no account was made
  });
});

describe('teacher questions and quizzes', () => {
  it('saves, edits and deletes only their own questions; every teacher lists the whole bank with author names', async () => {
    await asAlice();
    const q = fixedQuestion('qa1');
    await saveQuestion({ id: 'qa1', teacherId: alice.uid, teacherName: 'Alice', courseId: COURSE.id, question: q });
    const created = await rawDoc('questions/qa1');
    expect(created?.teacherName).toBe('Alice');
    const edited = fixedQuestion('qa1', 's2', 'What is 3 + 3?');
    // A save refreshes the name.
    await saveQuestion({ id: 'qa1', teacherId: alice.uid, teacherName: '  Alice   Smith ', courseId: COURSE.id, question: edited });
    const after = await rawDoc('questions/qa1');
    expect(after?.createdAt).toEqual(created?.createdAt);
    expect(after?.sectionId).toBe('s2');
    expect(after?.teacherName).toBe('Alice Smith');
    expect(await listBank()).toEqual([{ id: 'qa1', teacherId: alice.uid, teacherName: 'Alice Smith', courseId: COURSE.id, question: edited }]);
    await expectKind(saveQuestion({ id: 'qa2', teacherId: alice.uid, teacherName: 'Alice', courseId: COURSE.id, question: { ...q, id: 'qa2', title: '' } }), 'invalid');

    await asBob();
    // An empty name is saved as "A teacher"; a long one is cut to 80 characters.
    await saveQuestion({ id: 'qb1', teacherId: bob.uid, teacherName: '   ', courseId: COURSE.id, question: fixedQuestion('qb1') });
    expect((await rawDoc('questions/qb1'))?.teacherName).toBe('A teacher');
    const long = 'بوب'.repeat(40);
    await saveQuestion({ id: 'qb1', teacherId: bob.uid, teacherName: long, courseId: COURSE.id, question: fixedQuestion('qb1') });
    expect((await rawDoc('questions/qb1'))?.teacherName).toBe(long.slice(0, 80));
    // Bob sees Alice's question with her name, newest change first, and works out which are his.
    const bank = await listBank();
    expect(bank.map((x) => [x.id, x.teacherId, x.teacherName])).toEqual([['qb1', bob.uid, long.slice(0, 80)], ['qa1', alice.uid, 'Alice Smith']]);
    expect(bank.filter((x) => x.teacherId === bob.uid).map((x) => x.id)).toEqual(['qb1']);
    // He cannot change or delete it: a save with Alice's ID is refused, and so is a delete.
    await expectKind(saveQuestion({ id: 'qa1', teacherId: bob.uid, teacherName: 'Bob', courseId: COURSE.id, question: fixedQuestion('qa1', 's1', 'Bob was here?') }), 'denied');
    await expectKind(saveQuestion({ id: 'qa1', teacherId: alice.uid, teacherName: 'Alice', courseId: COURSE.id, question: fixedQuestion('qa1', 's1', 'Bob was here?') }), 'denied');
    await expectKind(deleteQuestion('qa1'), 'denied');
    expect((await rawDoc('questions/qa1'))?.contentJson).toBe(after?.contentJson);
    // A duplicate is his own copy.
    await saveQuestion({ id: 'qb2', teacherId: bob.uid, teacherName: 'Bob', courseId: COURSE.id, question: { ...edited, id: 'qb2', title: 'Copy of Fixed qa1' } });
    expect((await listBank()).find((x) => x.id === 'qb2')?.teacherId).toBe(bob.uid);

    await asStudent();
    await expectKind(listBank(), 'denied');

    await asOwner();
    expect((await listBank()).map((x) => x.id).sort()).toEqual(['qa1', 'qb1', 'qb2']);

    await asAlice();
    await deleteQuestion('qa1');
    expect((await listBank()).map((x) => x.id).sort()).toEqual(['qb1', 'qb2']);
  });

  it('lists an older question saved without a name as "A teacher", and leaves out broken ones', async () => {
    const t = Timestamp.fromMillis(Date.now() - 1000);
    const q = fixedQuestion('old1');
    await admin(async (d) => {
      await setDoc(doc(d, 'questions/old1'), { teacherId: 'x', courseId: COURSE.id, sectionId: 's1', contentVersion: 1, contentJson: JSON.stringify(q), createdAt: t, updatedAt: t });
      await setDoc(doc(d, 'questions/bad1'), { teacherId: 'x', teacherName: 'X', courseId: COURSE.id, sectionId: 's1', contentVersion: 1, contentJson: '{', createdAt: t, updatedAt: t });
    });
    await asBob();
    expect(await listBank()).toEqual([{ id: 'old1', teacherId: 'x', teacherName: 'A teacher', courseId: COURSE.id, question: q }]);
  });

  it('loadBank also lists questions of a type this site does not have, apart from the usable ones', async () => {
    const t = Timestamp.fromMillis(Date.now() - 1000);
    const ok = fixedQuestion('ok1');
    const future = { kind: 'generated', id: 'fut1', sectionId: 's2', title: ' From a newer site ', templateId: 'z99', templateVersion: 1, parameters: { ranges: {} } };
    const newerCopy = { ...fixedQuestion('ver2'), title: 'Newer copy version' };
    await admin(async (d) => {
      const base = { teacherId: 'x', teacherName: 'Xena', courseId: COURSE.id, createdAt: t, updatedAt: t };
      await setDoc(doc(d, 'questions/ok1'), { ...base, sectionId: 's1', contentVersion: 1, contentJson: JSON.stringify(ok) });
      await setDoc(doc(d, 'questions/fut1'), { ...base, sectionId: 's2', contentVersion: 1, contentJson: JSON.stringify(future) });
      await setDoc(doc(d, 'questions/ver2'), { ...base, sectionId: 's1', contentVersion: 2, contentJson: JSON.stringify(newerCopy) });
      await setDoc(doc(d, 'questions/bad2'), { ...base, sectionId: 's1', contentVersion: 1, contentJson: JSON.stringify({ ...ok, id: 'bad2', title: '' }) });
    });
    await asBob();
    const bank = await loadBank();
    expect(bank.questions.map((q) => q.id)).toEqual(['ok1']);
    expect(bank.unsupported.map((u) => [u.id, u.sectionId, u.title, u.teacherName]).sort()).toEqual([
      ['fut1', 's2', 'From a newer site', 'Xena'], ['ver2', 's1', 'Newer copy version', 'Xena'],
    ]);
    expect(await listBank()).toEqual(bank.questions);
  });

  it('question changes do not change an existing quiz', async () => {
    await asAlice();
    const q = fixedQuestion('qa1');
    await saveQuestion({ id: 'qa1', teacherId: alice.uid, teacherName: 'Alice', courseId: COURSE.id, question: q });
    const id = newQuizId('alice-week1');
    await createQuiz(id, alice.uid, 'Week 1', 'alice-week1', COURSE, [q], settings());
    await saveQuestion({ id: 'qa1', teacherId: alice.uid, teacherName: 'Alice', courseId: COURSE.id, question: fixedQuestion('qa1', 's1', 'Changed?') });
    await deleteQuestion('qa1');
    const quiz = await getQuiz(id);
    expect(quiz.content.sections[0]!.questions[0]).toEqual(q);
  });

  it('createQuiz saves the public part, the private question copy and the summary, in one batch', async () => {
    await asAlice();
    const id = newQuizId('alice-split');
    await createQuiz(id, alice.uid, 'Split', 'alice-split', COURSE, BUILT_IN, settings());
    const pub = (await rawDoc(`quizzes/${id}`))!;
    expect(pub).not.toHaveProperty('contentJson');
    expect(pub).toMatchObject({
      questionCount: 74, questionsPerTry: 20, practiceMode: false, ranking: true, contentVersion: 1, courseName: COURSE.name,
      sectionTitles: COURSE.sections.map((s) => s.title),
    });
    const priv = (await rawDoc(`quizzes/${id}/private/content`))!;
    expect(Object.keys(priv).sort()).toEqual(['contentJson', 'contentVersion']);
    expect(JSON.parse(priv.contentJson as string)).toEqual(buildContent(COURSE, BUILT_IN));
    expect(await rawDoc(`quizSummaries/${id}`)).toMatchObject({ name: 'Split', status: 'open' });
    const quiz = await getQuiz(id);
    expect(quiz.content).toEqual(buildContent(COURSE, BUILT_IN));
    expect(quiz.questionsPerTry).toBe(20);

    // A small quiz uses every question by default; a chosen number and practice mode are saved.
    const small = newQuizId('alice-small');
    await createQuiz(small, alice.uid, 'Small', 'alice-small', COURSE, SMALL, settings());
    expect((await getQuiz(small)).questionsPerTry).toBe(4);
    const chosen = newQuizId('alice-chosen');
    await createQuiz(chosen, alice.uid, 'Chosen', 'alice-chosen', COURSE, BUILT_IN, settings({ questionsPerTry: 7, practiceMode: true, ranking: false }));
    expect(await getQuiz(chosen)).toMatchObject({ questionsPerTry: 7, practiceMode: true, ranking: false });
    // The settings alone, without the question copy.
    const settingsOnly = await getPublicQuiz(chosen);
    expect(settingsOnly).toMatchObject({ id: chosen, name: 'Chosen', questionsPerTry: 7, practiceMode: true, ranking: false, status: 'open' });
    expect('content' in settingsOnly).toBe(false);
    for (const n of [0, 75, 2.5]) {
      await expectKind(createQuiz(newQuizId('alice-bad'), alice.uid, 'Bad', 'alice-bad', COURSE, BUILT_IN, settings({ questionsPerTry: n })), 'invalid');
    }

    // Students and other teachers cannot read the question copy.
    await asBob();
    await expectKind(getQuiz(id), 'denied');
    await asStudent();
    expect('content' in await loadQuiz(id)).toBe(false);
  });

  it('getQuiz refuses a quiz whose private copy is missing or does not match the public part', async () => {
    const ID = 'alice-mismatch-abcdefghjkmnpqrs';
    await asAlice();
    for (const [o, c] of [
      [{ questionCount: 5, sectionCounts: { s1: 4, s2: 1 }, questionsPerTry: 5 }, {}],
      [{ sectionCounts: { s1: 2, s2: 2 } }, {}],
      [{ sectionIds: ['s2', 's1'], sectionCounts: { s2: 1, s1: 3 }, sectionTitles: [COURSE.sections[1]!.title, COURSE.sections[0]!.title] }, {}],
      [{ sectionTitles: ['A', 'B'] }, {}],
      [{}, { contentJson: '{"version":1}' }],
      [{}, { contentVersion: 2 }],
    ] as [Record<string, unknown>, Record<string, unknown>][]) {
      await seedQuiz(ID, alice.uid, o, c);
      await expectKind(getQuiz(ID), 'invalid');
    }
    await admin((d) => deleteDoc(doc(d, 'quizzes', ID, 'private', 'content')));
    await expectKind(getQuiz(ID), 'invalid');
  });

  it('calling createQuiz twice with the same ID makes one quiz and one summary', async () => {
    await asAlice();
    const id = newQuizId('alice-221-week2');
    expect(id).toMatch(/^alice-221-week2-[23456789abcdefghjkmnpqrstuvwxyz]{16}$/);
    const s = settings({ tryLimit: 2, shuffle: false });
    await Promise.all([
      createQuiz(id, alice.uid, 'Week 2', 'alice-221-week2', COURSE, SMALL, s),
      createQuiz(id, alice.uid, 'Week 2', 'alice-221-week2', COURSE, SMALL, s),
    ]);
    await createQuiz(id, alice.uid, 'Week 2', 'alice-221-week2', COURSE, SMALL, s);
    // Different data under the same ID is not reported as success, and says the ID is taken
    // (the page makes a new code once and tries again; nothing is overwritten).
    const taken = [
      await expectKind(createQuiz(id, alice.uid, 'Other name', 'alice-221-week2', COURSE, SMALL, s), 'invalid'),
      await expectKind(createQuiz(id, alice.uid, 'Week 2', 'alice-221-week2', COURSE, BUILT_IN, s), 'invalid'),
      await expectKind(createQuiz(id, alice.uid, 'Week 2', 'alice-221-week2', COURSE, SMALL, { ...s, tryLimit: 3 }), 'invalid'),
      await expectKind(createQuiz(id, alice.uid, 'Week 2', 'alice-221-week2', COURSE, SMALL, { ...s, ranking: false }), 'invalid'),
    ];
    for (const e of taken) expect(e).toBeInstanceOf(IdTakenError);
    // The quiz under the ID is Alice's own (a lost reply, then she changed the form): the page keeps that link.
    for (const e of taken) expect((e as IdTakenError).mine).toBe(true);
    // Content that is not valid is invalid too, but not a taken ID.
    expect(await expectKind(createQuiz(newQuizId('alice-x'), alice.uid, 'W', 'alice-x', COURSE, [], s), 'invalid')).not.toBeInstanceOf(IdTakenError);
    expect(await admin(async (d) => (await getDocs(collection(d, 'quizzes'))).size)).toBe(1);
    expect(await admin(async (d) => (await getDocs(collection(d, 'quizSummaries'))).size)).toBe(1);
    expect(await rawDoc(`quizzes/${id}/private/content`)).toBeDefined();
    const quiz = await getQuiz(id);
    expect(quiz).toMatchObject({ name: 'Week 2', status: 'open', tryLimit: 2, shuffle: false, showAnswers: true, timeLimitMinutes: 10 });
  });

  it('another teacher\'s quiz under the ID gives denied, not a taken ID of this teacher', async () => {
    const ID = 'alice-221-clash-abcdefghjkmnpqrs';
    await seedQuiz(ID, 'bob');
    await asAlice();
    // Its private copy cannot be read, so it cannot be told apart from missing access.
    expect(await expectKind(createQuiz(ID, alice.uid, 'Week 2', 'alice-221-clash', COURSE, SMALL, settings()), 'denied')).not.toBeInstanceOf(IdTakenError);
    expect(await rawDoc(`quizzes/${ID}`)).toMatchObject({ teacherId: 'bob', name: 'Seeded' });
  });

  it('checks the quiz before saving', async () => {
    await asAlice();
    const id = newQuizId('alice-week1');
    await expectKind(createQuiz(id, alice.uid, '', 'alice-week1', COURSE, SMALL, settings()), 'invalid');
    await expectKind(createQuiz(id, alice.uid, 'W', 'alice-week1', COURSE, [], settings()), 'invalid');
    await expectKind(createQuiz(id, alice.uid, 'W', 'alice-week1', COURSE, SMALL, settings({ timeLimitMinutes: 7 })), 'invalid');
    await expectKind(createQuiz(id, alice.uid, 'W', 'alice-week1', COURSE, SMALL, settings({ closesAt: Date.now() - 1000 })), 'invalid');
    await expectKind(createQuiz(id, alice.uid, 'W', 'bob-week1', COURSE, SMALL, settings()), 'invalid');
    await expectKind(createQuiz('alice-week1-0000000000000000', alice.uid, 'W', 'alice-week1', COURSE, SMALL, settings()), 'invalid');
    // Another teacher's user ID is refused by the rules.
    await expectKind(createQuiz(id, bob.uid, 'W', 'alice-week1', COURSE, SMALL, settings()), 'denied');
  });

  it('saves dates and changes settings, name and status with the summary', async () => {
    await asAlice();
    const opensAt = Date.now() + 3_600_000;
    const closesAt = Date.now() + 7_200_000;
    const id = newQuizId('alice-week1');
    await createQuiz(id, alice.uid, 'Week 1', 'alice-week1', COURSE, SMALL, settings({ opensAt, closesAt, timeLimitMinutes: 45 }));
    let quiz = await getQuiz(id);
    expect([quiz.opensAt?.getTime(), quiz.closesAt?.getTime(), quiz.timeLimitMinutes]).toEqual([opensAt, closesAt, 45]);
    const [summary] = await listQuizzes(alice.uid);
    expect(summary?.opensAt?.getTime()).toBe(opensAt);

    await renameQuiz(id, '  Week one  ');
    await setQuizStatus(id, 'closed');
    await updateQuizSettings(id, { tryLimit: 5, shuffle: false, showAnswers: false, practiceMode: true, ranking: false });
    quiz = await getQuiz(id);
    expect(quiz).toMatchObject({ name: 'Week one', status: 'closed', tryLimit: 5, shuffle: false, showAnswers: false, practiceMode: true, ranking: false });
    expect(await rawDoc(`quizSummaries/${id}`)).toMatchObject({ name: 'Week one', status: 'closed' });
    await updateQuizSettings(id, { status: 'open', name: 'Week 1' });
    expect(await rawDoc(`quizSummaries/${id}`)).toMatchObject({ name: 'Week 1', status: 'open' });

    await expectKind(updateQuizSettings(id, { tryLimit: 4 as 3 }), 'invalid');
    await expectKind(updateQuizSettings(id, { timeLimitMinutes: 20 } as never), 'invalid');
    await expectKind(updateQuizSettings(id, { questionsPerTry: 2 } as never), 'invalid');
    await expectKind(updateQuizSettings(id, { practiceMode: 'yes' as never }), 'invalid');
    await expectKind(updateQuizSettings(id, { ranking: 'yes' as never }), 'invalid');
    await expectKind(renameQuiz(id, ''), 'invalid');
    await asBob();
    await expectKind(renameQuiz(id, 'Mine'), 'denied');
    await expectKind(setQuizStatus(id, 'closed'), 'denied');
  });

  it('lists only their own quizzes, newest first', async () => {
    await seedQuiz('alice-old-abcdefghjkmnpqrs', 'x', {});
    await asAlice();
    const a = newQuizId('alice-a');
    await createQuiz(a, alice.uid, 'A', 'alice-a', COURSE, SMALL, settings());
    const b = newQuizId('alice-b');
    await createQuiz(b, alice.uid, 'B', 'alice-b', COURSE, SMALL, settings());
    expect((await listQuizzes(alice.uid)).map((q) => q.id)).toEqual([b, a]);
    await asOwner();
    expect((await listAllQuizzes()).map((q) => q.id)).toEqual([b, a, 'alice-old-abcdefghjkmnpqrs']);
  });
});

// Each test uses its own quiz ID. The SDK's memory cache can still hold documents that clearFirestore
// removed behind its back, and reusing their paths can stall a later query; real pages never see that.
describe('tries', () => {
  const ID = 'alice-221-big-abcdefghjkmnpqrs';

  it('2,001 tries load in groups of 500 by start time and ID, none missed or repeated', async () => {
    await seedQuiz(ID, alice.uid);
    // Ten tries share each start time, so the ID must break ties at the group edges.
    const ids = await seedTries(ID, 2001);
    await asAlice();
    const all: AttemptRecord[] = [];
    const sizes: number[] = [];
    let after: unknown;
    do {
      const page = await loadTries(ID, after);
      sizes.push(page.records.length);
      all.push(...page.records);
      after = page.next;
    } while (after !== undefined);
    expect(sizes).toEqual([500, 500, 500, 500, 1]);
    expect(all.map((r) => r.id)).toEqual(ids);
    expect(new Set(all.map((r) => r.id)).size).toBe(2001);
  });

  it('an interrupted delete of 1,001 tries can continue, leaves the quiz closed and checks nothing is left', { timeout: 120_000 }, async () => {
    const ID = 'alice-221-del-abcdefghjkmnpqrs';
    await seedQuiz(ID, alice.uid);
    const tryIds = await seedTries(ID, 1001, () => ({}), 0, true);
    await asAlice();
    const progress: [number, number][] = [];
    let calls = 0;
    let closed = 0;
    await expect(deleteQuiz(ID, alice.uid, (done, total) => {
      progress.push([done, total]);
      if (++calls === 2) throw new Error('Connection lost');
    }, () => { closed++; })).rejects.toThrow();
    expect(closed).toBe(1);
    expect(await rawDoc(`quizzes/${ID}`)).toMatchObject({ status: 'closed' });
    expect(await rawDoc(`quizSummaries/${ID}`)).toMatchObject({ status: 'closed' });
    expect(await countTries(ID)).toBe(601);
    expect(await countBuilt(ID, tryIds)).toBe(601);
    expect(progress[0]).toEqual([200, 1001]);

    // A late try arrives while deleting; the final check finds it.
    let late = false;
    await deleteQuiz(ID, alice.uid, async () => {
      if (!late) { late = true; await seedTries(ID, 1, () => ({}), 5000); }
    });
    expect(await countTries(ID)).toBe(0);
    expect(await countBuilt(ID, tryIds)).toBe(0);
    expect(await rawDoc(`quizzes/${ID}`)).toBeUndefined();
    expect(await rawDoc(`quizzes/${ID}/private/content`)).toBeUndefined();
    expect(await rawDoc(`quizSummaries/${ID}`)).toBeUndefined();

    // The final reply was lost and the teacher presses Delete again: it is already gone, so that is success.
    await deleteQuiz(ID, alice.uid, () => {});
    // But a quiz that exists and cannot be closed still fails.
    await seedQuiz('bob-keep-abcdefghjkmnpqrs', bob.uid);
    // Closing failed, so the page must not say the link is closed.
    let bobClosed = false;
    await expectKind(deleteQuiz('bob-keep-abcdefghjkmnpqrs', alice.uid, () => {}, () => { bobClosed = true; }), 'denied');
    expect(bobClosed).toBe(false);
    expect(await rawDoc('quizzes/bob-keep-abcdefghjkmnpqrs')).toMatchObject({ status: 'open' });
  });

  it('an interrupted merge of 1,001 tries can continue and checks nothing is left', { timeout: 120_000 }, async () => {
    const ID = 'alice-221-merge-abcdefghjkmnpqrs';
    await seedQuiz(ID, alice.uid);
    await seedTries(ID, 1001, (i) => (i === 0 ? { nickname: 'Moon', nicknameKey: 'moon' } : {}));
    await asAlice();
    let calls = 0;
    await expect(mergeNickname(ID, 'star7', { nickname: 'Moon', key: 'moon' }, () => {
      if (++calls === 3) throw new Error('Connection lost');
    })).rejects.toThrow();
    const left = await admin(async (d) => (await getDocs(collection(d, 'quizzes', ID, 'attempts'))).docs.filter((s) => s.data().nicknameKey === 'star7').length);
    expect(left).toBe(400);
    await mergeNickname(ID, 'star7', { nickname: 'Moon', key: 'moon' }, () => {});
    const keys = await admin(async (d) => (await getDocs(collection(d, 'quizzes', ID, 'attempts'))).docs.map((s) => `${s.data().nickname}/${s.data().nicknameKey}`));
    expect(new Set(keys)).toEqual(new Set(['Moon/moon']));
    expect(keys).toHaveLength(1001);
    await expectKind(mergeNickname(ID, 'moon', { nickname: 'Moon', key: 'moon' }, () => {}), 'invalid');
    await expectKind(mergeNickname(ID, 'moon', { nickname: 'Sun 😀', key: 'sun 😀' }, () => {}), 'invalid');
  });

  it('deletes one try and one nickname', async () => {
    const ID = 'alice-221-small-abcdefghjkmnpqrs';
    await seedQuiz(ID, alice.uid);
    const ids = await seedTries(ID, 6, (i) => (i < 3 ? { nickname: 'Moon', nicknameKey: 'moon' } : {}), 0, true);
    await asAlice();
    await deleteTry(ID, ids[5]!);
    expect(await countTries(ID)).toBe(5);
    expect(await countBuilt(ID, ids)).toBe(5);
    const progress: number[] = [];
    await deleteNickname(ID, 'moon', (done) => { progress.push(done); });
    expect(progress.at(-1)).toBe(3);
    expect(await countBuilt(ID, ids)).toBe(2);
    expect((await loadTries(ID)).records.map((r) => r.nicknameKey)).toEqual(['star7', 'star7']);
    await asBob();
    await expectKind(loadTries(ID), 'denied');
    await expectKind(deleteTry(ID, ids[3]!), 'denied');
  });

  it('loads the dashboard: open and closed quizzes, tries only for open ones, stopping at 2,000', async () => {
    const OPEN = 'alice-open-abcdefghjkmnpqrs';
    const OPEN2 = 'alice-open2-abcdefghjkmnpqrs';
    const CLOSED = 'alice-closed-abcdefghjkmnpqrs';
    await seedQuiz(OPEN, alice.uid, { createdAt: Timestamp.fromMillis(Date.now() - 3000) });
    await seedQuiz(OPEN2, alice.uid, { createdAt: Timestamp.fromMillis(Date.now() - 2000) });
    await seedQuiz(CLOSED, alice.uid, { status: 'closed', createdAt: Timestamp.fromMillis(Date.now() - 1000) });
    await seedQuiz('bob-open-abcdefghjkmnpqrs', bob.uid);
    await seedTries(OPEN, 3, () => ({ status: 'finished', finishedAt: Timestamp.now(), totalScore: 2, sectionScores: { s1: 1, s2: 1 }, secondsUsed: 60, endedBy: 'student', questionResults: [1, 0, 0, 1] }));
    await seedTries(CLOSED, 4);
    await asAlice();
    let board = await loadDashboard(alice.uid);
    expect(board.map((q) => [q.id, q.open, q.tries.length, q.complete])).toEqual([
      [CLOSED, false, 0, true], [OPEN2, true, 0, true], [OPEN, true, 3, true],
    ]);
    const open = board[2]!;
    const titles = SMALL.map((q) => q.title);
    expect(open.questionTitles).toEqual(buildContent(COURSE, SMALL).sections.flatMap((s) => s.questions.map((q) => q.title)));
    expect(open.questionTitles.sort()).toEqual(titles.sort());
    expect(open.name).toBe('Seeded');

    // 3 tries in the newer quiz, then 2,001 in the older one: exactly 2,000 are read in total.
    await seedTries(OPEN2, 3);
    await seedTries(OPEN, 2001, () => ({}), 10_000);
    board = await loadDashboard(alice.uid);
    const [, second, third] = board;
    expect([second!.tries.length, second!.complete]).toEqual([3, true]);
    expect([third!.tries.length, third!.complete]).toEqual([1997, false]);

    // One open quiz whose saved data is not valid does not break the page.
    const BROKEN = 'alice-broken-abcdefghjkmnpqrs';
    await seedQuiz(BROKEN, alice.uid, { timeLimitMinutes: 7, createdAt: Timestamp.now() });
    await seedTries(BROKEN, 2);
    board = await loadDashboard(alice.uid);
    expect(board[0]).toMatchObject({ id: BROKEN, open: true, tries: [], questionTitles: [], complete: false });
    expect(board.slice(1).map((q) => q.tries.length)).toEqual([0, 3, 1997]);
  });
});

describe('student IDs', () => {
  const ID = 'alice-ids-abcdefghjkmnpqrs';
  /** A student ID as the quiz server saves it, with the rules off. */
  const seedIdentity = (quizId: string, tryId: string, studentId: string) =>
    admin((d) => setDoc(doc(d, 'quizzes', quizId, 'attemptIdentities', tryId), {
      studentId, createdAt: Timestamp.now(), expireAt: Timestamp.fromMillis(Date.now() + 86_400_000),
    }));
  const identityOf = (quizId: string, tryId: string) => rawDoc(`quizzes/${quizId}/attemptIdentities/${tryId}`);
  const countIdentities = (quizId: string) =>
    admin(async (d) => (await getCountFromServer(collection(d, 'quizzes', quizId, 'attemptIdentities'))).data().count);

  it('the quiz teacher loads the student IDs by try; nobody else can', async () => {
    await seedQuiz(ID, alice.uid);
    const ids = await seedTries(ID, 3, () => ({}), 0, true);
    await seedIdentity(ID, ids[0]!, '7B-14');
    await seedIdentity(ID, ids[2]!, 'الصف السابع');
    await seedIdentity(ID, ids[1]!, ' 7B-15 '); // not valid stored text: left out, never shown half-checked
    await asAlice();
    const loaded = await loadStudentIds(ID, ids);
    expect([...loaded.entries()].sort()).toEqual([[ids[0], '7B-14'], [ids[2], 'الصف السابع']].sort());
    // Only the tries asked for are read: asking for one try gives only its ID, and asking for
    // no tries reads nothing at all.
    expect([...(await loadStudentIds(ID, [ids[0]!])).entries()]).toEqual([[ids[0], '7B-14']]);
    expect((await loadStudentIds(ID, [])).size).toBe(0);
    await asBob();
    await expectKind(loadStudentIds(ID, ids), 'denied');
    await asOwner();
    await expectKind(loadStudentIds(ID, ids), 'denied');
    await asStudent();
    await expectKind(loadStudentIds(ID, ids), 'denied');
  });

  it('loads student IDs in groups of 30 try IDs, skipping missing and malformed ones', async () => {
    await seedQuiz(ID, alice.uid);
    // 65 tries span three groups of 30 (30 + 30 + 5). Try 31 has no ID saved, try 62 has one
    // that is not valid stored text, and an ID exists for a try that is never asked for.
    const ids = await seedTries(ID, 65);
    await admin(async (d) => {
      const b = writeBatch(d);
      for (const [i, t] of ids.entries()) {
        if (i === 31) continue;
        b.set(doc(d, 'quizzes', ID, 'attemptIdentities', t), {
          studentId: i === 62 ? ` S-${t.slice(-3)} ` : `S-${t.slice(-3)}`,
          createdAt: Timestamp.now(), expireAt: Timestamp.fromMillis(Date.now() + 86_400_000),
        });
      }
      b.set(doc(d, 'quizzes', ID, 'attemptIdentities', hex(4242)), {
        studentId: 'S-never-asked', createdAt: Timestamp.now(), expireAt: Timestamp.fromMillis(Date.now() + 86_400_000),
      });
      await b.commit();
    });
    await asAlice();
    const loaded = await loadStudentIds(ID, ids);
    expect(loaded.size).toBe(63);
    // The last try of the first group, the first of the second, and the very last try all load.
    expect(loaded.get(ids[29]!)).toBe(`S-${ids[29]!.slice(-3)}`);
    expect(loaded.get(ids[30]!)).toBe(`S-${ids[30]!.slice(-3)}`);
    expect(loaded.get(ids[64]!)).toBe(`S-${ids[64]!.slice(-3)}`);
    expect(loaded.has(ids[31]!)).toBe(false); // no ID saved for this try
    expect(loaded.has(ids[62]!)).toBe(false); // saved ID is not valid stored text
    expect(loaded.has(hex(4242))).toBe(false); // never asked for, so never read
    // A try ID asked for twice is read once and gives the same answer.
    expect((await loadStudentIds(ID, [...ids, ids[0]!])).size).toBe(63);
  });

  it('deleting a try deletes its student ID with it', async () => {
    await seedQuiz(ID, alice.uid);
    const ids = await seedTries(ID, 2, () => ({}), 0, true);
    await seedIdentity(ID, ids[0]!, '7B-14');
    await seedIdentity(ID, ids[1]!, '7B-15');
    await asAlice();
    await deleteTry(ID, ids[0]!);
    expect(await identityOf(ID, ids[0]!)).toBeUndefined();
    expect((await identityOf(ID, ids[1]!))?.studentId).toBe('7B-15');
    expect(await countTries(ID)).toBe(1);
  });

  it('deleting a nickname deletes its student IDs and keeps the others', async () => {
    await seedQuiz(ID, alice.uid);
    const ids = await seedTries(ID, 6, (i) => (i < 3 ? { nickname: 'Moon', nicknameKey: 'moon' } : {}), 0, true);
    for (const [i, t] of ids.entries()) await seedIdentity(ID, t, `7B-${i}`);
    await asAlice();
    // deleteNickname reads only this nickname's tries (a count and pages of 200) and deletes
    // their IDs by try ID; it reads no identity documents at all, so other students' IDs are
    // never scanned. The emulator exposes no read counter, so this is pinned by behaviour:
    // exactly Moon's three IDs go, the other three stay.
    await deleteNickname(ID, 'moon', () => {});
    expect(await countTries(ID)).toBe(3);
    expect(await countIdentities(ID)).toBe(3);
    for (const t of ids.slice(0, 3)) expect(await identityOf(ID, t)).toBeUndefined();
    for (const t of ids.slice(3)) expect(await identityOf(ID, t)).toBeDefined();
  });

  it('deleting a nickname with hundreds of tries deletes every student ID', async () => {
    await seedQuiz(ID, alice.uid);
    // 451 Moon tries: three try-delete groups of 200, then the IDs go in batches of 10 (the
    // rules check each ID's try is gone, and one batch request allows only 20 such checks, so
    // a single large identity batch is refused). Every ID must still be deleted.
    const ids = await seedTries(ID, 452, (i) => (i < 451 ? { nickname: 'Moon', nicknameKey: 'moon' } : {}));
    await admin(async (d) => {
      for (let at = 0; at < ids.length; at += 250) {
        const b = writeBatch(d);
        for (const t of ids.slice(at, at + 250)) {
          b.set(doc(d, 'quizzes', ID, 'attemptIdentities', t), {
            studentId: `S-${t.slice(-3)}`, createdAt: Timestamp.now(), expireAt: Timestamp.fromMillis(Date.now() + 86_400_000),
          });
        }
        await b.commit();
      }
    });
    await asAlice();
    const progress: number[] = [];
    await deleteNickname(ID, 'moon', (done) => { progress.push(done); });
    expect(progress.at(-1)).toBe(451);
    expect(await countTries(ID)).toBe(1);
    expect(await countIdentities(ID)).toBe(1);
    expect((await identityOf(ID, ids[451]!))?.studentId).toBe(`S-${ids[451]!.slice(-3)}`);
  });

  it('deleting a nickname leaves an ID from an earlier stop for the quiz-deletion sweep', async () => {
    await seedQuiz(ID, alice.uid);
    const ids = await seedTries(ID, 2, (i) => (i === 0 ? { nickname: 'Moon', nicknameKey: 'moon' } : {}), 0, true);
    await seedIdentity(ID, ids[0]!, '7B-14');
    await seedIdentity(ID, ids[1]!, '7B-15');
    // A try deleted earlier whose ID stayed (the delete stopped between the two). Deleting a
    // nickname no longer scans for these; the full sweep runs when the quiz is deleted, and
    // the 30-day cleanup removes any that remain.
    const gone = hex(999);
    await seedIdentity(ID, gone, '7B-99');
    await asAlice();
    await deleteNickname(ID, 'moon', () => {});
    expect(await identityOf(ID, ids[0]!)).toBeUndefined();
    expect((await identityOf(ID, gone))?.studentId).toBe('7B-99');
    expect((await identityOf(ID, ids[1]!))?.studentId).toBe('7B-15');
    await deleteQuiz(ID, alice.uid, () => {});
    expect(await countIdentities(ID)).toBe(0);
  });

  it('deleting the quiz deletes every student ID', async () => {
    await seedQuiz(ID, alice.uid);
    const ids = await seedTries(ID, 4, () => ({}), 0, true);
    for (const [i, t] of ids.entries()) await seedIdentity(ID, t, `7B-${i}`);
    await seedIdentity(ID, hex(777), '7B-77'); // left behind, its try already gone
    await asAlice();
    await deleteQuiz(ID, alice.uid, () => {});
    expect(await countTries(ID)).toBe(0);
    expect(await countIdentities(ID)).toBe(0);
    expect(await rawDoc(`quizzes/${ID}`)).toBeUndefined();
  });

  it('deleting the quiz deletes student IDs beyond one small batch', async () => {
    await seedQuiz(ID, alice.uid);
    // 25 IDs: the quiz-deletion sweep finds them all orphaned in one page, and must delete
    // them in batches of 10 for the same rules limit as nickname deletion.
    const ids = await seedTries(ID, 25);
    for (const [i, t] of ids.entries()) await seedIdentity(ID, t, `7B-${i}`);
    await asAlice();
    await deleteQuiz(ID, alice.uid, () => {});
    expect(await countTries(ID)).toBe(0);
    expect(await countIdentities(ID)).toBe(0);
  });

  it('merging nicknames keeps each student ID with its try', async () => {
    await seedQuiz(ID, alice.uid);
    const ids = await seedTries(ID, 3, (i) => (i === 0 ? { nickname: 'Moon', nicknameKey: 'moon' } : {}), 0, true);
    await seedIdentity(ID, ids[1]!, '7B-14');
    await asAlice();
    await mergeNickname(ID, 'star7', { nickname: 'Moon', key: 'moon' }, () => {});
    const loaded = await loadStudentIds(ID, ids);
    expect(loaded.get(ids[1]!)).toBe('7B-14');
    const { records } = await loadTries(ID);
    expect(records.find((r) => r.id === ids[1])?.nicknameKey).toBe('moon');
  });
});

describe('owner', () => {
  it('closes another teacher\'s quiz without reading it', async () => {
    const ID = 'bob-212-abcdefghjkmnpqrs';
    await seedQuiz(ID, bob.uid);
    await asOwner();
    await closeQuiz(ID);
    // Again, now that the owner cannot read it.
    await closeQuiz(ID);
    expect(await rawDoc(`quizzes/${ID}`)).toMatchObject({ status: 'closed' });
    expect(await rawDoc(`quizSummaries/${ID}`)).toMatchObject({ status: 'closed' });
    expect((await listAllQuizzes()).map((q) => q.status)).toEqual(['closed']);
  });

  it('addMissingStarterCourses adds only the starter courses that are missing, such as 312, and leaves the others alone', async () => {
    const created = Timestamp.fromMillis(Date.now() - 86_400_000);
    await admin(async (d) => {
      await deleteDoc(doc(d, 'courses', COURSE.id));
      await setDoc(doc(d, 'courses', '221'), { name: 'My 221', sections: STARTER_SECTIONS.map((x) => ({ ...x })), active: false, createdAt: created, updatedAt: created });
      await setDoc(doc(d, 'courses', '212'), { name: STARTER_COURSES[1]!.name, sections: STARTER_SECTIONS.map((x) => ({ ...x })), active: true, createdAt: created, updatedAt: created });
    });
    await asOwner();
    expect(await addMissingStarterCourses()).toEqual(['312', '431']);
    const listed = await listCourses();
    expect(listed.find((c) => c.id === '312')).toEqual(STARTER_COURSES.find((c) => c.id === '312'));
    expect(listed.find((c) => c.id === '221')!.name).toBe('My 221');
    expect(((await rawDoc('courses/221'))!.updatedAt as Timestamp).toMillis()).toBe(created.toMillis());
    // Again: nothing to add.
    expect(await addMissingStarterCourses()).toEqual([]);
    // A teacher cannot add courses.
    await admin((d) => deleteDoc(doc(d, 'courses', '312')));
    await asAlice();
    await expectKind(addMissingStarterCourses(), 'denied');
  });

  it('listCourses offers a starter course that is not saved yet (a second teacher can make a 312 link at once); a saved course always wins', async () => {
    const created = Timestamp.fromMillis(Date.now() - 86_400_000);
    await admin(async (d) => {
      await deleteDoc(doc(d, 'courses', '312'));
      await setDoc(doc(d, 'courses', '221'), { name: 'My 221', sections: STARTER_SECTIONS.map((x) => ({ ...x })), active: false, createdAt: created, updatedAt: created });
    });
    await asAlice();
    const listed = await listCourses();
    expect(listed.map((c) => c.id)).toEqual(['212', '221', '312', '431']);
    expect(listed.find((c) => c.id === '312')).toEqual(STARTER_COURSES.find((c) => c.id === '312'));
    // The owner's rename and "turned off" stay: the saved course is used, not the code's.
    expect(listed.find((c) => c.id === '221')).toMatchObject({ name: 'My 221', active: false });
    const mix = listed.find((c) => c.id === '312')!;
    const id = newQuizId('alice-312');
    await createQuiz(id, alice.uid, 'Mix', 'alice-312', mix, builtInQuestions('312').slice(0, 3), settings());
    expect((await listQuizzes(alice.uid)).map((q) => q.id)).toContain(id);
  });

  it('running addStarterCourses again does not replace the owner\'s edits', async () => {
    await admin((d) => deleteDoc(doc(d, 'courses', COURSE.id)));
    await asOwner();
    await addStarterCourses();
    const listed = await listCourses();
    expect(listed.map((c) => c.id).sort()).toEqual(STARTER_COURSES.map((c) => c.id).sort());
    expect(listed.find((c) => c.id === '212')).toEqual(STARTER_COURSES[1]);
    const edited: Course = { ...COURSE, name: 'My 221', sections: [...COURSE.sections, { id: 's10', title: 'Extra' }] };
    await saveCourse(edited);
    await addStarterCourses();
    expect((await listCourses()).find((c) => c.id === COURSE.id)).toEqual(edited);
  });

  it('addStarterCourses updates starter courses saved with the old sections in place, and counts the teacher questions in them', async () => {
    const legacy = LEGACY_STARTER_TITLES.map((title, i) => ({ id: `s${i + 1}`, title }));
    const created = Timestamp.fromMillis(Date.now() - 86_400_000);
    await admin(async (d) => {
      await setDoc(doc(d, 'courses', '221'), { name: 'My 221', sections: [...legacy, { id: 's10', title: 'Extra' }], active: false, createdAt: created, updatedAt: created });
      await setDoc(doc(d, 'courses', '212'), { name: STARTER_COURSES[1]!.name, sections: legacy, active: true, createdAt: created, updatedAt: created });
    });
    await asAlice();
    await saveQuestion({ id: 'qold1', teacherId: alice.uid, teacherName: 'Alice', courseId: '221', question: fixedQuestion('qold1', 's3') });
    await saveQuestion({ id: 'qold2', teacherId: alice.uid, teacherName: 'Alice', courseId: '221', question: fixedQuestion('qold2', 's10') });
    await saveQuestion({ id: 'qold3', teacherId: alice.uid, teacherName: 'Alice', courseId: '212', question: fixedQuestion('qold3', 's9') });
    await asOwner();
    expect(await addStarterCourses()).toEqual({ updated: ['221', '212'], questionsToCheck: 2 });
    const listed = await listCourses();
    // Same IDs, new titles in concept order; the owner's name, hidden state and own section stay.
    expect(listed.find((c) => c.id === '221')).toEqual({ id: '221', name: 'My 221', active: false, sections: [...STARTER_SECTIONS, { id: 's10', title: 'Extra' }] });
    expect(listed.find((c) => c.id === '212')).toEqual(STARTER_COURSES[1]);
    expect(((await rawDoc('courses/221'))!.createdAt as Timestamp).toMillis()).toBe(created.toMillis());
    // The questions are untouched and still in a section of their course.
    expect((await listBank()).map((q) => [q.id, q.question.sectionId]).sort()).toEqual([['qold1', 's3'], ['qold2', 's10'], ['qold3', 's9']]);
    // Again: nothing more to do.
    expect(await addStarterCourses()).toEqual({ updated: [], questionsToCheck: 0 });
    // A teacher cannot do it.
    await admin((d) => setDoc(doc(d, 'courses', '212'), { name: 'x', sections: legacy, active: true, createdAt: created, updatedAt: created }));
    await asAlice();
    await expectKind(addStarterCourses(), 'denied');
  });

  it('saves a new course and refuses removing a section', async () => {
    await asOwner();
    const course: Course = { id: 'c300', name: '300 - New', active: true, sections: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] };
    await saveCourse(course);
    await saveCourse({ ...course, active: false, sections: [{ id: 'b', title: 'Bee' }, { id: 'a', title: 'A' }] });
    expect((await listCourses()).find((c) => c.id === 'c300')).toEqual({ ...course, active: false, sections: [{ id: 'b', title: 'Bee' }, { id: 'a', title: 'A' }] });
    await expectKind(saveCourse({ ...course, sections: [{ id: 'a', title: 'A' }, { id: 'c', title: 'C' }] }), 'invalid');
    await expectKind(saveCourse({ ...course, name: '' }), 'invalid');
    await asAlice();
    await expectKind(saveCourse(course), 'denied');
  });
});

// Quiz type check: the fields a page needs.
export type _QuizFields = Pick<Quiz, 'label' | 'opensAt' | 'closesAt' | 'tryLimit' | 'shuffle' | 'showAnswers'>;
