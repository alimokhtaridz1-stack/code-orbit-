// The student page's data module (src/data/student.ts) against the Functions, Firestore and Auth emulators
// (`npm run test:functions`). It calls the quiz server through the Firebase Functions client, exactly as the
// page does, with no sign-in. Project demo-code-orbit only, with made-up data.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, Timestamp, updateDoc, type DocumentData, type Firestore } from 'firebase/firestore';
import { AppError, studentMessage } from '../../src/data/errors';
import { checkAnswer, finishTry, loadQuiz, resumeTry, startTry } from '../../src/data/student';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, builtInQuestions, contentSummary, encodeContent, type QuestionDef } from '../../src/quiz/content';
import { makeQuizId } from '../../src/quiz/quizId';
import { clearFirestore } from './clear';

const PROJECT = 'demo-code-orbit';
let env: RulesTestEnvironment;

async function admin<T>(fn: (d: Firestore) => Promise<T>): Promise<T> {
  let out!: T;
  await env.withSecurityRulesDisabled(async (c) => { out = await fn(c.firestore() as unknown as Firestore); });
  return out;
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

async function seedQuiz(o: Partial<{ questions: QuestionDef[]; status: 'open' | 'closed'; questionsPerTry: number; practiceMode: boolean; showAnswers: boolean }> = {}): Promise<string> {
  const id = makeQuizId('data-quiz');
  const content = buildContent(COURSE, o.questions ?? FOUR);
  const s = contentSummary(content);
  const q: DocumentData = {
    teacherId: 'teacher-fn', label: 'data-quiz', name: 'Data quiz', status: o.status ?? 'open', createdAt: Timestamp.fromMillis(Date.now() - 86_400_000),
    contentVersion: 1, courseName: content.courseName, sectionTitles: content.sections.map((x) => x.title), ...s,
    questionsPerTry: o.questionsPerTry ?? s.questionCount, practiceMode: o.practiceMode ?? false,
    timeLimitMinutes: 10, opensAt: null, closesAt: null, tryLimit: 0, shuffle: false, showAnswers: o.showAnswers ?? true,
  };
  await admin(async (d) => {
    await setDoc(doc(d, 'quizzes', id), q);
    await setDoc(doc(d, 'quizzes', id, 'private', 'content'), { contentVersion: 1, contentJson: encodeContent(content) });
  });
  return id;
}

async function kindOf(p: Promise<unknown>): Promise<AppError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    return e as AppError;
  }
  throw new Error('expected a refusal');
}

const STAR = { nickname: 'Star 7', key: 'star 7', studentId: 'user.7' };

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

describe('student data module with the quiz server', () => {
  it('loadQuiz reads only the public part of the quiz', async () => {
    const id = await seedQuiz({ questions: builtInQuestions(COURSE.id), questionsPerTry: 20 });
    const quiz = await loadQuiz(id);
    expect(quiz).toMatchObject({ id, questionCount: 28, questionsPerTry: 20, courseName: COURSE.name });
    expect('content' in quiz).toBe(false);
  });

  it('starts, resumes and finishes a try; the answers are marked on the server', async () => {
    const id = await seedQuiz();
    const started = await startTry(id, STAR);
    expect(started.tryId).toMatch(/^[0-9a-f]{32}$/);
    expect(started.questions.map((q) => q.questionId)).toEqual(['f1', 'f2', 'f3', 'f4']);
    expect(JSON.stringify(started)).not.toMatch(/"(key|explanation|accepted)"/);
    const t = { tryId: started.tryId, nicknameKey: STAR.key };

    const resumed = await resumeTry(id, t, {});
    expect(resumed.status).toBe('running');
    if (resumed.status === 'running') expect(resumed.questions).toEqual(started.questions);

    // Choices are named by position: the correct "4" is the first one with shuffle off.
    const four = started.questions[0]!.choices.find((c) => c.text === '4')!.id;
    const reply = await finishTry(id, t, { f1: { type: 'single', choiceId: four } }, 'student');
    expect(reply).toMatchObject({ tryId: started.tryId, totalScore: 1, questionCount: 4, endedBy: 'student' });
    expect(reply.results.map((r) => r.right)).toEqual([true, false, false, false]);
    expect(reply.answers?.[0]?.explanation).toEqual(['Add them (f1).']);
    // A repeated finish (its reply was lost) gives the stored result. The device store keeps answers in maps
    // without a prototype, which must be sent as they are.
    const bare: Record<string, { type: 'single'; choiceId: string }> = Object.create(null);
    bare.f2 = { type: 'single', choiceId: four };
    expect(await finishTry(id, t, bare, 'timer')).toEqual(reply);
    const again = await resumeTry(id, t, {});
    expect(again).toEqual({ status: 'finished', result: reply });
  });

  it('a retry passes the previous try, so the next try draws the questions it did not have', async () => {
    const id = await seedQuiz({ questionsPerTry: 2 });
    const first = await startTry(id, STAR);
    const second = await startTry(id, STAR, first.tryId);
    const ids = (r: typeof first) => r.questions.map((q) => q.questionId).sort();
    expect([...ids(first), ...ids(second)].sort()).toEqual(['f1', 'f2', 'f3', 'f4']);
  });

  it('checkAnswer marks one answer in practice mode', async () => {
    const id = await seedQuiz({ practiceMode: true });
    const s = await startTry(id, STAR);
    const t = { tryId: s.tryId, nicknameKey: STAR.key };
    const check = await checkAnswer(id, t, 'f2', { type: 'single', choiceId: 'c2' });
    expect(check).toEqual({ right: false, correct: { type: 'single', choiceId: 'c1' }, explanation: ['Add them (f2).'] });
  });

  it('server refusals become AppErrors with the plain sentence the page shows', async () => {
    const closed = await seedQuiz({ status: 'closed' });
    expect(await kindOf(startTry(closed, STAR))).toMatchObject({ kind: 'unavailable', message: 'This quiz is not available. Ask your teacher for a new link.' });
    const id = await seedQuiz();
    expect(await kindOf(startTry(id, { nickname: 'a', key: 'a' }))).toMatchObject({ kind: 'invalid', message: 'Your nickname is too short. Use at least 2 characters.' });
    const s = await startTry(id, STAR);
    const wrongKey = await kindOf(finishTry(id, { tryId: s.tryId, nicknameKey: 'someone else' }, {}, 'student'));
    expect(wrongKey).toMatchObject({ kind: 'unavailable', message: 'This try was not found. Start a new try.' });
    expect(await kindOf(checkAnswer(id, { tryId: s.tryId, nicknameKey: STAR.key }, 'f1', { type: 'single', choiceId: 'c1' })))
      .toMatchObject({ kind: 'invalid', message: 'Checking answers is turned off for this quiz.' });
    await admin((d) => updateDoc(doc(d, 'quizzes', id), { opensAt: Timestamp.fromMillis(Date.now() + 86_400_000) }));
    expect(await kindOf(startTry(id, STAR))).toMatchObject({ kind: 'invalid', message: 'This quiz is not open yet. Try again when it opens.' });
  });

  it('after 10 starts with one nickname on one quiz in 10 minutes, startTry gets the limit error', async () => {
    const id = await seedQuiz({ questionsPerTry: 1 });
    for (let i = 0; i < 10; i++) await startTry(id, STAR);
    const err = await kindOf(startTry(id, STAR));
    expect(err).toMatchObject({ kind: 'limit', message: 'The quiz is busy right now. Try again in a few minutes.' });
    expect(studentMessage(err)).toBe('The quiz is busy right now. Try again in a few minutes.');
    // Another nickname on the same quiz can still start.
    await expect(startTry(id, { nickname: 'Star 8', key: 'star 8', studentId: 'user.8' })).resolves.toMatchObject({ questionCount: 1 });
  });
});
