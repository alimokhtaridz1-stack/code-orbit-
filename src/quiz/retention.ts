// How long students' tries are kept. The quiz server writes `expireAt` on each try and its built questions when
// the try starts, and Firestore TTL policies (firestore.indexes.json) delete them after that time.
// Plain constants only: the privacy page and the quiz server both load this file.

/** Days a try is kept after it starts. */
export const RETENTION_DAYS = 90;

const DAY_MS = 86_400_000;

/** The time (milliseconds) when a try that started at `startedAt` is deleted. */
export function expireAtMillis(startedAt: number): number {
  if (!Number.isFinite(startedAt)) throw new Error('A try start must be a time.');
  return startedAt + RETENTION_DAYS * DAY_MS;
}

/** The plain sentence on the privacy page and in SETUP.md. */
export const AUTO_DELETE = `Tries are deleted automatically ${RETENTION_DAYS} days after they start.`;
/** Firestore TTL is not instant. */
export const AUTO_DELETE_DELAY = 'Google usually deletes them within 24 hours after that day, not at the exact minute.';
