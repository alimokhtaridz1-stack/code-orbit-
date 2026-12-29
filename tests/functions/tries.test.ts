// Quiz server tests. They run against the Functions, Firestore and Auth emulators with `npm run test:functions`
// (which builds the functions first). Project demo-code-orbit only, with made-up data. The functions are called
// over HTTP exactly as a student's page calls them (the callable protocol), with no sign-in. Seeding and
// checking use an admin connection with the rules turned off.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, setDoc, Timestamp, updateDoc, type DocumentData, type Firestore } from 'firebase/firestore';
import type { Answer, QuestionInstance } from '../../src/data/schema';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, builtInQuestions, contentSummary, encodeContent, type QuestionDef } from '../../src/quiz/content';
import { makeQuizId } from '../../src/quiz/quizId';
import type { FinishReply, ResumeReply, StartReply, CheckReply } from '../../src/quiz/studentView';
import { expireAtMillis, RETENTION_DAYS } from '../../src/quiz/retention';
import { deleteExpiredTries } from '../../functions/src/cleanup';
import { clearFirestore } from './clear';

const PROJECT = 'demo-code-orbit';
const REGION = process.env.FUNCTIONS_REGION ?? 'europe-west1';
const FUNCTIONS = process.env.FUNCTIONS_EMULATOR_HOST ?? '127.0.0.1:5001';
const MINUTE = 60_000;
let env: RulesTestEnvironment;

async function admin<T>(fn: (d: Firestore) => Promise<T>): Promise<T> {
  let out!: T;
  await env.withSecurityRulesDisabled(async (c) => { out = await fn(c.firestore() as unknown as Firestore); });
  return out;
}

type Called<T> = { ok: true; data: T } | { ok: false; status: string; message: string };
/** Calls a function the way the Firebase callable protocol does: POST {data}, reply {result} or {error}. */
async function call<T>(name: string, data: unknown): Promise<Called<T>> {
  const res = await fetch(`http://${FUNCTIONS}/${PROJECT}/${REGION}/${name}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }),
  });
  const body = await res.json() as { result?: T; error?: { status: string; message: string } };
  if (body.error) return { ok: false, status: body.error.status, message: body.error.message };
  return { ok: true, data: body.result as T };
}
async function ok<T>(name: string, data: unknown): Promise<T> {
  const r = await call<T>(name, data);
  if (!r.ok) throw new Error(`${name} failed: ${r.status} ${r.message}`);
  return r.data;
}
async function refused(name: string, data: unknown, status?: string): Promise<string> {
  const r = await call(name, data);
  expect(r.ok, `${name} should be refused`).toBe(false);
  if (r.ok) return '';
  if (status) expect(r.status).toBe(status);
  // A plain sentence the page can show.
  expect(r.message).toMatch(/^[A-Z].*[.!]$/);
  return r.message;
}

const COURSE = STARTER_COURSES[0]!;
function fixedQuestion(id: string, sectionId = 's1'): QuestionDef {
  return {
    kind: 'fixed', id, sectionId, title: `Fixed ${id}`,
    fixed: {
      answerType: 'single', prompt: `What is 2 + 2? (${id})`, explanation: `Add them (${id}).`,
      options: [{ id: 'a', text: '4' }, { id: 'b', text: '5' }, { id: 'c', text: '6' }], correctIds: ['a'], accepted: [],
    },
  };
}
const FOUR = [fixedQuestion('f1'), fixedQuestion('f2'), fixedQuestion('f3', 's2'), fixedQuestion('f4', 's2')];

type Seed = Partial<{
  questions: QuestionDef[]; status: 'open' | 'closed'; opensAt: Date | null; closesAt: Date | null; timeLimitMinutes: number;
  questionsPerTry: number; practiceMode: boolean; showAnswers: boolean; shuffle: boolean; ranking: boolean;
}>;

/** A quiz as createQuiz saves it: the public doc, its private content and the summary. */
async function seedQuiz(o: Seed = {}): Promise<string> {
  const id = makeQuizId('fn-quiz');
  const content = buildContent(COURSE, o.questions ?? FOUR);
  const s = contentSummary(content);
  const ts = (d: Date | null | undefined) => (d ? Timestamp.fromDate(d) : null);
  const q: DocumentData = {
    teacherId: 'teacher-fn', label: 'fn-quiz', name: 'Server quiz', status: o.status ?? 'open', createdAt: Timestamp.fromMillis(Date.now() - 86_400_000),
    contentVersion: 1, courseName: content.courseName, sectionTitles: content.sections.map((x) => x.title), ...s,
    questionsPerTry: o.questionsPerTry ?? s.questionCount, practiceMode: o.practiceMode ?? false, ranking: o.ranking ?? true,
    timeLimitMinutes: o.timeLimitMinutes ?? 10, opensAt: ts(o.opensAt), closesAt: ts(o.closesAt),
    tryLimit: 0, shuffle: o.shuffle ?? true, showAnswers: o.showAnswers ?? true,
  };
  await admin(async (d) => {
    await setDoc(doc(d, 'quizzes', id), q);
    await setDoc(doc(d, 'quizzes', id, 'private', 'content'), { contentVersion: 1, contentJson: encodeContent(content) });
    await setDoc(doc(d, 'quizSummaries', id), { teacherId: q.teacherId, name: q.name, status: q.status, createdAt: q.createdAt, opensAt: q.opensAt, closesAt: q.closesAt });
  });
  return id;
}

const raw = (path: string) => admin(async (d) => (await getDoc(doc(d, path))).data());
/** The full built try, with keys, as only the server and these tests can read it. */
async function built(quizId: string, tryId: string): Promise<{ questions: QuestionInstance[]; doc: DocumentData }> {
  const b = await raw(`quizzes/${quizId}/attempts/${tryId}/private/built`);
  if (!b) throw new Error('no built doc');
  return { questions: (JSON.parse(b.attemptJson) as { questions: QuestionInstance[] }).questions, doc: b };
}
function rightAnswer(q: QuestionInstance): Answer {
  const k = q.key;
  if (k.type === 'single') return { type: 'single', choiceId: k.choiceId };
  if (k.type === 'multiple') return { type: 'multiple', choiceIds: [...k.choiceIds] };
  if (k.type === 'text') return { type: 'text', value: k.accepted[0]! };
  return { type: 'order', itemIds: [...k.itemIds] };
}
function wrongAnswer(q: QuestionInstance): Answer {
  const k = q.key;
  if (k.type === 'single') return { type: 'single', choiceId: q.choices.find((c) => c.id !== k.choiceId)!.id };
  if (k.type === 'multiple') return { type: 'multiple', choiceIds: [] };
  if (k.type === 'text') return { type: 'text', value: 'surely not this' };
  return { type: 'order', itemIds: q.choices.map((c) => c.id) };
}
const allRight = (qs: QuestionInstance[]) => Object.fromEntries(qs.map((q) => [q.questionId, rightAnswer(q)]));
const moveStart = (quizId: string, tryId: string, msBack: number) => admin(async (d) => {
  const ref = doc(d, 'quizzes', quizId, 'attempts', tryId);
  const started = ((await getDoc(ref)).data()!.startedAt as Timestamp).toMillis();
  await updateDoc(ref, { startedAt: Timestamp.fromMillis(started - msBack) });
});

/** Field names anywhere in a reply. */
function fieldNames(v: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(v)) for (const x of v) fieldNames(x, into);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { into.add(k); fieldNames(x, into); }
  return into;
}
const SECRET_FIELDS = ['key', 'explanation', 'accepted', 'itemIds', 'choiceId', 'choiceIds', 'correct', 'valueKey', 'pen'];
function expectNoSecrets(v: unknown) {
  const names = fieldNames(v);
  for (const f of SECRET_FIELDS) expect(names.has(f), `reply has "${f}"`).toBe(false);
}

const start = (quizId: string, nickname = 'Star 7', previousTryId?: string) =>
  ok<StartReply>('startTry', { quizId, nickname, ...(previousTryId ? { previousTryId } : {}) });
const ref = (quizId: string, tryId: string, nicknameKey = 'star 7') => ({ quizId, tryId, nicknameKey });

beforeAll(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST!;
  const at = host.lastIndexOf(':');
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { host: host.slice(0, at), port: Number(host.slice(at + 1)), rules: readFileSync('firestore.rules', 'utf8') },
  });
});
afterAll(async () => { await env?.cleanup(); });
beforeEach(async () => { await clearFirestore(env); });

describe('startTry', () => {
  it('builds a try on the server and sends questions without answers', async () => {
    const quizId = await seedQuiz({ questions: [...builtInQuestions(COURSE.id).slice(0, 6), ...FOUR] });
    const before = Date.now();
    const r = await start(quizId);
    expect(r.tryId).toMatch(/^[0-9a-f]{32}$/);
    expect(r.startedAt).toBeGreaterThanOrEqual(before - 5000);
    expect(r.endsAt).toBe(r.startedAt + 10 * MINUTE);
    expect(r.questions).toHaveLength(10);
    expect(r.questionCount).toBe(10);
    expectNoSecrets(r);
    for (const q of r.questions) expect(['single', 'multiple', 'text', 'order']).toContain(q.answerType);
    expect(r.questions.filter((q) => q.templateId).length).toBe(6);

    const saved = await raw(`quizzes/${quizId}/attempts/${r.tryId}`);
    expect(saved).toMatchObject({ nickname: 'Star 7', nicknameKey: 'star 7', status: 'started', questionCount: 10 });
    expect((saved!.startedAt as Timestamp).toMillis()).toBe(r.startedAt);
    expect(saved!.questionIndexes).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(Object.values(saved!.sectionCounts as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(10);
    const b = await built(quizId, r.tryId);
    expect(b.questions.map((q) => q.questionId)).toEqual(r.questions.map((q) => q.questionId));
    expect(b.doc.nicknameKey).toBe('star 7');
  });

  it('saves expireAt (the start plus 30 days) on the try and its built questions, for automatic deletion', async () => {
    const quizId = await seedQuiz();
    const r = await start(quizId);
    const saved = await raw(`quizzes/${quizId}/attempts/${r.tryId}`);
    const b = await built(quizId, r.tryId);
    expect(saved!.expireAt).toBeInstanceOf(Timestamp);
    expect(b.doc.expireAt).toBeInstanceOf(Timestamp);
    const startedAt = (saved!.startedAt as Timestamp).toMillis();
    expect((saved!.expireAt as Timestamp).toMillis()).toBe(expireAtMillis(startedAt));
    expect((b.doc.expireAt as Timestamp).toMillis()).toBe(expireAtMillis(startedAt));
    expect((saved!.expireAt as Timestamp).toMillis() - startedAt).toBe(RETENTION_DAYS * 86_400_000);
    // A finish keeps it: the 30 days count from the start.
    await ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId), answers: {}, endedBy: 'student' });
    const finished = await raw(`quizzes/${quizId}/attempts/${r.tryId}`);
    expect(finished!.status).toBe('finished');
    expect((finished!.expireAt as Timestamp).toMillis()).toBe(expireAtMillis(startedAt));
    expect(((await built(quizId, r.tryId)).doc.expireAt as Timestamp).toMillis()).toBe(expireAtMillis(startedAt));
  });

  it('draws questionsPerTry questions and saves the drawn counts and indexes', async () => {
    const quizId = await seedQuiz({ questionsPerTry: 2 });
    const r = await start(quizId);
    expect(r.questions).toHaveLength(2);
    const saved = await raw(`quizzes/${quizId}/attempts/${r.tryId}`);
    // Round-robin: one from each section.
    expect(saved!.sectionCounts).toEqual({ s1: 1, s2: 1 });
    expect(saved!.questionCount).toBe(2);
    expect(saved!.questionIndexes).toHaveLength(2);
    expect(saved!.questionIndexes[0]).toBeLessThan(2);
    expect(saved!.questionIndexes[1]).toBeGreaterThanOrEqual(2);
  });

  it('the previous try of the same nickname gives unseen questions and new values', async () => {
    const quizId = await seedQuiz({ questions: builtInQuestions(COURSE.id).filter((q) => /^builtin-9[A-D]-/.test(q.id)), questionsPerTry: 2 });
    const first = await start(quizId);
    const second = await start(quizId, 'Star 7', first.tryId);
    const ids1 = first.questions.map((q) => q.questionId);
    expect(second.questions.map((q) => q.questionId).some((id) => ids1.includes(id))).toBe(false);
    const third = await start(quizId, 'Star 7', second.tryId);
    // Only the try just before counts as seen.
    expect(third.questions.map((q) => q.questionId).sort()).toEqual([...ids1].sort());
  });

  it('values change from the previous try', async () => {
    const quizId = await seedQuiz({ questions: builtInQuestions(COURSE.id).filter((q) => /^builtin-1[ABC]-/.test(q.id)) });
    let prev = await start(quizId);
    for (let n = 0; n < 3; n++) {
      const next = await start(quizId, 'Star 7', prev.tryId);
      const a = await built(quizId, prev.tryId);
      const b = await built(quizId, next.tryId);
      for (const q of b.questions) {
        expect(q.valueKey).not.toBe(a.questions.find((p) => p.questionId === q.questionId)!.valueKey);
      }
      prev = next;
    }
  });

  it("another nickname's previous try is ignored", async () => {
    const quizId = await seedQuiz({ questions: FOUR, questionsPerTry: 2 });
    const first = await start(quizId, 'Ana');
    // Not refused, just not used.
    const r = await start(quizId, 'Ben', first.tryId);
    expect(r.questions).toHaveLength(2);
  });

  it('a closed quiz, a missing quiz, a quiz before Opens and after Closes are refused', async () => {
    const closed = await seedQuiz({ status: 'closed' });
    const notYet = await seedQuiz({ opensAt: new Date(Date.now() + 60 * MINUTE) });
    const ended = await seedQuiz({ closesAt: new Date(Date.now() - MINUTE) });
    const open = await seedQuiz({ opensAt: new Date(Date.now() - MINUTE), closesAt: new Date(Date.now() + MINUTE) });
    const m1 = await refused('startTry', { quizId: closed, nickname: 'Star' }, 'NOT_FOUND');
    const m2 = await refused('startTry', { quizId: 'missing-quiz-abcdefghjkmnpqrs', nickname: 'Star' }, 'NOT_FOUND');
    expect(m1).toBe(m2);
    expect(await refused('startTry', { quizId: notYet, nickname: 'Star' }, 'FAILED_PRECONDITION')).toMatch(/not open yet/);
    expect(await refused('startTry', { quizId: ended, nickname: 'Star' }, 'NOT_FOUND')).toBe(m1);
    await start(open);
    expect(await admin(async (d) => (await getDocs(collection(d, 'quizzes', closed, 'attempts'))).size)).toBe(0);
  });

  it('checks the nickname and the payload', async () => {
    const quizId = await seedQuiz();
    expect(await refused('startTry', { quizId, nickname: '🙂🙂' }, 'INVALID_ARGUMENT')).toMatch(/letters, numbers/);
    expect(await refused('startTry', { quizId, nickname: 'x' }, 'INVALID_ARGUMENT')).toMatch(/too short/);
    await refused('startTry', { quizId, nickname: 'Star', questionCount: 1 }, 'INVALID_ARGUMENT');
    await refused('startTry', 'hello', 'INVALID_ARGUMENT');
    const r = await start(quizId, '  Star   Seven ');
    expect((await raw(`quizzes/${quizId}/attempts/${r.tryId}`))!.nickname).toBe('Star Seven');
  });

  it('a quiz whose content uses an unknown question version cannot start', async () => {
    const quizId = await seedQuiz({ questions: builtInQuestions(COURSE.id).slice(0, 1) });
    await admin(async (d) => {
      const ref = doc(d, 'quizzes', quizId, 'private', 'content');
      const json = (await getDoc(ref)).data()!.contentJson as string;
      await updateDoc(ref, { contentJson: json.replace('"templateVersion":1', '"templateVersion":2') });
    });
    expect(await refused('startTry', { quizId, nickname: 'Star' }, 'FAILED_PRECONDITION')).toMatch(/cannot show/);
  });
});

describe('student IDs (optional class name / student ID)', () => {
  const ID = 'LEAK-CHECK-7B14';
  const identity = (quizId: string, tryId: string) => raw(`quizzes/${quizId}/attemptIdentities/${tryId}`);
  const startWithId = (quizId: string, studentId: unknown, nickname = 'Star 7') =>
    ok<StartReply>('startTry', { quizId, nickname, studentId });
  const expectNoId = (v: unknown) => {
    expect(JSON.stringify(v)).not.toContain(ID);
    expect(fieldNames(v).has('studentId')).toBe(false);
  };

  it('stores the ID beside the try with the try’s times, never on the try, and the reply does not contain it', async () => {
    const quizId = await seedQuiz();
    const r = await startWithId(quizId, ` ${ID} `);
    expectNoId(r);
    const saved = await raw(`quizzes/${quizId}/attempts/${r.tryId}`);
    expect(saved).not.toHaveProperty('studentId');
    expect(JSON.stringify(saved)).not.toContain(ID);
    const b = await built(quizId, r.tryId);
    expect(b.doc).not.toHaveProperty('studentId');
    expect(JSON.stringify(b.doc)).not.toContain(ID);
    const idDoc = await identity(quizId, r.tryId);
    expect(idDoc).toBeDefined();
    expect(Object.keys(idDoc!).sort()).toEqual(['createdAt', 'expireAt', 'studentId']);
    expect(idDoc!.studentId).toBe(ID); // trimmed
    expect((idDoc!.createdAt as Timestamp).toMillis()).toBe(r.startedAt);
    expect((idDoc!.expireAt as Timestamp).toMillis()).toBe((saved!.expireAt as Timestamp).toMillis());
    expect((idDoc!.expireAt as Timestamp).toMillis()).toBe(expireAtMillis(r.startedAt));
  });

  it('no ID, an empty ID and spaces only store nothing, and the try works as before', async () => {
    const quizId = await seedQuiz();
    const plain = await start(quizId);
    const empty = await startWithId(quizId, '');
    const spaces = await startWithId(quizId, '   ');
    for (const r of [plain, empty, spaces]) {
      expect(await identity(quizId, r.tryId)).toBeUndefined();
      expect(r.questions).toHaveLength(4);
    }
    expect(await admin(async (d) => (await getDocs(collection(d, 'quizzes', quizId, 'attemptIdentities'))).size)).toBe(0);
  });

  it('an invalid ID is refused with a friendly message and writes nothing', async () => {
    const quizId = await seedQuiz();
    expect(await refused('startTry', { quizId, nickname: 'Star', studentId: 'x'.repeat(41) }, 'INVALID_ARGUMENT')).toMatch(/too long/);
    expect(await refused('startTry', { quizId, nickname: 'Star', studentId: '7B\n14' }, 'INVALID_ARGUMENT')).toMatch(/cannot be used/);
    expect(await refused('startTry', { quizId, nickname: 'Star', studentId: 42 }, 'INVALID_ARGUMENT')).toMatch(/cannot be used/);
    await refused('startTry', { quizId, nickname: 'Star', studentId: null }, 'INVALID_ARGUMENT');
    expect(await admin(async (d) => (await getDocs(collection(d, 'quizzes', quizId, 'attempts'))).size)).toBe(0);
    expect(await admin(async (d) => (await getDocs(collection(d, 'quizzes', quizId, 'attemptIdentities'))).size)).toBe(0);
    // The ID belongs to startTry only.
    const r = await startWithId(quizId, ID);
    await refused('finishTry', { ...ref(quizId, r.tryId), answers: {}, endedBy: 'student', studentId: ID }, 'INVALID_ARGUMENT');
    await refused('resumeTry', { ...ref(quizId, r.tryId), studentId: ID }, 'INVALID_ARGUMENT');
  });

  it('the ID never reaches any student reply, the ranking board or the ranking totals', async () => {
    const quizId = await seedQuiz({ practiceMode: true });
    const r = await startWithId(quizId, ID);
    expectNoId(r);
    const { questions } = await built(quizId, r.tryId);
    for (const q of questions) {
      const check = await ok<CheckReply>('checkAnswer', { ...ref(quizId, r.tryId), questionId: q.questionId, answer: rightAnswer(q) });
      expectNoId(check);
    }
    const running = await ok<ResumeReply>('resumeTry', ref(quizId, r.tryId));
    expect(running.status).toBe('running');
    expectNoId(running);
    const fin = await ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId), answers: allRight(questions), endedBy: 'student' });
    expectNoId(fin);
    const done = await ok<ResumeReply>('resumeTry', ref(quizId, r.tryId));
    expect(done.status).toBe('finished');
    expectNoId(done);
    // The public board and the server's totals hold nicknames and stars only.
    const b = await waitFor(() => board(quizId), (x) => topOf(x) === 'Star 7:3');
    expect(JSON.stringify(b)).not.toContain(ID);
    expect(JSON.stringify(await totals(quizId))).not.toContain(ID);
    // Another student's start on the same link sees a standing, never the ID.
    const other = await start(quizId, 'Other Kid');
    expectNoId(other);
    // A finish keeps the ID where it was: beside the try, for the teacher.
    expect((await identity(quizId, r.tryId))!.studentId).toBe(ID);
  });

  it('each try keeps its own ID, and a later try without one does not change the first', async () => {
    const quizId = await seedQuiz();
    const first = await startWithId(quizId, '7B-14');
    const second = await startWithId(quizId, '7B-99');
    const third = await start(quizId);
    expect((await identity(quizId, first.tryId))!.studentId).toBe('7B-14');
    expect((await identity(quizId, second.tryId))!.studentId).toBe('7B-99');
    expect(await identity(quizId, third.tryId)).toBeUndefined();
  });
});

describe('resumeTry', () => {
  it('returns the same questions and end time while the try runs', async () => {
    const quizId = await seedQuiz({ questions: builtInQuestions(COURSE.id).slice(0, 5) });
    const r = await start(quizId);
    const again = await ok<ResumeReply>('resumeTry', ref(quizId, r.tryId));
    if (again.status !== 'running') throw new Error('expected running');
    expect(again.questions).toEqual(r.questions);
    expect(again.endsAt).toBe(r.endsAt);
    expect(again.startedAt).toBe(r.startedAt);
    expect(again.checks).toEqual({});
    expectNoSecrets(again);
  });

  it('refuses a wrong nickname key or an unknown try with the same message', async () => {
    const quizId = await seedQuiz();
    const r = await start(quizId);
    const m1 = await refused('resumeTry', ref(quizId, r.tryId, 'someone'), 'NOT_FOUND');
    const m2 = await refused('resumeTry', ref(quizId, 'f'.repeat(32)), 'NOT_FOUND');
    expect(m1).toBe(m2);
  });

  it('after the time is over it finishes the try with the saved answers', async () => {
    const quizId = await seedQuiz({ timeLimitMinutes: 5 });
    const r = await start(quizId);
    const b = await built(quizId, r.tryId);
    await moveStart(quizId, r.tryId, 6 * MINUTE);
    const res = await ok<ResumeReply>('resumeTry', { ...ref(quizId, r.tryId), answers: allRight(b.questions) });
    if (res.status !== 'finished') throw new Error('expected finished');
    expect(res.result).toMatchObject({ totalScore: 4, endedBy: 'timer', secondsUsed: 300 });
    expect((await raw(`quizzes/${quizId}/attempts/${r.tryId}`))!.status).toBe('finished');
    // A finished try gives its stored result again.
    const again = await ok<ResumeReply>('resumeTry', ref(quizId, r.tryId));
    expect(again).toEqual(res);
  });
});

describe('finishTry', () => {
  it('marks the answers on the server and saves the result once', async () => {
    const quizId = await seedQuiz({ questions: [...builtInQuestions(COURSE.id).slice(0, 8), ...FOUR] });
    const r = await start(quizId);
    const { questions } = await built(quizId, r.tryId);
    const answers = Object.fromEntries(questions.map((q, i) => [q.questionId, i % 2 === 0 ? rightAnswer(q) : wrongAnswer(q)]));
    const res = await ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId), answers, endedBy: 'student' });
    expect(res.totalScore).toBe(6);
    expect(res.questionCount).toBe(12);
    expect(res.endedBy).toBe('student');
    expect(res.results.map((x) => x.questionId)).toEqual(questions.map((q) => q.questionId));
    expect(res.results.map((x) => x.right)).toEqual(questions.map((_, i) => i % 2 === 0));
    expect(res.secondsUsed).toBeGreaterThanOrEqual(0);
    expect(res.secondsUsed).toBeLessThan(60);

    const saved = (await raw(`quizzes/${quizId}/attempts/${r.tryId}`))!;
    expect(saved).toMatchObject({ status: 'finished', totalScore: 6, endedBy: 'student', secondsUsed: res.secondsUsed });
    expect(saved.finishedAt).toBeInstanceOf(Timestamp);
    expect(saved.questionResults).toHaveLength(12);
    expect((saved.questionResults as number[]).reduce((a, b) => a + b, 0)).toBe(6);
    expect(Object.values(saved.sectionScores as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(6);
    expect(res.sectionScores).toEqual(saved.sectionScores);
  });

  it('saves question results in content order', async () => {
    // Fixed questions with shuffle: f1 right, f2 wrong, f3 right, f4 wrong, whatever the shown order.
    const quizId = await seedQuiz();
    const r = await start(quizId);
    const { questions } = await built(quizId, r.tryId);
    const pick = (id: string, right: boolean) => { const q = questions.find((x) => x.questionId === id)!; return right ? rightAnswer(q) : wrongAnswer(q); };
    await ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId), answers: { f1: pick('f1', true), f2: pick('f2', false), f3: pick('f3', true), f4: pick('f4', false) }, endedBy: 'student' });
    const saved = (await raw(`quizzes/${quizId}/attempts/${r.tryId}`))!;
    expect(saved.questionResults).toEqual([1, 0, 1, 0]);
    expect(saved.questionIndexes).toEqual([0, 1, 2, 3]);
    expect(saved.sectionScores).toEqual({ s1: 1, s2: 1 });
  });

  it('a score cannot be inflated: only the answers sent count, and score fields are refused', async () => {
    const quizId = await seedQuiz();
    const r = await start(quizId);
    await refused('finishTry', { ...ref(quizId, r.tryId), answers: {}, endedBy: 'student', totalScore: 4 }, 'INVALID_ARGUMENT');
    // Answers for questions that are not in the try, and made-up choice IDs, count for nothing.
    const res = await ok<FinishReply>('finishTry', {
      ...ref(quizId, r.tryId), endedBy: 'student',
      answers: { other: { type: 'single', choiceId: 'c1' }, f1: { type: 'single', choiceId: 'a' }, f2: { type: 'multiple', choiceIds: ['c1', 'c2', 'c3'] } },
    });
    expect(res.totalScore).toBe(0);
    expect((await raw(`quizzes/${quizId}/attempts/${r.tryId}`))!.totalScore).toBe(0);
  });

  it('a repeated finish returns the stored result and changes nothing', async () => {
    const quizId = await seedQuiz();
    const r = await start(quizId);
    const { questions } = await built(quizId, r.tryId);
    const first = await ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId), answers: allRight(questions), endedBy: 'student' });
    const savedBefore = await raw(`quizzes/${quizId}/attempts/${r.tryId}`);
    const second = await ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId), answers: {}, endedBy: 'timer' });
    expect(second).toEqual(first);
    expect(first.totalScore).toBe(4);
    expect(await raw(`quizzes/${quizId}/attempts/${r.tryId}`)).toEqual(savedBefore);
  });

  it('a late finish counts as a timer finish with the answers sent, capped at the time limit', async () => {
    const quizId = await seedQuiz({ timeLimitMinutes: 5 });
    const r = await start(quizId);
    const { questions } = await built(quizId, r.tryId);
    await moveStart(quizId, r.tryId, (5 + 6) * MINUTE);
    const res = await ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId), answers: allRight(questions), endedBy: 'student' });
    expect(res).toMatchObject({ endedBy: 'timer', secondsUsed: 300, totalScore: 4 });
  });

  it('a late finish is marked as a timer finish and still earns the normal stars; a repeated finish says the same', async () => {
    const quizId = await seedQuiz({ timeLimitMinutes: 5 });
    const r = await start(quizId);
    const { questions } = await built(quizId, r.tryId);
    await moveStart(quizId, r.tryId, (5 + 6) * MINUTE);
    const res = await ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId), answers: allRight(questions), endedBy: 'student' });
    expect(res).toMatchObject({ endedBy: 'timer', totalScore: 4 });
    expect(res.stars).toMatchObject({ earned: 3, limitReached: false });
    const saved = (await raw(`quizzes/${quizId}/attempts/${r.tryId}`))!;
    expect(saved).toMatchObject({ status: 'finished', totalScore: 4, endedBy: 'timer', stars: 3 });
    const again = await ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId), answers: {}, endedBy: 'student' });
    expect(again.stars).toEqual(res.stars);
  });

  it('a finish just after the end (within 5 minutes) keeps its reason, capped at the time limit', async () => {
    const quizId = await seedQuiz({ timeLimitMinutes: 5 });
    const r = await start(quizId);
    await moveStart(quizId, r.tryId, (5 + 2) * MINUTE);
    const res = await ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId), answers: {}, endedBy: 'student' });
    expect(res).toMatchObject({ endedBy: 'student', secondsUsed: 300 });
  });

  it('works after the quiz is closed, but not after it is deleted', async () => {
    const quizId = await seedQuiz();
    const a = await start(quizId);
    const b = await start(quizId, 'Ben');
    await admin((d) => updateDoc(doc(d, 'quizzes', quizId), { status: 'closed' }));
    await ok<FinishReply>('finishTry', { ...ref(quizId, a.tryId), answers: {}, endedBy: 'student' });
    await admin(async (d) => {
      await deleteDoc(doc(d, 'quizzes', quizId, 'private', 'content'));
      await deleteDoc(doc(d, 'quizzes', quizId));
    });
    await refused('finishTry', { ...ref(quizId, b.tryId, 'ben'), answers: {}, endedBy: 'student' }, 'NOT_FOUND');
  });

  it('refuses the wrong nickname key', async () => {
    const quizId = await seedQuiz();
    const r = await start(quizId);
    await refused('finishTry', { ...ref(quizId, r.tryId, 'star 8'), answers: {}, endedBy: 'student' }, 'NOT_FOUND');
    expect((await raw(`quizzes/${quizId}/attempts/${r.tryId}`))!.status).toBe('started');
  });

  it('with show answers on, the reply has the correct answers and explanations', async () => {
    const quizId = await seedQuiz({ shuffle: false });
    const r = await start(quizId);
    const { questions } = await built(quizId, r.tryId);
    const res = await ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId), answers: {}, endedBy: 'student' });
    expect(res.answers).toHaveLength(4);
    for (const a of res.answers!) {
      const q = questions.find((x) => x.questionId === a.questionId)!;
      expect(a.correct).toEqual(q.key);
      expect(a.explanation).toEqual([`Add them (${q.questionId}).`]);
    }
  });

  it('with show answers off, the reply has right or wrong only', async () => {
    const quizId = await seedQuiz({ showAnswers: false });
    const r = await start(quizId);
    const res = await ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId), answers: {}, endedBy: 'student' });
    expect(res.answers).toBeUndefined();
    expect(JSON.stringify(res)).not.toContain('Add them');
    const names = fieldNames(res);
    for (const f of ['correct', 'explanation', 'key', 'accepted', 'choiceId']) expect(names.has(f)).toBe(false);
  });
});

describe('checkAnswer', () => {
  it('fails when practice mode is off', async () => {
    const quizId = await seedQuiz();
    const r = await start(quizId);
    expect(await refused('checkAnswer', { ...ref(quizId, r.tryId), questionId: 'f1', answer: { type: 'single', choiceId: 'c1' } }, 'FAILED_PRECONDITION'))
      .toMatch(/turned off/);
  });

  it('in practice mode checks each question once; later calls return the stored result; finish uses the checks', async () => {
    const quizId = await seedQuiz({ practiceMode: true });
    const r = await start(quizId);
    const { questions } = await built(quizId, r.tryId);
    const f1 = questions.find((q) => q.questionId === 'f1')!;
    const f2 = questions.find((q) => q.questionId === 'f2')!;
    const c1 = await ok<CheckReply>('checkAnswer', { ...ref(quizId, r.tryId), questionId: 'f1', answer: wrongAnswer(f1) });
    expect(c1).toEqual({ right: false, correct: f1.key, explanation: ['Add them (f1).'] });
    const again = await ok<CheckReply>('checkAnswer', { ...ref(quizId, r.tryId), questionId: 'f1', answer: rightAnswer(f1) });
    expect(again).toEqual(c1);
    const c2 = await ok<CheckReply>('checkAnswer', { ...ref(quizId, r.tryId), questionId: 'f2', answer: rightAnswer(f2) });
    expect(c2.right).toBe(true);
    await refused('checkAnswer', { ...ref(quizId, r.tryId), questionId: 'nope', answer: rightAnswer(f2) }, 'NOT_FOUND');
    await refused('checkAnswer', { ...ref(quizId, r.tryId, 'other'), questionId: 'f2', answer: rightAnswer(f2) }, 'NOT_FOUND');

    const resumed = await ok<ResumeReply>('resumeTry', ref(quizId, r.tryId));
    if (resumed.status !== 'running') throw new Error('expected running');
    expect(resumed.checks).toEqual({ f1: c1, f2: c2 });

    // The stored checks win over the answers sent at the finish.
    const res = await ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId), answers: allRight(questions), endedBy: 'student' });
    expect(res.totalScore).toBe(3);
    expect(res.results.find((x) => x.questionId === 'f1')!.right).toBe(false);
    await refused('checkAnswer', { ...ref(quizId, r.tryId), questionId: 'f3', answer: rightAnswer(f2) }, 'FAILED_PRECONDITION');
  });

  it('refuses a check after the time is over', async () => {
    const quizId = await seedQuiz({ practiceMode: true, timeLimitMinutes: 5 });
    const r = await start(quizId);
    await moveStart(quizId, r.tryId, 11 * MINUTE);
    expect(await refused('checkAnswer', { ...ref(quizId, r.tryId), questionId: 'f1', answer: { type: 'single', choiceId: 'c1' } }, 'FAILED_PRECONDITION'))
      .toMatch(/time/);
  });
});

// ---------- Blue stars and the ranking ----------

/** Waits until `read` gives something `done` accepts (the ranking is written by a trigger, a moment later). */
async function waitFor<T>(read: () => Promise<T>, done: (v: T) => boolean, ms = 20_000): Promise<T> {
  const until = Date.now() + ms;
  for (;;) {
    const v = await read();
    if (done(v)) return v;
    if (Date.now() > until) throw new Error(`timed out; last value: ${JSON.stringify(v)}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
type Board = { top: { nickname: string; stars: number }[]; players: number; updatedAt: Timestamp };
const board = (quizId: string) => raw(`quizzes/${quizId}/public/board`) as Promise<Board | undefined>;
const totals = (quizId: string) => raw(`quizzes/${quizId}/private/ranking`);
const topOf = (b: Board | undefined) => b?.top.map((r) => `${r.nickname}:${r.stars}`).join(' ') ?? '';

/** Starts and finishes a try with `right` of its questions answered correctly (in question order). */
async function play(quizId: string, nickname: string, right: number): Promise<FinishReply> {
  const r = await start(quizId, nickname);
  const { questions } = await built(quizId, r.tryId);
  const answers = Object.fromEntries(questions.map((q, i) => [q.questionId, i < right ? rightAnswer(q) : wrongAnswer(q)]));
  return ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId, nickname.toLowerCase()), answers, endedBy: 'student' });
}

describe('blue stars', () => {
  it('exam-style: 50% gives 1, 75% gives 2, all right gives 3, saved on the try', async () => {
    const quizId = await seedQuiz({ questions: Array.from({ length: 10 }, (_, i) => fixedQuestion(`q${i}`)) });
    const cases: [number, number][] = [[4, 0], [5, 1], [7, 1], [8, 2], [9, 2], [10, 3]];
    for (const [right, stars] of cases) {
      const res = await play(quizId, `Kid ${right}`, right);
      expect(res.totalScore).toBe(right);
      expect(res.stars?.earned, `${right} right`).toBe(stars);
      expect(res.stars?.limitReached).toBe(false);
      expect((await raw(`quizzes/${quizId}/attempts/${res.tryId}`))!.stars).toBe(stars);
    }
  });

  it('practice: same score thresholds even with unchecked answers', async () => {
    const quizId = await seedQuiz({ practiceMode: true });
    const checkAll = async (nickname: string, right: number, checkCount = 4) => {
      const r = await start(quizId, nickname);
      const { questions } = await built(quizId, r.tryId);
      const key = nickname.toLowerCase();
      for (const [i, q] of questions.slice(0, checkCount).entries()) {
        await ok('checkAnswer', { ...ref(quizId, r.tryId, key), questionId: q.questionId, answer: i < right ? rightAnswer(q) : wrongAnswer(q) });
      }
      return ok<FinishReply>('finishTry', { ...ref(quizId, r.tryId, key), answers: allRight(questions), endedBy: 'timer' });
    };
    expect((await checkAll('Half Hal', 2)).stars?.earned).toBe(1); // a timer finish still counts
    expect((await checkAll('Low Lin', 1)).stars?.earned).toBe(0);
    expect((await checkAll('Skip Sam', 3, 3)).stars?.earned).toBe(3); // final answer also correct
    expect((await checkAll('All Ada', 4)).stars?.earned).toBe(3);
    expect((await checkAll('Three Tim', 3)).stars?.earned).toBe(2);
  });

  it('unlimited stars across distinct tries; a repeated finish says the same', async () => {
    const quizId = await seedQuiz();
    const a = await play(quizId, 'Max', 4);
    const b = await play(quizId, 'Max', 4);
    const c = await play(quizId, 'Max', 4);
    expect([a, b, c].map((x) => x.stars?.earned)).toEqual([3, 3, 3]);
    expect([a, b, c].map((x) => x.stars?.limitReached)).toEqual([false, false, false]);
    expect(c.stars?.standing).toMatchObject({ stars: 9, place: 1 });
    const again = await ok<FinishReply>('finishTry', { ...ref(quizId, c.tryId, 'max'), answers: {}, endedBy: 'student' });
    expect(again.stars).toEqual(c.stars);
    expect((await play(quizId, 'Min', 4)).stars?.earned).toBe(3);
    const d = await play(quizId, 'Max', 4);
    expect(d.stars).toMatchObject({ earned: 3, limitReached: false, standing: { stars: 12, place: 1 } });
  });

  it('your place: ties share a place, 0 stars has none; resumeTry gives it too', async () => {
    const quizId = await seedQuiz();
    await play(quizId, 'Ann', 4); // 3
    await play(quizId, 'Bea', 2); // 1
    const cal = await play(quizId, 'Cal', 2); // 1
    expect(cal.stars?.standing.stars).toBe(1); // the others' totals may still be on their way
    await waitFor(() => board(quizId), (b) => b?.players === 3);
    const zed = await play(quizId, 'Zed', 0);
    expect(zed.stars?.standing).toEqual({ stars: 0, place: null, players: 3 });
    const finished = await ok<ResumeReply>('resumeTry', ref(quizId, cal.tryId, 'cal'));
    if (finished.status !== 'finished') throw new Error('expected finished');
    expect(finished.result.stars?.standing).toEqual({ stars: 1, place: 2, players: 3 });
    const running = await start(quizId, 'Bea');
    expect(running.standing).toEqual({ stars: 1, place: 2, players: 3 });
    const resumed = await ok<ResumeReply>('resumeTry', ref(quizId, running.tryId, 'bea'));
    if (resumed.status !== 'running') throw new Error('expected running');
    expect(resumed.standing).toEqual({ stars: 1, place: 2, players: 3 });
  });
});

describe('the ranking board', () => {
  it('a trigger writes the top 10 nicknames and stars, by stars then who reached the total first', async () => {
    const quizId = await seedQuiz();
    for (let i = 0; i < 11; i++) await play(quizId, `Kid${String(i).padStart(2, '0')}`, i === 0 ? 2 : 4);
    await play(quizId, 'Kid00', 4); // Kid00 reaches 4 stars last, after everyone else reached 3
    await play(quizId, 'Nil', 0);
    const b = await waitFor(() => board(quizId), (x) => x?.players === 11 && x.top[0]?.stars === 4);
    expect(b!.top).toHaveLength(10);
    expect(topOf(b)).toBe('Kid00:4 Kid01:3 Kid02:3 Kid03:3 Kid04:3 Kid05:3 Kid06:3 Kid07:3 Kid08:3 Kid09:3');
    expect(Object.keys(b!).sort()).toEqual(['players', 'top', 'updatedAt']);
    for (const row of b!.top) expect(Object.keys(row).sort()).toEqual(['nickname', 'stars']);
    // A tie: Kid10 reached 3 last, so it is outside the top 10 with the same stars as Kid09.
    const kid10 = await play(quizId, 'Kid10', 0);
    expect(kid10.stars?.standing).toEqual({ stars: 3, place: 2, players: 11 });
  });

  it('a teacher merge and delete update the board', async () => {
    const quizId = await seedQuiz();
    const a = await play(quizId, 'Ann', 4);
    await play(quizId, 'Bo', 2);
    await play(quizId, 'Bo', 2);
    await waitFor(() => board(quizId), (b) => topOf(b) === 'Ann:3 Bo:2');
    // Merge Bo into Ann, as mergeNickname does (the teacher's rules allow nickname and key changes).
    const bos = await admin(async (d) => (await getDocs(collection(d, 'quizzes', quizId, 'attempts'))).docs.filter((x) => x.data().nicknameKey === 'bo').map((x) => x.id));
    await admin(async (d) => {
      for (const id of bos) await updateDoc(doc(d, 'quizzes', quizId, 'attempts', id), { nickname: 'Ann', nicknameKey: 'ann' });
    });
    await waitFor(() => board(quizId), (b) => topOf(b) === 'Ann:5' && b?.players === 1);
    await admin(async (d) => {
      await deleteDoc(doc(d, 'quizzes', quizId, 'attempts', a.tryId, 'private', 'built'));
      await deleteDoc(doc(d, 'quizzes', quizId, 'attempts', a.tryId));
    });
    await waitFor(() => board(quizId), (b) => topOf(b) === 'Ann:2');
    // Recomputing is idempotent: touching a try again changes nothing.
    await admin(async (d) => { await updateDoc(doc(d, 'quizzes', quizId, 'attempts', bos[0]!), { nickname: 'Ann', nicknameKey: 'ann' }); });
    expect(topOf(await board(quizId))).toBe('Ann:2');
  });

  it('with ranking off no board is written; turning it on writes it from the totals; deleting the quiz removes both', async () => {
    const quizId = await seedQuiz({ ranking: false });
    expect((await start(quizId, 'Ann')).standing).toBeUndefined(); // no place is read or sent with the ranking off
    const res = await play(quizId, 'Ann', 4);
    expect(res.stars).toEqual({ earned: 3, limitReached: false, standing: { stars: 3, place: null, players: 0 } });
    await waitFor(() => totals(quizId), (t) => Array.isArray(t?.entries) && t.entries.length === 1);
    expect(await board(quizId)).toBeUndefined();
    await admin(async (d) => { await updateDoc(doc(d, 'quizzes', quizId), { ranking: true }); });
    await waitFor(() => board(quizId), (b) => topOf(b) === 'Ann:3');
    await admin(async (d) => { await updateDoc(doc(d, 'quizzes', quizId), { ranking: false }); });
    await waitFor(() => board(quizId), (b) => b === undefined);
    await admin(async (d) => { await updateDoc(doc(d, 'quizzes', quizId), { ranking: true }); });
    await waitFor(() => board(quizId), (b) => topOf(b) === 'Ann:3');
    await admin(async (d) => {
      await deleteDoc(doc(d, 'quizzes', quizId, 'private', 'content'));
      await deleteDoc(doc(d, 'quizzes', quizId));
    });
    await waitFor(async () => [await board(quizId), await totals(quizId)], ([b, t]) => b === undefined && t === undefined);
  });
});

// Firestore TTL (the backstop) deletes each expired document on its own, in any order, some hours after expireAt.
// The emulator has no TTL, so these tests delete the documents as TTL would and check that the triggers clean up
// after them.
describe('automatic deletion after 30 days (TTL backstop, simulated)', () => {
  const expire = (quizId: string, tryId: string, builtFirst: boolean) => admin(async (d) => {
    const a = doc(d, 'quizzes', quizId, 'attempts', tryId);
    const b = doc(d, 'quizzes', quizId, 'attempts', tryId, 'private', 'built');
    for (const r of builtFirst ? [b, a] : [a, b]) await deleteDoc(r);
  });

  it("an expired try leaves the ranking totals and the board; a nickname with no tries left disappears", async () => {
    const quizId = await seedQuiz();
    const ann1 = await play(quizId, 'Ann', 4);
    const ann2 = await play(quizId, 'Ann', 2);
    const bo = await play(quizId, 'Bo', 4);
    await play(quizId, 'Cy', 0);
    await waitFor(() => board(quizId), (b) => topOf(b) === 'Ann:4 Bo:3' && b?.players === 2);

    await expire(quizId, ann1.tryId, false);
    await waitFor(() => board(quizId), (b) => topOf(b) === 'Bo:3 Ann:1' && b?.players === 2);
    await expire(quizId, bo.tryId, true);
    const b = await waitFor(() => board(quizId), (x) => topOf(x) === 'Ann:1' && x?.players === 1);
    expect(JSON.stringify(b)).not.toContain('Bo');
    const t = await totals(quizId);
    expect((t!.entries as { key: string; stars: number }[]).map((e) => `${e.key}:${e.stars}`)).toEqual(['ann:1']);

    await expire(quizId, ann2.tryId, false);
    await waitFor(async () => [await board(quizId), await totals(quizId)] as const,
      ([x, y]) => x?.players === 0 && x.top.length === 0 && Array.isArray(y?.entries) && y.entries.length === 0);
    // Nothing of the expired tries is left under the quiz.
    const left = await admin(async (d) => (await getDocs(collection(d, 'quizzes', quizId, 'attempts'))).docs.map((x) => x.data().nickname));
    expect(left).toEqual(['Cy']);
    for (const id of [ann1.tryId, ann2.tryId, bo.tryId]) expect(await raw(`quizzes/${quizId}/attempts/${id}/private/built`)).toBeUndefined();
  });

  it("an expired try no longer counts in a nickname's own stars and place", async () => {
    const quizId = await seedQuiz();
    const old = await play(quizId, 'Dee', 4);
    await waitFor(() => board(quizId), (b) => topOf(b) === 'Dee:3');
    await expire(quizId, old.tryId, true);
    await waitFor(() => board(quizId), (b) => b?.players === 0);
    const again = await play(quizId, 'Dee', 2);
    expect(again.stars).toMatchObject({ earned: 1, standing: { stars: 1, place: 1, players: 1 } });
    // Let the trigger finish before the next test clears the database.
    await waitFor(() => board(quizId), (b) => topOf(b) === 'Dee:1');
  });
});

// The daily job cleanupOldTries is the main guarantee: these tests make tries really older than 30 days (their
// start and expireAt moved back with the admin connection, as if 31 days had passed), run the real deletion, and
// check what is left.
describe('daily cleanup: tries older than 30 days are really deleted', () => {
  const DAY = 86_400_000;
  // The same firebase-admin the quiz server uses (functions/node_modules), with its own app for these tests.
  const requireFn = createRequire(new URL('../../functions/package.json', import.meta.url));
  type AdminDb = Parameters<typeof deleteExpiredTries>[0];
  let adminDb: AdminDb;
  beforeAll(() => {
    const { initializeApp } = requireFn('firebase-admin/app') as { initializeApp(o: { projectId: string }, name: string): unknown };
    const { getFirestore } = requireFn('firebase-admin/firestore') as { getFirestore(app: unknown): AdminDb };
    adminDb = getFirestore(initializeApp({ projectId: PROJECT }, 'cleanup-test'));
  });

  it('purges only retired class rosters after 30 days and keeps branch nicknames',async()=>{
    const {cleanRosters}=await import('../../functions/src/cleanup');
    const now=Date.now();
    await adminDb.doc('classConfig/branches').set({items:[{id:'test',semester:2}]});
    const profile=adminDb.doc('branchProfiles/test/names/one');
    await profile.set({nickname:'Fox'});
    for(const [id,semester,archived] of [['live',2,false],['old',1,false],['manual',2,true]] as const){
      const ref=adminDb.doc('classes/'+id);
      await ref.set({branch:'test',semester,archived,count:1});
      await ref.collection('members').doc('one').set({username:'fox',nickname:'Fox'});
    }
    await cleanRosters(adminDb,now);
    await cleanRosters(adminDb,now+29*DAY);
    expect((await adminDb.doc('classes/old/members/one').get()).exists).toBe(true);
    await cleanRosters(adminDb,now+31*DAY);
    for(const id of ['old','manual']){
      expect((await adminDb.doc('classes/'+id+'/members/one').get()).exists).toBe(false);
      expect((await adminDb.doc('classes/'+id).get()).get('count')).toBe(0);
    }
    expect((await adminDb.doc('classes/live/members/one').get()).exists).toBe(true);
    expect((await profile.get()).exists).toBe(true);
  });

  /** As if the try had started `days` days ago: its start and expireAt (start + 30 days) move back together. */
  const age = (quizId: string, tryId: string, days: number) => admin(async (d) => {
    const started = Date.now() - days * DAY;
    const expireAt = Timestamp.fromMillis(expireAtMillis(started));
    await updateDoc(doc(d, 'quizzes', quizId, 'attempts', tryId), { startedAt: Timestamp.fromMillis(started), expireAt });
    await updateDoc(doc(d, 'quizzes', quizId, 'attempts', tryId, 'private', 'built'), { expireAt });
  });
  const setExpireAt = (quizId: string, tryId: string, at: number) => admin(async (d) => {
    await updateDoc(doc(d, 'quizzes', quizId, 'attempts', tryId), { expireAt: Timestamp.fromMillis(at) });
    await updateDoc(doc(d, 'quizzes', quizId, 'attempts', tryId, 'private', 'built'), { expireAt: Timestamp.fromMillis(at) });
  });
  const tryLeft = async (quizId: string, tryId: string) => ({
    attempt: (await raw(`quizzes/${quizId}/attempts/${tryId}`)) !== undefined,
    built: (await raw(`quizzes/${quizId}/attempts/${tryId}/private/built`)) !== undefined,
  });

  it('the scheduled function deletes a 31-day-old try and its built questions, keeps 29-day-old and new tries, and the board drops the nickname', async () => {
    const quizId = await seedQuiz();
    const other = await seedQuiz();
    const old = await play(quizId, 'Olly', 4);
    const young = await play(quizId, 'Yan', 2);
    const fresh = await play(quizId, 'Fay', 1);
    const oldElsewhere = await play(other, 'Olly', 4);
    await waitFor(() => board(quizId), (b) => topOf(b) === 'Olly:3 Yan:1' && b?.players === 2);
    await waitFor(() => board(other), (b) => topOf(b) === 'Olly:3');

    await age(quizId, old.tryId, RETENTION_DAYS + 1);
    await age(other, oldElsewhere.tryId, RETENTION_DAYS + 1);
    await age(quizId, young.tryId, RETENTION_DAYS - 1);
    // Before the job runs, the old try is still there: nothing else deletes it in the emulator.
    expect(await tryLeft(quizId, old.tryId)).toEqual({ attempt: true, built: true });

    // The real scheduled function from the built quiz server, run as Cloud Scheduler would run it.
    const server = await import(/* @vite-ignore */ new URL('../../functions/lib/index.js', import.meta.url).href) as {
      cleanupOldTries: { run(event: { scheduleTime: string; jobName?: string }): Promise<void> };
    };
    await server.cleanupOldTries.run({ scheduleTime: new Date().toISOString(), jobName: 'test' });

    expect(await tryLeft(quizId, old.tryId)).toEqual({ attempt: false, built: false });
    expect(await tryLeft(other, oldElsewhere.tryId)).toEqual({ attempt: false, built: false });
    expect(await tryLeft(quizId, young.tryId)).toEqual({ attempt: true, built: true });
    expect(await tryLeft(quizId, fresh.tryId)).toEqual({ attempt: true, built: true });
    // The quiz itself, its questions and the other quiz stay.
    expect(await raw(`quizzes/${quizId}`)).toBeDefined();
    expect(await raw(`quizzes/${quizId}/private/content`)).toBeDefined();

    // The ranking trigger recomputes: Olly is gone from the board and the totals.
    const b = await waitFor(() => board(quizId), (x) => topOf(x) === 'Yan:1' && x?.players === 1);
    expect(JSON.stringify(b)).not.toContain('Olly');
    expect(JSON.stringify(await totals(quizId))).not.toContain('olly');
    await waitFor(() => board(other), (x) => x?.players === 0 && x.top.length === 0);

    // A second run finds nothing more to delete.
    await server.cleanupOldTries.run({ scheduleTime: new Date().toISOString(), jobName: 'test' });
    expect(await tryLeft(quizId, young.tryId)).toEqual({ attempt: true, built: true });
  });

  it('boundary: a try whose expireAt equals now is deleted; one a millisecond later is not', async () => {
    const quizId = await seedQuiz();
    const a = await start(quizId, 'Ann');
    const b = await start(quizId, 'Bo');
    const now = Date.now();
    await setExpireAt(quizId, a.tryId, now);
    await setExpireAt(quizId, b.tryId, now + 1);
    expect(await deleteExpiredTries(adminDb, now)).toEqual({ tries: 1, orphans: 0 });
    expect(await tryLeft(quizId, a.tryId)).toEqual({ attempt: false, built: false });
    expect(await tryLeft(quizId, b.tryId)).toEqual({ attempt: true, built: true });
    // One millisecond later it goes too.
    expect(await deleteExpiredTries(adminDb, now + 1)).toEqual({ tries: 1, orphans: 0 });
    expect(await tryLeft(quizId, b.tryId)).toEqual({ attempt: false, built: false });
  });

  it('deletes in pages until nothing expired is left', async () => {
    const quizId = await seedQuiz({ ranking: false });
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await start(quizId, `Kid ${i}`)).tryId);
    const keep = await start(quizId, 'Keep Me');
    for (const id of ids) await age(quizId, id, RETENTION_DAYS + 2);
    expect(await deleteExpiredTries(adminDb, Date.now(), 2)).toEqual({ tries: 5, orphans: 0 });
    const left = await admin(async (d) => (await getDocs(collection(d, 'quizzes', quizId, 'attempts'))).docs.map((x) => x.id));
    expect(left).toEqual([keep.tryId]);
    for (const id of ids) expect(await tryLeft(quizId, id)).toEqual({ attempt: false, built: false });
  });

  it('also deletes built questions left behind when their try was already removed; never touches content or tries without expireAt', async () => {
    const quizId = await seedQuiz({ ranking: false });
    const gone = await start(quizId, 'Gone');
    const noDate = await start(quizId, 'Legacy');
    await age(quizId, gone.tryId, RETENTION_DAYS + 1);
    // As if TTL had removed only the try so far.
    await admin(async (d) => { await deleteDoc(doc(d, 'quizzes', quizId, 'attempts', gone.tryId)); });
    // A try from before automatic deletion: no expireAt at all.
    await admin(async (d) => {
      await updateDoc(doc(d, 'quizzes', quizId, 'attempts', noDate.tryId), { expireAt: deleteField() });
      await updateDoc(doc(d, 'quizzes', quizId, 'attempts', noDate.tryId, 'private', 'built'), { expireAt: deleteField() });
    });
    expect(await deleteExpiredTries(adminDb, Date.now() + 365 * DAY)).toEqual({ tries: 0, orphans: 1 });
    expect(await tryLeft(quizId, gone.tryId)).toEqual({ attempt: false, built: false });
    expect(await tryLeft(quizId, noDate.tryId)).toEqual({ attempt: true, built: true });
    expect(await raw(`quizzes/${quizId}/private/content`)).toBeDefined();
  });

  it('deletes the student ID with its try, sweeps an ID left behind, and keeps an ID that is not due', async () => {
    const quizId = await seedQuiz({ ranking: false });
    const startId = (nickname: string) => ok<StartReply>('startTry', { quizId, nickname, studentId: '7B-14' });
    const identityLeft = async (tryId: string) => (await raw(`quizzes/${quizId}/attemptIdentities/${tryId}`)) !== undefined;
    const ageIdentity = (tryId: string, days: number) => admin(async (d) => {
      const started = Date.now() - days * DAY;
      await updateDoc(doc(d, 'quizzes', quizId, 'attemptIdentities', tryId), { expireAt: Timestamp.fromMillis(expireAtMillis(started)) });
    });

    const old = await startId('Old Kid');
    const orphan = await startId('Orphan Kid');
    const fresh = await startId('Fresh Kid');
    expect(await identityLeft(old.tryId)).toBe(true);

    // The old try and its ID are both past expireAt: one run deletes the try, its built questions and its ID.
    await age(quizId, old.tryId, RETENTION_DAYS + 1);
    await ageIdentity(old.tryId, RETENTION_DAYS + 1);
    // The orphan's try and built questions are already gone (as if TTL removed them); only its ID is left, past expireAt.
    await ageIdentity(orphan.tryId, RETENTION_DAYS + 1);
    await admin(async (d) => {
      await deleteDoc(doc(d, 'quizzes', quizId, 'attempts', orphan.tryId, 'private', 'built'));
      await deleteDoc(doc(d, 'quizzes', quizId, 'attempts', orphan.tryId));
    });

    expect(await deleteExpiredTries(adminDb, Date.now())).toEqual({ tries: 1, orphans: 1 });
    expect(await tryLeft(quizId, old.tryId)).toEqual({ attempt: false, built: false });
    expect(await identityLeft(old.tryId)).toBe(false);
    expect(await identityLeft(orphan.tryId)).toBe(false);
    // The fresh try and its ID stay, and a second run finds nothing more.
    expect(await tryLeft(quizId, fresh.tryId)).toEqual({ attempt: true, built: true });
    expect(await identityLeft(fresh.tryId)).toBe(true);
    expect(await deleteExpiredTries(adminDb, Date.now())).toEqual({ tries: 0, orphans: 0 });
    expect(await identityLeft(fresh.tryId)).toBe(true);
  });
});

describe('the ranking repairs itself', () => {
  it('turning the ranking off and on builds it again from the tries, after a lost or wrong update', async () => {
    const quizId = await seedQuiz();
    await play(quizId, 'Ann', 4);
    await play(quizId, 'Bo', 2);
    await waitFor(() => board(quizId), (b) => topOf(b) === 'Ann:3 Bo:1');
    // As if an update had failed: wrong totals and a wrong board.
    await admin(async (d) => {
      await setDoc(doc(d, 'quizzes', quizId, 'private', 'ranking'), { entries: [{ key: 'ghost', nickname: 'Ghost', stars: 9, reachedAt: 1 }] });
      await setDoc(doc(d, 'quizzes', quizId, 'public', 'board'), { top: [{ nickname: 'Ghost', stars: 9 }], players: 1, updatedAt: Timestamp.now() });
    });
    await admin(async (d) => { await updateDoc(doc(d, 'quizzes', quizId), { ranking: false }); });
    await waitFor(() => board(quizId), (b) => b === undefined);
    await admin(async (d) => { await updateDoc(doc(d, 'quizzes', quizId), { ranking: true }); });
    const b = await waitFor(() => board(quizId), (x) => topOf(x) === 'Ann:3 Bo:1');
    expect(b!.players).toBe(2);
    const t = await totals(quizId);
    expect((t!.entries as { key: string }[]).map((e) => e.key).sort()).toEqual(['ann', 'bo']);
  });

  it('a finish does not depend on the ranking totals: damaged totals still give the exact own total', async () => {
    const quizId = await seedQuiz();
    await admin(async (d) => { await setDoc(doc(d, 'quizzes', quizId, 'private', 'ranking'), { entries: 'damaged' }); });
    const first = await play(quizId, 'Cy', 4);
    expect(first.stars).toMatchObject({ earned: 3, standing: { stars: 3, place: 1 } });
    await waitFor(() => board(quizId), (b) => topOf(b) === 'Cy:3');
    await admin(async (d) => { await setDoc(doc(d, 'quizzes', quizId, 'private', 'ranking'), { entries: [{ key: 'cy', nickname: 'Cy', stars: 1, reachedAt: 1 }] }); });
    const second = await play(quizId, 'Cy', 2);
    // The own total comes from Cy's own tries, never from the (wrong) totals.
    expect(second.stars).toMatchObject({ earned: 1, standing: { stars: 4, place: 1, players: 1 } });
  });
});

// Security review (2026-12-01): what a student with devtools, or a script, can send. Each must be refused or ignored.
describe('attacks on the quiz server', () => {
  const tries = (quizId: string) => admin(async (d) => (await getDocs(collection(d, 'quizzes', quizId, 'attempts'))).size);

  it('a start that is refused writes nothing', async () => {
    const closed = await seedQuiz({ status: 'closed' });
    const later = await seedQuiz({ opensAt: new Date(Date.now() + 86_400_000) });
    await refused('startTry', { quizId: closed, nickname: 'Star 7' }, 'NOT_FOUND');
    await refused('startTry', { quizId: later, nickname: 'Star 7' }, 'FAILED_PRECONDITION');
    await refused('startTry', { quizId: makeQuizId('fn-none'), nickname: 'Star 7' }, 'NOT_FOUND');
    await refused('startTry', { quizId: closed, nickname: 'x' }, 'INVALID_ARGUMENT');
    expect(await tries(closed)).toBe(0);
    expect(await tries(later)).toBe(0);
  });

  it('paths and special keys in the request are refused before anything is read', async () => {
    const quizId = await seedQuiz({ practiceMode: true });
    const r = await start(quizId);
    for (const bad of [`${quizId}/attempts`, '../quizzes', `${quizId}/../x`, '', 'A'.repeat(200)]) {
      await refused('startTry', { quizId: bad, nickname: 'Star 7' }, 'INVALID_ARGUMENT');
      await refused('finishTry', { ...ref(bad, r.tryId), answers: {}, endedBy: 'student' }, 'INVALID_ARGUMENT');
    }
    for (const bad of ['../built', `${r.tryId}/private/built`, r.tryId.toUpperCase(), 'f'.repeat(31)]) {
      await refused('resumeTry', ref(quizId, bad), 'INVALID_ARGUMENT');
    }
    // Prototype and reserved keys, as JSON sends them.
    const proto = JSON.parse('{"__proto__":{"type":"single","choiceId":"a"}}') as unknown;
    await refused('finishTry', { ...ref(quizId, r.tryId), answers: proto, endedBy: 'student' }, 'INVALID_ARGUMENT');
    await refused('checkAnswer', { ...ref(quizId, r.tryId), questionId: '__proto__', answer: { type: 'single', choiceId: 'a' } }, 'INVALID_ARGUMENT');
    await refused('finishTry', { ...ref(quizId, r.tryId), answers: {}, endedBy: 'student', stars: 3 }, 'INVALID_ARGUMENT');
    await refused('finishTry', { ...ref(quizId, r.tryId), answers: {}, endedBy: 'admin' }, 'INVALID_ARGUMENT');
    // The try is still running and unchanged.
    expect((await raw(`quizzes/${quizId}/attempts/${r.tryId}`))!.status).toBe('started');
  });

  it('a request over 64 KB is refused and changes nothing', async () => {
    const quizId = await seedQuiz();
    const r = await start(quizId);
    const answers = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`q${i}`, { type: 'text', value: 'x'.repeat(1900) }]));
    expect(await refused('finishTry', { ...ref(quizId, r.tryId), answers, endedBy: 'student' }, 'INVALID_ARGUMENT')).toBe('Something went wrong. Try again.');
    expect((await raw(`quizzes/${quizId}/attempts/${r.tryId}`))!.status).toBe('started');
  });

  it("a try ID from another quiz, or another nickname's key, gives the same not-found answer and no result", async () => {
    const quizA = await seedQuiz();
    const quizB = await seedQuiz();
    const r = await start(quizA);
    const { questions } = await built(quizA, r.tryId);
    const m1 = await refused('finishTry', { ...ref(quizB, r.tryId), answers: allRight(questions), endedBy: 'student' }, 'NOT_FOUND');
    const m2 = await refused('finishTry', { ...ref(quizA, r.tryId, 'star 8'), answers: allRight(questions), endedBy: 'student' }, 'NOT_FOUND');
    expect(m1).toBe(m2);
    await refused('resumeTry', ref(quizB, r.tryId), 'NOT_FOUND');
    expect((await raw(`quizzes/${quizA}/attempts/${r.tryId}`))!.status).toBe('started');
  });

  it('a started try never sends answer keys, even in practice mode or with show answers on', async () => {
    const quizId = await seedQuiz({ practiceMode: true, showAnswers: true, questions: [...builtInQuestions(COURSE.id).slice(0, 6), ...FOUR] });
    const r = await start(quizId);
    expectNoSecrets(r);
    const again = await ok<ResumeReply>('resumeTry', { ...ref(quizId, r.tryId), answers: {} });
    expectNoSecrets(again);
  });
});
