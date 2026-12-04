// The start limit on startTry, with the database passed in so the tests can run it with a chosen time.
// See startLimit.ts for the limits. Checked after the quiz is found open and before a try is built:
// - the nickname on this link: its tries started in the last 10 minutes, counted from the saved tries;
// - the network (public addresses only): its starts in this 10-minute window, summed over a few shard documents
//   in startLimits (rules: no client access). A start that is not refused adds 1 to one random shard, without a
//   transaction, so a whole classroom behind one address does not wait on one document. Starts sent at the same
//   moment can pass the limit by a few; that is fine for a cost limit.
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  countsNetwork, NETWORK_START_LIMIT, NICKNAME_START_LIMIT, shardIds, START_LIMITS, START_WINDOW_MS, sumShards, windowEnd, windowOf,
} from './startLimit';

/** Too many tries were started by this nickname on this link, or from this network. Nothing was counted. */
export class StartLimited extends Error {
  constructor(readonly reason: 'nickname' | 'network') {
    super('Too many tries were started.');
    this.name = 'StartLimited';
  }
}

/** Who starts: the link, the nickname's key (cleanNickname) and the caller's network (networkOf in codeLock.ts). */
export type Starter = { quizId: string; nicknameKey: string; network: string };

const millis = (v: unknown): number | undefined => (v instanceof Timestamp ? v.toMillis() : undefined);

/** Throws StartLimited when this start goes over a limit; otherwise counts it for the network and returns. */
export async function checkStartLimit(db: Firestore, s: Starter, now: number): Promise<void> {
  const recent = await db.collection('quizzes').doc(s.quizId).collection('attempts')
    .where('nicknameKey', '==', s.nicknameKey)
    .where('startedAt', '>=', Timestamp.fromMillis(now - START_WINDOW_MS))
    .limit(NICKNAME_START_LIMIT)
    .count().get();
  if (recent.data().count >= NICKNAME_START_LIMIT) throw new StartLimited('nickname');

  if (!countsNetwork(s.network)) return;
  const w = windowOf(now);
  const refs = shardIds(s.network, w).map((id) => db.collection(START_LIMITS).doc(id));
  const shards = await db.getAll(...refs);
  const used = sumShards(shards.map((x) => {
    const d = x.data();
    return d && { count: d.count, expireAt: millis(d.expireAt) };
  }), now);
  if (used >= NETWORK_START_LIMIT) throw new StartLimited('network');
  const ref = refs[Math.floor(Math.random() * refs.length)]!;
  await ref.set({ count: FieldValue.increment(1), expireAt: Timestamp.fromMillis(windowEnd(w) + START_WINDOW_MS) }, { merge: true });
}
