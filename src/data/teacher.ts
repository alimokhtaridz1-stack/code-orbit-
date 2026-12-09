// What teacher pages save and load. Every function works only for an approved teacher (the rules check it).
import {
  collection, deleteDoc, doc, documentId, getCountFromServer, getDocFromServer, getDocsFromServer, limit, orderBy, query,
  serverTimestamp, setDoc, startAfter, Timestamp, updateDoc, where, writeBatch, type DocumentData, type DocumentSnapshot,
  type FieldValue, type Query, type QueryConstraint,
} from 'firebase/firestore';
import { conceptOf } from '../quiz/concepts';
import { buildContent, contentSummary, encodeContent, type QuestionDef } from '../quiz/content';
import { STARTER_COURSES, type Course } from '../quiz/courses';
import { cleanNickname } from '../quiz/nickname';
import { makeQuizId, QUIZ_ID_PATTERN } from '../quiz/quizId';
import { defaultQuestionsPerTry, TRY_LIMITS, validateSettings, type QuizSettings } from '../quiz/settings';
import { isStoredStudentId } from '../quiz/studentId';
import { isSafeId, LIMITS, normalizeQuestion, textLength, validateCourse, validateQuestion } from '../quiz/validate';
import { authorName, unsupportedQuestion, type UnsupportedQuestion } from './bank';
import type { DashboardQuiz } from './dashboard';
import { AppError, guard, toAppError } from './errors';
import { addStarterCourses } from './starterCourses';
import { firestore, randomHexId } from './firebase';
import { parseAttempt, parsePublicQuiz, parseQuiz, parseSummary, type PublicQuiz, type Quiz, type QuizSummary } from './quizDoc';
import { historyWindow, loadAllPages, nicknameHistorySummary, type NicknameHistorySummary } from './results';
import { studentIdHistorySummary, type StudentIdHistorySummary } from './studentIds';
import type { AttemptRecord, QuestionDoc, QuizContentDoc, QuizDoc, QuizStatus, QuizSummaryDoc } from './schema';

export type { PublicQuiz, Quiz, QuizSummary } from './quizDoc';
/** A saved question. `teacherName` is its author's Google name, shown to every teacher. */
export type SavedQuestion = { id: string; teacherId: string; teacherName: string; courseId: string; question: QuestionDef };
/** The settings a teacher can change after creating a quiz. */
export type QuizPatch = Partial<{ name: string; status: QuizStatus; practiceMode: boolean; ranking: boolean } & Pick<QuizSettings, 'tryLimit' | 'shuffle' | 'showAnswers'>>;
export type Progress = (done: number, total: number) => void | Promise<void>;

/** Tries per loaded group, and the most a dashboard reads before it stops. */
export const TRY_GROUP = 500;
export const TRY_STOP = 2000;
/** Writes per batch for large deletes and merges. */
export const CHANGE_GROUP = 200;

type Ts = FieldValue | Timestamp;
const db = () => firestore();
const invalid = (message: string) => new AppError('invalid', message);

/**
 * createQuiz found a different quiz already saved under the ID. Nothing was overwritten.
 * `mine` is true when that quiz is this teacher's own: an earlier save worked but its reply was lost, and the form
 * changed since. The page then keeps that link and makes no second one. Otherwise the page makes a new code once
 * (newQuizId) and tries again. (Only the teacher can read a quiz's private copy, so in practice `mine` is true.)
 * A clash with another teacher's quiz cannot be told apart from missing access: it gives `denied`.
 * That needs the same label and one of 31^16 codes, so it is not expected to happen.
 */
export class IdTakenError extends AppError {
  readonly mine: boolean;
  constructor(mine: boolean) {
    super('invalid', 'A different quiz already uses this link code. Create the link again.');
    this.name = 'IdTakenError';
    this.mine = mine;
  }
}

/** The most courses listCourses reads. Courses are owner-made (a handful), so this is a safety bound. */
export const COURSE_LIMIT = 500;

/**
 * Courses, in ID order. Pages offer only active ones for new quizzes and questions. At most
 * COURSE_LIMIT courses are read: if there were ever more, only the first COURSE_LIMIT in ID order
 * would be offered, and the rest would be missing from the pickers. Courses are made by the site
 * owner and number a handful, so the cap is a bound on reads, not an expected limit.
 */
export async function listCourses(o: { unsavedStarters?: boolean } = {}): Promise<Course[]> {
  const snap = await guard(getDocsFromServer(query(collection(db(), 'courses'), orderBy(documentId()), limit(COURSE_LIMIT))));
  const out: Course[] = [];
  for (const s of snap.docs) {
    const d = s.data();
    const course: Course = { id: s.id, name: d.name, active: d.active, sections: Array.isArray(d.sections) ? d.sections.map((x: DocumentData) => ({ id: x.id, title: x.title })) : [] };
    if (validateCourse(course).length === 0) out.push(course);
  }
  // A starter course from the code that is not saved yet (the server adds it when a teacher opens the pages, and
  // daily) is still offered, so a link for it can be made at once. A saved course always wins, even if turned off.
  // The owner's Courses page passes unsavedStarters: false, so it shows only what is saved.
  if (o.unsavedStarters !== false && snap.size < COURSE_LIMIT) {
    const saved = new Set(snap.docs.map((s) => s.id));
    for (const c of STARTER_COURSES) if (!saved.has(c.id)) out.push({ ...c, sections: c.sections.map((s) => ({ ...s })) });
    out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  return out;
}

/**
 * The shared bank: every teacher's saved questions, last changed first, with the author's ID and name (the
 * caller works out which are the signed-in teacher's). A saved question that is no longer valid is left out.
 * An older question saved without a name gets "A teacher". See bank.ts to group them by course and section.
 */
export async function listBank(): Promise<SavedQuestion[]> {
  return (await loadBank()).questions;
}

/**
 * The bank as listBank gives it, plus the questions of a type or type version this site does not have (saved by
 * a newer version of the site), which the link picker shows with a warning. Other broken questions are left out.
 */
/** Saved questions read per bank page. The bank is shared by every teacher, so it is read in pages. */
export const BANK_PAGE = 200;

export async function loadBank(): Promise<{ questions: SavedQuestion[]; unsupported: UnsupportedQuestion[] }> {
  const docs = await loadAllPages(async (cursor) => {
    const parts: QueryConstraint[] = [orderBy('updatedAt', 'desc')];
    if (cursor !== undefined) parts.push(startAfter(cursor as DocumentSnapshot));
    parts.push(limit(BANK_PAGE));
    const snap = await guard(getDocsFromServer(query(collection(db(), 'questions'), ...parts)));
    const last = snap.docs.at(-1);
    return { items: snap.docs, next: snap.size >= BANK_PAGE && last ? last : undefined };
  });
  const questions: SavedQuestion[] = [];
  const unsupported: UnsupportedQuestion[] = [];
  for (const s of docs) {
    const d = s.data();
    let question: unknown;
    try { question = JSON.parse(d.contentJson); } catch { continue; }
    const head = typeof question === 'object' && question !== null ? question as { id?: unknown; sectionId?: unknown } : {};
    if (head.id !== s.id || head.sectionId !== d.sectionId || typeof d.courseId !== 'string') continue;
    const who = { id: s.id, teacherId: d.teacherId, teacherName: authorName(d.teacherName), courseId: d.courseId };
    const newer = typeof d.contentVersion === 'number' && d.contentVersion > 1;
    if (newer || validateQuestion(question).length > 0) {
      const title = newer && typeof (question as { title?: unknown }).title === 'string'
        ? { title: ((question as { title: string }).title).trim() } : unsupportedQuestion(question);
      if (title && title.title !== '') unsupported.push({ ...who, sectionId: d.sectionId, title: title.title });
      continue;
    }
    questions.push({ ...who, question: normalizeQuestion(question as QuestionDef) });
  }
  return { questions, unsupported };
}

/**
 * Saves a new or changed question. A change keeps the created time. The change is sent only after the
 * create was refused (never because the first save is slow).
 */
export async function saveQuestion(q: SavedQuestion): Promise<void> {
  try {
    await saveQuestionOnce(q);
  } catch (e) {
    // A starter course that is not saved yet (listCourses offers it): the rules need the course, so the server
    // adds the missing starter courses, and the save is tried once more.
    if (!(e instanceof AppError) || e.kind !== 'denied' || !STARTER_COURSES.some((c) => c.id === q.courseId)) throw e;
    if (!(await addStarterCourses())) throw e;
    await saveQuestionOnce(q);
  }
}

async function saveQuestionOnce(q: SavedQuestion): Promise<void> {
  const errors = validateQuestion(q.question);
  if (errors.length > 0) throw invalid(`The question is not valid. ${errors[0]!.message}`);
  if (!isSafeId(q.id) || q.question.id !== q.id) throw invalid('The question ID is not valid.');
  if (!isSafeId(q.courseId)) throw invalid('The course ID is not valid.');
  const def = normalizeQuestion(q.question);
  const json = JSON.stringify(def);
  if (json.length > 50_000) throw invalid('The question is too long to save.');
  const ref = doc(db(), 'questions', q.id);
  // The author's current Google name, refreshed on every save.
  const fields = { teacherId: q.teacherId, teacherName: authorName(q.teacherName), courseId: q.courseId, sectionId: def.sectionId, contentVersion: 1 as const, contentJson: json, updatedAt: serverTimestamp() };
  const created: QuestionDoc<Ts> = { ...fields, createdAt: serverTimestamp() };
  try {
    // A new question. The rules refuse this for a question that already exists (its created time cannot change),
    // and reading a question ID that does not exist yet tells nothing new, so the create is tried first.
    // Another teacher's question is refused both ways: only its author can change it.
    await setDoc(ref, created);
  } catch (e) {
    const err = toAppError(e);
    if (err.kind !== 'denied') throw err;
    // An existing question: change it and keep its created time.
    await guard(updateDoc(ref, fields));
  }
}

/** A new random question ID: 32 lowercase hexadecimal characters. */
export const newQuestionId = (): string => randomHexId();

export function deleteQuestion(id: string): Promise<void> {
  return guard(deleteDoc(doc(db(), 'questions', id)));
}

/** A new random quiz ID for this label. Make it once, before the first Create click, so a repeat makes no second quiz. */
export function newQuizId(label: string): string {
  try {
    return makeQuizId(label);
  } catch {
    throw invalid('The link label is not valid.');
  }
}

const tsOrNull = (ms: number | null): Timestamp | null => (ms === null ? null : Timestamp.fromMillis(ms));
const cleanName = (name: string): string => {
  const n = typeof name === 'string' ? name.trim() : '';
  if (textLength(n) < 1 || textLength(n) > LIMITS.titleLength) throw invalid(`The quiz name must have 1-${LIMITS.titleLength} characters.`);
  return n;
};

/** The private question copy of a quiz. Only its teacher (and the quiz server) can read it. */
const contentDoc = (quizId: string) => doc(db(), 'quizzes', quizId, 'private', 'content');

/**
 * Saves a fixed copy of the questions as a new quiz link in one batch: the public part (`quizzes/{id}`, no
 * questions), the private question copy (`quizzes/{id}/private/content`) and the summary.
 * Calling it again with the same ID makes no second quiz: it succeeds only if the saved quiz matches.
 */
export async function createQuiz(
  id: string, uid: string, name: string, label: string, course: Course, questions: QuestionDef[], settings: QuizSettings,
): Promise<void> {
  const cleanedName = cleanName(name);
  if (!QUIZ_ID_PATTERN.test(id) || id.slice(0, -17) !== label || id[label.length] !== '-') throw invalid('The link ID does not match its label.');
  const settingErrors = validateSettings(settings, Date.now());
  if (settingErrors.length > 0) throw invalid(settingErrors[0]!.message);
  let contentJson: string;
  let summary: ReturnType<typeof contentSummary>;
  let titles: { courseName: string; sectionTitles: string[] };
  try {
    const content = buildContent(course, questions);
    contentJson = encodeContent(content);
    summary = contentSummary(content);
    titles = { courseName: content.courseName, sectionTitles: content.sections.map((s) => s.title) };
  } catch (e) {
    throw new AppError('invalid', e instanceof Error ? e.message : 'The quiz is not valid.', { cause: e });
  }
  const perTry = settings.questionsPerTry ?? defaultQuestionsPerTry(summary.questionCount);
  if (!Number.isInteger(perTry) || perTry < 1 || perTry > summary.questionCount) {
    throw invalid(`Questions per try must be a whole number from 1 to ${summary.questionCount}.`);
  }
  const practiceMode = settings.practiceMode ?? false;
  if (typeof practiceMode !== 'boolean') throw invalid('Practice mode must be on or off.');
  const ranking = settings.ranking ?? true;
  if (typeof ranking !== 'boolean') throw invalid('Ranking must be on or off.');
  const opensAt = tsOrNull(settings.opensAt);
  const closesAt = tsOrNull(settings.closesAt);
  const quiz: QuizDoc<Ts> = {
    teacherId: uid, label, name: cleanedName, status: 'open', createdAt: serverTimestamp(), contentVersion: 1,
    ...titles, ...summary, questionsPerTry: perTry, practiceMode, ranking, timeLimitMinutes: settings.timeLimitMinutes, opensAt, closesAt,
    tryLimit: settings.tryLimit, shuffle: settings.shuffle, showAnswers: settings.showAnswers,
  };
  const privateCopy: QuizContentDoc = { contentVersion: 1, contentJson };
  const sum: QuizSummaryDoc<Ts> = { teacherId: uid, name: cleanedName, status: 'open', createdAt: serverTimestamp(), opensAt, closesAt };
  const b = writeBatch(db());
  b.set(doc(db(), 'quizzes', id), quiz);
  b.set(contentDoc(id), privateCopy);
  b.set(doc(db(), 'quizSummaries', id), sum);
  try {
    await b.commit();
    return;
  } catch (e) {
    const first = toAppError(e);
    if (first.kind !== 'denied') throw first;
    // Already saved (a repeated click or a lost reply)? Then it must match exactly.
    let saved: DocumentSnapshot;
    let savedCopy: DocumentSnapshot;
    try {
      saved = await getDocFromServer(doc(db(), 'quizzes', id));
      savedCopy = await getDocFromServer(contentDoc(id));
    } catch {
      throw first;
    }
    const d = saved.data();
    if (!d) throw first;
    const same = d.teacherId === uid && d.label === label && d.name === cleanedName && savedCopy.get('contentJson') === contentJson
      && d.questionsPerTry === perTry && d.practiceMode === practiceMode && d.ranking === ranking
      && d.timeLimitMinutes === settings.timeLimitMinutes && d.tryLimit === settings.tryLimit
      && d.shuffle === settings.shuffle && d.showAnswers === settings.showAnswers
      && (d.opensAt?.toMillis?.() ?? null) === settings.opensAt && (d.closesAt?.toMillis?.() ?? null) === settings.closesAt;
    if (!same) throw new IdTakenError(d.teacherId === uid);
  }
}

/** Quiz summaries read per page when listing a teacher's links. */
export const QUIZ_PAGE = 100;

/** The teacher's quiz summaries, newest first, read in bounded pages (teacherId + createdAt index). */
export async function listQuizzes(uid: string): Promise<QuizSummary[]> {
  const docs = await loadAllPages(async (cursor) => {
    const parts: QueryConstraint[] = [where('teacherId', '==', uid), orderBy('createdAt', 'desc')];
    if (cursor !== undefined) parts.push(startAfter(cursor as DocumentSnapshot));
    parts.push(limit(QUIZ_PAGE));
    const snap = await guard(getDocsFromServer(query(collection(db(), 'quizSummaries'), ...parts)));
    const last = snap.docs.at(-1);
    return { items: snap.docs, next: snap.size >= QUIZ_PAGE && last ? last : undefined };
  });
  return docs.map((s) => parseSummary(s.id, s.data()));
}

/** The public part of one of the teacher's quizzes (its settings), without the question copy. */
export async function getPublicQuiz(id: string): Promise<PublicQuiz> {
  const snap = await guard(getDocFromServer(doc(db(), 'quizzes', id)));
  if (!snap.exists()) throw new AppError('unavailable');
  return parsePublicQuiz(id, snap.data());
}

/** One of the teacher's quizzes, open or closed, with its private question copy, checked against each other. */
export async function getQuiz(id: string): Promise<Quiz> {
  const snap = await guard(getDocFromServer(doc(db(), 'quizzes', id)));
  if (!snap.exists()) throw new AppError('unavailable');
  const copy = await guard(getDocFromServer(contentDoc(id)));
  return parseQuiz(id, snap.data(), copy.data());
}

/** Changes name, status, try limit, shuffle, show answers, practice mode or ranking, and the summary, in one batch. */
export async function updateQuizSettings(id: string, patch: QuizPatch): Promise<void> {
  const allowed = ['name', 'status', 'tryLimit', 'shuffle', 'showAnswers', 'practiceMode', 'ranking'];
  const keys = Object.keys(patch);
  if (keys.length === 0) return;
  if (keys.some((k) => !allowed.includes(k))) throw invalid('Only the name, status, try limit, shuffle, show answers, practice mode and ranking can change.');
  const quiz: Record<string, unknown> = {};
  const summary: Record<string, unknown> = {};
  if ('name' in patch) quiz.name = summary.name = cleanName(patch.name!);
  if ('status' in patch) {
    if (patch.status !== 'open' && patch.status !== 'closed') throw invalid('The status must be open or closed.');
    quiz.status = summary.status = patch.status;
  }
  if ('tryLimit' in patch) {
    if (!TRY_LIMITS.includes(patch.tryLimit!)) throw invalid('Try limit must be unlimited, 1, 2, 3 or 5.');
    quiz.tryLimit = patch.tryLimit;
  }
  for (const k of ['shuffle', 'showAnswers', 'practiceMode', 'ranking'] as const) {
    if (k in patch) {
      if (typeof patch[k] !== 'boolean') throw invalid(`${k} must be on or off.`);
      quiz[k] = patch[k];
    }
  }
  const b = writeBatch(db());
  b.update(doc(db(), 'quizzes', id), quiz);
  if (Object.keys(summary).length > 0) b.update(doc(db(), 'quizSummaries', id), summary);
  await guard(b.commit());
}

export const renameQuiz = (id: string, name: string): Promise<void> => updateQuizSettings(id, { name });
export const setQuizStatus = (id: string, status: QuizStatus): Promise<void> => updateQuizSettings(id, { status });

const attempts = (quizId: string) => collection(db(), 'quizzes', quizId, 'attempts');
/** The quiz server's built questions of a try. Deleted with the try. */
const builtDoc = (quizId: string, tryId: string) => doc(db(), 'quizzes', quizId, 'attempts', tryId, 'private', 'built');
/** Deletes a try and its built questions in the batch. */
const deleteTryIn = (b: ReturnType<typeof writeBatch>, s: DocumentSnapshot) => {
  b.delete(builtDoc(s.ref.parent.parent!.id, s.id));
  b.delete(s.ref);
};

// ---- Student IDs (round 3): `attemptIdentities/{tryId}`, written only by the quiz server ----

/** The optional class name / student ID of each try. Only the quiz's teacher can read these (firestore.rules). */
const identities = (quizId: string) => collection(db(), 'quizzes', quizId, 'attemptIdentities');

/**
 * Identity deletes per batch. The rules check each deleted ID's try is gone, and Firestore allows
 * only 20 such document checks in one batch request, so identity deletes go in small batches
 * even though a batch could hold 500 writes.
 */
const IDENTITY_DELETE_GROUP = 10;

/**
 * Deletes the student IDs of the given tries by try ID, in batches of 10. The tries must already
 * be gone: the rules allow the delete only then. A try that never had an ID deletes nothing. This
 * reads nothing, so deleting a nickname never scans other students' IDs.
 */
async function deleteIdentities(quizId: string, tryIds: readonly string[]): Promise<void> {
  for (let at = 0; at < tryIds.length; at += IDENTITY_DELETE_GROUP) {
    const b = writeBatch(db());
    for (const id of tryIds.slice(at, at + IDENTITY_DELETE_GROUP)) b.delete(doc(db(), 'quizzes', quizId, 'attemptIdentities', id));
    await guard(b.commit());
  }
}

/**
 * Deletes every student ID whose try is gone. This full sweep runs only when a quiz is deleted:
 * deleting one nickname removes exactly its own tries' IDs by try ID (deleteNickname), so the
 * sweep here is the backstop for IDs left behind by an interrupted delete. Reads one page of IDs
 * at a time and checks each try, so it never deletes the ID of a try that still exists (the rules
 * refuse that too). Safe to call again after a stop.
 */
async function deleteOrphanIdentities(quizId: string): Promise<void> {
  let after: string | undefined;
  for (;;) {
    const parts: QueryConstraint[] = [orderBy(documentId())];
    if (after !== undefined) parts.push(startAfter(after));
    parts.push(limit(CHANGE_GROUP));
    const snap = await guard(getDocsFromServer(query(identities(quizId), ...parts)));
    if (snap.empty) return;
    const orphans: string[] = [];
    for (const s of snap.docs) {
      const t = await guard(getDocFromServer(doc(db(), 'quizzes', quizId, 'attempts', s.id)));
      if (!t.exists()) orphans.push(s.id);
    }
    await deleteIdentities(quizId, orphans);
    after = snap.docs.at(-1)!.id;
    if (snap.size < CHANGE_GROUP) return;
  }
}

/**
 * Deletes a quiz with all its tries (each with its built questions). Closes it first, deletes tries in groups of
 * 200, then deletes the quiz, its question copy and its summary only after a final check finds no tries left. If it stops partway, the quiz stays closed and
 * calling it again continues. `onClosed()` runs once the quiz is closed, so the page can say whether it is.
 * `onProgress(deleted, total)` runs after each group.
 * If the quiz is already gone (for example the reply to the final delete was lost), it reports success.
 * `uid` is the signed-in teacher: it is needed to check that, because a teacher cannot read a missing quiz.
 */
export async function deleteQuiz(id: string, uid: string, onProgress: Progress, onClosed: () => void = () => undefined): Promise<void> {
  try {
    await setQuizStatus(id, 'closed');
    onClosed();
  } catch (e) {
    const err = toAppError(e);
    if (err.kind !== 'denied' && err.kind !== 'unavailable') throw err;
    // An open quiz can be read by anyone: if it is there, it was not ours to delete.
    const there = await getDocFromServer(doc(db(), 'quizzes', id)).then((d) => d.exists(), () => false);
    if (there) throw err;
    // The quiz and its summary are always deleted together, so no summary of this teacher means it is gone.
    // (Another teacher's closed quiz also has neither; the page only offers the teacher's own quizzes.)
    // (The rules refuse a query that also filters on the document ID, so this reads the teacher's summaries, in pages.)
    const mine = await listQuizzes(uid);
    if (!mine.some((d) => d.id === id)) {
      await onProgress(0, 0);
      return;
    }
    throw err;
  }
  // Tries first, then the student IDs left without tries, until a pass finds no tries left.
  for (;;) {
    const deleted = await changeAll(query(attempts(id)), onProgress, deleteTryIn);
    await deleteOrphanIdentities(id);
    if (deleted === 0) break;
  }
  const b = writeBatch(db());
  b.delete(contentDoc(id));
  b.delete(doc(db(), 'quizzes', id));
  b.delete(doc(db(), 'quizSummaries', id));
  await guard(b.commit());
}

/**
 * Applies `change` to every try `q` finds, in groups of 200, loading the remaining tries again for each group,
 * until a final load finds nothing. `onGroup` runs after each group's batch commits, with that
 * group's try IDs, so a caller can follow up on exactly the tries that were changed.
 */
async function changeAll(
  q: Query, onProgress: Progress,
  change: (b: ReturnType<typeof writeBatch>, s: DocumentSnapshot) => void,
  onGroup: (tryIds: string[]) => void = () => undefined,
): Promise<number> {
  const total = (await guard(getCountFromServer(q))).data().count;
  let done = 0;
  for (;;) {
    const snap = await guard(getDocsFromServer(query(q, limit(CHANGE_GROUP))));
    if (snap.empty) return done;
    const b = writeBatch(db());
    for (const s of snap.docs) change(b, s);
    await guard(b.commit());
    onGroup(snap.docs.map((s) => s.id));
    done += snap.size;
    await onProgress(done, Math.max(total, done));
  }
}

/**
 * One group of up to `size` (at most 500) tries, ordered by start time then ID. Pass the returned `next` to get the following
 * group; `next` is undefined when there are no more.
 */
export async function loadTries(quizId: string, after?: unknown, size: number = TRY_GROUP): Promise<{ records: AttemptRecord[]; next?: unknown }> {
  if (!Number.isInteger(size) || size < 1 || size > TRY_GROUP) throw invalid(`A group has 1-${TRY_GROUP} tries.`);
  const parts: QueryConstraint[] = [orderBy('startedAt'), orderBy(documentId())];
  if (after !== undefined) {
    const a = after as { startedAt: Timestamp; id: string };
    if (!(a.startedAt instanceof Timestamp) || typeof a.id !== 'string') throw invalid('The results position is not valid.');
    parts.push(startAfter(a.startedAt, a.id));
  }
  parts.push(limit(size));
  const snap = await guard(getDocsFromServer(query(attempts(quizId), ...parts)));
  const records = snap.docs.map((s) => parseAttempt(s.id, s.data()));
  const last = snap.docs.at(-1);
  if (snap.size < size || !last) return { records };
  return { records, next: { startedAt: last.get('startedAt') as Timestamp, id: last.id } };
}

/** Tries read per link for the cross-quiz nickname history, and the most other links checked. */
export const HISTORY_PER_QUIZ = 20;
export const HISTORY_QUIZ_SCAN = 50;

/** One other link where the same nickname has tries. The same nickname may not be the same student. */
export type NicknameHistoryEntry = NicknameHistorySummary & {
  quizId: string; quizName: string; status: QuizStatus;
  /** True when only the HISTORY_PER_QUIZ most recent tries were read. */
  truncated: boolean;
};

/**
 * The same nickname's tries on the teacher's other links, newest links first. Bounded: at most
 * HISTORY_QUIZ_SCAN other links are checked (one indexed query each, nicknameKey + startedAt), and at
 * most HISTORY_PER_QUIZ + 1 tries are read per link — the extra try only proves there are more, so a
 * link with exactly HISTORY_PER_QUIZ tries is complete, not truncated. `scanned` and `totalOthers`
 * say how much was checked, so the page can be honest when a teacher has more links than the scan covers.
 */
export async function loadNicknameHistory(
  uid: string, nicknameKey: string, excludeQuizId: string,
): Promise<{ entries: NicknameHistoryEntry[]; scanned: number; totalOthers: number }> {
  const summaries = await listQuizzes(uid);
  const others = summaries.filter((s) => s.id !== excludeQuizId);
  const scanned = others.slice(0, HISTORY_QUIZ_SCAN);
  const entries: NicknameHistoryEntry[] = [];
  for (const s of scanned) {
    const q = query(attempts(s.id), where('nicknameKey', '==', nicknameKey), orderBy('startedAt', 'desc'), limit(HISTORY_PER_QUIZ + 1));
    const snap = await guard(getDocsFromServer(q));
    if (snap.empty) continue;
    const { window, truncated } = historyWindow(snap.docs.map((d) => parseAttempt(d.id, d.data())), HISTORY_PER_QUIZ);
    entries.push({
      quizId: s.id, quizName: s.name, status: s.status,
      truncated,
      ...nicknameHistorySummary(window),
    });
  }
  entries.sort((a, b) => b.lastActive - a.lastActive || (a.quizId < b.quizId ? -1 : 1));
  return { entries, scanned: scanned.length, totalOthers: others.length };
}

/** Most try IDs one identity query asks for: Firestore allows at most 30 values in an `in` query. */
const IDENTITY_QUERY_GROUP = 30;

/**
 * The student IDs of the given tries, by try ID. Only the quiz's teacher can read them. The IDs are
 * fetched by try ID in groups of 30, so a Results load reads at most one identity document per try
 * it shows, never the whole collection. A try with no ID, and a saved ID that is not valid stored
 * text, are simply absent (the quiz server only writes valid ones). A failed fetch fails the load:
 * results are never shown or downloaded quietly missing their IDs.
 */
export async function loadStudentIds(quizId: string, tryIds: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const wanted = [...new Set(tryIds)];
  for (let at = 0; at < wanted.length; at += IDENTITY_QUERY_GROUP) {
    const snap = await guard(getDocsFromServer(query(identities(quizId), where(documentId(), 'in', wanted.slice(at, at + IDENTITY_QUERY_GROUP)))));
    for (const s of snap.docs) {
      const v: unknown = s.data().studentId;
      if (isStoredStudentId(v)) out.set(s.id, v);
    }
  }
  return out;
}

/** One other link where a student ID was used, with the nicknames used there. */
export type StudentIdHistoryEntry = StudentIdHistorySummary & {
  quizId: string; quizName: string; status: QuizStatus;
  /** The student ID that matched (a nickname can carry two). */
  studentId: string;
  /** True when only the HISTORY_PER_QUIZ most recent matched tries were read. */
  truncated: boolean;
};

/**
 * Tries carrying any of these student IDs on the teacher's other links, newest links first. Bounded
 * like the nickname history: at most HISTORY_QUIZ_SCAN other links are checked, and at most
 * HISTORY_PER_QUIZ + 1 matched tries are read per link and student ID, newest first (an identity's
 * createdAt is its try's start time; the query needs the attemptIdentities studentId + createdAt
 * composite index in firestore.indexes.json). Only the teacher's own links are queried, and the
 * rules allow identity reads only to that link's teacher, so no other teacher's IDs can appear.
 * `scanned` and `totalOthers` say how many links were checked; `idsSearched` and `totalIds` say how
 * many of the nickname's student IDs were searched (at most IDENTITY_QUERY_GROUP).
 */
export async function loadStudentIdHistory(
  uid: string, studentIds: readonly string[], excludeQuizId: string,
): Promise<{ entries: StudentIdHistoryEntry[]; scanned: number; totalOthers: number; idsSearched: number; totalIds: number }> {
  const distinct = [...new Set(studentIds)];
  const ids = distinct.slice(0, IDENTITY_QUERY_GROUP);
  if (ids.length === 0) return { entries: [], scanned: 0, totalOthers: 0, idsSearched: 0, totalIds: 0 };
  const summaries = await listQuizzes(uid);
  const others = summaries.filter((s) => s.id !== excludeQuizId);
  const scanned = others.slice(0, HISTORY_QUIZ_SCAN);
  const entries: StudentIdHistoryEntry[] = [];
  for (const s of scanned) {
    // One query per student ID, so a busy ID can never crowd another ID's matches out of the cap.
    const byId = new Map<string, string[]>();
    for (const studentId of ids) {
      const idSnap = await guard(getDocsFromServer(query(identities(s.id), where('studentId', '==', studentId), orderBy('createdAt', 'desc'), limit(HISTORY_PER_QUIZ + 1))));
      const list = idSnap.docs.map((d) => d.id);
      if (list.length > 0) byId.set(studentId, list);
    }
    if (byId.size === 0) continue;
    const tryIds = [...byId.values()].flat();
    const snap = await guard(getDocsFromServer(query(attempts(s.id), where(documentId(), 'in', tryIds))));
    const records = new Map(snap.docs.map((d) => [d.id, parseAttempt(d.id, d.data())]));
    for (const [studentId, matched] of byId) {
      const found = matched.map((id) => records.get(id)).filter((r): r is AttemptRecord => r !== undefined)
        .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
      if (found.length === 0) continue;
      const { window, truncated: windowTruncated } = historyWindow(found, HISTORY_PER_QUIZ);
      entries.push({
        quizId: s.id, quizName: s.name, status: s.status, studentId,
        // More identities than the window proves older tries exist, even if some identities'
        // tries are gone (an interrupted delete) and the window itself came back short.
        truncated: windowTruncated || matched.length > HISTORY_PER_QUIZ,
        ...studentIdHistorySummary(window),
      });
    }
  }
  entries.sort((a, b) => b.lastActive - a.lastActive
    || (a.quizId < b.quizId ? -1 : a.quizId > b.quizId ? 1 : 0)
    || (a.studentId < b.studentId ? -1 : a.studentId > b.studentId ? 1 : 0));
  return { entries, scanned: scanned.length, totalOthers: others.length, idsSearched: ids.length, totalIds: distinct.length };
}

/** Deletes one try with its built questions and its student ID, in one batch. */
export function deleteTry(quizId: string, id: string): Promise<void> {
  const b = writeBatch(db());
  b.delete(builtDoc(quizId, id));
  b.delete(doc(db(), 'quizzes', quizId, 'attempts', id));
  b.delete(doc(db(), 'quizzes', quizId, 'attemptIdentities', id));
  return guard(b.commit());
}

/** Moves every try of one nickname key in this quiz to another nickname. Cannot be undone. */
export async function mergeNickname(quizId: string, fromKey: string, to: { nickname: string; key: string }, onProgress: Progress): Promise<void> {
  const clean = cleanNickname(to.nickname);
  if (!clean.ok || clean.nickname !== to.nickname || clean.key !== to.key) throw invalid(clean.ok ? 'The nickname is not valid.' : clean.message);
  if (fromKey === to.key) throw invalid('Choose a different nickname to merge into.');
  await changeAll(query(attempts(quizId), where('nicknameKey', '==', fromKey)), onProgress,
    (b, s) => b.update(s.ref, { nickname: clean.nickname, nicknameKey: clean.key }));
}

/**
 * Deletes every try of one nickname key in this quiz, each with its built questions, and then
 * exactly those tries' student IDs. The ID deletes are follow-up batches: a changeAll batch holds
 * 200 tries and their built questions (400 writes), so adding 200 ID deletes would pass the
 * 500-write batch limit, and the rules' per-batch document checks keep the ID batches small
 * anyway (see IDENTITY_DELETE_GROUP). If deleting the tries stops partway, the IDs of the tries
 * already gone are still deleted before the error is reported, and calling this again finishes
 * the rest. An ID whose try was deleted by an earlier, separate stop is not swept here; the
 * quiz-deletion sweep and the 30-day cleanup remove it.
 */
export async function deleteNickname(quizId: string, key: string, onProgress: Progress): Promise<void> {
  const deletedIds: string[] = [];
  let stopped: unknown;
  try {
    await changeAll(query(attempts(quizId), where('nicknameKey', '==', key)), onProgress, deleteTryIn,
      (tryIds) => { deletedIds.push(...tryIds); });
  } catch (e) {
    stopped = e;
  }
  await deleteIdentities(quizId, deletedIds);
  if (stopped) throw stopped;
}

/** Latest finished tries read per open link for Home's recent activity. */
export const RECENT_PER_QUIZ = 10;

/**
 * A link's latest finished tries, newest first: one bounded query on the status + finishedAt index.
 * At most `max` (10 by default) tries are read, however many the link has.
 */
export async function loadRecentFinished(quizId: string, max: number = RECENT_PER_QUIZ): Promise<AttemptRecord[]> {
  if (!Number.isInteger(max) || max < 1 || max > 100) throw invalid('Recent tries: 1-100.');
  const q = query(attempts(quizId), where('status', '==', 'finished'), orderBy('finishedAt', 'desc'), limit(max));
  const snap = await guard(getDocsFromServer(q));
  return snap.docs.map((s) => parseAttempt(s.id, s.data()));
}

/**
 * The teacher's quizzes for the Home page, newest first. Open quizzes include their question titles (in saved
 * order) and tries loaded in groups of 500, at most TRY_STOP (2,000) tries across all links; a link the cap
 * stops is marked incomplete. Recent activity stays exact either way: a link whose tries loaded completely
 * needs no extra query (its latest finished tries are among them), while a capped link gets one bounded
 * latest-finished query of at most RECENT_PER_QUIZ tries. Total try reads are therefore at most TRY_STOP
 * plus RECENT_PER_QUIZ per capped open link. An open quiz whose saved data is not valid is marked
 * incomplete and skipped. Closed quizzes have no tries here.
 */
export async function loadDashboard(teacherUid: string): Promise<DashboardQuiz[]> {
  const summaries = await listQuizzes(teacherUid);
  const out: DashboardQuiz[] = [];
  let loaded = 0;
  for (const s of summaries) {
    const open = s.status === 'open';
    const item: DashboardQuiz = {
      id: s.id, name: s.name, open, questionTitles: [], questionConcepts: [], tries: [], complete: true,
      closesAt: s.closesAt?.getTime() ?? null, createdAt: s.createdAt.getTime(),
    };
    out.push(item);
    if (!open) continue;
    let quiz: Quiz;
    try {
      quiz = await getQuiz(s.id);
    } catch (e) {
      // One quiz with saved data that is not valid does not stop the page; it is shown as incomplete.
      if (e instanceof AppError && e.kind === 'invalid') { item.complete = false; continue; }
      throw e;
    }
    item.questionTitles = quiz.content.sections.flatMap((sec) => sec.questions.map((q) => q.title));
    item.questionConcepts = quiz.content.sections.flatMap((sec) =>
      sec.questions.map((q) => conceptOf(q.kind === 'generated' ? q.templateId : undefined)));
    if (loaded >= TRY_STOP) {
      item.complete = false;
      item.recentFinished = await loadRecentFinished(s.id);
      continue;
    }
    let after: unknown;
    for (;;) {
      if (loaded >= TRY_STOP) { item.complete = false; break; }
      const page = await loadTries(s.id, after, Math.min(TRY_GROUP, TRY_STOP - loaded));
      item.tries.push(...page.records);
      loaded += page.records.length;
      if (page.next === undefined) break;
      after = page.next;
    }
    // Only a capped link needs the bounded latest-finished query; a complete link's recent
    // activity is already exact from its loaded tries.
    if (!item.complete) item.recentFinished = await loadRecentFinished(s.id);
  }
  return out;
}
