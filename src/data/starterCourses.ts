// Asks the server (addStarterCourses) to create any starter course that is in the code but not yet in Firestore,
// for example a newly added course. The teacher pages call it once when a teacher or the owner opens them, so a
// new course works for every teacher without anyone pressing a button. A plain fetch, like teacherCode.ts.
import { idToken } from './auth';
import { functionUrl } from './teacherCode';

/** The pages wait at most this long, then go on (the daily job and the next opening try again). */
export const STARTER_WAIT_MS = 15_000;

/** True when the server answered. Never throws: a failure only means the courses are added later. */
export async function addStarterCourses(): Promise<boolean> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), STARTER_WAIT_MS);
  try {
    const token = await idToken();
    const res = await fetch(functionUrl('addStarterCourses'), {
      method: 'POST', signal: stop.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ data: {} }),
    });
    const body = await res.json() as { result?: unknown };
    return res.ok && body.result !== undefined;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

let once: Promise<boolean> | undefined;
/**
 * addStarterCourses once per page load (the teacher pages start it on sign-in, without waiting). The owner's
 * Courses page waits for the same call before it lists the saved courses, so a new course shows there at once.
 */
export function starterCoursesOnce(): Promise<boolean> {
  once ??= addStarterCourses().then((done) => {
    if (!done) once = undefined; // try again on the next sign-in check
    return done;
  });
  return once;
}
