// Database rule tests. They run against the Firestore emulator with `npm run test:rules`.
// Project demo-code-orbit only, with made-up people and data.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';
import { NICKNAME_HIDDEN_RANGES } from '../../src/quiz/nickname';

const PROJECT = 'demo-code-orbit';
let env: RulesTestEnvironment;

type Who = 'owner' | 'alice' | 'bob' | 'rita' | 'rex' | 'pat' | 'una' | 'student';

/** Google accounts with a verified email, unless said otherwise. */
function google(uid: string, email: string, extra: Record<string, unknown> = {}) {
  return { firebase: { sign_in_provider: 'google.com' as const }, email, email_verified: true, name: uid, ...extra };
}

/** Email-and-password accounts with a verified email, unless said otherwise. */
function password(email: string, extra: Record<string, unknown> = {}) {
  return { firebase: { sign_in_provider: 'password' as const }, email, email_verified: true, ...extra };
}

function ctx(who: Who): RulesTestContext {
  switch (who) {
    case 'student': return env.unauthenticatedContext();
    // Pat is an approved teacher who signs in with email and password, with a verified email.
    case 'pat': return env.authenticatedContext('pat', password('pat@example.com'));
    // Una has a teacher record and a request, but signs in with a password whose email is not verified yet.
    case 'una': return env.authenticatedContext('una', password('una@example.com', { email_verified: false }));
    default: return env.authenticatedContext(who, google(who, `${who}@example.com`));
  }
}
const db = (who: Who): Firestore => ctx(who).firestore() as unknown as Firestore;

/** Writes data with the rules turned off. */
async function seed(fn: (d: Firestore) => Promise<unknown>): Promise<void> {
  await env.withSecurityRulesDisabled(async (c) => { await fn(c.firestore() as unknown as Firestore); });
}

const ago = (ms: number) => Timestamp.fromMillis(Date.now() - ms);
const later = (ms: number) => Timestamp.fromMillis(Date.now() + ms);
const DAY = 86_400_000;

// Quiz IDs: `<label>-<16 character code>`.
const ALICE_QUIZ = 'alice-221-week3-abcdefghjkmnpqrs';
const ALICE_CLOSED = 'alice-closed-23456789abcdefgh';
const BOB_QUIZ = 'bob-212-23456789abcdefgh';
const BOB_CLOSED = 'bob-old-zyxwvutsrqpnmkjh';
const TRY = 'a'.repeat(32);
const TRY2 = 'b'.repeat(32);
const labelOf = (id: string) => id.slice(0, -17);

function sectionSet(n: number, each: number) {
  const sectionIds = Array.from({ length: n }, (_, i) => `s${i + 1}`);
  const sectionCounts = Object.fromEntries(sectionIds.map((s) => [s, each]));
  return { sectionIds, sectionCounts, questionCount: n * each };
}

/** The public quiz doc. Section titles follow the section IDs unless given. */
function quizData(id: string, teacherId: string, o: Record<string, unknown> = {}): DocumentData {
  const d: DocumentData = {
    teacherId,
    label: labelOf(id),
    name: 'Week 3',
    status: 'open',
    createdAt: serverTimestamp(),
    contentVersion: 1,
    courseName: '221 - Blox',
    ...sectionSet(2, 2),
    questionsPerTry: 3,
    practiceMode: false,
    ranking: true,
    timeLimitMinutes: 10,
    opensAt: null,
    closesAt: null,
    tryLimit: 0,
    shuffle: true,
    showAnswers: true,
    ...o,
  };
  if (!('sectionTitles' in o)) d.sectionTitles = (Array.isArray(d.sectionIds) ? d.sectionIds : []).map((x: string) => `Section ${x}`);
  return d;
}
/** The private question copy, `quizzes/{id}/private/content`. */
const COPY = { contentVersion: 1, contentJson: '{"v":1}' };
const copyRef = (d: Firestore, quizId: string, name = 'content') => doc(d, 'quizzes', quizId, 'private', name);
const builtRef = (d: Firestore, quizId: string, tryId = TRY) => doc(d, 'quizzes', quizId, 'attempts', tryId, 'private', 'built');
const summaryOf = (q: DocumentData): DocumentData => ({
  teacherId: q.teacherId, name: q.name, status: q.status, createdAt: q.createdAt, opensAt: q.opensAt, closesAt: q.closesAt,
});

/** Saves a quiz and its summary with the rules off. */
async function seedQuiz(id: string, teacherId: string, o: Record<string, unknown> = {}): Promise<DocumentData> {
  const q = quizData(id, teacherId, { createdAt: ago(DAY), ...o });
  await seed(async (d) => {
    await setDoc(doc(d, 'quizzes', id), q);
    await setDoc(copyRef(d, id), COPY);
    await setDoc(doc(d, 'quizSummaries', id), summaryOf(q));
  });
  return q;
}

/** Creates a quiz, its summary and (unless null) its private copy in one batch, as createQuiz does. */
function createQuiz(d: Firestore, id: string, q: DocumentData, s: DocumentData = summaryOf(q), copy: DocumentData | null = COPY): Promise<void> {
  const b = writeBatch(d);
  b.set(doc(d, 'quizzes', id), q);
  if (copy) b.set(copyRef(d, id), copy);
  b.set(doc(d, 'quizSummaries', id), s);
  return b.commit();
}
function changeQuiz(d: Firestore, id: string, q: DocumentData, s: DocumentData | null): Promise<void> {
  const b = writeBatch(d);
  b.update(doc(d, 'quizzes', id), q);
  if (s) b.update(doc(d, 'quizSummaries', id), s);
  return b.commit();
}

const tryRef = (d: Firestore, quizId: string, tryId = TRY) => doc(d, 'quizzes', quizId, 'attempts', tryId);

function start(o: Record<string, unknown> = {}): DocumentData {
  const { questionCount, sectionCounts } = sectionSet(2, 2);
  return { nickname: 'Star7', nicknameKey: 'star7', status: 'started', startedAt: serverTimestamp(), questionCount, sectionCounts, ...o };
}
function finishData(o: Record<string, unknown> = {}): DocumentData {
  return {
    status: 'finished',
    finishedAt: serverTimestamp(),
    totalScore: 3,
    sectionScores: { s1: 2, s2: 1 },
    secondsUsed: 300,
    endedBy: 'student',
    questionResults: [1, 1, 0, 1],
    ...o,
  };
}

/** A started try with its built questions, saved with the rules off as the quiz server saves it. */
async function seedTry(quizId: string, tryId = TRY, o: Record<string, unknown> = {}): Promise<void> {
  await seed(async (d) => {
    await setDoc(tryRef(d, quizId, tryId), start({ startedAt: ago(3 * 3_600_000), questionIndexes: [0, 1, 2, 3], ...o }));
    await setDoc(builtRef(d, quizId, tryId), { nicknameKey: 'star7', attemptJson: '{"questions":[]}' });
  });
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
afterAll(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  const t = ago(DAY);
  await seed(async (d) => {
    await setDoc(doc(d, 'owners/owner'), { createdAt: t });
    for (const uid of ['alice', 'bob', 'pat', 'una']) {
      await setDoc(doc(d, 'teachers', uid), { name: uid, email: `${uid}@example.com`, approvedAt: t, approvedBy: 'owner' });
    }
    await setDoc(doc(d, 'teacherRequests/rita'), { name: 'rita', email: 'rita@example.com', createdAt: t });
    await setDoc(doc(d, 'teacherRequests/una'), { name: 'una', email: 'una@example.com', createdAt: t });
    await setDoc(doc(d, 'courses/c221'), { name: '221', sections: [{ id: 's1', title: 'Pen' }, { id: 's2', title: 'Maths' }], active: true, createdAt: t, updatedAt: t });
    await setDoc(doc(d, 'questions/qa1'), { teacherId: 'alice', teacherName: 'Alice A', courseId: 'c221', sectionId: 's1', contentVersion: 1, contentJson: '{}', createdAt: t, updatedAt: t });
    await setDoc(doc(d, 'questions/qb1'), { teacherId: 'bob', teacherName: 'Bob B', courseId: 'c221', sectionId: 's1', contentVersion: 1, contentJson: '{}', createdAt: t, updatedAt: t });
  });
  await seedQuiz(ALICE_QUIZ, 'alice');
  await seedQuiz(ALICE_CLOSED, 'alice', { status: 'closed' });
  await seedQuiz(BOB_QUIZ, 'bob');
  await seedQuiz(BOB_CLOSED, 'bob', { status: 'closed' });
  await seedTry(ALICE_QUIZ);
  await seedTry(BOB_QUIZ);
  await seedTry(BOB_CLOSED);
});

describe('students', () => {
  it('nobody on a client can create a try, not even a valid start of an open quiz: only the quiz server writes tries', async () => {
    let n = 0;
    const id = () => (n++).toString(16).padStart(32, '0');
    for (const who of ['student', 'alice', 'bob', 'owner'] as const) {
      const d = db(who);
      await assertFails(setDoc(tryRef(d, ALICE_QUIZ, id()), start()));
      await assertFails(setDoc(tryRef(d, ALICE_QUIZ, id()), start({ questionIndexes: [0, 1, 2, 3] })));
      await assertFails(setDoc(builtRef(d, ALICE_QUIZ, id()), { nicknameKey: 'star7', attemptJson: '{}' }));
    }
  });

  it('nobody on a client can finish a try or change its results', async () => {
    for (const who of ['student', 'alice', 'owner'] as const) {
      const d = db(who);
      await assertFails(updateDoc(tryRef(d, ALICE_QUIZ), finishData()));
      await assertFails(updateDoc(tryRef(d, ALICE_QUIZ), { status: 'finished' }));
      await assertFails(updateDoc(tryRef(d, ALICE_QUIZ), { questionIndexes: [0] }));
      await assertFails(updateDoc(builtRef(d, ALICE_QUIZ), { checksJson: '{}' }));
    }
  });

  it("nobody on a client reads a try's built questions; the quiz's teacher may delete them", async () => {
    for (const who of ['student', 'alice', 'bob', 'owner'] as const) {
      const d = db(who);
      await assertFails(getDoc(builtRef(d, ALICE_QUIZ)));
      await assertFails(getDocs(collection(d, 'quizzes', ALICE_QUIZ, 'attempts', TRY, 'private')));
    }
    for (const who of ['student', 'bob', 'owner'] as const) await assertFails(deleteDoc(builtRef(db(who), ALICE_QUIZ)));
    await assertFails(deleteDoc(doc(db('alice'), 'quizzes', ALICE_QUIZ, 'attempts', TRY, 'private', 'other')));
    await assertSucceeds(deleteDoc(builtRef(db('alice'), ALICE_QUIZ)));
    // With the try, in one batch, as deleteTry does.
    await seedTry(ALICE_QUIZ, TRY2);
    const a = db('alice');
    const b = writeBatch(a);
    b.delete(builtRef(a, ALICE_QUIZ, TRY2));
    b.delete(tryRef(a, ALICE_QUIZ, TRY2));
    await assertSucceeds(b.commit());
  });

  it("the question copy: only the quiz's teacher reads it, never a student", async () => {
    await assertSucceeds(getDoc(copyRef(db('alice'), ALICE_QUIZ)));
    await assertSucceeds(getDoc(copyRef(db('alice'), ALICE_CLOSED)));
    for (const who of ['student', 'bob', 'owner', 'rita', 'pat', 'una'] as const) {
      await assertFails(getDoc(copyRef(db(who), ALICE_QUIZ)));
      await assertFails(getDoc(copyRef(db(who), ALICE_CLOSED)));
      await assertFails(getDocs(collection(db(who), 'quizzes', ALICE_QUIZ, 'private')));
    }
    await assertFails(getDocs(collection(db('alice'), 'quizzes', ALICE_QUIZ, 'private')));
  });

  it('nobody on a client can add, change or remove expireAt (automatic deletion); a rename keeps it', async () => {
    const expireAt = later(29 * DAY);
    await seedTry(ALICE_QUIZ, TRY2, { expireAt });
    await seed((d) => updateDoc(builtRef(d, ALICE_QUIZ, TRY2), { expireAt }));
    for (const who of ['student', 'alice', 'bob', 'owner'] as const) {
      const d = db(who);
      for (const v of [later(10 * 365 * DAY), ago(DAY), null, deleteField()]) {
        await assertFails(updateDoc(tryRef(d, ALICE_QUIZ, TRY2), { expireAt: v }));
        await assertFails(updateDoc(tryRef(d, ALICE_QUIZ, TRY2), { nickname: 'Kept', nicknameKey: 'kept', expireAt: v }));
        await assertFails(updateDoc(builtRef(d, ALICE_QUIZ, TRY2), { expireAt: v }));
      }
      // A try saved without it (as before automatic deletion) cannot get one from a client either.
      await assertFails(updateDoc(tryRef(d, ALICE_QUIZ), { expireAt: later(DAY) }));
      await assertFails(setDoc(tryRef(d, ALICE_QUIZ, 'c'.repeat(32)), start({ questionIndexes: [0, 1, 2, 3], expireAt })));
      await assertFails(setDoc(builtRef(d, ALICE_QUIZ, 'c'.repeat(32)), { nicknameKey: 'star7', attemptJson: '{}', expireAt }));
    }
    await assertSucceeds(updateDoc(tryRef(db('alice'), ALICE_QUIZ, TRY2), { nickname: 'Kept', nicknameKey: 'kept' }));
    let saved: DocumentData | undefined;
    await seed(async (d) => { saved = (await getDoc(tryRef(d, ALICE_QUIZ, TRY2))).data(); });
    expect((saved!.expireAt as Timestamp).toMillis()).toBe(expireAt.toMillis());
  });

  it('teacher renames tries: accepts Arabic and rejects emoji and hidden nickname characters', async () => {
    const a = db('alice');
    const ok = (nickname: string, nicknameKey: string) => assertSucceeds(updateDoc(tryRef(a, ALICE_QUIZ), { nickname, nicknameKey }));
    const bad = (nickname: string, nicknameKey: string) => assertFails(updateDoc(tryRef(a, ALICE_QUIZ), { nickname, nicknameKey }));

    await ok('نجمة7', 'نجمة7');
    await ok('نَجمة', 'نَجمة'); // Arabic with a combining mark
    await ok('星星', '星星');
    await ok('Big Fox_1-2', 'big fox_1-2');
    await ok('ab', 'ab');
    await ok('a'.repeat(16), 'a'.repeat(16));
    await ok('Éa', 'éa');
    await ok('İİ', 'i̇i̇'); // non-ASCII lowercase can grow longer

    await bad('😀😀', '😀😀');
    await bad('🚀rocket', '🚀rocket');
    await bad('a‍b', 'a‍b'); // zero-width joiner
    await bad('a‮b', 'a‮b'); // direction override
    await bad('a.b', 'a.b');
    await bad('a', 'a');
    await bad('a'.repeat(17), 'a'.repeat(17));
    await bad(' ab', ' ab');
    await bad('ab ', 'ab ');
    await bad('a  b', 'a  b');
    await bad('Star7', 'Star7'); // ASCII key must be the lowercase nickname
    await bad('Star7', 'star8');
    await bad('Éa', 'é'.repeat(49)); // key too long
    await bad('Éa', '😀😀');
    await bad(7 as unknown as string, '7');

    for (const [lo, hi] of NICKNAME_HIDDEN_RANGES) {
      for (const cp of new Set([lo, hi])) {
        const ch = String.fromCodePoint(cp);
        await bad(`ab${ch}`, `ab${ch}`);
        await bad(`ب${ch}ب`, 'بب'); // hidden in the nickname only
        await bad('بب', `ب${ch}ب`); // hidden in the key only
      }
    }
  });

  it("the ranking board: anyone reads it while the quiz is open with ranking on; no client writes it", async () => {
    const boardRef = (d: Firestore, quizId: string, name = 'board') => doc(d, 'quizzes', quizId, 'public', name);
    const board = { top: [{ nickname: 'Star7', stars: 3 }], players: 1, updatedAt: ago(1000) };
    const OFF = 'alice-off-mnpqrstuvwxyz234';
    await seedQuiz(OFF, 'alice', { ranking: false });
    const OLD = 'alice-old-mnpqrstuvwxyz234';
    const { ranking: _r, ...old } = quizData(OLD, 'alice', { createdAt: ago(DAY) });
    await seed(async (d) => {
      await setDoc(doc(d, 'quizzes', OLD), old);
      for (const id of [ALICE_QUIZ, ALICE_CLOSED, OFF, OLD]) {
        await setDoc(boardRef(d, id), board);
        await setDoc(boardRef(d, id, 'other'), board);
      }
    });
    for (const who of ['student', 'bob', 'rita'] as const) {
      const d = db(who);
      await assertSucceeds(getDoc(boardRef(d, ALICE_QUIZ)));
      await assertSucceeds(getDoc(boardRef(d, OLD))); // a quiz saved before the setting: on
      await assertFails(getDoc(boardRef(d, ALICE_CLOSED)));
      await assertFails(getDoc(boardRef(d, OFF)));
      await assertFails(getDoc(boardRef(d, ALICE_QUIZ, 'other')));
      await assertFails(getDocs(collection(d, 'quizzes', ALICE_QUIZ, 'public')));
      await assertFails(getDoc(boardRef(d, 'alice-none-mnpqrstuvwxyz234')));
    }
    // The quiz's teacher can read it even when closed or off.
    await assertSucceeds(getDoc(boardRef(db('alice'), ALICE_CLOSED)));
    await assertSucceeds(getDoc(boardRef(db('alice'), OFF)));
    for (const who of ['student', 'alice', 'bob', 'owner'] as const) {
      const d = db(who);
      await assertFails(setDoc(boardRef(d, ALICE_QUIZ), board));
      await assertFails(updateDoc(boardRef(d, ALICE_QUIZ), { players: 9 }));
      await assertFails(deleteDoc(boardRef(d, ALICE_QUIZ)));
      await assertFails(setDoc(boardRef(d, BOB_QUIZ, 'new'), board));
      // The server's full totals are never readable.
      await assertFails(getDoc(copyRef(d, ALICE_QUIZ, 'ranking')));
    }
  });

  it('student cannot get or list tries', async () => {
    const s = db('student');
    await assertFails(getDoc(tryRef(s, ALICE_QUIZ)));
    await assertFails(getDocs(collection(s, 'quizzes', ALICE_QUIZ, 'attempts')));
    await assertFails(getDocs(query(collection(s, 'quizzes', ALICE_QUIZ, 'attempts'), where('nicknameKey', '==', 'star7'))));
    await assertFails(deleteDoc(tryRef(s, ALICE_QUIZ)));
    await assertFails(updateDoc(tryRef(s, ALICE_QUIZ), { nickname: 'Other', nicknameKey: 'other' }));
  });

  it('student can get one open quiz but cannot list quizzes or summaries', async () => {
    const s = db('student');
    await assertSucceeds(getDoc(doc(s, 'quizzes', ALICE_QUIZ)));
    await assertFails(getDoc(doc(s, 'quizzes', ALICE_CLOSED)));
    await assertFails(getDocs(collection(s, 'quizzes')));
    await assertFails(getDocs(query(collection(s, 'quizzes'), where('status', '==', 'open'))));
    await assertFails(getDoc(doc(s, 'quizSummaries', ALICE_QUIZ)));
    await assertFails(getDocs(collection(s, 'quizSummaries')));
    await assertFails(updateDoc(doc(s, 'quizzes', ALICE_QUIZ), { status: 'closed' }));
    await assertFails(createQuiz(s, 'student-quiz-abcdefghjkmnpqrs', quizData('student-quiz-abcdefghjkmnpqrs', 'student')));
  });

  it('strangers cannot read or write anything else', async () => {
    for (const who of ['student', 'rita'] as const) {
      const d = db(who);
      await assertFails(getDocs(collection(d, 'courses')));
      await assertFails(getDoc(doc(d, 'courses/c221')));
      await assertFails(getDoc(doc(d, 'questions/qa1')));
      await assertFails(getDocs(collection(d, 'questions')));
      await assertFails(getDocs(collection(d, 'teachers')));
      await assertFails(getDoc(doc(d, 'teachers/alice')));
      await assertFails(getDocs(collection(d, 'teacherRequests')));
      await assertFails(getDoc(doc(d, 'owners/owner')));
      await assertFails(setDoc(doc(d, 'owners', who === 'student' ? 'x' : who), { createdAt: serverTimestamp() }));
      await assertFails(setDoc(doc(d, 'other/x'), { a: 1 }));
    }
  });
});

describe('student IDs (attemptIdentities)', () => {
  const identityRef = (d: Firestore, quizId: string, tryId = TRY) => doc(d, 'quizzes', quizId, 'attemptIdentities', tryId);
  const identities = (d: Firestore, quizId: string) => collection(d, 'quizzes', quizId, 'attemptIdentities');
  /** A student ID as the quiz server saves it, with the rules off. */
  const seedIdentity = (quizId: string, tryId = TRY, studentId = '7B-14') => seed(async (d) => {
    await setDoc(identityRef(d, quizId, tryId), { studentId, createdAt: ago(3 * 3_600_000), expireAt: later(29 * DAY) });
  });

  it("only the quiz's teacher reads a student ID: not students, other teachers, the owner or strangers", async () => {
    await seedIdentity(ALICE_QUIZ);
    await seedIdentity(ALICE_CLOSED);
    await seedIdentity(BOB_QUIZ, TRY, '9C-02');
    await assertSucceeds(getDoc(identityRef(db('alice'), ALICE_QUIZ)));
    await assertSucceeds(getDoc(identityRef(db('alice'), ALICE_CLOSED)));
    await assertSucceeds(getDoc(identityRef(db('bob'), BOB_QUIZ)));
    for (const who of ['student', 'bob', 'owner', 'rita', 'rex', 'pat', 'una'] as const) {
      await assertFails(getDoc(identityRef(db(who), ALICE_QUIZ)));
      await assertFails(getDoc(identityRef(db(who), ALICE_CLOSED)));
    }
    await assertFails(getDoc(identityRef(db('alice'), BOB_QUIZ)));
    // A missing ID reads as missing for its teacher, and gives nothing away to anyone else.
    const missing = await assertSucceeds(getDoc(identityRef(db('alice'), ALICE_QUIZ, TRY2)));
    expect(missing.exists()).toBe(false);
  });

  it("only the quiz's teacher lists student IDs, and never across quizzes", async () => {
    await seedIdentity(ALICE_QUIZ);
    await seedIdentity(ALICE_QUIZ, TRY2, '7B-15');
    await seedIdentity(BOB_QUIZ, TRY, '9C-02');
    const mine = await assertSucceeds(getDocs(identities(db('alice'), ALICE_QUIZ)));
    expect(mine.docs.map((s) => s.id).sort()).toEqual([TRY, TRY2].sort());
    // The app queries identities by studentId (the same-ID history), served by the
    // attemptIdentities studentId + createdAt composite index in firestore.indexes.json; the
    // single-field exemption stays because every studentId query also orders by createdAt.
    // The emulator ignores indexes, so this succeeds here either way and pins the rules' list
    // permission for the quiz's teacher; the index itself is pinned by a unit spec test.
    const found = await assertSucceeds(getDocs(query(identities(db('alice'), ALICE_QUIZ), where('studentId', '==', '7B-15'))));
    expect(found.docs.map((s) => s.id)).toEqual([TRY2]);
    for (const who of ['student', 'bob', 'owner', 'rita', 'rex', 'pat', 'una'] as const) {
      await assertFails(getDocs(identities(db(who), ALICE_QUIZ)));
    }
    // A collection-group list would reach other teachers' quizzes, so it is refused for everyone.
    for (const who of ['student', 'alice', 'bob', 'owner'] as const) {
      await assertFails(getDocs(collectionGroup(db(who), 'attemptIdentities')));
      await assertFails(getDocs(query(collectionGroup(db(who), 'attemptIdentities'), where('studentId', '==', '7B-14'))));
    }
  });

  it('no client creates or changes a student ID, not even its teacher or the owner', async () => {
    await seedIdentity(ALICE_QUIZ);
    const valid = { studentId: '7B-14', createdAt: serverTimestamp(), expireAt: later(29 * DAY) };
    for (const who of ['student', 'alice', 'bob', 'owner', 'pat'] as const) {
      const d = db(who);
      await assertFails(setDoc(identityRef(d, ALICE_QUIZ, TRY2), valid));
      await assertFails(setDoc(identityRef(d, ALICE_QUIZ), valid));
      await assertFails(updateDoc(identityRef(d, ALICE_QUIZ), { studentId: 'Changed' }));
      await assertFails(updateDoc(identityRef(d, ALICE_QUIZ), { expireAt: later(10 * 365 * DAY) }));
      const b = writeBatch(d);
      b.set(identityRef(d, ALICE_QUIZ, TRY2), valid);
      b.delete(tryRef(d, ALICE_QUIZ, TRY2));
      await assertFails(b.commit());
    }
  });

  it('the teacher deletes a student ID only together with its try, or after the try is gone', async () => {
    await seedIdentity(ALICE_QUIZ);
    const a = db('alice');
    // The ID alone, while its try stays: refused.
    await assertFails(deleteDoc(identityRef(a, ALICE_QUIZ)));
    const keepTry = writeBatch(a);
    keepTry.delete(builtRef(a, ALICE_QUIZ));
    keepTry.delete(identityRef(a, ALICE_QUIZ));
    await assertFails(keepTry.commit());
    // Nobody else deletes it, even together with the try.
    for (const who of ['student', 'bob', 'owner'] as const) {
      const d = db(who);
      const b = writeBatch(d);
      b.delete(identityRef(d, ALICE_QUIZ));
      b.delete(tryRef(d, ALICE_QUIZ));
      await assertFails(b.commit());
    }
    // With its try and built questions, as deleteTry does: allowed.
    const gone = writeBatch(a);
    gone.delete(builtRef(a, ALICE_QUIZ));
    gone.delete(identityRef(a, ALICE_QUIZ));
    gone.delete(tryRef(a, ALICE_QUIZ));
    await assertSucceeds(gone.commit());
    // Left behind after its try was already removed (for example by the TTL backstop): the teacher can clear it.
    await seedIdentity(ALICE_QUIZ, TRY2);
    await seed(async (d) => { await deleteDoc(tryRef(d, ALICE_QUIZ, TRY2)); });
    await assertFails(deleteDoc(identityRef(db('bob'), ALICE_QUIZ, TRY2)));
    await assertSucceeds(deleteDoc(identityRef(a, ALICE_QUIZ, TRY2)));
  });

  it('a student ID cannot be put on the try itself', async () => {
    await seedIdentity(ALICE_QUIZ);
    const a = db('alice');
    await assertFails(updateDoc(tryRef(a, ALICE_QUIZ), { studentId: '7B-14' }));
    await assertFails(updateDoc(tryRef(a, ALICE_QUIZ), { nickname: 'New Name', nicknameKey: 'new name', studentId: '7B-14' }));
    await assertFails(updateDoc(builtRef(a, ALICE_QUIZ), { studentId: '7B-14' }));
    // The rename itself still works, and the ID stays where it was.
    await assertSucceeds(updateDoc(tryRef(a, ALICE_QUIZ), { nickname: 'New Name', nicknameKey: 'new name' }));
    expect((await getDoc(identityRef(a, ALICE_QUIZ))).data()).toMatchObject({ studentId: '7B-14' });
  });

  it('after the quiz is deleted, no client can read a student ID left behind', async () => {
    await seedIdentity(ALICE_QUIZ);
    const a = db('alice');
    const b = writeBatch(a);
    b.delete(copyRef(a, ALICE_QUIZ));
    b.delete(doc(a, 'quizzes', ALICE_QUIZ));
    b.delete(doc(a, 'quizSummaries', ALICE_QUIZ));
    await assertSucceeds(b.commit());
    for (const who of ['student', 'alice', 'bob', 'owner'] as const) {
      await assertFails(getDoc(identityRef(db(who), ALICE_QUIZ)));
      await assertFails(getDocs(identities(db(who), ALICE_QUIZ)));
      await assertFails(deleteDoc(identityRef(db(who), ALICE_QUIZ)));
    }
  });
});

describe('quiz links', () => {
  const NEW = 'alice-new-quiz-mnpqrstuvwxyz234';

  it('teacher creates a quiz and summary with exact fields', async () => {
    const a = db('alice');
    await assertSucceeds(createQuiz(a, NEW, quizData(NEW, 'alice', {
      opensAt: later(1000), closesAt: later(DAY), tryLimit: 5, shuffle: false, showAnswers: false, timeLimitMinutes: 120,
      ...sectionSet(20, 3),
    })));
    const id64 = 'A_b-' + 'z'.repeat(60);
    const NEW2 = 'alice-new-two-mnpqrstuvwxyz234';
    await assertSucceeds(createQuiz(a, NEW2, quizData(NEW2, 'alice', { sectionIds: [id64], sectionCounts: { [id64]: 4 }, questionCount: 4 })));
    const NEW3 = 'alice-new-three-mnpqrstuvwxyz234';
    await assertSucceeds(createQuiz(a, NEW3, quizData(NEW3, 'alice', { ...sectionSet(20, 3), questionsPerTry: 60, practiceMode: true })));
    // Up to 120 questions per link (raised from 60 to 100, then to 120 on 2026-12-08, for the 114 Mix questions of 312).
    const NEW4 = 'alice-new-four-mnpqrstuvwxyz234';
    await assertSucceeds(createQuiz(a, NEW4, quizData(NEW4, 'alice', { ...sectionSet(9, 8), questionsPerTry: 20 })));
    const NEW5 = 'alice-new-five-mnpqrstuvwxyz234';
    await assertSucceeds(createQuiz(a, NEW5, quizData(NEW5, 'alice', { ...sectionSet(20, 5), questionsPerTry: 100 })));
    const NEW6 = 'alice-new-six-mnpqrstuvwxyz234';
    await assertSucceeds(createQuiz(a, NEW6, quizData(NEW6, 'alice', { ...sectionSet(20, 6), questionsPerTry: 120 })));
    const NEW7 = 'alice-new-seven-mnpqrstuvwxyz234';
    await assertFails(createQuiz(a, NEW7, quizData(NEW7, 'alice', { ...sectionSet(11, 11), questionsPerTry: 20 })));
    await assertSucceeds(getDoc(doc(a, 'quizzes', NEW)));
    await assertSucceeds(getDoc(doc(a, 'quizSummaries', NEW)));
    await assertSucceeds(getDoc(copyRef(a, NEW)));
  });

  it('a new quiz doc refuses contentJson: the questions go in the private copy, created in the same batch', async () => {
    const a = db('alice');
    await assertFails(createQuiz(a, NEW, quizData(NEW, 'alice', { contentJson: '{"v":1}' })));
    // Without its copy, or with a copy that is not valid.
    await assertFails(createQuiz(a, NEW, quizData(NEW, 'alice'), undefined, null));
    for (const copy of [{}, { contentJson: '{}' }, { ...COPY, contentVersion: 2 }, { ...COPY, contentJson: '' }, { ...COPY, contentJson: 7 },
      { ...COPY, contentJson: 'x'.repeat(900_001) }, { ...COPY, extra: 1 }]) {
      await assertFails(createQuiz(a, NEW, quizData(NEW, 'alice'), undefined, copy));
    }
    // The copy is only ever created together with its quiz, under the name "content".
    await assertFails(setDoc(copyRef(a, ALICE_QUIZ, 'other'), COPY));
    await assertFails(setDoc(copyRef(a, NEW), COPY));
    await assertSucceeds(createQuiz(a, NEW, quizData(NEW, 'alice')));
    await assertFails(setDoc(copyRef(a, NEW), { ...COPY, contentJson: '{"v":2}' }));
    await assertFails(updateDoc(copyRef(a, NEW), { contentJson: '{"v":2}' }));
    await assertFails(deleteDoc(copyRef(a, NEW)));
    // Another teacher cannot add a copy to it, or make one for their own quiz under another's ID.
    const NEW2 = 'alice-new-two-mnpqrstuvwxyz234';
    const bob = db('bob');
    await assertFails(setDoc(copyRef(bob, NEW), COPY));
    const b = writeBatch(bob);
    b.set(copyRef(bob, NEW2), COPY);
    await assertFails(b.commit());
  });

  it('questionsPerTry is a whole number from 1 to the question count; practiceMode is on or off', async () => {
    const a = db('alice');
    const bad = (o: Record<string, unknown>) => assertFails(createQuiz(a, NEW, quizData(NEW, 'alice', o)));
    for (const n of [0, 5, -1, 1.5, '2', null, true]) await bad({ questionsPerTry: n });
    for (const m of ['yes', 1, null]) await bad({ practiceMode: m });
    const { questionsPerTry: _q, ...noPerTry } = quizData(NEW, 'alice');
    await assertFails(createQuiz(a, NEW, noPerTry));
    const { practiceMode: _p, ...noPractice } = quizData(NEW, 'alice');
    await assertFails(createQuiz(a, NEW, noPractice));
    await assertSucceeds(createQuiz(a, NEW, quizData(NEW, 'alice', { questionsPerTry: 1 })));
    const NEW2 = 'alice-new-two-mnpqrstuvwxyz234';
    await assertSucceeds(createQuiz(a, NEW2, quizData(NEW2, 'alice', { questionsPerTry: 4 })));
    // Fixed after creating; practice mode can change like shuffle.
    await assertFails(changeQuiz(a, NEW, { questionsPerTry: 2 }, null));
    await assertSucceeds(changeQuiz(a, NEW, { practiceMode: true }, null));
    await assertSucceeds(changeQuiz(a, NEW, { practiceMode: false, shuffle: false }, null));
    await assertFails(changeQuiz(a, NEW, { practiceMode: 'on' }, null));
  });

  it('ranking is on or off and can change like shuffle', async () => {
    const a = db('alice');
    for (const r of ['yes', 1, null]) await assertFails(createQuiz(a, NEW, quizData(NEW, 'alice', { ranking: r })));
    const { ranking: _r, ...noRanking } = quizData(NEW, 'alice');
    await assertFails(createQuiz(a, NEW, noRanking));
    await assertSucceeds(createQuiz(a, NEW, quizData(NEW, 'alice', { ranking: false })));
    await assertSucceeds(changeQuiz(a, NEW, { ranking: true }, null));
    await assertSucceeds(changeQuiz(a, NEW, { ranking: false, shuffle: false }, null));
    await assertFails(changeQuiz(a, NEW, { ranking: 'on' }, null));
    await assertFails(changeQuiz(db('bob'), NEW, { ranking: true }, null));
    await assertFails(changeQuiz(db('owner'), NEW, { ranking: true }, null));
  });

  it('course name and section titles: text, and one title per section', async () => {
    const a = db('alice');
    const bad = (o: Record<string, unknown>) => assertFails(createQuiz(a, NEW, quizData(NEW, 'alice', o)));
    await bad({ courseName: '' });
    await bad({ courseName: 'x'.repeat(81) });
    await bad({ courseName: 7 });
    await bad({ sectionTitles: ['One'] });
    await bad({ sectionTitles: ['One', 'Two', 'Three'] });
    await bad({ sectionTitles: 'One, Two' });
    await assertSucceeds(createQuiz(a, NEW, quizData(NEW, 'alice', { courseName: 'x'.repeat(80), sectionTitles: ['Pen', 'Maths'] })));
    await assertFails(changeQuiz(a, NEW, { courseName: 'Other' }, null));
    await assertFails(changeQuiz(a, NEW, { sectionTitles: ['A', 'B'] }, null));
  });

  it('quiz must have valid fields', async () => {
    const a = db('alice');
    const bad = (o: Record<string, unknown>) => assertFails(createQuiz(a, NEW, quizData(NEW, 'alice', o)));
    await bad({ teacherId: 'bob' });
    await bad({ createdAt: Timestamp.now() });
    await bad({ status: 'paused' });
    await bad({ name: '' });
    await bad({ name: 'x'.repeat(81) });
    await bad({ contentVersion: 2 });
    await bad({ questionCount: 5 }); // does not match the section counts
    await bad({ ...sectionSet(21, 1) });
    await bad({ ...sectionSet(1, 121) });
    await bad({ ...sectionSet(20, 6), sectionCounts: { ...sectionSet(20, 6).sectionCounts, s1: 7 }, questionCount: 121 });
    await bad({ sectionIds: ['s1', 's1'], sectionCounts: { s1: 2 }, questionCount: 4 });
    await bad({ sectionIds: ['s1', 's2'], sectionCounts: { s1: 2, s3: 2 }, questionCount: 4 });
    await bad({ sectionIds: ['s1', 's2'], sectionCounts: { s1: 1.5, s2: 2.5 }, questionCount: 4 });
    await bad({ sectionIds: ['s1', 's2'], sectionCounts: { s1: 2, s2: '2' }, questionCount: 4 });
    // Section IDs: 1-64 letters, numbers, _ or -.
    await bad({ sectionIds: ['s1', 'a.b'], sectionCounts: { s1: 2, 'a.b': 2 }, questionCount: 4 });
    await bad({ sectionIds: ['s1', 'a b'], sectionCounts: { s1: 2, 'a b': 2 }, questionCount: 4 });
    const long = 'x'.repeat(65);
    await bad({ sectionIds: ['s1', long], sectionCounts: { s1: 2, [long]: 2 }, questionCount: 4 });
    await bad({ ...sectionSet(19, 1), sectionIds: [...sectionSet(19, 1).sectionIds, 'x/y'], sectionCounts: { ...sectionSet(19, 1).sectionCounts, 'x/y': 1 }, questionCount: 20 });
    for (const t of [0, 4, 7, 125, 130, 10.5, '10']) await bad({ timeLimitMinutes: t });
    for (const t of [4, 6, -1, 1.5, '1', null]) await bad({ tryLimit: t });
    await bad({ shuffle: 'yes' });
    await bad({ showAnswers: null });
    await bad({ opensAt: '2026-12-01' });
    await bad({ closesAt: 5 });
    await bad({ opensAt: later(DAY), closesAt: later(1000) }); // closes before it opens
    await bad({ closesAt: ago(1000) }); // already closed
    await bad({ extra: 1 });
    const { shuffle: _s, ...noShuffle } = quizData(NEW, 'alice');
    await assertFails(createQuiz(a, NEW, noShuffle));
    await assertSucceeds(createQuiz(a, NEW, quizData(NEW, 'alice', { timeLimitMinutes: 5, tryLimit: 1 })));
  });

  it('ruling (G1): the rules check that section counts add up, not that each is 1-60', async () => {
    // A per-count check cost 66 of the 1,000 expressions quiz create may use (it measured 986 at 20 sections
    // with it, 920 without). Left open: a teacher can save their OWN quiz with a zero or negative count that
    // still adds up. Doubles and text are still refused (the total must be an int). The app refuses such a
    // quiz when it loads it (parsePublicQuiz, tests/unit/quizDoc.test.ts), and the quiz server draws from the
    // private copy, so nobody else is affected.
    const a = db('alice');
    await assertSucceeds(createQuiz(a, NEW, quizData(NEW, 'alice', { sectionIds: ['s1', 's2'], sectionCounts: { s1: 4, s2: 0 }, questionCount: 4, questionsPerTry: 4 })));
    const NEW2 = 'alice-new-two-mnpqrstuvwxyz234';
    await assertSucceeds(createQuiz(a, NEW2, quizData(NEW2, 'alice', { sectionIds: ['s1', 's2'], sectionCounts: { s1: 5, s2: -1 }, questionCount: 4, questionsPerTry: 4 })));
    // Still refused: a total that is not a whole number, or that does not match.
    const NEW3 = 'alice-new-three-mnpqrstuvwxyz234';
    await assertFails(createQuiz(a, NEW3, quizData(NEW3, 'alice', { sectionIds: ['s1', 's2'], sectionCounts: { s1: 2.5, s2: 1.5 }, questionCount: 4 })));
    await assertFails(createQuiz(a, NEW3, quizData(NEW3, 'alice', { sectionIds: ['s1', 's2'], sectionCounts: { s1: 5, s2: -2 }, questionCount: 4 })));
  });

  it('label with capitals fails', async () => {
    const a = db('alice');
    const id = 'Alice-221-abcdefghjkmnpqrs';
    await assertFails(createQuiz(a, id, quizData(id, 'alice')));
    // A lowercase ID with a label field that has capitals.
    await assertFails(createQuiz(a, NEW, quizData(NEW, 'alice', { label: 'Alice-new-quiz' })));
  });

  it('quiz ID must be a label and a 16 character code', async () => {
    const a = db('alice');
    const badIds = [
      'ab-abcdefghjkmnpqrs', // label too short
      `${'a'.repeat(41)}-abcdefghjkmnpqrs`, // label too long
      'alice--x-abcdefghjkmnpqrs', // double hyphen
      '-alice-abcdefghjkmnpqrs',
      'alice-abcdefghjkmnpqr', // code too short
      'alice-abcdefghjkmnpqrst', // code too long: the label would be wrong
      'alice-abcdefghjkmnpq1l', // 1 and l are not in the alphabet
      'alice-ABCDEFGHJKMNPQRS',
      'alice_x-abcdefghjkmnpqrs',
      'abcdefghjkmnpqrs',
    ];
    for (const id of badIds) await assertFails(createQuiz(a, id, quizData(id, 'alice', { label: id.length > 17 ? labelOf(id) : 'abc' })));
    // The label field must match the ID.
    await assertFails(createQuiz(a, NEW, quizData(NEW, 'alice', { label: 'alice-new' })));
    await assertFails(createQuiz(a, NEW, quizData(NEW, 'alice', { label: 'alice-new-quix' }))); // same length, different label
    const longest = `${'a'.repeat(40)}-abcdefghjkmnpqrs`;
    expect(longest.length).toBe(57);
    await assertSucceeds(createQuiz(a, longest, quizData(longest, 'alice')));
  });

  it('quiz and summary must be created, changed and deleted together', async () => {
    const a = db('alice');
    const q = quizData(NEW, 'alice');
    // Created together.
    await assertFails(setDoc(doc(a, 'quizzes', NEW), q));
    await assertFails(setDoc(doc(a, 'quizSummaries', NEW), summaryOf(q)));
    await assertFails(createQuiz(a, NEW, q, { ...summaryOf(q), name: 'Other' }));
    await assertFails(createQuiz(a, NEW, q, { ...summaryOf(q), status: 'closed' }));
    await assertFails(createQuiz(a, NEW, q, { ...summaryOf(q), closesAt: later(DAY) }));
    await assertFails(createQuiz(a, NEW, q, { ...summaryOf(q), extra: 1 }));
    await assertFails(createQuiz(a, NEW, q, { ...summaryOf(q), teacherId: 'bob' }));
    await assertSucceeds(createQuiz(a, NEW, q));

    // Changed together.
    await assertFails(updateDoc(doc(a, 'quizzes', NEW), { name: 'Renamed' }));
    await assertFails(updateDoc(doc(a, 'quizSummaries', NEW), { name: 'Renamed' }));
    await assertFails(changeQuiz(a, NEW, { name: 'Renamed' }, { name: 'Different' }));
    await assertFails(changeQuiz(a, NEW, { status: 'closed' }, null));
    await assertFails(changeQuiz(a, NEW, { status: 'closed' }, { status: 'open' }));
    await assertSucceeds(changeQuiz(a, NEW, { name: 'Renamed' }, { name: 'Renamed' }));
    await assertSucceeds(changeQuiz(a, NEW, { status: 'closed' }, { status: 'closed' }));
    await assertSucceeds(changeQuiz(a, NEW, { status: 'open', name: 'Again' }, { status: 'open', name: 'Again' }));
    await assertSucceeds(changeQuiz(a, NEW, { tryLimit: 3, shuffle: false, showAnswers: false }, null));
    await assertFails(changeQuiz(a, NEW, { tryLimit: 4 }, null));
    await assertFails(changeQuiz(a, NEW, { name: '' }, { name: '' }));
    await assertFails(changeQuiz(a, NEW, { status: 'paused' }, { status: 'paused' }));

    // Deleted together, with the private copy.
    await assertFails(deleteDoc(doc(a, 'quizzes', NEW)));
    await assertFails(deleteDoc(doc(a, 'quizSummaries', NEW)));
    const without = writeBatch(a);
    without.delete(doc(a, 'quizzes', NEW));
    without.delete(doc(a, 'quizSummaries', NEW));
    await assertFails(without.commit());
    const b = writeBatch(a);
    b.delete(copyRef(a, NEW));
    b.delete(doc(a, 'quizzes', NEW));
    b.delete(doc(a, 'quizSummaries', NEW));
    await assertSucceeds(b.commit());
    expect((await getDoc(copyRef(a, ALICE_QUIZ))).exists()).toBe(true);
    // Not another teacher's copy.
    const bobDb = db('bob');
    const bob = writeBatch(bobDb);
    bob.delete(copyRef(bobDb, ALICE_QUIZ));
    await assertFails(bob.commit());
  });

  it('teacher cannot change quiz content or dates', async () => {
    const a = db('alice');
    const same = (o: Record<string, unknown>) => assertFails(changeQuiz(a, ALICE_QUIZ, o, null));
    await same({ contentJson: '{"v":2}' });
    await same({ contentVersion: 1, contentJson: '{}' });
    await same({ contentVersion: 2 });
    await same({ questionCount: 3 });
    await same({ questionsPerTry: 1 });
    await same({ sectionIds: ['s1'] });
    await same({ sectionCounts: { s1: 1, s2: 3 } });
    await same({ createdAt: serverTimestamp() });
    await same({ closesAt: later(DAY) });
    await same({ label: 'alice-221-other' });
    await same({ teacherId: 'bob' });
    await same({ extra: 1 });
    await assertFails(changeQuiz(a, ALICE_QUIZ, { createdAt: serverTimestamp() }, { createdAt: serverTimestamp() }));
    await assertFails(changeQuiz(a, ALICE_QUIZ, { closesAt: later(DAY) }, { closesAt: later(DAY) }));
    await assertFails(changeQuiz(a, ALICE_QUIZ, { name: 'x' }, { name: 'x', teacherId: 'bob' }));
  });

  it('teacher cannot change timeLimitMinutes or opensAt', async () => {
    const a = db('alice');
    await assertFails(changeQuiz(a, ALICE_QUIZ, { timeLimitMinutes: 20 }, null));
    await assertFails(changeQuiz(a, ALICE_QUIZ, { opensAt: later(DAY) }, null));
    await assertFails(changeQuiz(a, ALICE_QUIZ, { opensAt: later(DAY) }, { opensAt: later(DAY) }));
    await assertFails(changeQuiz(a, ALICE_QUIZ, { name: 'New', timeLimitMinutes: 20 }, { name: 'New' }));
  });

  it('owner can list summaries and close a quiz, but cannot read its quiz copy or tries', async () => {
    const o = db('owner');
    await assertSucceeds(getDocs(collection(o, 'quizSummaries')));
    await assertSucceeds(getDoc(doc(o, 'quizSummaries', BOB_QUIZ)));
    // Close without reading the quiz.
    await assertSucceeds(changeQuiz(o, BOB_QUIZ, { status: 'closed' }, { status: 'closed' }));
    await assertFails(changeQuiz(o, BOB_QUIZ, { status: 'open' }, { status: 'open' }));
    await assertFails(changeQuiz(o, BOB_CLOSED, { status: 'closed', name: 'x' }, { status: 'closed', name: 'x' }));
    await assertFails(changeQuiz(o, BOB_CLOSED, { tryLimit: 1 }, null));
    await assertFails(changeQuiz(o, ALICE_QUIZ, { status: 'closed' }, null));
    await assertFails(updateDoc(doc(o, 'quizSummaries', ALICE_QUIZ), { status: 'closed' }));
    // Cannot read the closed quiz, any question copy or tries of another teacher.
    await assertFails(getDoc(doc(o, 'quizzes', BOB_CLOSED)));
    await assertFails(getDoc(copyRef(o, BOB_QUIZ)));
    await assertFails(getDoc(copyRef(o, BOB_CLOSED)));
    await assertFails(getDocs(query(collection(o, 'quizzes'), where('teacherId', '==', 'bob'))));
    await assertFails(getDoc(tryRef(o, BOB_QUIZ)));
    await assertFails(getDocs(collection(o, 'quizzes', BOB_CLOSED, 'attempts')));
    await assertFails(deleteDoc(tryRef(o, BOB_CLOSED)));
    await assertFails(updateDoc(tryRef(o, BOB_CLOSED), { nickname: 'Owner', nicknameKey: 'owner' }));
    // Cannot delete another teacher's quiz.
    const b = writeBatch(o);
    b.delete(doc(o, 'quizzes', BOB_CLOSED));
    b.delete(doc(o, 'quizSummaries', BOB_CLOSED));
    await assertFails(b.commit());
    // Teachers cannot list other summaries.
    await assertFails(getDocs(collection(db('alice'), 'quizSummaries')));
    await assertSucceeds(getDocs(query(collection(db('alice'), 'quizSummaries'), where('teacherId', '==', 'alice'))));
  });

  it('teacher reads, deletes and renames tries of their own quiz only', async () => {
    const a = db('alice');
    await assertSucceeds(getDocs(collection(a, 'quizzes', ALICE_QUIZ, 'attempts')));
    await assertSucceeds(getDoc(tryRef(a, ALICE_QUIZ)));
    await assertSucceeds(getDocs(query(collection(a, 'quizzes'), where('teacherId', '==', 'alice'))));
    await assertSucceeds(getDoc(doc(a, 'quizzes', ALICE_CLOSED)));
    await assertFails(updateDoc(tryRef(a, ALICE_QUIZ), { totalScore: 4 }));
    await assertFails(updateDoc(tryRef(a, ALICE_QUIZ), { nickname: 'New One', nicknameKey: 'new one', status: 'finished' }));
    await assertFails(updateDoc(tryRef(a, ALICE_QUIZ), { nickname: 'New😀', nicknameKey: 'new😀' }));
    await assertFails(updateDoc(tryRef(a, ALICE_QUIZ), { nickname: 'New One', nicknameKey: 'NEW ONE' }));
    await assertSucceeds(updateDoc(tryRef(a, ALICE_QUIZ), { nickname: 'New One', nicknameKey: 'new one' }));
    // A finished try can be renamed (merge) but its scores cannot change.
    await seed((d) => updateDoc(tryRef(d, ALICE_QUIZ), finishData({ finishedAt: Timestamp.now() })));
    await assertSucceeds(updateDoc(tryRef(a, ALICE_QUIZ), { nickname: 'Merged', nicknameKey: 'merged' }));
    await assertFails(updateDoc(tryRef(a, ALICE_QUIZ), { totalScore: 0, sectionScores: { s1: 0, s2: 0 } }));
    await assertSucceeds(deleteDoc(tryRef(a, ALICE_QUIZ)));
  });
});

describe('teachers and access', () => {
  it('access request must match the signed-in account', async () => {
    const newbie = (o: Record<string, unknown> = {}) =>
      env.authenticatedContext('nina', google('nina', 'nina@example.com', o)).firestore() as unknown as Firestore;
    const req = (o: Record<string, unknown> = {}) => ({ name: 'Nina', email: 'nina@example.com', createdAt: serverTimestamp(), ...o });
    const ref = (d: Firestore, uid = 'nina') => doc(d, 'teacherRequests', uid);
    await assertFails(setDoc(ref(newbie()), req({ email: 'other@example.com' })));
    await assertFails(setDoc(ref(newbie(), 'other'), req()));
    await assertFails(setDoc(ref(newbie()), req({ createdAt: Timestamp.now() })));
    await assertFails(setDoc(ref(newbie()), req({ name: '' })));
    await assertFails(setDoc(ref(newbie()), req({ extra: 1 })));
    await assertFails(setDoc(ref(newbie({ email_verified: false })), req()));
    await assertFails(setDoc(ref(newbie({ firebase: { sign_in_provider: 'anonymous' } })), req()));
    await assertFails(setDoc(ref(db('student'), 'nina'), req()));
    await assertSucceeds(setDoc(ref(newbie()), req()));
    await assertSucceeds(getDoc(ref(newbie())));
    await assertFails(updateDoc(ref(newbie()), { name: 'Changed' }));
    await assertFails(getDoc(ref(newbie(), 'rita')));
    await assertFails(getDocs(collection(newbie(), 'teacherRequests')));
    // The app checks access by reading its own (missing) teacher record.
    expect((await assertSucceeds(getDoc(doc(newbie(), 'teachers/nina')))).exists()).toBe(false);
    await assertSucceeds(deleteDoc(ref(newbie())));
    // The owner can read and delete requests.
    await assertSucceeds(getDocs(collection(db('owner'), 'teacherRequests')));
    await assertSucceeds(deleteDoc(doc(db('owner'), 'teacherRequests/rita')));
  });

  it('a requester sees only their own request and their own owner check', async () => {
    const r = db('rita');
    await assertSucceeds(getDoc(doc(r, 'teacherRequests/rita')));
    await assertSucceeds(getDoc(doc(r, 'owners/rita')));
    await assertFails(getDoc(doc(r, 'owners/owner')));
    await assertFails(getDocs(collection(r, 'owners')));
    await assertSucceeds(getDoc(doc(db('owner'), 'owners/owner')));
    await assertFails(getDocs(collection(r, 'quizzes', ALICE_QUIZ, 'attempts')));
  });

  it('approval must match the request', async () => {
    const o = db('owner');
    const approve = (d: Firestore, t: Record<string, unknown>, deleteRequest = true) => {
      const b = writeBatch(d);
      b.set(doc(d, 'teachers/rita'), { name: 'rita', email: 'rita@example.com', approvedAt: serverTimestamp(), approvedBy: 'owner', ...t });
      if (deleteRequest) b.delete(doc(d, 'teacherRequests/rita'));
      return b.commit();
    };
    await assertFails(approve(o, {}, false)); // request must be deleted in the same batch
    await assertFails(approve(o, { email: 'other@example.com' }));
    await assertFails(approve(o, { name: 'Someone' }));
    await assertFails(approve(o, { approvedBy: 'bob' }));
    await assertFails(approve(o, { approvedAt: Timestamp.now() }));
    await assertFails(approve(o, { extra: 1 }));
    await assertFails(approve(db('alice'), {}));
    await assertFails(approve(db('rita'), {}));
    // No request, no approval.
    const b = writeBatch(o);
    b.set(doc(o, 'teachers/zed'), { name: 'zed', email: 'zed@example.com', approvedAt: serverTimestamp(), approvedBy: 'owner' });
    await assertFails(b.commit());
    await assertSucceeds(approve(o, {}));
    await assertSucceeds(getDoc(doc(db('rita'), 'teachers/rita')));
    await assertSucceeds(getDocs(collection(db('rita'), 'courses')));
    await assertFails(updateDoc(doc(o, 'teachers/rita'), { name: 'x' }));
    await assertSucceeds(getDocs(collection(o, 'teachers')));
    await assertFails(getDocs(collection(db('rita'), 'teachers')));
    await assertFails(getDoc(doc(db('rita'), 'teachers/alice')));
  });

  it('nobody can make themselves an owner or teacher', async () => {
    for (const who of ['rita', 'alice', 'owner'] as const) {
      const d = db(who);
      await assertFails(setDoc(doc(d, 'owners', who), { createdAt: serverTimestamp() }));
      await assertFails(setDoc(doc(d, 'owners', 'x'), { createdAt: serverTimestamp() }));
    }
    await assertFails(setDoc(doc(db('rita'), 'teachers/rita'), { name: 'rita', email: 'rita@example.com', approvedAt: serverTimestamp(), approvedBy: 'owner' }));
    await assertFails(deleteDoc(doc(db('owner'), 'owners/owner')));
    await assertFails(updateDoc(doc(db('owner'), 'owners/owner'), { createdAt: serverTimestamp() }));
  });

  it('a verified email-and-password teacher works like a Google teacher', async () => {
    const p = db('pat');
    await assertSucceeds(getDocs(collection(p, 'courses')));
    await assertSucceeds(getDocs(query(collection(p, 'questions'), where('teacherId', '==', 'pat'))));
    await assertSucceeds(setDoc(doc(p, 'questions/qp1'), { teacherId: 'pat', teacherName: 'Pat', courseId: 'c221', sectionId: 's1', contentVersion: 1, contentJson: '{}', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    const id = 'pat-quiz-abcdefghjkmnpqrs';
    await assertSucceeds(createQuiz(p, id, quizData(id, 'pat')));
    // Still only their own quizzes.
    await assertFails(getDoc(doc(p, 'quizzes', ALICE_CLOSED)));
    await assertFails(getDoc(copyRef(p, ALICE_QUIZ)));
  });

  it('a verified email-and-password account without a record asks for access like a Google account', async () => {
    const newbie = (o: Record<string, unknown> = {}) =>
      env.authenticatedContext('nell', password('nell@example.com', o)).firestore() as unknown as Firestore;
    const req = (o: Record<string, unknown> = {}) => ({ name: 'Nell', email: 'nell@example.com', createdAt: serverTimestamp(), ...o });
    const ref = (d: Firestore) => doc(d, 'teacherRequests', 'nell');
    expect((await assertSucceeds(getDoc(doc(newbie(), 'teachers/nell')))).exists()).toBe(false);
    expect((await assertSucceeds(getDoc(doc(newbie(), 'owners/nell')))).exists()).toBe(false);
    await assertFails(getDocs(collection(newbie(), 'courses')));
    await assertFails(getDocs(collection(newbie(), 'questions')));
    await assertFails(setDoc(ref(newbie()), req({ email: 'other@example.com' })));
    await assertFails(setDoc(ref(newbie({ email_verified: false })), req()));
    await assertSucceeds(setDoc(ref(newbie()), req()));
    await assertSucceeds(getDoc(ref(newbie())));
    // Waiting: still no teacher data.
    await assertFails(getDocs(collection(newbie(), 'courses')));
    // The owner approves, exactly as for a Google account; then the account is a teacher.
    const o = db('owner');
    const b = writeBatch(o);
    b.set(doc(o, 'teachers/nell'), { name: 'Nell', email: 'nell@example.com', approvedAt: serverTimestamp(), approvedBy: 'owner' });
    b.delete(doc(o, 'teacherRequests/nell'));
    await assertSucceeds(b.commit());
    await assertSucceeds(getDocs(collection(newbie(), 'courses')));
    await assertFails(getDocs(collection(newbie({ email_verified: false }), 'courses')));
  });

  it('an account with an unverified email gets nothing teacher-side, even with a teacher record or request', async () => {
    const u = db('una');
    // Not even its own records, so an unverified account learns nothing.
    await assertFails(getDoc(doc(u, 'teachers/una')));
    await assertFails(getDoc(doc(u, 'owners/una')));
    await assertFails(getDoc(doc(u, 'teacherRequests/una')));
    await assertFails(deleteDoc(doc(u, 'teacherRequests/una')));
    await assertFails(setDoc(doc(u, 'teacherRequests/una'), { name: 'Una', email: 'una@example.com', createdAt: serverTimestamp() }));
    await assertFails(getDocs(collection(u, 'courses')));
    await assertFails(getDoc(doc(u, 'courses/c221')));
    await assertFails(getDocs(collection(u, 'questions')));
    await assertFails(getDocs(query(collection(u, 'questions'), where('teacherId', '==', 'una'))));
    await assertFails(setDoc(doc(u, 'questions/qu1'), { teacherId: 'una', teacherName: 'Una', courseId: 'c221', sectionId: 's1', contentVersion: 1, contentJson: '{}', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    const id = 'una-quiz-abcdefghjkmnpqrs';
    await assertFails(createQuiz(u, id, quizData(id, 'una')));
    await assertFails(getDocs(query(collection(u, 'quizSummaries'), where('teacherId', '==', 'una'))));
    await assertFails(getDocs(collection(u, 'teachers')));
    await assertFails(getDocs(collection(u, 'teacherRequests')));
    // A new unverified account cannot ask for access either.
    const fresh = env.authenticatedContext('uma', password('uma@example.com', { email_verified: false })).firestore() as unknown as Firestore;
    await assertFails(setDoc(doc(fresh, 'teacherRequests/uma'), { name: 'Uma', email: 'uma@example.com', createdAt: serverTimestamp() }));
    await assertFails(getDoc(doc(fresh, 'teacherRequests/uma')));
    // A missing email_verified claim counts as not verified.
    const noClaim = env.authenticatedContext('una', { firebase: { sign_in_provider: 'password' }, email: 'una@example.com' }).firestore() as unknown as Firestore;
    await assertFails(getDocs(collection(noClaim, 'courses')));
    await assertFails(getDoc(doc(noClaim, 'teachers/una')));
    // The same for an unverified Google email.
    const unverified = env.authenticatedContext('alice', google('alice', 'alice@example.com', { email_verified: false })).firestore() as unknown as Firestore;
    await assertFails(getDocs(collection(unverified, 'courses')));
    await assertFails(getDoc(doc(unverified, 'quizzes', ALICE_CLOSED)));
    await assertFails(getDoc(doc(unverified, 'teachers/alice')));
  });

  it("power over a quiz's tries needs a verified email and the owner's approval", async () => {
    // Alice's own quiz and try: unverified, she gets nothing; a verified stranger with her quiz's ID neither.
    const unverified = env.authenticatedContext('alice', google('alice', 'alice@example.com', { email_verified: false })).firestore() as unknown as Firestore;
    const pwUnverified = env.authenticatedContext('alice', password('alice@example.com', { email_verified: false })).firestore() as unknown as Firestore;
    const stranger = env.authenticatedContext('nora', password('nora@example.com')).firestore() as unknown as Firestore;
    await seed((d) => updateDoc(doc(d, 'quizzes', ALICE_QUIZ), { status: 'closed', ranking: false }));
    await seed((d) => setDoc(doc(d, 'quizzes', ALICE_QUIZ, 'public', 'board'), { top: [], players: 0, updatedAt: Timestamp.now() }));
    for (const d of [unverified, pwUnverified, stranger, db('rita')]) {
      await assertFails(getDoc(tryRef(d, ALICE_QUIZ)));
      await assertFails(getDocs(collection(d, 'quizzes', ALICE_QUIZ, 'attempts')));
      await assertFails(updateDoc(tryRef(d, ALICE_QUIZ), { nickname: 'New One', nicknameKey: 'new one' }));
      await assertFails(deleteDoc(builtRef(d, ALICE_QUIZ)));
      await assertFails(deleteDoc(tryRef(d, ALICE_QUIZ)));
      await assertFails(getDoc(copyRef(d, ALICE_QUIZ)));
      await assertFails(getDoc(doc(d, 'quizzes', ALICE_QUIZ)));
      await assertFails(getDoc(doc(d, 'quizzes', ALICE_QUIZ, 'public', 'board')));
    }
    // The same account, verified and approved, has them.
    await assertSucceeds(getDoc(doc(db('alice'), 'quizzes', ALICE_QUIZ, 'public', 'board')));
    await assertSucceeds(getDocs(collection(db('alice'), 'quizzes', ALICE_QUIZ, 'attempts')));
  });

  it('only Google and email-and-password accounts can be teachers; the owner must use Google', async () => {
    // An owner record without Google sign-in gives no owner access.
    const pwOwner = env.authenticatedContext('owner', password('owner@example.com')).firestore() as unknown as Firestore;
    await assertFails(getDocs(collection(pwOwner, 'teacherRequests')));
    await assertFails(getDocs(collection(pwOwner, 'quizSummaries')));
    await assertFails(getDocs(collection(pwOwner, 'teachers')));
    await assertFails(getDocs(collection(pwOwner, 'courses'))); // no teacher record either
    // Other sign-in methods get nothing, even with a teacher record and a verified email.
    for (const provider of ['anonymous', 'phone', 'custom', 'github.com', 'facebook.com'] as const) {
      const other = env.authenticatedContext('alice', { firebase: { sign_in_provider: provider }, email: 'alice@example.com', email_verified: true }).firestore() as unknown as Firestore;
      await assertFails(getDocs(collection(other, 'courses')));
      await assertFails(getDoc(doc(other, 'teachers/alice')));
      await assertFails(setDoc(doc(other, 'teacherRequests/alice'), { name: 'a', email: 'alice@example.com', createdAt: serverTimestamp() }));
    }
    const anon = env.authenticatedContext('anon', { firebase: { sign_in_provider: 'anonymous' } }).firestore() as unknown as Firestore;
    await assertFails(setDoc(doc(anon, 'teacherRequests/anon'), { name: 'a', email: '', createdAt: serverTimestamp() }));
  });

  it('removed teacher cannot read or change data', async () => {
    // Rex made a quiz and a question while approved, then the owner removed him.
    await seed((d) => setDoc(doc(d, 'teachers/rex'), { name: 'rex', email: 'rex@example.com', approvedAt: ago(DAY), approvedBy: 'owner' }));
    const REX = 'rex-quiz-abcdefghjkmnpqrs';
    await seedQuiz(REX, 'rex', { status: 'closed' });
    await seed((d) => setDoc(doc(d, 'questions/qr1'), { teacherId: 'rex', teacherName: 'Rex', courseId: 'c221', sectionId: 's1', contentVersion: 1, contentJson: '{}', createdAt: ago(DAY), updatedAt: ago(DAY) }));
    await seedTry(REX);
    const x = db('rex');
    await assertSucceeds(getDoc(doc(x, 'questions/qr1')));
    await assertSucceeds(deleteDoc(doc(db('owner'), 'teachers/rex')));
    // The app checks access by reading its own records: Rex's teacher record is gone.
    expect((await assertSucceeds(getDoc(doc(x, 'teachers/rex')))).exists()).toBe(false);
    await assertFails(getDoc(doc(x, 'questions/qr1')));
    await assertFails(getDocs(query(collection(x, 'questions'), where('teacherId', '==', 'rex'))));
    await assertFails(updateDoc(doc(x, 'questions/qr1'), { contentJson: '{"a":1}', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(x, 'questions/qr1')));
    await assertFails(getDoc(doc(x, 'quizzes', REX)));
    await assertFails(getDocs(query(collection(x, 'quizzes'), where('teacherId', '==', 'rex'))));
    await assertFails(getDocs(query(collection(x, 'quizSummaries'), where('teacherId', '==', 'rex'))));
    await assertFails(changeQuiz(x, REX, { status: 'open' }, { status: 'open' }));
    await assertFails(getDocs(collection(x, 'quizzes', REX, 'attempts')));
    await assertFails(deleteDoc(tryRef(x, REX)));
    await assertFails(getDocs(collection(x, 'courses')));
    const id = 'rex-new-abcdefghjkmnpqrs';
    await assertFails(createQuiz(x, id, quizData(id, 'rex')));
    // The owner can still close his quizzes.
    await seedQuiz(REX, 'rex');
    await assertSucceeds(changeQuiz(db('owner'), REX, { status: 'closed' }, { status: 'closed' }));
  });

  it("teacher cannot read another teacher's quiz or tries", async () => {
    const a = db('alice');
    await assertFails(getDoc(doc(a, 'quizzes', BOB_CLOSED)));
    await assertFails(getDocs(collection(a, 'quizzes')));
    await assertFails(getDocs(query(collection(a, 'quizzes'), where('teacherId', '==', 'bob'))));
    await assertFails(getDoc(doc(a, 'quizSummaries', BOB_QUIZ)));
    await assertFails(changeQuiz(a, BOB_QUIZ, { status: 'closed' }, { status: 'closed' }));
    await assertFails(getDoc(tryRef(a, BOB_QUIZ)));
    await assertFails(getDocs(collection(a, 'quizzes', BOB_QUIZ, 'attempts')));
    await assertFails(deleteDoc(tryRef(a, BOB_QUIZ)));
    await assertFails(updateDoc(tryRef(a, BOB_QUIZ), { nickname: 'Alice', nicknameKey: 'alice' }));
    const b = writeBatch(a);
    b.delete(doc(a, 'quizzes', BOB_CLOSED));
    b.delete(doc(a, 'quizSummaries', BOB_CLOSED));
    await assertFails(b.commit());
  });

  it('teacher manages their own questions with exact fields', async () => {
    const a = db('alice');
    const q = (o: Record<string, unknown> = {}) => ({ teacherId: 'alice', teacherName: 'Alice A', courseId: 'c221', sectionId: 's1', contentVersion: 1, contentJson: '{"t":1}', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...o });
    await assertFails(setDoc(doc(a, 'questions/qa2'), q({ createdAt: Timestamp.now() })));
    await assertFails(setDoc(doc(a, 'questions/qa2'), q({ contentVersion: 2 })));
    await assertFails(setDoc(doc(a, 'questions/qa2'), q({ contentJson: '' })));
    await assertFails(setDoc(doc(a, 'questions/qa2'), q({ courseId: 'nope' })));
    await assertFails(setDoc(doc(a, 'questions/qa2'), q({ sectionId: '' })));
    await assertFails(setDoc(doc(a, 'questions/qa2'), q({ extra: 1 })));
    await expect(setDoc(doc(a, 'questions/__qa2__'), q())).rejects.toThrow(); // Firestore itself refuses __...__ IDs
    await assertSucceeds(setDoc(doc(a, 'questions/qa2'), q()));
    await assertSucceeds(getDocs(query(collection(a, 'questions'), where('teacherId', '==', 'alice'))));
    await assertSucceeds(updateDoc(doc(a, 'questions/qa2'), { contentJson: '{"t":2}', sectionId: 's2', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(a, 'questions/qa2'), { contentJson: '{"t":3}' })); // updatedAt must be the server time
    await assertFails(updateDoc(doc(a, 'questions/qa2'), { teacherId: 'bob', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(a, 'questions/qa2'), { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(doc(a, 'questions/qa2')));
  });

  it("every approved teacher reads every question; only its author changes or deletes it", async () => {
    const b = db('bob');
    expect((await assertSucceeds(getDoc(doc(b, 'questions/qa1')))).get('teacherName')).toBe('Alice A');
    expect((await assertSucceeds(getDocs(collection(b, 'questions')))).docs.map((x) => x.id).sort()).toEqual(['qa1', 'qb1']);
    await assertSucceeds(getDocs(query(collection(b, 'questions'), where('teacherId', '==', 'alice'))));
    await assertSucceeds(getDocs(query(collection(b, 'questions'), where('courseId', '==', 'c221'), where('sectionId', '==', 's1'))));
    // The owner is a teacher too.
    await assertSucceeds(getDoc(doc(db('owner'), 'questions/qb1')));
    await assertSucceeds(getDocs(collection(db('owner'), 'questions')));
    // Bob cannot change or delete Alice's question, even keeping her teacherId or name.
    await assertFails(updateDoc(doc(b, 'questions/qa1'), { contentJson: '{"a":1}', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(b, 'questions/qa1'), { teacherName: 'Bob B', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(b, 'questions/qa1'), { teacherId: 'bob', teacherName: 'Bob B', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(b, 'questions/qa1'), { teacherId: 'bob', teacherName: 'Bob B', courseId: 'c221', sectionId: 's1', contentVersion: 1, contentJson: '{}', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(b, 'questions/qa1')));
    await assertFails(deleteDoc(doc(db('owner'), 'questions/qb1')));
    // A create with someone else's teacherId is refused.
    await assertFails(setDoc(doc(b, 'questions/qb2'), { teacherId: 'alice', teacherName: 'Alice A', courseId: 'c221', sectionId: 's1', contentVersion: 1, contentJson: '{}', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    // A copy that Bob owns is fine.
    await assertSucceeds(setDoc(doc(b, 'questions/qb2'), { teacherId: 'bob', teacherName: 'Bob B', courseId: 'c221', sectionId: 's1', contentVersion: 1, contentJson: '{}', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    const qa1 = await getDoc(doc(b, 'questions/qa1'));
    expect([qa1.get('teacherId'), qa1.get('teacherName'), qa1.get('contentJson')]).toEqual(['alice', 'Alice A', '{}']);
  });

  it('students, unapproved and removed people cannot read the questions', async () => {
    for (const who of ['student', 'rita', 'una'] as const) {
      const d = db(who);
      await assertFails(getDoc(doc(d, 'questions/qa1')));
      await assertFails(getDocs(collection(d, 'questions')));
      await assertFails(getDocs(query(collection(d, 'questions'), where('teacherId', '==', 'alice'))));
    }
    // A Google user with no request at all.
    const nobody = env.authenticatedContext('nobody', google('nobody', 'nobody@example.com')).firestore() as unknown as Firestore;
    await assertFails(getDoc(doc(nobody, 'questions/qa1')));
    await assertFails(getDocs(collection(nobody, 'questions')));
  });

  it('teacherName is a string of 1-80 characters, and the author may refresh it', async () => {
    const a = db('alice');
    const q = (o: Record<string, unknown> = {}) => ({ teacherId: 'alice', teacherName: 'Alice A', courseId: 'c221', sectionId: 's1', contentVersion: 1, contentJson: '{"t":1}', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...o });
    const { teacherName: _n, ...noName } = q();
    await assertFails(setDoc(doc(a, 'questions/qa2'), noName));
    await assertFails(setDoc(doc(a, 'questions/qa2'), q({ teacherName: '' })));
    await assertFails(setDoc(doc(a, 'questions/qa2'), q({ teacherName: 'x'.repeat(81) })));
    await assertFails(setDoc(doc(a, 'questions/qa2'), q({ teacherName: 7 })));
    await assertFails(setDoc(doc(a, 'questions/qa2'), q({ teacherName: null })));
    await assertFails(setDoc(doc(a, 'questions/qa2'), q({ teacherName: ['Alice'] })));
    // At least one visible character, and no control characters.
    for (const bad of [' ', '   ', '\t', ' \n ', 'Ali\nce', 'Ali\u0000ce', 'Ali\u001fce', 'Ali\u007fce', 'Alice\r']) {
      await assertFails(setDoc(doc(a, 'questions/qa2'), q({ teacherName: bad })));
    }
    await assertSucceeds(setDoc(doc(a, 'questions/qa4'), q({ teacherName: ' علي حسن ' })));
    await assertSucceeds(setDoc(doc(a, 'questions/qa2'), q({ teacherName: 'x'.repeat(80) })));
    await assertSucceeds(updateDoc(doc(a, 'questions/qa2'), { teacherName: 'Alice New', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(a, 'questions/qa2'), { teacherName: '', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(a, 'questions/qa2'), { teacherName: 'y'.repeat(81), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(a, 'questions/qa2'), { teacherName: 5, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(a, 'questions/qa2'), { teacherName: '  ', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(a, 'questions/qa2'), { teacherName: 'A\u0007B', updatedAt: serverTimestamp() }));
    // An older question without a name cannot be changed until the name is added.
    await seed((d) => setDoc(doc(d, 'questions/qa3'), { teacherId: 'alice', courseId: 'c221', sectionId: 's1', contentVersion: 1, contentJson: '{}', createdAt: ago(DAY), updatedAt: ago(DAY) }));
    await assertFails(updateDoc(doc(a, 'questions/qa3'), { contentJson: '{"a":1}', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(a, 'questions/qa3'), { contentJson: '{"a":1}', teacherName: 'Alice A', updatedAt: serverTimestamp() }));
  });

  it('teachers read courses, the owner creates and updates them, nobody deletes them', async () => {
    const course = (o: Record<string, unknown> = {}) => ({
      name: '301', sections: [{ id: 'a', title: 'One' }, { id: 'b', title: 'Two' }], active: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...o,
    });
    await assertSucceeds(getDocs(collection(db('alice'), 'courses')));
    await assertFails(setDoc(doc(db('alice'), 'courses/c301'), course()));
    const o = db('owner');
    await expect(setDoc(doc(o, 'courses/__c__'), course())).rejects.toThrow(); // Firestore itself refuses __...__ IDs
    await assertFails(setDoc(doc(o, 'courses/a.b'), course()));
    await assertFails(setDoc(doc(o, 'courses/c301'), course({ name: '' })));
    await assertFails(setDoc(doc(o, 'courses/c301'), course({ sections: [] })));
    await assertFails(setDoc(doc(o, 'courses/c301'), course({ sections: Array.from({ length: 21 }, (_, i) => ({ id: `s${i}`, title: 'x' })) })));
    await assertFails(setDoc(doc(o, 'courses/c301'), course({ sections: [{ id: 'a', title: '' }] })));
    await assertFails(setDoc(doc(o, 'courses/c301'), course({ sections: [{ id: '__a__', title: 'x' }] })));
    await assertFails(setDoc(doc(o, 'courses/c301'), course({ sections: [{ id: 'a', title: 'x', extra: 1 }] })));
    await assertFails(setDoc(doc(o, 'courses/c301'), course({ sections: ['a'] })));
    await assertFails(setDoc(doc(o, 'courses/c301'), course({ active: 'yes' })));
    await assertFails(setDoc(doc(o, 'courses/c301'), course({ createdAt: Timestamp.now() })));
    await assertFails(setDoc(doc(o, 'courses/c301'), course({ extra: 1 })));
    await assertSucceeds(setDoc(doc(o, 'courses/c301'), course({ sections: Array.from({ length: 20 }, (_, i) => ({ id: `s${i}`, title: 'x' })) })));
    await assertSucceeds(updateDoc(doc(o, 'courses/c221'), { name: '221 new', active: false, sections: [{ id: 's2', title: 'Maths' }, { id: 's1', title: 'Pen' }, { id: 's3', title: 'New' }], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(o, 'courses/c221'), { name: 'x' })); // updatedAt must change
    await assertFails(updateDoc(doc(o, 'courses/c221'), { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(o, 'courses/c221'), { sections: [{ id: 's1', title: 'Pen' }], updatedAt: serverTimestamp() })); // fewer sections
    await assertFails(deleteDoc(doc(o, 'courses/c221')));
  });
});

// Security review (2026-12-01): one attack per line, by attacker. Each must be refused.
describe('attacks', () => {
  const question = (o: Record<string, unknown> = {}) => ({
    teacherId: 'alice', teacherName: 'Alice A', courseId: 'c221', sectionId: 's1', contentVersion: 1, contentJson: '{}',
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...o,
  });

  it('a student with devtools cannot read tries, answer copies or totals through collection group queries', async () => {
    for (const who of ['student', 'rita', 'alice'] as const) {
      const d = db(who);
      await assertFails(getDocs(collectionGroup(d, 'attempts')));
      await assertFails(getDocs(query(collectionGroup(d, 'attempts'), where('nicknameKey', '==', 'star7'))));
      await assertFails(getDocs(collectionGroup(d, 'private')));
      await assertFails(getDocs(collectionGroup(d, 'public')));
    }
    // A student cannot open a closed quiz again or change an open one.
    const s = db('student');
    await assertFails(updateDoc(doc(s, 'quizzes', ALICE_CLOSED), { status: 'open' }));
    await assertFails(updateDoc(doc(s, 'quizzes', ALICE_QUIZ), { showAnswers: true, tryLimit: 0 }));
    await assertFails(deleteDoc(doc(s, 'quizzes', ALICE_QUIZ)));
  });

  it('a verified stranger who signed up with email and password gets nothing teacher-side', async () => {
    const nora = env.authenticatedContext('nora', password('nora@example.com')).firestore() as unknown as Firestore;
    const id = 'nora-quiz-abcdefghjkmnpqrs';
    await assertFails(createQuiz(nora, id, quizData(id, 'nora')));
    await assertFails(setDoc(doc(nora, 'questions/qn1'), question({ teacherId: 'nora', teacherName: 'Nora' })));
    await assertFails(getDoc(doc(nora, 'quizzes', ALICE_CLOSED)));
    await assertFails(getDocs(query(collection(nora, 'quizSummaries'), where('teacherId', '==', 'nora'))));
    await assertFails(getDocs(query(collection(nora, 'quizzes'), where('teacherId', '==', 'alice'))));
    await assertFails(setDoc(doc(nora, 'teachers/nora'), { name: 'Nora', email: 'nora@example.com', approvedAt: serverTimestamp(), approvedBy: 'owner' }));
    await assertFails(setDoc(doc(nora, 'owners/nora'), { createdAt: serverTimestamp() }));
    // A request with a field that claims approval is refused; a plain request is fine.
    const req = { name: 'Nora', email: 'nora@example.com', createdAt: serverTimestamp() };
    await assertFails(setDoc(doc(nora, 'teacherRequests/nora'), { ...req, approved: true }));
    await assertSucceeds(setDoc(doc(nora, 'teacherRequests/nora'), req));
    // Still nothing until the owner approves.
    await assertFails(getDocs(collection(nora, 'courses')));
    await assertFails(getDoc(doc(nora, 'teacherRequests/rita')));
  });

  it('an unapproved requester cannot approve themselves or change their request', async () => {
    const r = db('rita');
    const b = writeBatch(r);
    b.set(doc(r, 'teachers/rita'), { name: 'rita', email: 'rita@example.com', approvedAt: serverTimestamp(), approvedBy: 'rita' });
    b.delete(doc(r, 'teacherRequests/rita'));
    await assertFails(b.commit());
    await assertFails(setDoc(doc(r, 'teacherRequests/rita'), { name: 'rita', email: 'rita@example.com', createdAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(r, 'teacherRequests/rita'), { email: 'owner@example.com' }));
    await assertFails(getDocs(collection(r, 'quizSummaries')));
    await assertFails(getDocs(collection(r, 'questions')));
  });

  it("an approved teacher cannot take another teacher's questions or write as them", async () => {
    const a = db('alice');
    await assertFails(setDoc(doc(a, 'questions/qa9'), question({ teacherId: 'bob', teacherName: 'Bob B' })));
    await assertFails(updateDoc(doc(a, 'questions/qb1'), { teacherId: 'alice', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(a, 'questions/qb1'), { contentJson: '{"x":1}', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(a, 'questions/qb1'), question()));
    await assertFails(deleteDoc(doc(a, 'questions/qb1')));
    // Alice cannot hand her own question to Bob either.
    await assertFails(updateDoc(doc(a, 'questions/qa1'), { teacherId: 'bob', updatedAt: serverTimestamp() }));
  });

  it("an approved teacher cannot read, change, close or replace another teacher's quiz", async () => {
    const a = db('alice');
    const id = 'alice-fake-abcdefghjkmnpqrs';
    await assertFails(createQuiz(a, id, quizData(id, 'bob'))); // a quiz in Bob's name
    await assertFails(getDoc(doc(a, 'quizzes', BOB_CLOSED)));
    await assertFails(getDocs(query(collection(a, 'quizzes'), where('teacherId', '==', 'bob'))));
    await assertFails(getDocs(query(collection(a, 'quizSummaries'), where('teacherId', '==', 'bob'))));
    await assertFails(changeQuiz(a, BOB_QUIZ, { name: 'Hacked' }, { name: 'Hacked' }));
    await assertFails(changeQuiz(a, BOB_QUIZ, { status: 'closed' }, { status: 'closed' }));
    await assertFails(changeQuiz(a, BOB_QUIZ, { teacherId: 'alice' }, { teacherId: 'alice' }));
    await assertFails(setDoc(copyRef(a, BOB_QUIZ), COPY)); // replace Bob's questions and answers
    await assertFails(deleteDoc(copyRef(a, BOB_QUIZ)));
    await assertFails(deleteDoc(doc(a, 'quizSummaries', BOB_QUIZ)));
    await assertFails(getDocs(collection(a, 'quizzes', BOB_QUIZ, 'attempts')));
    await assertFails(deleteDoc(tryRef(a, BOB_QUIZ)));
    await assertFails(updateDoc(tryRef(a, BOB_QUIZ), { nickname: 'Hacked', nicknameKey: 'hacked' }));
    await assertFails(deleteDoc(builtRef(a, BOB_QUIZ)));
  });

  it("an approved teacher cannot forge results, stars or the ranking on their own quiz", async () => {
    const a = db('alice');
    await assertFails(updateDoc(tryRef(a, ALICE_QUIZ), { nickname: 'Ace', nicknameKey: 'ace', stars: 3 }));
    await assertFails(updateDoc(tryRef(a, ALICE_QUIZ), { nickname: 'Ace', nicknameKey: 'ace', totalScore: 4 }));
    await assertFails(setDoc(copyRef(a, ALICE_QUIZ, 'ranking'), { entries: [] }));
    await assertFails(setDoc(doc(a, 'quizzes', ALICE_QUIZ, 'public', 'board'), { top: [], players: 0 }));
    // The private copy cannot be swapped after the quiz exists (students' answers are marked against it).
    await assertFails(setDoc(copyRef(a, ALICE_QUIZ), { contentVersion: 1, contentJson: '{"v":2}' }));
    await assertFails(updateDoc(copyRef(a, ALICE_QUIZ), { contentJson: '{"v":2}' }));
  });

  it('an approved teacher cannot use owner powers or see other teachers and requests', async () => {
    for (const who of ['alice', 'pat'] as const) {
      const d = db(who);
      await assertFails(getDocs(collection(d, 'teachers')));
      await assertFails(getDoc(doc(d, 'teachers/bob')));
      await assertFails(getDocs(collection(d, 'teacherRequests')));
      await assertFails(getDoc(doc(d, 'teacherRequests/rita')));
      await assertFails(deleteDoc(doc(d, 'teachers/bob')));
      await assertFails(deleteDoc(doc(d, 'teacherRequests/rita')));
      await assertFails(getDocs(collection(d, 'quizSummaries')));
      await assertFails(setDoc(doc(d, 'owners', who), { createdAt: serverTimestamp() }));
      await assertFails(updateDoc(doc(d, 'courses/c221'), { name: 'Hacked', updatedAt: serverTimestamp() }));
      await assertFails(deleteDoc(doc(d, 'courses/c221')));
    }
  });

  it('nobody, not even the owner, reads or writes the teacher code counters (server only)', async () => {
    const until = later(DAY);
    await seed(async (d) => {
      await setDoc(doc(d, 'codeTries/a-rita'), { kind: 'account', fails: 4, locks: 0, lockedUntil: 0, expireAt: until });
      await setDoc(doc(d, 'codeTries/site'), { kind: 'site', windowStart: 0, fails: 29, expireAt: until });
    });
    for (const who of ['owner', 'alice', 'pat', 'rita', 'una', 'student'] as const) {
      const d = db(who);
      await assertFails(getDoc(doc(d, 'codeTries/a-rita')));
      await assertFails(getDoc(doc(d, 'codeTries/site')));
      await assertFails(getDocs(collection(d, 'codeTries')));
      await assertFails(getDocs(collectionGroup(d, 'codeTries')));
      await assertFails(setDoc(doc(d, 'codeTries/a-rita'), { kind: 'account', fails: 0, locks: 0, lockedUntil: 0, expireAt: until }));
      await assertFails(updateDoc(doc(d, 'codeTries/a-rita'), { fails: 0 }));
      await assertFails(deleteDoc(doc(d, 'codeTries/a-rita')));
      await assertFails(deleteDoc(doc(d, 'codeTries/site')));
      await assertFails(setDoc(doc(d, `codeTries/a-${who}`), { kind: 'account', fails: 0, locks: 0, lockedUntil: 0, expireAt: until }));
    }
  });

  it('nobody, not even the owner, reads or writes the start limit counters (server only)', async () => {
    const until = later(DAY);
    await seed(async (d) => {
      await setDoc(doc(d, 'startLimits/abc123-0'), { count: 199, expireAt: until });
    });
    for (const who of ['owner', 'alice', 'pat', 'rita', 'una', 'student'] as const) {
      const d = db(who);
      await assertFails(getDoc(doc(d, 'startLimits/abc123-0')));
      await assertFails(getDocs(collection(d, 'startLimits')));
      await assertFails(getDocs(collectionGroup(d, 'startLimits')));
      await assertFails(setDoc(doc(d, 'startLimits/abc123-0'), { count: 0, expireAt: until }));
      await assertFails(updateDoc(doc(d, 'startLimits/abc123-0'), { count: 0 }));
      await assertFails(deleteDoc(doc(d, 'startLimits/abc123-0')));
      await assertFails(setDoc(doc(d, `startLimits/new-${who}`), { count: 0, expireAt: until }));
    }
  });

  it('nobody can approve an account "with the code" from the browser: only the server writes approvedBy invite-code', async () => {
    const teacher = (uid: string) => ({ name: uid, email: `${uid}@example.com`, approvedAt: serverTimestamp(), approvedBy: 'invite-code' });
    // A requester, alone or with the request deleted in the same batch.
    const r = db('rita');
    await assertFails(setDoc(doc(r, 'teachers/rita'), teacher('rita')));
    const b = writeBatch(r);
    b.set(doc(r, 'teachers/rita'), teacher('rita'));
    b.delete(doc(r, 'teacherRequests/rita'));
    await assertFails(b.commit());
    // A verified stranger without a request, and an unverified account.
    const nora = env.authenticatedContext('nora', password('nora@example.com')).firestore() as unknown as Firestore;
    await assertFails(setDoc(doc(nora, 'teachers/nora'), teacher('nora')));
    await assertFails(setDoc(doc(db('una'), 'teachers/una'), teacher('una')));
    // Even the owner approves only in their own name.
    const o = db('owner');
    const ob = writeBatch(o);
    ob.set(doc(o, 'teachers/rita'), teacher('rita'));
    ob.delete(doc(o, 'teacherRequests/rita'));
    await assertFails(ob.commit());
    // An approved teacher cannot rewrite their record to say the code approved them.
    await assertFails(updateDoc(doc(db('alice'), 'teachers/alice'), { approvedBy: 'invite-code' }));
    await assertFails(setDoc(doc(db('alice'), 'teachers/alice'), teacher('alice')));
  });
});

describe("removed teachers (removedTeachers): the owner's removal also stops the teacher code", () => {
  const marker = (by = 'owner') => ({ removedAt: serverTimestamp(), removedBy: by });

  it('the owner removes a teacher and writes the marker in one batch; then approves again by hand and deletes it', async () => {
    const o = db('owner');
    const b = writeBatch(o);
    b.delete(doc(o, 'teachers/bob'));
    b.set(doc(o, 'removedTeachers/bob'), marker());
    await assertSucceeds(b.commit());
    await assertSucceeds(getDoc(doc(o, 'removedTeachers/bob')));
    await assertSucceeds(getDocs(collection(o, 'removedTeachers')));
    // Removing again (marker already there) is fine.
    const again = writeBatch(o);
    again.delete(doc(o, 'teachers/bob'));
    again.set(doc(o, 'removedTeachers/bob'), marker());
    await assertSucceeds(again.commit());
    // The owner's approval by hand wins: the marker is deleted in the same batch.
    const t = ago(DAY);
    await seed((d) => setDoc(doc(d, 'teacherRequests/bob'), { name: 'bob', email: 'bob@example.com', createdAt: t }));
    const ok = writeBatch(o);
    ok.set(doc(o, 'teachers/bob'), { name: 'bob', email: 'bob@example.com', approvedAt: serverTimestamp(), approvedBy: 'owner' });
    ok.delete(doc(o, 'teacherRequests/bob'));
    ok.delete(doc(o, 'removedTeachers/bob'));
    await assertSucceeds(ok.commit());
    // The old way (delete without a marker) still works for the owner.
    await assertSucceeds(deleteDoc(doc(o, 'teachers/alice')));
  });

  it('the marker must be exact: owner time and owner ID, no other fields, and only while the teacher record is gone', async () => {
    const o = db('owner');
    const remove = (data: Record<string, unknown>, deleteTeacher = true) => {
      const b = writeBatch(o);
      if (deleteTeacher) b.delete(doc(o, 'teachers/bob'));
      b.set(doc(o, 'removedTeachers/bob'), data);
      return b.commit();
    };
    await assertFails(remove(marker('alice')));
    await assertFails(remove({ removedAt: Timestamp.now(), removedBy: 'owner' }));
    await assertFails(remove({ ...marker(), note: 'x' }));
    await assertFails(remove({ removedAt: serverTimestamp() }));
    await assertFails(remove(marker(), false)); // a marker beside a live teacher record
  });

  it('nobody but the owner reads, writes or deletes markers (not the removed teacher, other teachers or students)', async () => {
    await seed((d) => setDoc(doc(d, 'removedTeachers/rex'), { removedAt: ago(DAY), removedBy: 'owner' }));
    for (const who of ['alice', 'pat', 'rita', 'rex', 'una', 'student'] as const) {
      const d = db(who);
      await assertFails(getDoc(doc(d, 'removedTeachers/rex')));
      await assertFails(getDocs(collection(d, 'removedTeachers')));
      await assertFails(deleteDoc(doc(d, 'removedTeachers/rex')));
      await assertFails(setDoc(doc(d, 'removedTeachers/rex'), { removedAt: serverTimestamp(), removedBy: who }));
      await assertFails(setDoc(doc(d, 'removedTeachers/rita'), { removedAt: serverTimestamp(), removedBy: who }));
      await assertFails(updateDoc(doc(d, 'removedTeachers/rex'), { removedBy: who }));
    }
  });
});

// The owner and approval checklist (Task CC): who can become an owner or a teacher, and who can approve, reject or
// remove. Owner records are made only in the Firebase console.
describe('owner and approval security', () => {
  const approval = (by: string, uid = 'rita') => ({ name: uid, email: `${uid}@example.com`, approvedAt: serverTimestamp(), approvedBy: by });
  const approveBatch = (d: Firestore, uid: string, by: string) => {
    const b = writeBatch(d);
    b.set(doc(d, 'teachers', uid), approval(by, uid));
    b.delete(doc(d, 'teacherRequests', uid));
    return b.commit();
  };
  const pwOwner = () => env.authenticatedContext('owner', password('owner@example.com')).firestore() as unknown as Firestore;

  it('no signed-in account, of any kind, creates, changes or deletes an owner record, its own or another', async () => {
    const accounts: [string, Firestore][] = [
      ['owner', db('owner')], ['alice', db('alice')], ['pat', db('pat')], ['rita', db('rita')], ['una', db('una')],
      ['nina', env.authenticatedContext('nina', google('nina', 'nina@example.com')).firestore() as unknown as Firestore],
      ['owner (password)', pwOwner()],
    ];
    for (const [uid, d] of accounts) {
      const self = uid.split(' ')[0]!;
      await assertFails(setDoc(doc(d, 'owners', self), { createdAt: serverTimestamp() }));
      await assertFails(setDoc(doc(d, 'owners', 'someone-else'), { createdAt: serverTimestamp() }));
      await assertFails(updateDoc(doc(d, 'owners/owner'), { createdAt: serverTimestamp() }));
      await assertFails(deleteDoc(doc(d, 'owners/owner')));
      await assertFails(getDocs(collection(d, 'owners')));
      // Also not hidden in a batch with something the account may write.
      const b = writeBatch(d);
      b.set(doc(d, 'owners', self), { createdAt: serverTimestamp() });
      b.set(doc(d, 'teacherRequests', self), { name: self, email: `${self}@example.com`, createdAt: serverTimestamp() });
      await assertFails(b.commit());
    }
    await assertFails(setDoc(doc(db('student'), 'owners/student'), { createdAt: serverTimestamp() }));
    await assertFails(getDoc(doc(db('student'), 'owners/owner')));
  });

  it('a pending or approved teacher cannot approve anyone, themselves included, or set approvedBy', async () => {
    for (const who of ['rita', 'alice', 'pat'] as const) {
      const d = db(who);
      // Approving the request of Rita (pending), with any approvedBy.
      for (const by of [who, 'owner', 'invite-code']) {
        await assertFails(approveBatch(d, 'rita', by));
        await assertFails(setDoc(doc(d, 'teachers/rita'), approval(by)));
      }
      // Making a teacher record for another account, with no request.
      await assertFails(setDoc(doc(d, 'teachers/zed'), approval('owner', 'zed')));
      // Changing their own or another teacher's record (for example approvedBy), or removing it.
      await assertFails(updateDoc(doc(d, 'teachers/alice'), { approvedBy: who }));
      await assertFails(setDoc(doc(d, 'teachers/alice'), approval('owner', 'alice')));
      await assertFails(deleteDoc(doc(d, 'teachers/bob')));
    }
    // Rita cannot approve herself with her own request either, and her request stays a request.
    await assertFails(approveBatch(db('rita'), 'rita', 'rita'));
    await assertFails(updateDoc(doc(db('rita'), 'teacherRequests/rita'), { createdAt: serverTimestamp() }));
    expect((await assertSucceeds(getDoc(doc(db('rita'), 'teachers/rita')))).exists()).toBe(false);
  });

  it("teachers and requesters cannot read, change, reject or remove other people's requests or records", async () => {
    await seed((d) => setDoc(doc(d, 'teacherRequests/nina'), { name: 'nina', email: 'nina@example.com', createdAt: ago(DAY) }));
    for (const who of ['rita', 'alice', 'pat'] as const) {
      const d = db(who);
      await assertFails(getDoc(doc(d, 'teacherRequests/nina')));
      await assertFails(getDocs(collection(d, 'teacherRequests')));
      await assertFails(updateDoc(doc(d, 'teacherRequests/nina'), { name: 'Changed' }));
      await assertFails(setDoc(doc(d, 'teacherRequests/nina'), { name: 'x', email: 'nina@example.com', createdAt: serverTimestamp() }));
      await assertFails(deleteDoc(doc(d, 'teacherRequests/nina'))); // reject
      await assertFails(deleteDoc(doc(d, 'teachers/bob'))); // remove
      await assertFails(getDocs(collection(d, 'teachers')));
      await assertFails(getDocs(collection(d, 'removedTeachers')));
    }
  });

  it('only the owner, signed in with Google, approves, rejects and removes', async () => {
    await seed((d) => setDoc(doc(d, 'teacherRequests/nina'), { name: 'nina', email: 'nina@example.com', createdAt: ago(DAY) }));
    // An owner record signed in with email and password has no owner power.
    const pw = pwOwner();
    await assertFails(approveBatch(pw, 'rita', 'owner'));
    await assertFails(deleteDoc(doc(pw, 'teacherRequests/nina')));
    await assertFails(deleteDoc(doc(pw, 'teachers/bob')));
    // The owner with Google: approve (the request goes in the same batch), reject, remove.
    const o = db('owner');
    await assertSucceeds(approveBatch(o, 'rita', 'owner'));
    await assertSucceeds(deleteDoc(doc(o, 'teacherRequests/nina')));
    await assertSucceeds(deleteDoc(doc(o, 'teachers/bob')));
    // Bob loses access on his very next request.
    await assertFails(getDocs(collection(db('bob'), 'courses')));
    await assertFails(getDoc(doc(db('bob'), 'questions/qb1')));
    // Rita is a teacher now, but still not an owner.
    await assertSucceeds(getDocs(collection(db('rita'), 'courses')));
    await assertFails(getDocs(collection(db('rita'), 'teacherRequests')));
    await assertFails(setDoc(doc(db('rita'), 'owners/rita'), { createdAt: serverTimestamp() }));
  });
});

describe('rules file', () => {
  it('uses the same hidden nickname characters as the app', () => {
    const rules = readFileSync('firestore.rules', 'utf8');
    const hex = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');
    const expected = NICKNAME_HIDDEN_RANGES.map(([lo, hi]) => (lo === hi ? `\\\\x{${hex(lo)}}` : `\\\\x{${hex(lo)}}-\\\\x{${hex(hi)}}`)).join('');
    expect(rules).toContain(`[${expected}]`);
  });

  it('stays under the 256 KB rules size limit', () => {
    expect(readFileSync('firestore.rules').length).toBeLessThan(256 * 1024);
  });
});

describe('server-only class and homework data',()=>{
  for(const path of ['classes/a','classes/a/members/m','classCodes/ABC123','classConfig/branches',
    'branchScores/b','branchProfiles/b','branchProfiles/b/names/m','branchProfiles/b/claims/n',
    'homework/h','homeworkSettings/library']){
    it('refuses direct client access to '+path,async()=>{
      await seed(d=>setDoc(doc(d,path),{uid:'alice',teacherId:'alice'}));
      for(const who of ['student','alice','bob','owner'] as const){
        const ref=doc(db(who),path);
        await assertFails(getDoc(ref));
        await assertFails(getDocs(ref.parent));
        await assertFails(setDoc(doc(ref.parent,'new'),{uid:'alice'}));
        await assertFails(updateDoc(ref,{uid:'bob'}));
        await assertFails(deleteDoc(ref));
      }
    });
  }
});
