// Helpers for browser tests that use the local emulators (npm run test:e2e). Project demo-code-orbit only,
// with made-up people and data. Seeding and reading use an admin connection with the rules turned off;
// the pages themselves always go through the rules.
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDocs, setDoc, Timestamp, updateDoc, type DocumentData, type Firestore } from 'firebase/firestore';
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
  /** Replaces the saved question copy, for damaged or unsupported quizzes. */
  contentJson?: (json: string) => string;
  teacherId?: string;
  /** The course the questions come from (the first starter course if not given). */
  course?: Course;
};

/** Saves a quiz link and its summary with the rules off. Returns the quiz ID. */
export async function seedQuiz(o: SeedOptions = {}): Promise<string> {
  const id = makeQuizId(o.label ?? 'e2e-quiz');
  const content = buildContent(o.course ?? COURSE, o.questions ?? [fixedQuestion('f1'), fixedQuestion('f2'), fixedQuestion('f3', 's2')]);
  const json = encodeContent(content);
  const ts = (d: Date | null | undefined) => (d ? Timestamp.fromDate(d) : null);
  const q: DocumentData = {
    teacherId: o.teacherId ?? 'teacher-e2e', label: id.slice(0, -17), name: o.name ?? 'Practice quiz', status: o.status ?? 'open',
    createdAt: Timestamp.fromMillis(Date.now() - 86_400_000), contentVersion: 1, contentJson: o.contentJson ? o.contentJson(json) : json,
    ...contentSummary(content), timeLimitMinutes: o.timeLimitMinutes ?? 10, opensAt: ts(o.opensAt), closesAt: ts(o.closesAt),
    tryLimit: o.tryLimit ?? 0, shuffle: o.shuffle ?? true, showAnswers: o.showAnswers ?? true,
  };
  await admin(async (d) => {
    await setDoc(doc(d, 'quizzes', id), q);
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

/** Moves a saved try's server start time back, so a finish after a test clock jump is still allowed. */
export async function moveTryStart(quizId: string, tryId: string, msBack: number): Promise<void> {
  await admin(async (d) => {
    const rows = await getDocs(collection(d, 'quizzes', quizId, 'attempts'));
    const row = rows.docs.find((s) => s.id === tryId);
    if (!row) throw new Error(`No try ${tryId}`);
    const started = (row.data().startedAt as Timestamp).toMillis();
    await updateDoc(doc(d, 'quizzes', quizId, 'attempts', tryId), { startedAt: Timestamp.fromMillis(started - msBack) });
  });
}

/** Marks a saved try as finished on the server, as if an earlier save of the page had reached it. */
export async function finishOnServer(quizId: string, tryId: string): Promise<void> {
  await admin((d) => updateDoc(doc(d, 'quizzes', quizId, 'attempts', tryId), {
    status: 'finished', finishedAt: Timestamp.now(), totalScore: 0, endedBy: 'student', secondsUsed: 1,
  }));
}

/** Deletes a quiz with its tries and summary, as a teacher's delete does. */
export async function deleteQuizAll(quizId: string): Promise<void> {
  await admin(async (d) => {
    const rows = await getDocs(collection(d, 'quizzes', quizId, 'attempts'));
    for (const r of rows.docs) await deleteDoc(r.ref);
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
export async function signInAs(page: Page, person: TestTeacher): Promise<void> {
  await page.goto('teacher.html');
  type WithSignIn = { __testSignIn?: (p: TestTeacher) => Promise<unknown> };
  await page.waitForFunction(() => typeof (window as WithSignIn).__testSignIn === 'function');
  await page.evaluate((p) => (window as WithSignIn).__testSignIn!(p), person);
}
