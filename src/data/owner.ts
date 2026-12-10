// What only the owner can do. The rules refuse everything here for anyone else.
import {
  collection, deleteDoc, doc, getDocFromServer, getDocsFromServer, orderBy, query, serverTimestamp, setDoc, updateDoc, where,
  writeBatch, type FieldValue,
} from 'firebase/firestore';
import { STARTER_COURSES, STARTER_SECTIONS, updatedStarterSections, type Course, type StarterReport } from '../quiz/courses';
import { validateCourse } from '../quiz/validate';
import { AppError, guard } from './errors';
import { firestore } from './firebase';
import { parseSummary, toDate, type QuizSummary } from './quizDoc';
import type { CourseDoc, TeacherDoc } from './schema';

export type TeacherRequest = { uid: string; name: string; email: string; createdAt: Date | undefined };
export type Teacher = { uid: string; name: string; email: string; approvedAt: Date | undefined; approvedBy: string };

const db = () => firestore();

/** Access requests, oldest first. */
export async function listRequests(): Promise<TeacherRequest[]> {
  const snap = await guard(getDocsFromServer(query(collection(db(), 'teacherRequests'), orderBy('createdAt'))));
  return snap.docs.map((s) => ({ uid: s.id, name: String(s.get('name')), email: String(s.get('email')), createdAt: toDate(s.get('createdAt')) }));
}

export async function listTeachers(): Promise<Teacher[]> {
  const snap = await guard(getDocsFromServer(collection(db(), 'teachers')));
  return snap.docs.map((s) => ({
    uid: s.id, name: String(s.get('name')), email: String(s.get('email')),
    approvedAt: toDate(s.get('approvedAt')), approvedBy: String(s.get('approvedBy')),
  }));
}

/** Copies the request into a teacher record and deletes the request, in one batch. */
export async function approveTeacher(uid: string, ownerId: string): Promise<void> {
  const req = await guard(getDocFromServer(doc(db(), 'teacherRequests', uid)));
  if (!req.exists()) throw new AppError('unavailable', 'This access request no longer exists.');
  const teacher: TeacherDoc<FieldValue> = { name: req.get('name'), email: req.get('email'), approvedAt: serverTimestamp(), approvedBy: ownerId };
  const b = writeBatch(db());
  b.set(doc(db(), 'teachers', uid), teacher);
  b.delete(req.ref);
  // An earlier removal no longer applies: the owner chose to approve this account.
  b.delete(doc(db(), 'removedTeachers', uid));
  await guard(b.commit());
}

export function rejectRequest(uid: string): Promise<void> {
  return guard(deleteDoc(doc(db(), 'teacherRequests', uid)));
}

/**
 * Quiz links closed per batch with removeTeacher. Closing one link makes the rules look up 2 more documents, and a
 * batch may make at most 20 lookups in all, so 4 links (8 writes) per batch stays well inside it.
 */
const CLOSE_GROUP = 4;

/**
 * Ends a teacher's access at once, then closes all their open quiz links, so students cannot start tries that nobody
 * can see. Their questions, quizzes and results stay. The marker removedTeachers/{uid}, written with the removal,
 * stops this account from using the teacher code to come back (only the owner can approve it again). The links are
 * read after the removal, so a link made just before it is closed too. Answers how many links were closed. If
 * closing fails, the teacher is still removed and the error says so; the links left open are listed under
 * "Quizzes of removed teachers", where each can be closed.
 */
export async function removeTeacher(uid: string, ownerId: string): Promise<number> {
  const b = writeBatch(db());
  b.delete(doc(db(), 'teachers', uid));
  b.set(doc(db(), 'removedTeachers', uid), { removedAt: serverTimestamp(), removedBy: ownerId });
  await guard(b.commit());
  try {
    const open = await guard(getDocsFromServer(query(collection(db(), 'quizSummaries'), where('teacherId', '==', uid), where('status', '==', 'open'))));
    const ids = open.docs.map((d) => d.id);
    for (let i = 0; i < ids.length; i += CLOSE_GROUP) {
      const c = writeBatch(db());
      for (const id of ids.slice(i, i + CLOSE_GROUP)) {
        c.update(doc(db(), 'quizzes', id), { status: 'closed' });
        c.update(doc(db(), 'quizSummaries', id), { status: 'closed' });
      }
      await guard(c.commit());
    }
    return ids.length;
  } catch (e) {
    throw new AppError('unknown', 'The teacher was removed, but some of their links are still open. Close them below.', { cause: e });
  }
}

/** Every teacher's quiz names and status, newest first. Not the questions or results. */
export async function listAllQuizzes(): Promise<QuizSummary[]> {
  const snap = await guard(getDocsFromServer(query(collection(db(), 'quizSummaries'), orderBy('createdAt', 'desc'))));
  return snap.docs.map((s) => parseSummary(s.id, s.data()));
}

/** Closes any quiz and its summary in one batch, without reading the quiz. */
export async function closeQuiz(id: string): Promise<void> {
  const b = writeBatch(db());
  b.update(doc(db(), 'quizzes', id), { status: 'closed' });
  b.update(doc(db(), 'quizSummaries', id), { status: 'closed' });
  await guard(b.commit());
}

/**
 * Adds the starter courses that are missing. A course that exists is left as the owner edited it, except a course
 * saved before the sections followed the exam concepts: its sections s1-s9 get the new titles and order in place
 * (updatedStarterSections). The IDs stay, so questions and quiz links stay valid. Says which courses were updated
 * and how many teacher questions are in their sections s1-s9 (their topic may have changed).
 */
export async function addStarterCourses(): Promise<StarterReport> {
  const report: StarterReport = { updated: [], questionsToCheck: 0 };
  for (const c of STARTER_COURSES) {
    const ref = doc(db(), 'courses', c.id);
    const snap = await guard(getDocFromServer(ref));
    if (snap.exists()) {
      const saved: unknown = snap.get('sections');
      const sections = updatedStarterSections(Array.isArray(saved) ? saved.map((x: { id: unknown; title: unknown }) => ({ id: String(x.id), title: String(x.title) })) : []);
      if (!sections) continue;
      const questions = await guard(getDocsFromServer(query(collection(db(), 'questions'), where('courseId', '==', c.id))));
      const starter = new Set(STARTER_SECTIONS.map((s) => s.id));
      report.questionsToCheck += questions.docs.filter((q) => starter.has(String(q.get('sectionId')))).length;
      await guard(updateDoc(ref, { sections, updatedAt: serverTimestamp() }));
      report.updated.push(c.id);
      continue;
    }
    const data: CourseDoc<FieldValue> = {
      name: c.name, sections: c.sections.map((s) => ({ ...s })), active: c.active, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    };
    // A create: if another run made it meanwhile, the rules refuse this instead of replacing it.
    try {
      await guard(setDoc(ref, data));
    } catch (e) {
      // Another tab or owner added it at the same time: then it is there, which is all this needs.
      if (!(e instanceof AppError) || e.kind !== 'denied' || !(await guard(getDocFromServer(ref))).exists()) throw e;
    }
  }
  return report;
}

/**
 * Creates the starter courses that do not exist yet (for example 312 after it was added to the code), and
 * changes nothing else. Runs by itself when the owner opens the teacher page. The IDs of the created courses.
 */
export async function addMissingStarterCourses(): Promise<string[]> {
  const added: string[] = [];
  for (const c of STARTER_COURSES) {
    const ref = doc(db(), 'courses', c.id);
    if ((await guard(getDocFromServer(ref))).exists()) continue;
    const data: CourseDoc<FieldValue> = {
      name: c.name, sections: c.sections.map((s) => ({ ...s })), active: c.active, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    };
    try {
      await guard(setDoc(ref, data));
      added.push(c.id);
    } catch (e) {
      // Another tab added it at the same time: then it is there, which is all this needs.
      if (!(e instanceof AppError) || e.kind !== 'denied' || !(await guard(getDocFromServer(ref))).exists()) throw e;
    }
  }
  return added;
}

/**
 * Creates or changes a course. IDs never change and no section can be removed (sections can be renamed,
 * reordered and added).
 */
export async function saveCourse(course: Course): Promise<void> {
  const errors = validateCourse(course);
  if (errors.length > 0) throw new AppError('invalid', `The course is not valid. ${errors[0]!.message}`);
  const ref = doc(db(), 'courses', course.id);
  const fields = {
    name: course.name.trim(), sections: course.sections.map((s) => ({ id: s.id, title: s.title.trim() })), active: course.active,
  };
  const snap = await guard(getDocFromServer(ref));
  if (snap.exists()) {
    const old: { id: string }[] = Array.isArray(snap.get('sections')) ? snap.get('sections') : [];
    const ids = new Set(fields.sections.map((s) => s.id));
    if (old.some((s) => !ids.has(s.id))) throw new AppError('invalid', 'Sections cannot be removed. Hide the course instead, or keep the section.');
    await guard(updateDoc(ref, { ...fields, updatedAt: serverTimestamp() }));
  } else {
    const data: CourseDoc<FieldValue> = { ...fields, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
    await guard(setDoc(ref, data));
  }
}
