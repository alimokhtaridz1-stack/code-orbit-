// Quiz server tests. They run against the Functions, Firestore and Auth emulators with `npm run test:functions`
// (which builds the functions first). Project demo-code-orbit only, with made-up data. The functions are called
// over HTTP exactly as a student's page calls them (the callable protocol), with no sign-in. Seeding and
// checking use an admin connection with the rules turned off.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, Timestamp, updateDoc, type DocumentData, type Firestore } from 'firebase/firestore';
import type { Answer, QuestionInstance } from '../../src/data/schema';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, builtInQuestions, contentSummary, encodeContent, type QuestionDef } from '../../src/quiz/content';
import { makeQuizId } from '../../src/quiz/quizId';
import type { FinishReply, ResumeReply, StartReply, CheckReply } from '../../src/quiz/studentView';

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
  questionsPerTry: number; practiceMode: boolean; showAnswers: boolean; shuffle: boolean;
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
    questionsPerTry: o.questionsPerTry ?? s.questionCount, practiceMode: o.practiceMode ?? false,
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
beforeEach(async () => { await env.clearFirestore(); });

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
    const quizId = await seedQuiz({ questions: builtInQuestions(COURSE.id).filter((q) => q.sectionId === 's9'), questionsPerTry: 2 });
    const first = await start(quizId);
    const second = await start(quizId, 'Star 7', first.tryId);
    const ids1 = first.questions.map((q) => q.questionId);
    expect(second.questions.map((q) => q.questionId).some((id) => ids1.includes(id))).toBe(false);
    const third = await start(quizId, 'Star 7', second.tryId);
    // Only the try just before counts as seen.
    expect(third.questions.map((q) => q.questionId).sort()).toEqual([...ids1].sort());
  });

  it('values change from the previous try', async () => {
    const quizId = await seedQuiz({ questions: builtInQuestions(COURSE.id).filter((q) => q.sectionId === 's1').slice(0, 3) });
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
    expect(await refused('startTry', { quizId, nickname: 'Star' }, 'FAILED_PRECONDITION')).toMatch(/does not support/);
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
