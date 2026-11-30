import { describe, expect, it } from 'vitest';
import { DeviceStore, type SavedTry } from '../../src/student/deviceStore';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, builtInQuestions } from '../../src/quiz/content';
import { createAttempt } from '../../src/quiz/attempt';
import { seeded } from '../../src/quiz/random';
import type { Answer, FinishData } from '../../src/data/schema';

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
const V = 'v1hash';
const NOW = 1_800_000_000_000;

const question = (id: string) => ({
  questionId: id, sectionId: 's1', prompt: 'p', notes: ['n'],
  choices: [{ id: 'a', text: 'A' }, { id: 'b', drawing: [{ x1: 0, y1: 0, x2: 1, y2: 1 }] }],
  key: { type: 'single' as const, choiceId: 'a' }, explanation: ['e'],
});
const mkTry = (over: Partial<SavedTry> = {}): SavedTry => ({
  tryId: 't1', nicknameKey: 'ann', contentVersion: V, startedAt: NOW, plannedEnd: NOW + 3_600_000, seenAt: NOW,
  attempt: { questions: [question('q1'), question('q2')] },
  answers: { q1: { type: 'single', choiceId: 'a' } },
  ...over,
});
const fresh = (s: Storage | null = new MemStorage()) => new DeviceStore(QID, s);

describe('deviceStore', () => {
  it('round-trips a try with answers', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.startTry(mkTry());
    const answers: Record<string, Answer> = {
      q1: { type: 'multiple', choiceIds: ['a', 'b'] }, q2: { type: 'text', value: 'hi' },
    };
    a.saveAnswers(answers);
    const rec = fresh(mem).load(V);
    expect(rec.v).toBe(1);
    expect(rec.current?.answers).toEqual(answers);
    expect(rec.current?.attempt).toEqual(mkTry().attempt);
    expect(JSON.parse(mem.getItem(KEY)!).v).toBe(1);
  });
  it('ignores a try saved for another nickname', () => {
    const b = fresh();
    b.load(V); b.startTry(mkTry());
    expect(b.resumable('bob', NOW + 1)).toEqual({ state: 'none' });
  });
  it('resume after the planned end returns expired, and at the planned end too', () => {
    const b = fresh(); b.load(V); b.startTry(mkTry());
    expect(b.resumable('ann', NOW + 3_600_001).state).toBe('expired');
    expect(b.resumable('ann', NOW + 3_600_000).state).toBe('expired');
  });
  it('resume before the planned end returns running with the saved attempt unchanged', () => {
    const b = fresh(); b.load(V); b.startTry(mkTry());
    const r = b.resumable('ann', NOW + 1000);
    expect(r.state).toBe('running');
    if (r.state === 'running') expect(r.saved).toEqual(mkTry());
  });
  it('a clock set back by less than the time used gives no extra time', () => {
    const mem = new MemStorage(); const b = fresh(mem); b.load(V); b.startTry(mkTry());
    expect(b.resumable('ann', NOW + 20 * 60_000).state).toBe('running');
    expect(b.resumable('ann', NOW + 10 * 60_000).state).toBe('running');
    // the high-water mark stuck: 40 min on the real clock, then back to 5 min later in time
    expect(b.resumable('ann', NOW + 59 * 60_000).state).toBe('running');
    expect(b.resumable('ann', NOW + 1000).state).toBe('running');
    expect(b.resumable('ann', NOW + 3_600_000).state).toBe('expired');
    expect(b.resumable('ann', NOW).state).toBe('expired'); // set back to the start: still expired
  });
  it('a small backward correction just after start stays running', () => {
    const b = fresh(); b.load(V); b.startTry(mkTry({ startedAt: NOW, seenAt: NOW }));
    expect(b.resumable('ann', NOW - 2000).state).toBe('running');
  });
  it('saveAnswers moves the high-water mark forward only', () => {
    const mem = new MemStorage(); const b = fresh(mem); b.load(V); b.startTry(mkTry());
    b.saveAnswers({}, NOW + 3_000_000); b.saveAnswers({}, NOW + 1000);
    expect(JSON.parse(mem.getItem(KEY)!).current.seenAt).toBe(NOW + 3_000_000);
  });
  it('rejects a seenAt before startedAt or not a number', () => {
    for (const seenAt of [NOW - 1, 'x', null]) {
      const mem = new MemStorage();
      mem.setItem(KEY, JSON.stringify({ v: 1, nickname: '', triesStarted: {}, current: { ...mkTry(), seenAt }, previous: null }));
      expect(fresh(mem).load(V).current).toBeNull();
    }
  });
  it('maxDurationMs caps a hand-edited plannedEnd', () => {
    const b = fresh(); b.load(V); b.startTry(mkTry({ plannedEnd: NOW + 1e12 }));
    expect(b.resumable('ann', NOW + 1000).state).toBe('running');
    expect(b.resumable('ann', NOW + 1000, 600_000).state).toBe('running');
    expect(b.resumable('ann', NOW + 600_000, 600_000).state).toBe('expired');
  });
  it('finishTry keeps the attempt as previous across a reload', () => {
    const mem = new MemStorage(); const a = fresh(mem); a.load(V); a.startTry(mkTry()); a.finishTry();
    const rec = fresh(mem).load(V);
    expect(rec.current).toBeNull();
    expect(rec.previous).toEqual(mkTry().attempt);
    expect(fresh(mem).load('other').previous).toBeNull();
  });
  it('a damaged previous alone resets previous only', () => {
    const mem = new MemStorage();
    mem.setItem(KEY, JSON.stringify({ v: 1, nickname: 'Ann', triesStarted: { ann: 2 }, current: null, previous: { questions: [{}] }, previousVersion: V }));
    expect(fresh(mem).load(V)).toEqual({ v: 1, nickname: 'Ann', triesStarted: { ann: 2 }, current: null, previous: null });
  });
  it('keeps real keys named constructor, rejects __proto__', () => {
    const b = fresh(); b.load(V);
    b.startTry(mkTry({ nicknameKey: 'constructor', answers: { constructor: { type: 'text' as const, value: 'x' } } }));
    const rec = b.load(V);
    expect(rec.triesStarted.constructor).toBe(1);
    expect(rec.current?.answers.constructor).toEqual({ type: 'text', value: 'x' });
    expect(b.resumable('constructor', NOW + 1).state).toBe('running');
  });
  it('rejects pen rounds that are not small whole numbers', () => {
    for (const rounds of [1e9, 0, 2.5, -1, 51]) {
      const q = { ...question('q1'), key: { type: 'order' as const, itemIds: ['a'], pen: { rounds, commands: { a: { op: 'down' } } } } };
      const mem = new MemStorage();
      mem.setItem(KEY, JSON.stringify({ v: 1, nickname: '', triesStarted: {}, current: { ...mkTry(), attempt: { questions: [q] } }, previous: null }));
      expect(fresh(mem).load(V).current, String(rounds)).toBeNull();
    }
  });
  it('a try for another version is not written back by later saves', () => {
    const mem = new MemStorage(); const a = fresh(mem); a.load(V); a.startTry(mkTry());
    const b = fresh(mem); b.load('other'); b.saveNickname('Zed');
    expect(JSON.parse(mem.getItem(KEY)!).current).toBeNull();
  });
  it('round-trips a real attempt from a starter course', () => {
    const course = STARTER_COURSES.find((c) => c.id === '221')!;
    const attempt = createAttempt(buildContent(course, builtInQuestions('221')), seeded(7));
    const mem = new MemStorage(); const a = fresh(mem); a.load(V);
    a.startTry(mkTry({ attempt }));
    expect(fresh(mem).load(V).current?.attempt).toEqual(attempt);
    a.finishTry();
    expect(fresh(mem).load(V).previous).toEqual(attempt);
  });
  it('resumable is none before load', () => {
    const mem = new MemStorage(); const a = fresh(mem); a.load(V); a.startTry(mkTry());
    expect(fresh(mem).resumable('ann', NOW + 1)).toEqual({ state: 'none' });
  });
  it('discards damaged data', () => {
    const bad: unknown[] = [
      'not json{', JSON.stringify({ v: 2, nickname: '', triesStarted: {}, current: null }),
      JSON.stringify({ v: 1, nickname: 5, triesStarted: {}, current: null }),
      JSON.stringify({ v: 1, nickname: '', triesStarted: { ann: -1 }, current: null }),
      JSON.stringify({ v: 1, nickname: '', triesStarted: { ann: 1.5 }, current: null }),
      JSON.stringify({ v: 1, nickname: '', triesStarted: [], current: null }),
      JSON.stringify([]), 'null', '"x"',
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), startedAt: 'x' } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), plannedEnd: null } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), plannedEnd: NOW } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), attempt: { questions: 'x' } } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), attempt: { questions: [{ questionId: 'q' }] } } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), answers: { q1: { type: 'single', choiceId: 3 } } } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), answers: { q1: { type: 'multiple', choiceIds: [1] } } } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), answers: { q1: { type: 'bogus' } } } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), answers: [] } }),
    ];
    for (const raw of bad) {
      const mem = new MemStorage(); mem.setItem(KEY, raw as string);
      const s = fresh(mem);
      expect(s.load(V), String(raw)).toEqual({ v: 1, nickname: '', triesStarted: {}, current: null, previous: null });
    }
    const mem = new MemStorage(); mem.setItem(KEY, 'not json{');
    const s = fresh(mem); s.load(V); s.saveNickname('Ann');
    expect(JSON.parse(mem.getItem(KEY)!)).toEqual({ v: 1, nickname: 'Ann', triesStarted: {}, current: null, previous: null, previousVersion: null });
  });
  it('rejects prototype-pollution keys and does not pollute', () => {
    const raw = '{"v":1,"nickname":"","triesStarted":{"__proto__":{"x":1}},"current":null}';
    const mem = new MemStorage(); mem.setItem(KEY, raw);
    expect(fresh(mem).load(V).triesStarted).toEqual({});
    const raw2 = JSON.stringify({ v: 1, nickname: '', triesStarted: {}, current: mkTry() })
      .replace('"q1":{"type"', '"__proto__":{"type":"single","choiceId":"a"},"q1":{"type"');
    mem.setItem(KEY, raw2);
    expect(fresh(mem).load(V).current).toBeNull();
    expect(({} as Record<string, unknown>).choiceId).toBeUndefined();
  });
  it('discards a try for another content version', () => {
    const mem = new MemStorage(); const a = fresh(mem); a.load(V); a.startTry(mkTry());
    const b = fresh(mem); const rec = b.load('other');
    expect(rec.current).toBeNull();
    expect(rec.triesStarted).toEqual({ ann: 1 });
    expect(b.resumable('ann', NOW + 1)).toEqual({ state: 'none' });
  });
  it('discards a try whose own contentVersion differs from its record', () => {
    const mem = new MemStorage(); const a = fresh(mem); a.load(V); a.startTry(mkTry({ contentVersion: 'zzz' }));
    expect(fresh(mem).load(V).current).toBeNull();
  });
  it('finishTry removes current but keeps nickname and count', () => {
    const b = fresh(); b.load(V); b.saveNickname('Ann'); b.startTry(mkTry()); b.finishTry();
    expect(b.load(V)).toEqual({ v: 1, nickname: 'Ann', triesStarted: { ann: 1 }, current: null, previous: mkTry().attempt });
  });
  it('forget removes the key', () => {
    const mem = new MemStorage(); const b = fresh(mem); b.load(V); b.saveNickname('Ann'); b.forget();
    expect(mem.getItem(KEY)).toBeNull();
  });
  it('startTry increments triesStarted for that nickname', () => {
    const b = fresh(); b.load(V);
    b.startTry(mkTry()); b.startTry(mkTry({ tryId: 't2' })); b.startTry(mkTry({ nicknameKey: 'bob', tryId: 't3' }));
    expect(b.load(V).triesStarted).toEqual({ ann: 2, bob: 1 });
    expect(b.load(V).current?.tryId).toBe('t3');
  });
  it('saveAnswers without a current try does nothing', () => {
    const mem = new MemStorage(); const b = fresh(mem); b.load(V);
    b.saveAnswers({ q1: { type: 'text', value: 'x' } });
    expect(mem.getItem(KEY)).toBeNull();
  });
  it('when storage throws on setItem (quota), available becomes false and nothing throws', () => {
    const mem = new MemStorage(); const b = fresh(mem);
    expect(b.available).toBe(true);
    mem.failSet = true;
    expect(() => { b.load(V); b.saveNickname('A'); b.startTry(mkTry()); b.saveAnswers({}); b.finishTry(); b.forget(); }).not.toThrow();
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
    expect(() => { b.load(V); b.startTry(mkTry()); b.forget(); b.resumable('ann', NOW); }).not.toThrow();
  });
  it('null storage: available is false and all methods are no-ops', () => {
    const b = fresh(null);
    expect(b.available).toBe(false);
    expect(b.load(V)).toEqual({ v: 1, nickname: '', triesStarted: {}, current: null, previous: null });
    b.saveNickname('A'); b.startTry(mkTry()); b.saveAnswers({}); b.finishTry(); b.forget();
    expect(b.resumable('ann', NOW)).toEqual({ state: 'none' });
  });
  it('discardTry removes the running try without keeping it as previous', () => {
    const mem = new MemStorage(); const b = fresh(mem); b.load(V); b.saveNickname('Ann');
    b.startTry(mkTry()); b.finishTry(); b.startTry(mkTry({ tryId: 't2', attempt: { questions: [question('q9')] } }));
    b.discardTry();
    expect(fresh(mem).load(V)).toEqual({ v: 1, nickname: 'Ann', triesStarted: { ann: 2 }, current: null, previous: mkTry().attempt });
  });

  describe('a try being finished', () => {
    const data: FinishData = {
      score: { total: 1, bySection: { s1: 1 }, correct: { q1: true, q2: false } },
      secondsUsed: 42, endedBy: 'student', questionResults: [1, 0],
    };
    const finalAnswers: Record<string, Answer> = { q1: { type: 'single', choiceId: 'a' } };

    it('keeps the frozen finish and answers across a reload, and never resumes it', () => {
      const mem = new MemStorage();
      const a = fresh(mem); a.load(V); a.startTry(mkTry());
      a.markFinishing('t1', data, finalAnswers);
      const b = fresh(mem);
      const rec = b.load(V);
      expect(rec.current?.finishing).toEqual(data);
      expect(rec.current?.answers).toEqual(finalAnswers);
      expect(b.resumable('ann', NOW + 1).state).toBe('finishing');
      expect(b.resumable('ann', NOW + 9_999_999).state).toBe('finishing');
    });
    it('answers cannot change after Finish', () => {
      const mem = new MemStorage();
      const a = fresh(mem); a.load(V); a.startTry(mkTry());
      a.markFinishing('t1', data, finalAnswers);
      a.saveAnswers({ q1: { type: 'single', choiceId: 'b' } }, NOW + 5);
      expect(fresh(mem).load(V).current?.answers).toEqual(finalAnswers);
    });
    it('only marks the try with that ID', () => {
      const mem = new MemStorage();
      const a = fresh(mem); a.load(V); a.startTry(mkTry());
      a.markFinishing('other', data, finalAnswers);
      expect(fresh(mem).load(V).current?.finishing).toBeUndefined();
      expect(a.resumable('ann', NOW + 1).state).toBe('running');
    });
    it('finishTry after finishing keeps the attempt as previous', () => {
      const mem = new MemStorage();
      const a = fresh(mem); a.load(V); a.startTry(mkTry());
      a.markFinishing('t1', data, finalAnswers);
      a.finishTry();
      const rec = fresh(mem).load(V);
      expect(rec.current).toBeNull();
      expect(rec.previous).toEqual(mkTry().attempt);
    });
    it('discards a record whose frozen finish is damaged', () => {
      const bad: unknown[] = [
        { ...data, questionResults: [2, 0] },
        { ...data, endedBy: 'teacher' },
        { ...data, secondsUsed: 'x' },
        { ...data, secondsUsed: -1 },
        { ...data, score: { ...data.score, total: 1.5 } },
        { ...data, score: { ...data.score, bySection: { s1: -1 } } },
        { ...data, score: { ...data.score, correct: { q1: 'yes' } } },
        { ...data, score: undefined },
        'finished',
        null,
      ];
      for (const finishing of bad) {
        const mem = new MemStorage();
        mem.setItem(KEY, JSON.stringify({ v: 1, nickname: 'Ann', triesStarted: { ann: 1 }, current: { ...mkTry(), finishing }, previous: null }));
        expect(fresh(mem).load(V).current, JSON.stringify(finishing)).toBeNull();
      }
    });
  });
});
