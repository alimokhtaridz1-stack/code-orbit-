import { expect, test } from '@playwright/test';
import { deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { admin, fixedQuestion, seedQuiz, seedTeacher } from './helpers';
import type { StartReply } from '../../src/quiz/studentView';
import type { TryReview } from '../../src/data/tryReview';

test('only the approved quiz teacher can review finished answers, respecting the start notice', async ({ request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Emulator API only');
  test.setTimeout(120_000);
  const account = async (name: string) => {
    const email = `${name}-${Date.now()}@example.com`;
    const id = JSON.stringify({ sub: email, email, email_verified: true, name });
    const res = await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo', {
      data: { postBody: `id_token=${encodeURIComponent(id)}&providerId=google.com`, requestUri: 'http://localhost', returnSecureToken: true },
    });
    const { localId, idToken } = await res.json() as { localId: string; idToken: string };
    await seedTeacher({ uid: localId, email, name });
    return { uid: localId, token: idToken };
  };
  const call = async (name: string, data: unknown, token?: string) => {
    const res = await request.post('http://127.0.0.1:5001/demo-code-orbit/europe-west1/' + name, {
      data: { data }, headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
    return await res.json() as { result?: unknown; error?: { status: string } };
  };
  const teacher = await account('review');
  const other = await account('other');
  const quizId = await seedQuiz({ teacherId: teacher.uid, showAnswers: false, ranking: false,
    questions: [fixedQuestion('a1'), fixedQuestion('a2'), fixedQuestion('a3')], shuffle: true });
  for (const notice of [false, true]) {
    const start = (await call('startTry', { quizId, nickname: 'Orbit', ...(notice ? { reviewNotice: true } : {}) })).result as StartReply;
    const ref = { quizId, tryId: start.tryId };
    const review = (token?: string) => call('reviewTry', ref, token);
    expect((await review(teacher.token)).error?.status).toBe('NOT_FOUND');
    const first = start.questions[0]!;
    const answer = { type: 'single', choiceId: first.choices.find(c => c.text === '5')!.id };
    const finish = await call('finishTry', { ...ref, nicknameKey: 'orbit', endedBy: 'student', answers: { [first.questionId]: answer } });
    expect(finish.result).toBeDefined();
    expect(finish.result).not.toHaveProperty('answers');
    expect((await review()).error?.status).toBe('UNAUTHENTICATED');
    expect((await review(other.token)).error?.status).toBe('PERMISSION_DENIED');
    const rows = (await review(teacher.token)).result as TryReview;
    expect(rows.map(r => r.question.questionId)).toEqual(start.questions.map(q => q.questionId));
    expect(rows.map(r => r.index)).toEqual(start.questions.map(q => ['a1', 'a2', 'a3'].indexOf(q.questionId)));
    expect(rows.map(r => r.answer)).toEqual(notice ? [answer, null, null] : [undefined, undefined, undefined]);
    if (notice) {
      await admin(d => updateDoc(doc(d, 'quizzes', quizId), { teacherId: other.uid }));
      expect((await review(other.token)).error?.status).toBe('PERMISSION_DENIED');
      await admin(d => updateDoc(doc(d, 'quizzes', quizId), { teacherId: teacher.uid }));
      await admin(d => deleteDoc(doc(d, 'teachers', teacher.uid)));
      expect((await review(teacher.token)).error?.status).toBe('PERMISSION_DENIED');
    }
  }
});
