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
  deleteDoc,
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

type Who = 'owner' | 'alice' | 'bob' | 'rita' | 'rex' | 'pat' | 'student';

/** Google accounts with a verified email, unless said otherwise. */
function google(uid: string, email: string, extra: Record<string, unknown> = {}) {
  return { firebase: { sign_in_provider: 'google.com' as const }, email, email_verified: true, name: uid, ...extra };
}

function ctx(who: Who): RulesTestContext {
  switch (who) {
    case 'student': return env.unauthenticatedContext();
    // Pat has a teacher record but signs in with a password, not Google.
    case 'pat': return env.authenticatedContext('pat', { firebase: { sign_in_provider: 'password' }, email: 'pat@example.com', email_verified: true });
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

function quizData(id: string, teacherId: string, o: Record<string, unknown> = {}): DocumentData {
  return {
    teacherId,
    label: labelOf(id),
    name: 'Week 3',
    status: 'open',
    createdAt: serverTimestamp(),
    contentVersion: 1,
    contentJson: '{"v":1}',
    ...sectionSet(2, 2),
    timeLimitMinutes: 10,
    opensAt: null,
    closesAt: null,
    tryLimit: 0,
    shuffle: true,
    showAnswers: true,
    ...o,
  };
}
const summaryOf = (q: DocumentData): DocumentData => ({
  teacherId: q.teacherId, name: q.name, status: q.status, createdAt: q.createdAt, opensAt: q.opensAt, closesAt: q.closesAt,
});

/** Saves a quiz and its summary with the rules off. */
async function seedQuiz(id: string, teacherId: string, o: Record<string, unknown> = {}): Promise<DocumentData> {
  const q = quizData(id, teacherId, { createdAt: ago(DAY), ...o });
  await seed(async (d) => {
    await setDoc(doc(d, 'quizzes', id), q);
    await setDoc(doc(d, 'quizSummaries', id), summaryOf(q));
  });
  return q;
}

function createQuiz(d: Firestore, id: string, q: DocumentData, s: DocumentData = summaryOf(q)): Promise<void> {
  const b = writeBatch(d);
  b.set(doc(d, 'quizzes', id), q);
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

/** A started try saved with the rules off. */
async function seedTry(quizId: string, tryId = TRY, o: Record<string, unknown> = {}): Promise<void> {
  await seed((d) => setDoc(tryRef(d, quizId, tryId), start({ startedAt: ago(3 * 3_600_000), ...o })));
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
    for (const uid of ['alice', 'bob', 'pat']) {
      await setDoc(doc(d, 'teachers', uid), { name: uid, email: `${uid}@example.com`, approvedAt: t, approvedBy: 'owner' });
    }
    await setDoc(doc(d, 'teacherRequests/rita'), { name: 'rita', email: 'rita@example.com', createdAt: t });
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
  it('starts only an open quiz', async () => {
    const s = db('student');
    await assertSucceeds(setDoc(tryRef(s, ALICE_QUIZ, TRY2), start()));
    await assertFails(setDoc(tryRef(s, ALICE_CLOSED, TRY2), start()));
    await assertFails(setDoc(tryRef(s, 'gone-quiz-abcdefghjkmnpqrs', TRY2), start()));
    // A teacher's own try follows the same rules.
    await assertFails(setDoc(tryRef(db('alice'), ALICE_CLOSED, TRY2), start()));
  });

  it('start before opensAt fails', async () => {
    await seedQuiz(ALICE_QUIZ, 'alice', { opensAt: later(DAY) });
    await assertFails(setDoc(tryRef(db('student'), ALICE_QUIZ, TRY2), start()));
    await seedQuiz(ALICE_QUIZ, 'alice', { opensAt: ago(1000) });
    await assertSucceeds(setDoc(tryRef(db('student'), ALICE_QUIZ, TRY2), start()));
  });

  it('start at closesAt fails', async () => {
    // The emulator cannot freeze the server clock, so closesAt is the server time of a write just before the start.
    await seedQuiz(ALICE_QUIZ, 'alice', { closesAt: serverTimestamp() });
    await assertFails(setDoc(tryRef(db('student'), ALICE_QUIZ, TRY2), start()));
    await seedQuiz(ALICE_QUIZ, 'alice', { closesAt: ago(DAY) });
    await assertFails(setDoc(tryRef(db('student'), ALICE_QUIZ, TRY2), start()));
    await seedQuiz(ALICE_QUIZ, 'alice', { opensAt: ago(DAY), closesAt: later(DAY) });
    await assertSucceeds(setDoc(tryRef(db('student'), ALICE_QUIZ, TRY2), start()));
  });

  it('start must use the server time, the started status and the quiz counts', async () => {
    const s = db('student');
    const r = tryRef(s, ALICE_QUIZ, TRY2);
    await assertFails(setDoc(r, start({ startedAt: Timestamp.now() })));
    await assertFails(setDoc(r, start({ status: 'finished' })));
    await assertFails(setDoc(r, start({ questionCount: 5 })));
    await assertFails(setDoc(r, start({ sectionCounts: { s1: 2, s2: 2, s3: 0 } })));
    await assertFails(setDoc(r, start({ sectionCounts: { s1: 3, s2: 1 } })));
    await assertFails(setDoc(r, start({ extra: 1 })));
    const { nicknameKey: _k, ...noKey } = start();
    await assertFails(setDoc(r, noKey));
    await assertFails(setDoc(r, { ...start(), ...finishData() }));
    await assertFails(setDoc(tryRef(s, ALICE_QUIZ, 'short'), start()));
    await assertFails(setDoc(tryRef(s, ALICE_QUIZ, 'A'.repeat(32)), start()));
    await assertSucceeds(setDoc(r, start()));
    // A started try cannot be written again as a new start.
    await assertFails(setDoc(r, start()));
  });

  it('accepts Arabic and rejects emoji and hidden nickname characters', async () => {
    const s = db('student');
    let n = 0;
    const ok = (nickname: string, nicknameKey: string) =>
      assertSucceeds(setDoc(tryRef(s, ALICE_QUIZ, `${(n++).toString(16).padStart(32, '0')}`), start({ nickname, nicknameKey })));
    const bad = (nickname: string, nicknameKey: string) =>
      assertFails(setDoc(tryRef(s, ALICE_QUIZ, `${(n++).toString(16).padStart(32, '0')}`), start({ nickname, nicknameKey })));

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

  it('finishes a started try after the quiz closes', async () => {
    await seedQuiz(ALICE_QUIZ, 'alice', { status: 'closed' });
    await assertSucceeds(updateDoc(tryRef(db('student'), ALICE_QUIZ), finishData()));
  });

  it('finish after closesAt for a try started before succeeds', async () => {
    await seedQuiz(ALICE_QUIZ, 'alice', { opensAt: ago(2 * DAY), closesAt: ago(1000) });
    await assertSucceeds(updateDoc(tryRef(db('student'), ALICE_QUIZ), finishData({ endedBy: 'timer' })));
  });

  it('rejects a second finish', async () => {
    const s = db('student');
    await assertSucceeds(updateDoc(tryRef(s, ALICE_QUIZ), finishData()));
    await assertFails(updateDoc(tryRef(s, ALICE_QUIZ), finishData({ totalScore: 4, sectionScores: { s1: 2, s2: 2 } })));
    await assertFails(updateDoc(tryRef(s, ALICE_QUIZ), { status: 'started' }));
    await assertFails(updateDoc(tryRef(s, ALICE_QUIZ), { secondsUsed: 1 }));
    await assertFails(setDoc(tryRef(s, ALICE_QUIZ), start()));
    await assertFails(deleteDoc(tryRef(s, ALICE_QUIZ)));
  });

  it('rejects a finish after the quiz is deleted', async () => {
    await seed((d) => deleteDoc(doc(d, 'quizzes', ALICE_QUIZ)));
    await assertFails(updateDoc(tryRef(db('student'), ALICE_QUIZ), finishData()));
    await assertFails(setDoc(tryRef(db('student'), ALICE_QUIZ, TRY2), start()));
  });

  it('finish must use the server time and keep the start details', async () => {
    const r = tryRef(db('student'), ALICE_QUIZ);
    await assertFails(updateDoc(r, finishData({ finishedAt: Timestamp.now() })));
    await assertFails(updateDoc(r, finishData({ endedBy: 'teacher' })));
    await assertFails(updateDoc(r, finishData({ nickname: 'Other' , nicknameKey: 'other' })));
    await assertFails(updateDoc(r, finishData({ questionCount: 5 })));
    await assertFails(updateDoc(r, finishData({ startedAt: serverTimestamp() })));
    await assertFails(updateDoc(r, finishData({ extra: true })));
    const { endedBy: _e, ...noReason } = finishData();
    await assertFails(updateDoc(r, noReason));
    await assertFails(updateDoc(r, finishData({ secondsUsed: 601 }))); // 10 minutes is 600 seconds
    await assertFails(updateDoc(r, finishData({ secondsUsed: -1 })));
    await assertFails(updateDoc(r, finishData({ secondsUsed: 1.5 })));
    await assertSucceeds(updateDoc(r, finishData({ secondsUsed: 600, endedBy: 'timer' })));
  });

  it('secondsUsed cannot be more than the time since the start, plus 5 seconds', async () => {
    await seedTry(ALICE_QUIZ, TRY, { startedAt: ago(60_000) });
    const r = tryRef(db('student'), ALICE_QUIZ);
    await assertFails(updateDoc(r, finishData({ secondsUsed: 70 })));
    await assertFails(updateDoc(r, finishData({ secondsUsed: 300 })));
    await assertSucceeds(updateDoc(r, finishData({ secondsUsed: 64 })));
    // A try saved by the rules and finished straight away.
    const s = db('student');
    await assertSucceeds(setDoc(tryRef(s, ALICE_QUIZ, TRY2), start()));
    await assertFails(updateDoc(tryRef(s, ALICE_QUIZ, TRY2), finishData({ secondsUsed: 30 })));
    await assertSucceeds(updateDoc(tryRef(s, ALICE_QUIZ, TRY2), finishData({ secondsUsed: 0 })));
  });

  it('a late finish still works: the time limit caps secondsUsed, not the elapsed time', async () => {
    const r = tryRef(db('student'), ALICE_QUIZ); // started 3 hours ago, limit 10 minutes
    await assertFails(updateDoc(r, finishData({ secondsUsed: 601, endedBy: 'timer' })));
    await assertSucceeds(updateDoc(r, finishData({ secondsUsed: 600, endedBy: 'timer' })));
  });

  it('finish allows 0 seconds and all-zero results', async () => {
    await assertSucceeds(updateDoc(tryRef(db('student'), ALICE_QUIZ), finishData({
      totalScore: 0, sectionScores: { s1: 0, s2: 0 }, secondsUsed: 0, questionResults: [0, 0, 0, 0],
    })));
  });

  it('questionResults wrong length fails', async () => {
    const r = tryRef(db('student'), ALICE_QUIZ);
    await assertFails(updateDoc(r, finishData({ questionResults: [1, 1, 0] })));
    await assertFails(updateDoc(r, finishData({ questionResults: [1, 1, 0, 1, 0] })));
    await assertFails(updateDoc(r, finishData({ questionResults: [] })));
    await assertFails(updateDoc(r, finishData({ questionResults: '1101' })));
    const { questionResults: _q, ...none } = finishData();
    await assertFails(updateDoc(r, none));
  });

  it('questionResults value 2 fails', async () => {
    const r = tryRef(db('student'), ALICE_QUIZ);
    await assertFails(updateDoc(r, finishData({ questionResults: [1, 2, 0, 1] })));
    await assertFails(updateDoc(r, finishData({ questionResults: [1, -1, 0, 1] })));
    await assertFails(updateDoc(r, finishData({ questionResults: [1, true, 0, 1] })));
    await assertFails(updateDoc(r, finishData({ questionResults: [1, 0.5, 0, 1] })));
    await assertFails(updateDoc(r, finishData({ questionResults: [1, '1', 0, 1] })));
    await assertFails(updateDoc(r, finishData({ questionResults: [1, null, 0, 1] })));
    // The JS SDK sends -0 as a double (doubleValue -0.0): a double entry is refused.
    await assertFails(updateDoc(r, finishData({ questionResults: [1, -0, 0, 1] })));
    await assertSucceeds(updateDoc(r, finishData({ questionResults: [1, 0, 0, 1] })));
  });

  it('checks totals for 1 and 20 sections', async () => {
    for (const n of [1, 20]) {
      const sections = sectionSet(n, 3);
      await seedQuiz(ALICE_QUIZ, 'alice', { ...sections, timeLimitMinutes: 120 });
      await seed((d) => setDoc(tryRef(d, ALICE_QUIZ), start({ startedAt: ago(3 * 3_600_000), questionCount: sections.questionCount, sectionCounts: sections.sectionCounts })));
      // Scores 0,1,2,3,0,1,... so the last section (position 19) counts too.
      const scores = Object.fromEntries(sections.sectionIds.map((s, i) => [s, i % 4]));
      const total = Object.values(scores).reduce((a, b) => a + b, 0);
      const results = Array.from({ length: sections.questionCount }, (_, i) => (i < total ? 1 : 0));
      const last = sections.sectionIds[n - 1]!;
      const r = tryRef(db('student'), ALICE_QUIZ);
      const fin = (sectionScores: Record<string, unknown>, totalScore: unknown) =>
        updateDoc(r, finishData({ sectionScores, totalScore, questionResults: results }));

      await assertFails(fin(scores, total + 1)); // wrong total
      await assertFails(fin(scores, total - 1 < 0 ? total + 2 : total - 1));
      await assertFails(fin({ ...scores, [last]: 1.5 }, total - scores[last]! + 1.5)); // decimals
      await assertFails(fin(scores, total + 0.5));
      await assertFails(fin({ ...scores, [last]: -0 }, total - scores[last]!)); // the SDK sends -0 as a decimal (double)
      await assertFails(fin({ ...scores, [last]: -1 }, total - scores[last]! - 1)); // negative
      await assertFails(fin({ ...scores, [last]: 4 }, total - scores[last]! + 4)); // more than the section's questions
      const { [last]: _gone, ...missing } = scores;
      await assertFails(fin(missing, total - scores[last]!)); // missing section ID
      await assertFails(fin({ ...scores, zz: 0 }, total)); // extra section ID
      await assertFails(fin({ ...missing, zz: scores[last] }, total)); // swapped section ID
      await assertFails(fin({ ...scores, [last]: '1' }, total - scores[last]! + 1));
      if (n === 20) {
        // A wrong total hidden in the last position.
        await assertFails(fin({ ...scores, [last]: 0 }, total));
      }
      await assertSucceeds(fin(scores, total));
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
    await assertSucceeds(getDoc(doc(a, 'quizzes', NEW)));
    await assertSucceeds(getDoc(doc(a, 'quizSummaries', NEW)));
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
    await bad({ contentJson: '' });
    await bad({ contentJson: 7 });
    await bad({ questionCount: 5 }); // does not match the section counts
    await bad({ ...sectionSet(21, 1) });
    await bad({ ...sectionSet(1, 61) });
    await bad({ sectionIds: ['s1', 's1'], sectionCounts: { s1: 2 }, questionCount: 4 });
    await bad({ sectionIds: ['s1', 's2'], sectionCounts: { s1: 2, s3: 2 }, questionCount: 4 });
    await bad({ sectionIds: ['s1', 's2'], sectionCounts: { s1: 4, s2: 0 }, questionCount: 4 });
    await bad({ sectionIds: ['s1', 's2'], sectionCounts: { s1: 1.5, s2: 2.5 }, questionCount: 4 });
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

    // Deleted together.
    await assertFails(deleteDoc(doc(a, 'quizzes', NEW)));
    await assertFails(deleteDoc(doc(a, 'quizSummaries', NEW)));
    const b = writeBatch(a);
    b.delete(doc(a, 'quizzes', NEW));
    b.delete(doc(a, 'quizSummaries', NEW));
    await assertSucceeds(b.commit());
  });

  it('teacher cannot change quiz content or dates', async () => {
    const a = db('alice');
    const same = (o: Record<string, unknown>) => assertFails(changeQuiz(a, ALICE_QUIZ, o, null));
    await same({ contentJson: '{"v":2}' });
    await same({ contentVersion: 1, contentJson: '{}' });
    await same({ questionCount: 3 });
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
    // Cannot read the closed quiz (its questions) or tries of another teacher.
    await assertFails(getDoc(doc(o, 'quizzes', BOB_CLOSED)));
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
    await assertSucceeds(updateDoc(tryRef(db('student'), ALICE_QUIZ), finishData()));
    await assertSucceeds(updateDoc(tryRef(a, ALICE_QUIZ), { nickname: 'Merged', nicknameKey: 'merged' }));
    await assertFails(updateDoc(tryRef(a, ALICE_QUIZ), { totalScore: 0, sectionScores: { s1: 0, s2: 0 } }));
    await assertSucceeds(deleteDoc(tryRef(a, ALICE_QUIZ)));
  });
});

describe('teachers and access', () => {
  it('access request must match the Google account', async () => {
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
    await assertFails(setDoc(ref(newbie({ firebase: { sign_in_provider: 'password' } })), req()));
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

  it('only a Google account can be a teacher', async () => {
    const p = db('pat');
    await assertFails(getDocs(collection(p, 'courses')));
    await assertFails(getDocs(query(collection(p, 'questions'), where('teacherId', '==', 'pat'))));
    await assertFails(setDoc(doc(p, 'questions/qp1'), { teacherId: 'pat', teacherName: 'Pat', courseId: 'c221', sectionId: 's1', contentVersion: 1, contentJson: '{}', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    const id = 'pat-quiz-abcdefghjkmnpqrs';
    await assertFails(createQuiz(p, id, quizData(id, 'pat')));
    // Same teacher with an unverified Google email.
    const unverified = env.authenticatedContext('alice', google('alice', 'alice@example.com', { email_verified: false })).firestore() as unknown as Firestore;
    await assertFails(getDocs(collection(unverified, 'courses')));
    await assertFails(getDoc(doc(unverified, 'quizzes', ALICE_CLOSED)));
    // An owner record without Google sign-in gives no owner access.
    const pwOwner = env.authenticatedContext('owner', { firebase: { sign_in_provider: 'password' }, email: 'owner@example.com', email_verified: true }).firestore() as unknown as Firestore;
    await assertFails(getDocs(collection(pwOwner, 'teacherRequests')));
    await assertFails(getDocs(collection(pwOwner, 'quizSummaries')));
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
    for (const who of ['student', 'rita', 'pat'] as const) {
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
