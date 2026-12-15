// Helpers for browser tests that use the local emulators (npm run test:e2e). Project demo-code-orbit only,
// with made-up people and data. Seeding and reading use an admin connection with the rules turned off;
// the pages themselves always go through the rules.
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, Timestamp, updateDoc, type DocumentData, type Firestore } from 'firebase/firestore';
import type { Page } from '@playwright/test';
import { STARTER_COURSES, type Course } from '../../src/quiz/courses';
import { buildContent, builtInQuestions, contentSummary, encodeContent, type QuestionDef } from '../../src/quiz/content';
import { makeQuizId } from '../../src/quiz/quizId';

const PROJECT = 'demo-code-orbit';
let envPromise: Promise<RulesTestEnvironment> | undefined;

function env(): Promise<RulesTestEnvironment> {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error('These tests need the emulators. Run them with npm run test:e2e.');
  const at = host.lastIndexOf(':');
  envPromise ??= initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { host: host.slice(0, at), port: Number(host.slice(at + 1)) },
  });
  return envPromise;
}

/** Runs with the rules turned off. */
export async function admin<T>(fn: (d: Firestore) => Promise<T>): Promise<T> {
  let out!: T;
  await (await env()).withSecurityRulesDisabled(async (c) => {
    out = await fn(c.firestore() as unknown as Firestore);
  });
  return out;
}

export type TestTeacher = { uid: string; name: string; email: string };

/** An approved teacher record, as the owner would make it. */
export async function seedTeacher(t: TestTeacher = { uid: 'teacher-e2e', name: 'Test Teacher', email: 'teacher@example.com' }): Promise<TestTeacher> {
  await admin((d) => setDoc(doc(d, 'teachers', t.uid), {
    name: t.name, email: t.email, approvedAt: Timestamp.now(), approvedBy: 'owner-e2e',
  }));
  return t;
}

export const COURSE: Course = STARTER_COURSES[0]!;
export const BUILT_IN = builtInQuestions(COURSE.id);
export const builtIn = (...ids: string[]): QuestionDef[] =>
  ids.map((id) => {
    const q = BUILT_IN.find((b) => b.id === `builtin-${id}-v1`);
    if (!q) throw new Error(`No built-in question ${id}`);
    return q;
  });

/** A teacher-written question with one correct choice (`4`). */
export function fixedQuestion(id: string, sectionId = 's1', extra: Partial<{ prompt: string; picture: { file: string; alt: string } }> = {}): QuestionDef {
  return {
    kind: 'fixed', id, sectionId, title: `Fixed ${id}`,
    fixed: {
      answerType: 'single', prompt: extra.prompt ?? `What is 2 + 2? (${id})`, explanation: 'Add them.',
      options: [{ id: 'a', text: '4' }, { id: 'b', text: '5' }, { id: 'c', text: '6' }], correctIds: ['a'], accepted: [],
      ...(extra.picture ? { picture: extra.picture } : {}),
    },
  };
}

export type SeedOptions = {
  label?: string;
  questions?: QuestionDef[];
  name?: string;
  status?: 'open' | 'closed';
  timeLimitMinutes?: number;
  opensAt?: Date | null;
  closesAt?: Date | null;
  tryLimit?: 0 | 1 | 2 | 3 | 5;
  shuffle?: boolean;
  showAnswers?: boolean;
  /** Questions drawn for each try (every question if not given). */
  questionsPerTry?: number;
  practiceMode?: boolean;
  /** The link's ranking (on if not given, as for a new quiz). */
  ranking?: boolean;
  /** Replaces the saved question copy, for damaged or unsupported quizzes. */
  contentJson?: (json: string) => string;
  teacherId?: string;
  /** The course the questions come from (the first starter course if not given). */
  course?: Course;
};

/**
 * Saves a quiz link with the rules off, as createQuiz does: the public part, its private question copy
 * (`quizzes/{id}/private/content`) and the summary. Returns the quiz ID.
 */
export async function seedQuiz(o: SeedOptions = {}): Promise<string> {
  const id = makeQuizId(o.label ?? 'e2e-quiz');
  const content = buildContent(o.course ?? COURSE, o.questions ?? [fixedQuestion('f1'), fixedQuestion('f2'), fixedQuestion('f3', 's2')]);
  const json = encodeContent(content);
  const ts = (d: Date | null | undefined) => (d ? Timestamp.fromDate(d) : null);
  const summary = contentSummary(content);
  const q: DocumentData = {
    teacherId: o.teacherId ?? 'teacher-e2e', label: id.slice(0, -17), name: o.name ?? 'Practice quiz', status: o.status ?? 'open',
    createdAt: Timestamp.fromMillis(Date.now() - 86_400_000), contentVersion: 1,
    courseName: content.courseName, sectionTitles: content.sections.map((s) => s.title), ...summary,
    questionsPerTry: o.questionsPerTry ?? summary.questionCount, practiceMode: o.practiceMode ?? false, ranking: o.ranking ?? true,
    timeLimitMinutes: o.timeLimitMinutes ?? 10, opensAt: ts(o.opensAt), closesAt: ts(o.closesAt),
    tryLimit: o.tryLimit ?? 0, shuffle: o.shuffle ?? true, showAnswers: o.showAnswers ?? true,
  };
  await admin(async (d) => {
    await setDoc(doc(d, 'quizzes', id), q);
    await setDoc(doc(d, 'quizzes', id, 'private', 'content'), { contentVersion: 1, contentJson: o.contentJson ? o.contentJson(json) : json });
    await setDoc(doc(d, 'quizSummaries', id), {
      teacherId: q.teacherId, name: q.name, status: q.status, createdAt: q.createdAt, opensAt: q.opensAt, closesAt: q.closesAt,
    });
  });
  return id;
}

export type SavedTryRow = DocumentData & { id: string };

/** Every saved try of a quiz, read with the rules off. */
export async function readTries(quizId: string): Promise<SavedTryRow[]> {
  return admin(async (d) => (await getDocs(collection(d, 'quizzes', quizId, 'attempts'))).docs.map((s) => ({ id: s.id, ...s.data() })));
}

/** Moves a saved try's server start time back, so the server counts as much time used as the page's test clock. */
export async function moveTryStart(quizId: string, tryId: string, msBack: number): Promise<void> {
  await admin(async (d) => {
    const rows = await getDocs(collection(d, 'quizzes', quizId, 'attempts'));
    const row = rows.docs.find((s) => s.id === tryId);
    if (!row) throw new Error(`No try ${tryId}`);
    const started = (row.data().startedAt as Timestamp).toMillis();
    await updateDoc(doc(d, 'quizzes', quizId, 'attempts', tryId), { startedAt: Timestamp.fromMillis(started - msBack) });
  });
}

/** Deletes one try with its built questions, as a teacher's delete does. */
export async function deleteTryAll(quizId: string, tryId: string): Promise<void> {
  await admin(async (d) => {
    await deleteDoc(doc(d, 'quizzes', quizId, 'attempts', tryId, 'private', 'built'));
    await deleteDoc(doc(d, 'quizzes', quizId, 'attempts', tryId));
  });
}

/** A try's questions as the quiz server built them, with their answer keys (only the server and tests read these). */
export async function builtQuestions(quizId: string, tryId: string): Promise<{ questionId: string; valueKey?: string }[]> {
  const b = await readDoc(`quizzes/${quizId}/attempts/${tryId}/private/built`);
  if (!b) throw new Error(`No built try ${tryId}`);
  return (JSON.parse(b.attemptJson as string) as { questions: { questionId: string; valueKey?: string }[] }).questions;
}

/** Deletes a quiz with its tries (and their built questions), question copy and summary, as a teacher's delete does. */
export async function deleteQuizAll(quizId: string): Promise<void> {
  await admin(async (d) => {
    const rows = await getDocs(collection(d, 'quizzes', quizId, 'attempts'));
    for (const r of rows.docs) {
      await deleteDoc(doc(r.ref, 'private', 'built'));
      await deleteDoc(r.ref);
    }
    await deleteDoc(doc(d, 'quizzes', quizId, 'private', 'content'));
    await deleteDoc(doc(d, 'quizSummaries', quizId));
    await deleteDoc(doc(d, 'quizzes', quizId));
  });
}

export async function closeQuiz(quizId: string): Promise<void> {
  await admin(async (d) => {
    await updateDoc(doc(d, 'quizzes', quizId), { status: 'closed' });
    await updateDoc(doc(d, 'quizSummaries', quizId), { status: 'closed' });
  });
}

/**
 * Signs a made-up Google account in on a teacher page (Auth emulator only). It uses the emulator build's
 * window.__testSignIn, so it works once the teacher page loads the sign-in code.
 */
export async function signInAs(page: Page, person: Pick<TestTeacher, 'email'> & Partial<TestTeacher>, path = 'teacher.html'): Promise<TestTeacher> {
  await page.goto(path);
  type WithSignIn = { __testSignIn?: (p: Partial<TestTeacher>) => Promise<TestTeacher> };
  await page.waitForFunction(() => typeof (window as WithSignIn).__testSignIn === 'function');
  // The Auth emulator chooses the user ID, so the real one is returned for seeding records.
  return page.evaluate((p) => (window as WithSignIn).__testSignIn!(p), person);
}

/** The Auth emulator's user ID for an email (the page no longer shows it). */
export async function uidOfEmail(email: string): Promise<string> {
  const res = await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ email: [email] }),
  });
  const uid = ((await res.json()) as { users?: { localId: string }[] }).users?.[0]?.localId;
  if (!uid) throw new Error(`No emulator account for ${email}`);
  return uid;
}

/** Makes this user ID an owner, as the trainer does in the Firebase console. */
export async function seedOwner(uid: string): Promise<void> {
  await admin((d) => setDoc(doc(d, 'owners', uid), { createdAt: Timestamp.now() }));
}

/** One saved document, read with the rules off (undefined if missing). */
export async function readDoc(path: string): Promise<DocumentData | undefined> {
  return admin(async (d) => (await getDoc(doc(d, path))).data());
}

/**
 * A finished try with question results, saved with the rules off as the quiz server saves it. `questionIndexes`
 * (the drawn questions) defaults to the first questionResults.length questions of the quiz.
 */
export async function seedFinishedTry(quizId: string, o: { nickname: string; total: number; questionResults: (0 | 1)[]; questionIndexes?: number[]; finishedAt?: Date; stars?: number; studentId?: string }): Promise<void> {
  const finishedAt = o.finishedAt ?? new Date();
  const key = o.nickname.toLowerCase();
  await admin(async (d) => {
    const q = (await getDoc(doc(d, 'quizzes', quizId))).data();
    if (!q) throw new Error(`No quiz ${quizId}`);
    const ref = doc(collection(d, 'quizzes', quizId, 'attempts'));
    const startedAt = Timestamp.fromMillis(finishedAt.getTime() - 60_000);
    await setDoc(ref, {
      nickname: o.nickname, nicknameKey: key, status: 'finished', startedAt,
      questionCount: q.questionCount, sectionCounts: q.sectionCounts, finishedAt: Timestamp.fromDate(finishedAt),
      totalScore: o.total, sectionScores: {}, secondsUsed: 60, endedBy: 'student', questionResults: o.questionResults,
      questionIndexes: o.questionIndexes ?? o.questionResults.map((_, i) => i),
      ...(o.stars !== undefined ? { stars: o.stars } : {}),
    });
    // The student ID the quiz server would have saved beside this try (teacher-only).
    if (o.studentId !== undefined) {
      await setDoc(doc(d, 'quizzes', quizId, 'attemptIdentities', ref.id), {
        studentId: o.studentId, createdAt: startedAt, expireAt: Timestamp.fromMillis(finishedAt.getTime() + 30 * 24 * 60 * 60 * 1000),
      });
    }
  });
}

/** Made-up players with star totals, saved as finished tries (one per 3 stars), oldest first. The quiz server's trigger builds the ranking from them. */
export async function seedPlayers(quizId: string, players: [nickname: string, stars: number][]): Promise<void> {
  let at = Date.now() - 3_600_000;
  for (const [nickname, stars] of players) {
    for (let left = stars; left > 0; left -= 3) {
      at += 1000;
      await seedFinishedTry(quizId, { nickname, total: 3, questionResults: [1, 1, 1], finishedAt: new Date(at), stars: Math.min(3, left) });
    }
  }
}

/** Waits until the quiz server's ranking for this quiz has this many players. */
export async function waitForBoard(quizId: string, players: number): Promise<void> {
  const until = Date.now() + 30_000;
  for (;;) {
    const b = await readDoc(`quizzes/${quizId}/public/board`);
    if (b && b.players === players) return;
    if (Date.now() > until) throw new Error(`The ranking of ${quizId} has ${JSON.stringify(b?.players)} players, not ${players}.`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** On phones the question numbers fold behind a "Question X of Y" button; opens them when folded. */
export async function openQuestionNav(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: /^Question \d+ of \d+$/ });
  if (await toggle.isVisible().catch(() => false)) await toggle.click();
}

/** Goes to the last question with Next. The Finish quiz button is only shown there. */
export async function goToLastQuestion(page: Page): Promise<void> {
  const next = page.getByRole('button', { name: 'Next' });
  while (await next.isEnabled()) await next.click();
}

/** Goes to the last question, presses Finish quiz and answers Yes in the confirmation. */
export async function finishQuizNow(page: Page): Promise<void> {
  await goToLastQuestion(page);
  await page.getByRole('button', { name: 'Finish quiz' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yes' }).click();
}
