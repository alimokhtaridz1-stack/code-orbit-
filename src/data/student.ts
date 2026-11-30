// What the student page saves and loads. It must never load Firebase Auth (checked in tests/rules/data.test.ts).
import { doc, getDocFromServer, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { cleanNickname } from '../quiz/nickname';
import { QUIZ_ID_PATTERN } from '../quiz/quizId';
import { AppError, guard, toAppError, unavailable } from './errors';
import { firestore, randomHexId } from './firebase';
import { parseQuiz, type Quiz } from './quizDoc';
import type { FinishData, FinishTryFields, StartedTryDoc } from './schema';

export type { Quiz } from './quizDoc';
export type Nickname = { nickname: string; key: string };

/**
 * Loads a quiz from the server (never from a cache). A bad link, a missing quiz and a closed quiz all give the
 * same `unavailable` error. Saved data that does not match its questions gives `invalid`.
 * Opens and Closes are returned for the page to check (see availability in settings.ts).
 */
export async function loadQuiz(id: string): Promise<Quiz> {
  if (typeof id !== 'string' || !QUIZ_ID_PATTERN.test(id)) throw unavailable();
  let snap;
  try {
    snap = await getDocFromServer(doc(firestore(), 'quizzes', id));
  } catch (e) {
    const err = toAppError(e);
    // A closed quiz cannot be read, so the rules refuse it.
    throw err.kind === 'denied' || err.kind === 'unavailable' ? unavailable(e) : err;
  }
  if (!snap.exists()) throw unavailable();
  const quiz = parseQuiz(id, snap.data());
  if (quiz.status !== 'open') throw unavailable();
  return quiz;
}

/**
 * Starts a try with one save. Returns the new try ID at once; `saved` settles when the server answers.
 * The page starts the timer only after `saved` resolves. The save is never repeated.
 */
export function startTry(quiz: Pick<Quiz, 'id' | 'questionCount' | 'sectionCounts'>, nickname: Nickname): { id: string; saved: Promise<void> } {
  const id = randomHexId();
  const clean = cleanNickname(nickname.nickname);
  if (!clean.ok || clean.nickname !== nickname.nickname || clean.key !== nickname.key) {
    return { id, saved: Promise.reject(new AppError('invalid', clean.ok ? 'The nickname is not valid.' : clean.message)) };
  }
  const data: StartedTryDoc<ReturnType<typeof serverTimestamp>> = {
    nickname: clean.nickname,
    nicknameKey: clean.key,
    status: 'started',
    startedAt: serverTimestamp(),
    questionCount: quiz.questionCount,
    sectionCounts: { ...quiz.sectionCounts },
  };
  return { id, saved: guard(setDoc(doc(firestore(), 'quizzes', quiz.id, 'attempts', id), data)) };
}

/**
 * Finishes a try with one save. See FinishData for `secondsUsed`: it is rounded down and capped at the
 * quiz's time limit here. Section scores are sent for every quiz section. Results that do not fit the quiz
 * are refused as `invalid` before anything is sent.
 */
export async function finishTry(
  quiz: Pick<Quiz, 'id' | 'questionCount' | 'sectionIds' | 'sectionCounts' | 'timeLimitMinutes'>,
  tryId: string,
  data: FinishData,
): Promise<void> {
  const bad = (what: string) => new AppError('invalid', `The result could not be saved: ${what}.`);
  const results = data.questionResults;
  if (!Array.isArray(results) || results.length !== quiz.questionCount || results.some((r) => r !== 0 && r !== 1)) {
    throw bad('the question results do not match the quiz');
  }
  const sectionScores: Record<string, number> = {};
  let sum = 0;
  for (const id of quiz.sectionIds) {
    const n = Object.hasOwn(data.score.bySection, id) ? data.score.bySection[id]! : 0;
    if (!Number.isInteger(n) || n < 0 || n > (quiz.sectionCounts[id] ?? 0)) throw bad('a section score is not possible');
    sectionScores[id] = n;
    sum += n;
  }
  const right = results.reduce<number>((a, r) => a + r, 0);
  if (data.score.total !== sum || right !== sum) throw bad('the scores do not add up');
  if (!Number.isFinite(data.secondsUsed)) throw bad('the time used is not a number');
  if (data.endedBy !== 'student' && data.endedBy !== 'timer') throw bad('the finish reason is not valid');
  const fields: FinishTryFields<ReturnType<typeof serverTimestamp>> = {
    status: 'finished',
    finishedAt: serverTimestamp(),
    totalScore: sum,
    sectionScores,
    secondsUsed: Math.min(quiz.timeLimitMinutes * 60, Math.max(0, Math.floor(data.secondsUsed))),
    endedBy: data.endedBy,
    questionResults: [...results],
  };
  await guard(updateDoc(doc(firestore(), 'quizzes', quiz.id, 'attempts', tryId), fields));
}
