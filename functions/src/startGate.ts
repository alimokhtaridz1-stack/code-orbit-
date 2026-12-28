// The start limit on startTry, with the database passed in so the tests can run it with a chosen time.
// See startLimit.ts for the limits. Checked after the quiz is found open and before a try is built:
// - the nickname on this link: its tries started in the last 10 minutes, counted from the saved tries;
// - the network (public addresses only): its starts in this 10-minute window, summed over a few shard documents
//   in startLimits (rules: no client access). A start that is not refused, once its try is saved, adds 1 to one
//   random shard (the function checkStartLimit returns), without a transaction, so a whole classroom behind one address does not wait on one document. Starts sent at the same
//   moment can pass the limit by a few; that is fine for a cost limit.
import { randomBytes } from 'node:crypto';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  countsNetwork, NETWORK_START_LIMIT, NICKNAME_START_LIMIT, shardIds, START_KEY_ID, START_LIMITS, START_WINDOW_MS, sumShards, windowEnd, windowOf,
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

/**
 * The random key for the shard ids: made once (32 random bytes) in startLimits/_key, which no client can read. It
 * is read on each counted start (one small read), so every instance always uses the saved key. Two instances
 * making it at the same moment both end up with the one that was saved first.
 */
export async function startKey(db: Firestore): Promise<string> {
  const ref = db.collection(START_LIMITS).doc(START_KEY_ID);
  const saved = (await ref.get()).get('key');
  if (typeof saved === 'string' && saved.length >= 32) return saved;
  try {
    await ref.create({ key: randomBytes(32).toString('hex') });
  } catch {
    // Made by another instance at the same moment: read it below.
  }
  const made = (await ref.get()).get('key');
  if (typeof made !== 'string' || made.length < 32) throw new Error('The start limit key could not be made.');
  return made;
}

/** Adds this start to its network's count. Called once the try is saved, so a start that fails is not counted. */
export type CountStart = () => Promise<void>;
const nothing: CountStart = async () => {};

/**
 * Throws StartLimited when this start goes over a limit. Otherwise returns the function that counts it for the
 * network (nothing to count for a network that is not counted).
 */
export async function checkStartLimit(db: Firestore, s: Starter, now: number): Promise<CountStart> {
  const recent = await db.collection('quizzes').doc(s.quizId).collection('attempts')
    .where('nicknameKey', '==', s.nicknameKey)
    .where('startedAt', '>=', Timestamp.fromMillis(now - START_WINDOW_MS))
    .limit(NICKNAME_START_LIMIT)
    .count().get();
  if (recent.data().count >= NICKNAME_START_LIMIT) throw new StartLimited('nickname');

  return checkNetworkLimit(db,s.network,now);
}

/** Keep class entry traffic separate from quiz starts while reusing the hashed network counter. */
export async function checkNetworkLimit(db:Firestore,network:string,now:number,scope:'class'|'quiz'='quiz'):Promise<CountStart>{
  if (!countsNetwork(network)) return nothing;
  const w = windowOf(now);
  const refs = shardIds(scope==='class'?'class:'+network:network, w, await startKey(db)).map((id) => db.collection(START_LIMITS).doc(id));
  const shards = await db.getAll(...refs);
  const used = sumShards(shards.map((x) => {
    const d = x.data();
    return d && { count: d.count, expireAt: millis(d.expireAt) };
  }), now);
  if (used >= NETWORK_START_LIMIT) throw new StartLimited('network');
  const ref = refs[Math.floor(Math.random() * refs.length)]!;
  return async () => {
    await ref.set({ count: FieldValue.increment(1), expireAt: Timestamp.fromMillis(windowEnd(w) + START_WINDOW_MS) }, { merge: true });
  };
}
