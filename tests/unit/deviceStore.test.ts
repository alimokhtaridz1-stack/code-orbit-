import { describe, expect, it } from 'vitest';
import { checksInOrder, DeviceStore, type SavedTry } from '../../src/student/deviceStore';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, builtInQuestions } from '../../src/quiz/content';
import { createAttempt } from '../../src/quiz/attempt';
import { seeded } from '../../src/quiz/random';
import { toStudentQuestion, type CheckReply, type StudentQuestion } from '../../src/quiz/studentView';
import type { Answer } from '../../src/data/schema';

class MemStorage implements Storage {
  data = new Map<string, string>();
  failSet = false;
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(k: string) { return this.data.has(k) ? this.data.get(k)! : null; }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  removeItem(k: string) { this.data.delete(k); }
  setItem(k: string, v: string) { if (this.failSet) throw new Error('quota'); this.data.set(k, v); }
}

const QID = 'class-a-23456789abcdefgh';
const KEY = `code-orbit:quiz:${QID}`;
const NOW = 1_800_000_000_000;
const T1 = '0123456789abcdef0123456789abcdef';
const T2 = 'fedcba9876543210fedcba9876543210';
const T3 = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

const question = (id: string): StudentQuestion => ({
  questionId: id, sectionId: 's1', answerType: 'single', prompt: 'p', notes: ['n'],
  choices: [{ id: 'c1', text: 'A' }, { id: 'c2', drawing: [{ x1: 0, y1: 0, x2: 1, y2: 1 }] }],
});
// Only right or wrong: the correct answer and explanation of a check stay on the server (resumeTry gives them again).
const check = { right: true };
const mkTry = (over: Partial<SavedTry> = {}): SavedTry => ({
  tryId: T1, nicknameKey: 'ann', startedAt: NOW, endsAt: NOW + 3_600_000, seenAt: NOW,
  questions: [question('q1'), question('q2')],
  answers: { q1: { type: 'single', choiceId: 'c1' } },
  checks: {},
  ...over,
});
const fresh = (s: Storage | null = new MemStorage()) => new DeviceStore(QID, s);
const raw = (over: Record<string, unknown> = {}) => JSON.stringify({ v: 2, nickname: 'a', triesStarted: { ann: 1 }, current: mkTry(), previous: null, ...over });
const empty = { v: 2, nickname: '', triesStarted: {}, current: null, previous: null };

describe('deviceStore', () => {
  it('round-trips a try with its questions, answers and checks, and never a key', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.startTry(mkTry());
    const answers: Record<string, Answer> = {
      q1: { type: 'multiple', choiceIds: ['c1', 'c2'] }, q2: { type: 'text', value: 'hi' },
    };
    a.saveAnswers(answers);
    a.saveCheck(T1, 'q1', check);
    const rec = fresh(mem).load();
    expect(rec.v).toBe(2);
    expect(rec.current?.answers).toEqual(answers);
    expect(rec.current?.questions).toEqual(mkTry().questions);
    expect(rec.current?.checks).toEqual({ q1: check });
    expect(rec.current?.endsAt).toBe(NOW + 3_600_000);
    const stored = JSON.parse(mem.getItem(KEY)!);
    expect(stored.v).toBe(2);
    expect(mem.getItem(KEY)).not.toMatch(/"(key|valueKey|accepted)"/);
  });
  it('saveCheck only adds to the try with that ID, and never changes a stored check', () => {
    const b = fresh(); b.startTry(mkTry());
    b.saveCheck(T2, 'q1', check);
    expect(b.load().current?.checks).toEqual({});
    b.saveCheck(T1, 'q1', check);
    b.saveCheck(T1, 'q1', { right: false });
    expect(b.load().current?.checks).toEqual({ q1: check });
  });
  it('saveReachedLast is kept for the try with that ID only, and survives a reload', () => {
    const b = fresh(); b.startTry(mkTry());
    b.savePosition(T2, 1);
    expect(b.load().current?.position).toBeUndefined();
    b.savePosition(T1, 1);
    b.savePosition(T1, -1);
    b.savePosition(T1, 999);
    expect(b.load().current?.position).toBe(1);
    b.saveReachedLast(T2);
    expect(b.load().current?.reachedLast).toBeUndefined();
    b.saveReachedLast(T1);
    expect(b.load().current?.reachedLast).toBe(true);
  });
  it('saveCheck never changes a try that is already finishing (a late Check reply)', () => {
    const b = fresh(); b.startTry(mkTry());
    b.markFinishing(T1, 'timer', { q1: { type: 'single', choiceId: 'c1' } });
    const before = b.load().current;
    b.saveCheck(T1, 'q2', check);
    expect(b.load().current).toEqual(before);
    expect(b.load().current?.checks).toEqual({});
  });
  it('saveCheck keeps only right or wrong from the server\'s check reply', () => {
    const mem = new MemStorage(); const b = fresh(mem); b.startTry(mkTry());
    const reply: CheckReply = { right: false, correct: { type: 'single', choiceId: 'c1' }, explanation: ['Because.'] };
    b.saveCheck(T1, 'q2', reply);
    expect(fresh(mem).load().current?.checks).toEqual({ q2: { right: false } });
    expect(mem.getItem(KEY)).not.toMatch(/"(correct|explanation)"/);
  });
  it('keeps the order of checking, also for question IDs that look like numbers', () => {
    const mem = new MemStorage(); const b = fresh(mem);
    b.startTry(mkTry({ questions: [question('q1'), question('10'), question('2')] }));
    b.saveCheck(T1, '10', { right: true });
    b.saveCheck(T1, 'q1', { right: false });
    b.saveCheck(T1, '2', { right: true });
    b.saveCheck(T1, '10', { right: false }); // a stored check never moves
    const saved = fresh(mem).load().current!;
    expect(saved.checkOrder).toEqual(['10', 'q1', '2']);
    expect(checksInOrder(saved)).toEqual([
      { questionId: '10', right: true }, { questionId: 'q1', right: false }, { questionId: '2', right: true },
    ]);
  });
  it('a try saved without an order of checking keeps its checks in key order', () => {
    const mem = new MemStorage();
    mem.setItem(KEY, raw({ current: { ...mkTry(), checks: { q2: { right: true }, q1: { right: false } } } }));
    const saved = fresh(mem).load().current!;
    expect(checksInOrder(saved)).toEqual([{ questionId: 'q2', right: true }, { questionId: 'q1', right: false }]);
  });
  it('ignores a try saved for another nickname', () => {
    const b = fresh();
    b.startTry(mkTry());
    expect(b.resumable('bob', NOW + 1)).toEqual({ state: 'none' });
  });
  it('resume at or after the end returns expired', () => {
    const b = fresh(); b.startTry(mkTry());
    expect(b.resumable('ann', NOW + 3_600_001).state).toBe('expired');
    expect(b.resumable('ann', NOW + 3_600_000).state).toBe('expired');
  });
  it('resume before the end returns running with the saved try unchanged', () => {
    const b = fresh(); b.startTry(mkTry());
    const r = b.resumable('ann', NOW + 1000);
    expect(r.state).toBe('running');
    if (r.state === 'running') expect(r.saved).toEqual({ ...mkTry(), seenAt: NOW + 1000 });
  });
  it('a clock set back gives no extra time (Review Focus 1)', () => {
    const b = fresh(); b.startTry(mkTry());
    expect(b.resumable('ann', NOW + 20 * 60_000).state).toBe('running');
    expect(b.resumable('ann', NOW + 10 * 60_000).state).toBe('running');
    expect(b.resumable('ann', NOW + 59 * 60_000).state).toBe('running');
    expect(b.resumable('ann', NOW + 1000).state).toBe('running');
    expect(b.resumable('ann', NOW + 3_600_000).state).toBe('expired');
    expect(b.resumable('ann', NOW).state).toBe('expired'); // set back to the start: still expired
  });
  it('a small backward correction just after start stays running', () => {
    const b = fresh(); b.startTry(mkTry());
    expect(b.resumable('ann', NOW - 2000).state).toBe('running');
  });
  it('saveAnswers moves the high-water mark forward only', () => {
    const mem = new MemStorage(); const b = fresh(mem); b.startTry(mkTry());
    b.saveAnswers({}, NOW + 3_000_000); b.saveAnswers({}, NOW + 1000);
    expect(JSON.parse(mem.getItem(KEY)!).current.seenAt).toBe(NOW + 3_000_000);
  });
  it('maxDurationMs caps a hand-edited end', () => {
    const b = fresh(); b.startTry(mkTry({ endsAt: NOW + 1e12 }));
    expect(b.resumable('ann', NOW + 1000).state).toBe('running');
    expect(b.resumable('ann', NOW + 1000, 600_000).state).toBe('running');
    expect(b.resumable('ann', NOW + 600_000, 600_000).state).toBe('expired');
  });
  it('finishTry keeps only the try ID and its nickname key as previous, across a reload', () => {
    const mem = new MemStorage(); const a = fresh(mem); a.startTry(mkTry()); a.finishTry();
    const rec = fresh(mem).load();
    expect(rec.current).toBeNull();
    expect(rec.previous).toEqual({ tryId: T1, nicknameKey: 'ann' });
    expect(JSON.parse(mem.getItem(KEY)!).previous).toEqual({ tryId: T1, nicknameKey: 'ann' });
  });
  it('a damaged previous alone resets previous only', () => {
    for (const previous of [{ tryId: 'x', nicknameKey: 'ann' }, { tryId: T1 }, { tryId: T1, nicknameKey: 5 }, { tryId: T1, nicknameKey: 'ann', questions: [] }, 'x', { questions: [{}] }]) {
      const mem = new MemStorage();
      mem.setItem(KEY, raw({ nickname: 'Ann', triesStarted: { ann: 2 }, current: null, previous }));
      expect(fresh(mem).load(), JSON.stringify(previous)).toEqual({ v: 2, nickname: 'Ann', triesStarted: { ann: 2 }, current: null, previous: null });
    }
  });
  it('a record from the old version (with answer keys) is discarded whole', () => {
    const mem = new MemStorage();
    mem.setItem(KEY, JSON.stringify({ v: 1, nickname: 'Ann', triesStarted: { ann: 1 }, current: null, previous: null, previousVersion: null }));
    const s = fresh(mem);
    expect(s.load()).toEqual(empty);
    s.saveNickname('Bo');
    expect(JSON.parse(mem.getItem(KEY)!)).toEqual({ ...empty, nickname: 'Bo' });
  });
  it('keeps real keys named constructor, rejects __proto__', () => {
    const b = fresh();
    b.startTry(mkTry({ nicknameKey: 'constructor', answers: { constructor: { type: 'text' as const, value: 'x' } } }));
    const rec = b.load();
    expect(rec.triesStarted.constructor).toBe(1);
    expect(rec.current?.answers.constructor).toEqual({ type: 'text', value: 'x' });
    expect(b.resumable('constructor', NOW + 1).state).toBe('running');
  });
  it('round-trips the questions of a real try from a starter course', () => {
    const course = STARTER_COURSES.find((c) => c.id === '221')!;
    const questions = createAttempt(buildContent(course, builtInQuestions('221')), seeded(7)).questions.map((q) => toStudentQuestion(q, '1A'));
    const mem = new MemStorage(); const a = fresh(mem);
    a.startTry(mkTry({ questions }));
    expect(fresh(mem).load().current?.questions).toEqual(questions);
  });
  it('resumable is none for nothing saved', () => {
    expect(fresh().resumable('ann', NOW + 1)).toEqual({ state: 'none' });
  });
  it('discards damaged data', () => {
    const q = question('q1');
    const bad: string[] = [
      'not json{', JSON.stringify({ ...empty, v: 3 }),
      JSON.stringify({ ...empty, nickname: 5 }),
      JSON.stringify({ ...empty, triesStarted: { ann: -1 } }),
      JSON.stringify({ ...empty, triesStarted: { ann: 1.5 } }),
      JSON.stringify({ ...empty, triesStarted: [] }),
      JSON.stringify([]), 'null', '"x"',
      raw({ current: { ...mkTry(), tryId: 't1' } }),
      raw({ current: { ...mkTry(), startedAt: 'x' } }),
      raw({ current: { ...mkTry(), endsAt: null } }),
      raw({ current: { ...mkTry(), endsAt: NOW } }),
      raw({ current: { ...mkTry(), seenAt: NOW - 1 } }),
      raw({ current: { ...mkTry(), questions: 'x' } }),
      raw({ current: { ...mkTry(), questions: [] } }),
      raw({ current: { ...mkTry(), questions: [{ questionId: 'q' }] } }),
      raw({ current: { ...mkTry(), questions: [{ ...q, answerType: 'essay' }] } }),
      raw({ current: { ...mkTry(), questions: [{ ...q, key: { type: 'single', choiceId: 'c1' } }] } }),
      raw({ current: { ...mkTry(), questions: [{ ...q, explanation: ['e'] }] } }),
      raw({ current: { ...mkTry(), questions: [{ ...q, valueKey: 'N=3' }] } }),
      raw({ current: { ...mkTry(), questions: [{ ...q, templateId: 5 }] } }),
      raw({ current: { ...mkTry(), questions: [q, q] } }),
      raw({ current: { ...mkTry(), answers: { q1: { type: 'single', choiceId: 3 } } } }),
      raw({ current: { ...mkTry(), answers: { q1: { type: 'multiple', choiceIds: [1] } } } }),
      raw({ current: { ...mkTry(), answers: { q1: { type: 'bogus' } } } }),
      raw({ current: { ...mkTry(), answers: [] } }),
      raw({ current: { ...mkTry(), checks: { q1: { right: 'yes' } } } }),
      raw({ current: { ...mkTry(), checks: { q1: { right: true, correct: { type: 'single', choiceId: 'c1' } } } } }),
      raw({ current: { ...mkTry(), checks: { q1: { right: true, explanation: ['Because.'] } } } }),
      raw({ current: { ...mkTry(), checks: { q1: {} } } }),
      raw({ current: { ...mkTry(), checks: [] } }),
      raw({ current: { ...mkTry(), checks: { q1: { right: true } }, checkOrder: 'q1' } }),
      raw({ current: { ...mkTry(), checks: { q1: { right: true } }, checkOrder: ['q2'] } }),
      raw({ current: { ...mkTry(), checks: { q1: { right: true } }, checkOrder: ['q1', 'q1'] } }),
      raw({ current: { ...mkTry(), checks: { q1: { right: true } }, checkOrder: [1] } }),
      raw({ current: { ...mkTry(), finishing: { endedBy: 'teacher' } } }),
      raw({ current: { ...mkTry(), finishing: 'finished' } }),
    ];
    for (const r of bad) {
      const mem = new MemStorage(); mem.setItem(KEY, r);
      expect(fresh(mem).load(), r.slice(0, 200)).toEqual(empty);
    }
  });
  it('rejects prototype-pollution keys and does not pollute', () => {
    const mem = new MemStorage();
    mem.setItem(KEY, '{"v":2,"nickname":"","triesStarted":{"__proto__":{"x":1}},"current":null,"previous":null}');
    expect(fresh(mem).load().triesStarted).toEqual({});
    mem.setItem(KEY, raw().replace('"q1":{"type"', '"__proto__":{"type":"single","choiceId":"a"},"q1":{"type"'));
    expect(fresh(mem).load().current).toBeNull();
    expect(({} as Record<string, unknown>).choiceId).toBeUndefined();
  });
  it('finishTry removes current but keeps nickname and count', () => {
    const b = fresh(); b.saveNickname('Ann'); b.startTry(mkTry()); b.finishTry();
    expect(b.load()).toEqual({ v: 2, nickname: 'Ann', triesStarted: { ann: 1 }, current: null, previous: { tryId: T1, nicknameKey: 'ann' } });
  });
  it('forget removes the key', () => {
    const mem = new MemStorage(); const b = fresh(mem); b.saveNickname('Ann'); b.forget();
    expect(mem.getItem(KEY)).toBeNull();
  });
  it('startTry increments triesStarted for that nickname', () => {
    const b = fresh();
    b.startTry(mkTry()); b.startTry(mkTry({ tryId: T2 })); b.startTry(mkTry({ nicknameKey: 'bob', tryId: T3 }));
    expect(b.load().triesStarted).toEqual({ ann: 2, bob: 1 });
    expect(b.load().current?.tryId).toBe(T3);
  });
  it('saveAnswers without a current try does nothing', () => {
    const mem = new MemStorage(); const b = fresh(mem);
    b.saveAnswers({ q1: { type: 'text', value: 'x' } });
    expect(mem.getItem(KEY)).toBeNull();
  });
  it('when storage throws on setItem (quota), available becomes false and nothing throws', () => {
    const mem = new MemStorage(); const b = fresh(mem);
    expect(b.available).toBe(true);
    mem.failSet = true;
    expect(() => { b.load(); b.saveNickname('A'); b.startTry(mkTry()); b.saveAnswers({}); b.finishTry(); b.forget(); }).not.toThrow();
    expect(b.available).toBe(false);
  });
  it('unavailable at construction when the probe write throws', () => {
    const mem = new MemStorage(); mem.failSet = true;
    expect(fresh(mem).available).toBe(false);
  });
  it('storage whose getItem and removeItem throw never throws', () => {
    const boom = new Proxy({}, { get: () => () => { throw new Error('blocked'); } }) as unknown as Storage;
    const b = fresh(boom);
    expect(b.available).toBe(false);
    expect(() => { b.load(); b.startTry(mkTry()); b.forget(); b.resumable('ann', NOW); }).not.toThrow();
  });
  it('null storage: available is false and all methods are no-ops', () => {
    const b = fresh(null);
    expect(b.available).toBe(false);
    expect(b.load()).toEqual(empty);
    b.saveNickname('A'); b.startTry(mkTry()); b.saveAnswers({}); b.saveCheck(T1, 'q1', check); b.finishTry(); b.forget();
    expect(b.resumable('ann', NOW)).toEqual({ state: 'none' });
  });
  it('discardTry removes the running try without keeping it as previous', () => {
    const mem = new MemStorage(); const b = fresh(mem); b.saveNickname('Ann');
    b.startTry(mkTry()); b.finishTry(); b.startTry(mkTry({ tryId: T2, questions: [question('q9')] }));
    b.discardTry();
    expect(fresh(mem).load()).toEqual({ v: 2, nickname: 'Ann', triesStarted: { ann: 2 }, current: null, previous: { tryId: T1, nicknameKey: 'ann' } });
  });

  describe('a try being finished (Review Focus 2)', () => {
    const finalAnswers: Record<string, Answer> = { q1: { type: 'single', choiceId: 'c1' } };

    it('keeps the finish reason and the final answers across a reload, and never resumes it', () => {
      const mem = new MemStorage();
      const a = fresh(mem); a.startTry(mkTry());
      a.markFinishing(T1, 'timer', finalAnswers);
      const b = fresh(mem);
      const rec = b.load();
      expect(rec.current?.finishing).toEqual({ endedBy: 'timer' });
      expect(rec.current?.answers).toEqual(finalAnswers);
      expect(b.resumable('ann', NOW + 1).state).toBe('finishing');
      expect(b.resumable('ann', NOW + 9_999_999).state).toBe('finishing');
    });
    it('answers cannot change after Finish, and a second finish keeps the first', () => {
      const mem = new MemStorage();
      const a = fresh(mem); a.startTry(mkTry());
      a.markFinishing(T1, 'student', finalAnswers);
      a.saveAnswers({ q1: { type: 'single', choiceId: 'c2' } }, NOW + 5);
      a.markFinishing(T1, 'timer', {});
      const rec = fresh(mem).load();
      expect(rec.current?.answers).toEqual(finalAnswers);
      expect(rec.current?.finishing).toEqual({ endedBy: 'student' });
    });
    it('only marks the try with that ID', () => {
      const mem = new MemStorage();
      const a = fresh(mem); a.startTry(mkTry());
      a.markFinishing(T2, 'student', finalAnswers);
      expect(fresh(mem).load().current?.finishing).toBeUndefined();
      expect(a.resumable('ann', NOW + 1).state).toBe('running');
    });
    it('finishTry after finishing keeps the try ID as previous', () => {
      const mem = new MemStorage();
      const a = fresh(mem); a.startTry(mkTry());
      a.markFinishing(T1, 'student', finalAnswers);
      a.finishTry();
      const rec = fresh(mem).load();
      expect(rec.current).toBeNull();
      expect(rec.previous).toEqual({ tryId: T1, nicknameKey: 'ann' });
    });
  });
});

describe('deviceStore marks for review', () => {
  it('keeps marks across a reload, and only for the try they belong to', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.startTry(mkTry());
    a.saveMarked(T1, ['q2']);
    expect(fresh(mem).load().current?.marked).toEqual(['q2']);
    a.saveMarked(T2, ['q1']); // another try's marks are not kept
    expect(fresh(mem).load().current?.marked).toEqual(['q2']);
    a.saveMarked(T1, []);
    expect(fresh(mem).load().current?.marked).toBeUndefined();
  });

  it('does not change marks once the try is finishing', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.startTry(mkTry());
    a.saveMarked(T1, ['q1']);
    a.markFinishing(T1, 'student', {});
    a.saveMarked(T1, ['q2']);
    expect(fresh(mem).load().current?.marked).toEqual(['q1']);
  });

  it('drops damaged marks but keeps the try: marks never score', () => {
    const mem = new MemStorage();
    const put = (marked: unknown) => mem.setItem(KEY, raw({ current: { ...mkTry(), marked } }));
    for (const bad of ['q1', [1], ['q1', 'q1'], ['nope'], ['q1', 'nope'], null]) {
      put(bad);
      const rec = fresh(mem).load();
      expect(rec.current?.tryId).toBe(T1);
      expect(rec.current?.marked).toBeUndefined();
    }
    put(['q2', 'q1']);
    expect(fresh(mem).load().current?.marked).toEqual(['q2', 'q1']);
  });
});

describe('deviceStore progress history', () => {
  const done = (tryId: string, at: number, score: number) => ({
    tryId, at, score, total: 10, concepts: [{ id: 'loops' as const, right: score, total: 10 }],
  });

  it('keeps a history per nickname key, and only for that nickname', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.saveProgress('ann', done(T1, NOW, 4));
    a.saveProgress('ann', done(T2, NOW + 1000, 7));
    a.saveProgress('bob', done(T3, NOW + 2000, 9));
    expect(fresh(mem).progressFor('ann').map((e) => e.score)).toEqual([4, 7]);
    expect(fresh(mem).progressFor('bob').map((e) => e.score)).toEqual([9]);
    expect(fresh(mem).progressFor('cid')).toEqual([]);
  });

  it('records the same try once and clears one nickname only', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.saveProgress('ann', done(T1, NOW, 4));
    a.saveProgress('ann', done(T1, NOW + 500, 4));
    a.saveProgress('bob', done(T3, NOW, 9));
    expect(fresh(mem).progressFor('ann')).toHaveLength(1);
    a.clearProgress('ann');
    expect(fresh(mem).progressFor('ann')).toEqual([]);
    expect(fresh(mem).progressFor('bob')).toHaveLength(1);
    expect(fresh(mem).load().progress).toEqual({ bob: [done(T3, NOW, 9)] });
  });

  it('keeps the try and the rest of the record when stored progress is damaged', () => {
    const mem = new MemStorage();
    mem.setItem(KEY, raw({ progress: { ann: [{ tryId: 'x', at: 'soon', score: 99, total: 1, concepts: [] }], bob: 'nope' } }));
    const rec = fresh(mem).load();
    expect(rec.current?.tryId).toBe(T1);
    expect(rec.progress).toBeUndefined();
    mem.setItem(KEY, raw({ progress: { ann: [done(T2, NOW, 3), { broken: true }] } }));
    expect(fresh(mem).progressFor('ann').map((e) => e.tryId)).toEqual([T2]);
    expect(fresh(mem).load().current?.tryId).toBe(T1);
  });

  it('keeps at most 20 nickname histories, dropping the least recently updated', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    for (let i = 0; i < 21; i++) a.saveProgress(`nick${i}`, done(T1, NOW + i * 1000, 5));
    const rec = fresh(mem).load();
    expect(Object.keys(rec.progress ?? {})).toHaveLength(20);
    expect(fresh(mem).progressFor('nick0')).toEqual([]);
    expect(fresh(mem).progressFor('nick1')).toHaveLength(1);
    expect(fresh(mem).progressFor('nick20')).toHaveLength(1);
    // A nickname whose history was dropped can start a new one, and the next-oldest goes instead.
    a.saveProgress('nick0', done(T2, NOW + 21_000, 6));
    expect(fresh(mem).progressFor('nick0').map((e) => e.score)).toEqual([6]);
    expect(fresh(mem).progressFor('nick1')).toEqual([]);
    expect(Object.keys(fresh(mem).load().progress ?? {})).toHaveLength(20);
  });

  it('drops progress older than 30 days when the record is read', () => {
    const mem = new MemStorage();
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    mem.setItem(KEY, raw({
      progress: {
        ann: [done('old-try', now - 31 * day, 3), done('fresh-try', now - day, 7)],
        bob: [done('bob-old', now - 31 * day, 9)],
      },
    }));
    const rec = fresh(mem).load();
    expect(rec.current?.tryId).toBe(T1);
    expect(fresh(mem).progressFor('ann').map((e) => e.tryId)).toEqual(['fresh-try']);
    expect(fresh(mem).progressFor('bob')).toEqual([]);
    expect(Object.keys(rec.progress ?? {})).toEqual(['ann']);
  });

  it('a try still starts and saves answers after progress pruning', () => {
    const mem = new MemStorage();
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    mem.setItem(KEY, raw({ current: null, progress: { ann: [done('old-try', now - 31 * day, 3)] } }));
    const a = fresh(mem);
    a.startTry(mkTry());
    expect(a.saveAnswers({ q1: { type: 'single', choiceId: 'c2' } }, now)).toBe(true);
    const rec = fresh(mem).load();
    expect(rec.current?.answers).toEqual({ q1: { type: 'single', choiceId: 'c2' } });
    // The write persisted the pruning: the old entry is gone from storage, the try is not.
    expect(mem.getItem(KEY)).not.toContain('old-try');
    expect(rec.progress).toBeUndefined();
    // And progress saving itself still works afterwards.
    a.saveProgress('ann', done(T1, now, 8));
    expect(fresh(mem).progressFor('ann').map((e) => e.score)).toEqual([8]);
    expect(fresh(mem).load().current?.tryId).toBe(T1);
  });

  it('forgetting the device clears the progress too', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.saveProgress('ann', done(T1, NOW, 4));
    a.forget();
    expect(fresh(mem).progressFor('ann')).toEqual([]);
  });

  it('an old record without progress still loads, and gains progress when a try finishes', () => {
    const mem = new MemStorage();
    mem.setItem(KEY, raw());
    expect(fresh(mem).progressFor('ann')).toEqual([]);
    fresh(mem).saveProgress('ann', done(T1, NOW, 6));
    expect(fresh(mem).progressFor('ann').map((e) => e.score)).toEqual([6]);
    expect(fresh(mem).load().current?.tryId).toBe(T1);
  });
});

describe('deviceStore student ID', () => {
  it('remembers the nickname and student ID together, trimmed', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.saveIdentity('Ann', ' 7B-14 ');
    const rec = fresh(mem).load();
    expect(rec.nickname).toBe('Ann');
    expect(rec.studentId).toBe('7B-14');
  });

  it('an empty or missing ID clears the remembered one, and a new nickname never keeps the old ID', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.saveIdentity('Ann', '7B-14');
    a.saveIdentity('Ann', '');
    expect(fresh(mem).load().studentId).toBeUndefined();
    a.saveIdentity('Ann', '7B-14');
    a.saveIdentity('Bo'); // Bo gave no ID: Ann's must not stay
    const rec = fresh(mem).load();
    expect(rec.nickname).toBe('Bo');
    expect(rec.studentId).toBeUndefined();
  });

  it('never stores an invalid ID', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.saveIdentity('Ann', 'x'.repeat(41));
    expect(fresh(mem).load().studentId).toBeUndefined();
    a.saveIdentity('Ann', '7B\n14');
    expect(fresh(mem).load().studentId).toBeUndefined();
    a.saveIdentity('Ann', '7B-14');
    expect(fresh(mem).load().studentId).toBe('7B-14');
  });

  it('clearStudentId removes only the ID: nickname, counts and the running try stay', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.saveIdentity('Ann', '7B-14');
    a.startTry(mkTry());
    a.clearStudentId();
    const rec = fresh(mem).load();
    expect(rec.studentId).toBeUndefined();
    expect(rec.nickname).toBe('Ann');
    expect(rec.triesStarted).toEqual({ ann: 1 });
    expect(rec.current?.tryId).toBe(T1);
  });

  it('studentIdFor gives the ID only for the nickname it was remembered with', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.saveIdentity('Ann', '7B-14');
    expect(a.studentIdFor('ann')).toBe('7B-14');
    expect(a.studentIdFor('bo')).toBeUndefined();
    a.clearStudentId();
    expect(a.studentIdFor('ann')).toBeUndefined();
  });

  it('keeps the ID through the try flow, and forget removes it with everything else', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.saveIdentity('Ann', '7B-14');
    a.saveNickname('Ann'); // the try flow saves the nickname again
    a.startTry(mkTry());
    a.finishTry();
    expect(fresh(mem).load().studentId).toBe('7B-14');
    a.forget();
    expect(mem.getItem(KEY)).toBeNull();
    expect(fresh(mem).load().studentId).toBeUndefined();
  });

  it('loads a record saved before student IDs, and drops a damaged ID but keeps the try', () => {
    const mem = new MemStorage();
    mem.setItem(KEY, raw()); // no studentId field at all
    expect(fresh(mem).load().current?.tryId).toBe(T1);
    expect(fresh(mem).load().studentId).toBeUndefined();
    for (const bad of [' 7B-14 ', '', 'x'.repeat(41), '7B\n14', 7, null, ['7B-14']]) {
      mem.setItem(KEY, raw({ studentId: bad }));
      const rec = fresh(mem).load();
      expect(rec.current?.tryId, JSON.stringify(bad)).toBe(T1);
      expect(rec.studentId, JSON.stringify(bad)).toBeUndefined();
    }
    mem.setItem(KEY, raw({ studentId: '7B-14' }));
    expect(fresh(mem).load().studentId).toBe('7B-14');
  });
});
