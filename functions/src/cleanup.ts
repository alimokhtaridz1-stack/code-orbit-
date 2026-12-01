// The daily deletion of old tries (cleanupOldTries in index.ts). Kept apart from index.ts, with the database
// passed in, so the tests can run it directly against the emulator.
import { Timestamp, type DocumentReference, type Firestore, type Query, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { isExpired } from '../../src/quiz/retention';

/** Tries per page: each try is two deletes (the try and its built questions), well inside one batch. */
export const CLEANUP_PAGE = 200;
/** At most this many pages per run (40,000 tries); anything left is deleted the next day. */
export const CLEANUP_MAX_PAGES = 200;

export type Cleaned = { tries: number; orphans: number };

/** quizzes/{quiz}/attempts/{try}: a try, and not some other collection that happens to be called attempts. */
const isTry = (ref: DocumentReference): boolean => {
  const quiz = ref.parent.parent;
  return !!quiz && quiz.parent.id === 'quizzes' && quiz.parent.parent === null;
};

/** Runs `query` page by page (ordered by expireAt) and hands each page's expired documents to `remove`. */
async function inPages(
  query: Query, now: number, pageSize: number,
  remove: (docs: QueryDocumentSnapshot[]) => Promise<number>,
): Promise<number> {
  let count = 0;
  let after: QueryDocumentSnapshot | undefined;
  for (let page = 0; page < CLEANUP_MAX_PAGES; page++) {
    const snap = await (after ? query.startAfter(after) : query).limit(pageSize).get();
    if (snap.empty) break;
    const due = snap.docs.filter((d) => {
      const at = d.get('expireAt');
      return at instanceof Timestamp && isExpired(at.toMillis(), now);
    });
    count += await remove(due);
    after = snap.docs[snap.docs.length - 1];
    if (snap.size < pageSize) break;
  }
  return count;
}

/**
 * Deletes every try whose expireAt is at or before `now`, with its built questions (`private/built`), in pages.
 * Deleting the try runs the ranking trigger, so the nickname's totals and the board are worked out again. Then
 * it deletes built questions past expireAt whose try was already removed (for example by the TTL backstop).
 * Tries without expireAt (made before automatic deletion) are never touched.
 */
export async function deleteExpiredTries(db: Firestore, now: number, pageSize = CLEANUP_PAGE): Promise<Cleaned> {
  if (!Number.isFinite(now)) throw new Error('now must be a time.');
  const cutoff = Timestamp.fromMillis(now);

  const tries = await inPages(
    db.collectionGroup('attempts').where('expireAt', '<=', cutoff).orderBy('expireAt'), now, pageSize,
    async (docs) => {
      const mine = docs.filter((d) => isTry(d.ref));
      if (mine.length === 0) return 0;
      const batch = db.batch();
      for (const d of mine) {
        batch.delete(d.ref.collection('private').doc('built'));
        batch.delete(d.ref);
      }
      await batch.commit();
      return mine.length;
    },
  );

  const orphans = await inPages(
    db.collectionGroup('private').where('expireAt', '<=', cutoff).orderBy('expireAt'), now, pageSize,
    async (docs) => {
      const built = docs.filter((d) => {
        const owner = d.ref.parent.parent;
        return d.id === 'built' && !!owner && isTry(owner);
      });
      if (built.length === 0) return 0;
      const batch = db.batch();
      for (const d of built) batch.delete(d.ref);
      await batch.commit();
      return built.length;
    },
  );

  return { tries, orphans };
}
