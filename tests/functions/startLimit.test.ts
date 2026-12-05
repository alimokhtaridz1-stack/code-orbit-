// The start limit (functions/src/startGate.ts) against the Functions, Firestore and Auth emulators, with
// `npm run test:functions`. Project demo-code-orbit only, with made-up data and made-up addresses.
//
// The limits are checked with the same server code run directly with a chosen time (checkStartLimit), and over
// HTTP exactly as a student's page calls startTry, with a made-up X-Forwarded-For address.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, Timestamp, type DocumentData, type Firestore } from 'firebase/firestore';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, contentSummary, encodeContent, type QuestionDef } from '../../src/quiz/content';
import { makeQuizId } from '../../src/quiz/quizId';
import { checkStartLimit, StartLimited, startKey } from '../../functions/src/startGate';
import { NETWORK_START_LIMIT, NICKNAME_START_LIMIT, shardIds, START_KEY_ID, START_LIMITS, START_SHARDS, START_WINDOW_MS, windowEnd, windowOf } from '../../functions/src/startLimit';
import { clearFirestore } from './clear';

const PROJECT = 'demo-code-orbit';
const REGION = process.env.FUNCTIONS_REGION ?? 'europe-west1';
const FUNCTIONS = process.env.FUNCTIONS_EMULATOR_HOST ?? '127.0.0.1:5001';
const MIN = 60_000;
const LIMIT_MESSAGE = 'Too many tries were started. Wait a few minutes, then try again.';

let env: RulesTestEnvironment;
async function admin<T>(fn: (d: Firestore) => Promise<T>): Promise<T> {
  let out!: T;
  await env.withSecurityRulesDisabled(async (c) => { out = await fn(c.firestore() as unknown as Firestore); });
  return out;
}
/** The network counters (not the key document). */
const limitDocs = () => admin(async (d) => (await getDocs(collection(d, START_LIMITS))).docs.filter((s) => s.id !== START_KEY_ID).map((s): Record<string, unknown> & { id: string } => ({ id: s.id, ...s.data() })));

const COURSE = STARTER_COURSES[0]!;
const QUESTION: QuestionDef = {
  kind: 'fixed', id: 'f1', sectionId: 's1', title: 'Fixed f1',
  fixed: {
    answerType: 'single', prompt: 'What is 2 + 2?', explanation: 'Add them.',
    options: [{ id: 'a', text: '4' }, { id: 'b', text: '5' }], correctIds: ['a'], accepted: [],
  },
};

async function seedQuiz(): Promise<string> {
  const id = makeQuizId('limit-quiz');
  const content = buildContent(COURSE, [QUESTION]);
  const s = contentSummary(content);
  const q: DocumentData = {
    teacherId: 'teacher-fn', label: 'limit-quiz', name: 'Limit quiz', status: 'open', createdAt: Timestamp.fromMillis(Date.now() - 86_400_000),
    contentVersion: 1, courseName: content.courseName, sectionTitles: content.sections.map((x) => x.title), ...s,
    questionsPerTry: s.questionCount, practiceMode: false, ranking: false, timeLimitMinutes: 10, opensAt: null, closesAt: null,
    tryLimit: 0, shuffle: false, showAnswers: true,
  };
  await admin(async (d) => {
    await setDoc(doc(d, 'quizzes', id), q);
    await setDoc(doc(d, 'quizzes', id, 'private', 'content'), { contentVersion: 1, contentJson: encodeContent(content) });
  });
  return id;
}

/** Saved tries of a nickname key, started at these times (only the fields the limit reads, plus a status). */
const seedTries = (quizId: string, key: string, times: number[]) => admin(async (d) => {
  let i = 0;
  for (const t of times) {
    await setDoc(doc(d, 'quizzes', quizId, 'attempts', `seed-${key.replace(/\W/g, '')}-${t}-${i++}`), {
      nickname: key, nicknameKey: key, status: 'started', startedAt: Timestamp.fromMillis(t), expireAt: Timestamp.fromMillis(t + 30 * 86_400_000),
    });
  }
});

/** One network's shards in a window, as if `counts` starts had been counted there. */
const seedShards = (network: string, now: number, counts: number[]) => admin(async (d) => {
  const w = windowOf(now);
  const ids = shardIds(network, w, TEST_KEY);
  for (let i = 0; i < counts.length; i++) {
    await setDoc(doc(d, START_LIMITS, ids[i]!), { count: counts[i], expireAt: Timestamp.fromMillis(windowEnd(w) + START_WINDOW_MS) });
  }
});

type Called = { ok: true } | { ok: false; status: string; message: string };
async function startOver(quizId: string, nickname: string, forwardedFor?: string): Promise<Called> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (forwardedFor) headers['X-Forwarded-For'] = forwardedFor;
  const res = await fetch(`http://${FUNCTIONS}/${PROJECT}/${REGION}/startTry`, { method: 'POST', headers, body: JSON.stringify({ data: { quizId, nickname, studentId: 'user.7' } }) });
  const body = await res.json() as { result?: unknown; error?: { status: string; message: string } };
  if (body.error) return { ok: false, status: body.error.status, message: body.error.message };
  return { ok: true };
}

beforeAll(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST!;
  const at = host.lastIndexOf(':');
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { host: host.slice(0, at), port: Number(host.slice(at + 1)), rules: readFileSync('firestore.rules', 'utf8') },
  });
});
afterAll(async () => { await env?.cleanup(); });
/** A made-up start limit key, saved before each test so the tests can work out the shard ids. */
const TEST_KEY = 'f'.repeat(64);
beforeEach(async () => {
  await clearFirestore(env);
  await admin((d) => setDoc(doc(d, START_LIMITS, START_KEY_ID), { key: TEST_KEY }));
});

describe('checkStartLimit (the server code, run directly with a chosen time)', () => {
  // The same firebase-admin the server uses (functions/node_modules), with its own app for these tests.
  const requireFn = createRequire(new URL('../../functions/package.json', import.meta.url));
  type AdminDb = Parameters<typeof checkStartLimit>[0];
  let adminDb: AdminDb;
  beforeAll(() => {
    const { initializeApp } = requireFn('firebase-admin/app') as { initializeApp(o: { projectId: string }, name: string): unknown };
    const { getFirestore } = requireFn('firebase-admin/firestore') as { getFirestore(app: unknown): AdminDb };
    adminDb = getFirestore(initializeApp({ projectId: PROJECT }, 'start-limit-test'));
  });

  const T0 = Date.parse('2027-03-01T10:03:00Z');
  const LOCAL = '127.0.0.1';
  const refusal = (p: Promise<unknown>) => p.then(() => undefined, (e: unknown) => e);
  /** A start as startTry does it: the check, then (once the try is saved) the count. */
  const start = async (s: Parameters<typeof checkStartLimit>[1], now: number): Promise<void> => {
    const count = await checkStartLimit(adminDb, s, now);
    await count();
  };

  it('a nickname may start 10 tries on a link in 10 minutes; the 11th is refused, another nickname is not', async () => {
    const quizId = await seedQuiz();
    await seedTries(quizId, 'star 7', Array.from({ length: NICKNAME_START_LIMIT - 1 }, (_, i) => T0 - 9 * MIN + i * MIN));
    await expect(start({ quizId, nicknameKey: 'star 7', network: LOCAL }, T0)).resolves.toBeUndefined();
    await seedTries(quizId, 'star 7', [T0]);
    const err = await refusal(start({ quizId, nicknameKey: 'star 7', network: LOCAL }, T0 + 1));
    expect(err).toBeInstanceOf(StartLimited);
    expect((err as StartLimited).reason).toBe('nickname');
    await expect(start({ quizId, nicknameKey: 'ana', network: LOCAL }, T0 + 1)).resolves.toBeUndefined();
    // The same nickname on another link is not limited by this one.
    const other = await seedQuiz();
    await expect(start({ quizId: other, nicknameKey: 'star 7', network: LOCAL }, T0 + 1)).resolves.toBeUndefined();
  });

  it('tries started more than 10 minutes ago do not count', async () => {
    const quizId = await seedQuiz();
    // 10 tries, the first one just over 10 minutes before T0.
    await seedTries(quizId, 'star 7', [T0 - START_WINDOW_MS - 1, ...Array.from({ length: 9 }, (_, i) => T0 - 8 * MIN + i * MIN)]);
    await expect(start({ quizId, nicknameKey: 'star 7', network: LOCAL }, T0)).resolves.toBeUndefined();
    // Exactly 10 minutes ago still counts.
    await seedTries(quizId, 'star 7', [T0 - START_WINDOW_MS]);
    expect(await refusal(start({ quizId, nicknameKey: 'star 7', network: LOCAL }, T0))).toBeInstanceOf(StartLimited);
    // Later, the old ones have left the window.
    await expect(start({ quizId, nicknameKey: 'star 7', network: LOCAL }, T0 + 2 * MIN)).resolves.toBeUndefined();
  });

  it('a public network may start 600 tries in a window; the 601st is refused; the next window starts again', async () => {
    const quizId = await seedQuiz();
    const NET = '203.0.113.42';
    await seedShards(NET, T0, [150, 150, 150, 149]);
    // The 600th start: allowed, and counted in one shard.
    await expect(start({ quizId, nicknameKey: 'kid 1', network: NET }, T0)).resolves.toBeUndefined();
    const docs = await limitDocs();
    expect(docs).toHaveLength(START_SHARDS);
    expect(docs.reduce((s, d) => s + (d.count as number), 0)).toBe(NETWORK_START_LIMIT);
    // The 601st, with any nickname, on any link.
    const err = await refusal(start({ quizId: await seedQuiz(), nicknameKey: 'kid 2', network: NET }, T0 + MIN));
    expect(err).toBeInstanceOf(StartLimited);
    expect((err as StartLimited).reason).toBe('network');
    // A refusal is not counted.
    expect((await limitDocs()).reduce((s, d) => s + (d.count as number), 0)).toBe(NETWORK_START_LIMIT);
    // Another network is not limited.
    await expect(start({ quizId, nicknameKey: 'kid 2', network: '203.0.113.43' }, T0 + MIN)).resolves.toBeUndefined();
    // The next window: counted again from 0, in new documents.
    const next = windowEnd(windowOf(T0));
    await expect(start({ quizId, nicknameKey: 'kid 3', network: NET }, next)).resolves.toBeUndefined();
    const newIds = shardIds(NET, windowOf(next), TEST_KEY);
    const fresh = (await limitDocs()).filter((d) => newIds.includes(d.id));
    expect(fresh.map((d) => d.count)).toEqual([1]);
  });

  it('expired shards (TTL deletes late) are not counted', async () => {
    const quizId = await seedQuiz();
    const NET = '198.51.100.7';
    const w = windowOf(T0);
    await admin(async (d) => {
      for (const id of shardIds(NET, w, TEST_KEY)) await setDoc(doc(d, START_LIMITS, id), { count: 100, expireAt: Timestamp.fromMillis(T0 - 1) });
    });
    await expect(start({ quizId, nicknameKey: 'kid', network: NET }, T0)).resolves.toBeUndefined();
  });

  it('a counted start writes only a count and an expiry, under an id without the address', async () => {
    const quizId = await seedQuiz();
    const NET = '203.0.113.42';
    await start({ quizId, nicknameKey: 'kid', network: NET }, T0);
    const docs = await limitDocs();
    expect(docs).toHaveLength(1);
    expect(Object.keys(docs[0]!).sort()).toEqual(['count', 'expireAt', 'id']);
    expect(docs[0]!.count).toBe(1);
    expect(shardIds(NET, windowOf(T0), TEST_KEY)).toContain(docs[0]!.id);
    expect(docs[0]!.id).not.toContain('203');
    // Deleted (Firestore TTL) one window after this window ends.
    expect((docs[0]!.expireAt as Timestamp).toMillis()).toBe(windowEnd(windowOf(T0)) + START_WINDOW_MS);
  });

  it('a refused start is not counted, and a start whose try is not saved is not counted either', async () => {
    const quizId = await seedQuiz();
    const NET = '203.0.113.42';
    // Checked but never counted (as when building or saving the try fails).
    await checkStartLimit(adminDb, { quizId, nicknameKey: 'kid', network: NET }, T0);
    expect(await limitDocs()).toEqual([]);
  });

  it('makes the random key once, the same for calls at the same moment, and keeps it', async () => {
    await admin((d) => deleteDoc(doc(d, START_LIMITS, START_KEY_ID)));
    const [a, b] = await Promise.all([startKey(adminDb), startKey(adminDb)]);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(b).toBe(a);
    expect(await startKey(adminDb)).toBe(a);
    const saved = await admin(async (d) => (await getDoc(doc(d, START_LIMITS, START_KEY_ID))).data());
    expect(saved).toEqual({ key: a });
  });

  it('private and loopback networks are never counted', async () => {
    const quizId = await seedQuiz();
    for (const network of ['127.0.0.1', '10.0.0.8', '192.168.1.20', '0:0:0:0::/64', 'fd00:1:2:3::/64', 'unknown']) {
      for (let i = 0; i < 3; i++) await start({ quizId, nicknameKey: `kid ${i}`, network }, T0);
    }
    expect(await limitDocs()).toEqual([]);
  });
});

describe('startTry over HTTP', () => {
  it('the 11th start for one nickname on one link in 10 minutes is refused with a plain sentence', async () => {
    const quizId = await seedQuiz();
    for (let i = 0; i < NICKNAME_START_LIMIT; i++) expect(await startOver(quizId, 'Star 7')).toEqual({ ok: true });
    expect(await startOver(quizId, 'Star 7')).toEqual({ ok: false, status: 'RESOURCE_EXHAUSTED', message: LIMIT_MESSAGE });
    // The same nickname with other spaces and capitals is the same key.
    expect(await startOver(quizId, '  star   7 ')).toMatchObject({ ok: false, status: 'RESOURCE_EXHAUSTED' });
    expect(await startOver(quizId, 'Star 8')).toEqual({ ok: true });
  });

  it('a start through a public address is counted for its network; without X-Forwarded-For (the emulator) it is not', async () => {
    const quizId = await seedQuiz();
    expect(await startOver(quizId, 'Ana')).toEqual({ ok: true });
    expect(await limitDocs()).toEqual([]);
    expect(await startOver(quizId, 'Ben', '10.1.1.1, 203.0.113.77')).toEqual({ ok: true });
    const docs = await limitDocs();
    expect(docs).toHaveLength(1);
    expect(docs[0]!.count).toBe(1);
    expect(JSON.stringify(docs)).not.toContain('203.0.113.77');
  });

  it('a network over its limit is refused, for any nickname', async () => {
    const quizId = await seedQuiz();
    const now = Date.now();
    // Not right at the end of a window, so the seeded shards and the call fall in the same one.
    if (windowEnd(windowOf(now)) - now < 5_000) await new Promise((r) => setTimeout(r, 6_000));
    await seedShards('203.0.113.88', Date.now(), [150, 150, 150, 150]);
    expect(await startOver(quizId, 'Cara', '203.0.113.88')).toEqual({ ok: false, status: 'RESOURCE_EXHAUSTED', message: LIMIT_MESSAGE });
    expect(await startOver(quizId, 'Cara', '203.0.113.89')).toEqual({ ok: true });
  });
});
