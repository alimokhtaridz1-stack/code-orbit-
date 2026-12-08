// How long students' tries are kept. The quiz server writes `expireAt` on each try and its built questions when
// the try starts. A daily job on the quiz server (cleanupOldTries, functions/src/cleanup.ts) deletes everything
// past it; Firestore TTL policies (firestore.indexes.json) are a backstop.
// Plain constants only: the privacy page and the quiz server both load this file.

/** Days a try is kept after it starts. */
export const RETENTION_DAYS = 30;

const DAY_MS = 86_400_000;

/** The time (milliseconds) when a try that started at `startedAt` is deleted. */
export function expireAtMillis(startedAt: number): number {
  if (!Number.isFinite(startedAt)) throw new Error('A try start must be a time.');
  return startedAt + RETENTION_DAYS * DAY_MS;
}

/** A try is due for deletion from the exact millisecond of its expireAt (the daily job's `expireAt <= now`). */
export function isExpired(expireAt: number, now: number): boolean {
  return now >= expireAt;
}

/** The plain sentence on the privacy page and in SETUP.md. */
export const AUTO_DELETE = `Tries are deleted automatically ${RETENTION_DAYS} days after they start.`;
/** The deletion job runs once a day. */
export const AUTO_DELETE_DELAY = 'Deletion runs once a day, so it can take up to one more day.';
