// The daily deletion of old tries (cleanupOldTries in index.ts). Kept apart from index.ts, with the database
// passed in, so the tests can run it directly against the emulator.
import { Timestamp, type DocumentReference, type Firestore, type Query, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { isExpired } from '../../src/quiz/retention';

/** Tries per page: each try is three deletes (the try, its built questions and its student ID), committed in batches below. */
export const CLEANUP_PAGE = 200;
/** At most this many pages per run (40,000 tries); anything left is deleted the next day. */
export const CLEANUP_MAX_PAGES = 200;
/** Deletes per batch. A Firestore batch holds at most 500 writes, so a page of tries is committed in groups. */
const BATCH_DELETES = 450;

export type Cleaned = { tries: number; orphans: number };

/** quizzes/{quiz}/attempts/{try}: a try, and not some other collection that happens to be called attempts. */
const isTry = (ref: DocumentReference): boolean => {
  const quiz = ref.parent.parent;
  return !!quiz && quiz.parent.id === 'quizzes' && quiz.parent.parent === null;
};

/** quizzes/{quiz}/attemptIdentities/{try}: a try's student ID, under the same check as isTry. */
const isIdentity = (ref: DocumentReference): boolean => ref.parent.id === 'attemptIdentities' && isTry(ref);

/** Deletes every reference, in batches of at most BATCH_DELETES. */
async function deleteRefs(db: Firestore, refs: DocumentReference[]): Promise<void> {
  for (let at = 0; at < refs.length; at += BATCH_DELETES) {
    const batch = db.batch();
    for (const ref of refs.slice(at, at + BATCH_DELETES)) batch.delete(ref);
    await batch.commit();
  }
}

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
 * Deletes every try whose expireAt is at or before `now`, with its built questions (`private/built`) and its
 * student ID (`attemptIdentities/{tryId}`), in pages. Deleting the try runs the ranking trigger, so the
 * nickname's totals and the board are worked out again. Then it deletes built questions and student IDs past
 * expireAt whose try was already removed (for example by the TTL backstop). Tries without expireAt (made
 * before automatic deletion) are never touched; they have no student ID. `orphans` counts both kinds of
 * leftovers (built questions and student IDs).
 */
export async function deleteExpiredTries(db: Firestore, now: number, pageSize = CLEANUP_PAGE): Promise<Cleaned> {
  if (!Number.isFinite(now)) throw new Error('now must be a time.');
  const cutoff = Timestamp.fromMillis(now);

  const tries = await inPages(
    db.collectionGroup('attempts').where('expireAt', '<=', cutoff).orderBy('expireAt'), now, pageSize,
    async (docs) => {
      const mine = docs.filter((d) => isTry(d.ref));
      if (mine.length === 0) return 0;
      await deleteRefs(db, mine.flatMap((d) => [
        d.ref.collection('private').doc('built'),
        d.ref.parent.parent!.collection('attemptIdentities').doc(d.id),
        d.ref,
      ]));
      return mine.length;
    },
  );

  const builtOrphans = await inPages(
    db.collectionGroup('private').where('expireAt', '<=', cutoff).orderBy('expireAt'), now, pageSize,
    async (docs) => {
      const built = docs.filter((d) => {
        const owner = d.ref.parent.parent;
        return d.id === 'built' && !!owner && isTry(owner);
      });
      if (built.length === 0) return 0;
      await deleteRefs(db, built.map((d) => d.ref));
      return built.length;
    },
  );

  const identityOrphans = await inPages(
    db.collectionGroup('attemptIdentities').where('expireAt', '<=', cutoff).orderBy('expireAt'), now, pageSize,
    async (docs) => {
      const mine = docs.filter((d) => isIdentity(d.ref));
      if (mine.length === 0) return 0;
      await deleteRefs(db, mine.map((d) => d.ref));
      return mine.length;
    },
  );

  return { tries, orphans: builtOrphans + identityOrphans };
}

/** Retain retired rosters for 30 days. No active class or branch nickname is deleted. */
export async function cleanRosters(db: Firestore, now: number): Promise<void> {
  const config = db.doc('classConfig/branches');
  const terms = new Map<string, number>();
  const items: unknown = (await config.get()).get('items');
  if (Array.isArray(items)) {
    for (const b of items) {
      if (typeof b?.id === 'string' && Number.isInteger(b.semester)) terms.set(b.id, b.semester);
    }
  }
  const cutoff = now - 30 * 86_400_000;
  // Archives are permanent. Legacy archives get a full grace period from first detection.
  const records = await db.collection('classes').select('branch','semester','archived','archivedAt','rosterCleared').get();
  for (const row of records.docs) {
    const term = terms.get(row.get('branch'));
    if (row.get('rosterCleared') === true) continue;
    if (row.get('archived') !== true && !(term && row.get('semester') < term)) continue;
    const retired: unknown = row.get('archivedAt');
    if (retired === undefined) {
      await row.ref.update({archived:true, archivedAt:Timestamp.fromMillis(now)});
      continue;
    }
    if (!(retired instanceof Timestamp) || retired.toMillis() > cutoff) continue;
    for (let page = 0; page < CLEANUP_MAX_PAGES; page++) {
      const members = await row.ref.collection('members').limit(CLEANUP_PAGE).get();
      const batch = db.batch();
      for (const member of members.docs) batch.delete(member.ref);
      const done = members.size < CLEANUP_PAGE;
      if (done) batch.update(row.ref,{count:0,rosterCleared:true});
      await batch.commit();
      if (done) break;
    }
  }
}
